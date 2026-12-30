"""Database repository supporting PostgreSQL (psycopg2) and SQLite fallback."""

from __future__ import annotations

import json
import logging
import sqlite3
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from backend.config import Settings

logger = logging.getLogger(__name__)


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def compute_severity(incident_type: str, ai_confidence: float) -> str:
    itype = (incident_type or "").lower()
    conf = float(ai_confidence or 0.0)
    if itype in {"fight", "snatching", "intrusion"} and conf >= 0.85:
        return "CRITICAL"
    if itype in {"fight", "snatching", "intrusion", "fall"} and conf >= 0.72:
        return "HIGH"
    if conf >= 0.6:
        return "MEDIUM"
    return "LOW"


SEVERITY_ORDER = {"CRITICAL": 4, "HIGH": 3, "MEDIUM": 2, "LOW": 1}


class IncidentRepository:
    """Unified CRUD and analytics repository for incidents, history, and cameras."""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.backend = settings.db_backend
        self._lock = threading.Lock()
        self._pg_conn = None
        self._sqlite_conn: sqlite3.Connection | None = None

        if self.backend == "postgres":
            try:
                import psycopg2  # type: ignore
                import psycopg2.extras  # type: ignore

                self._psycopg2 = psycopg2
                self._extras = psycopg2.extras
                self._pg_conn = psycopg2.connect(settings.postgres_dsn)
                self._pg_conn.autocommit = False
                self._init_postgres()
                logger.info("Connected to PostgreSQL database.")
            except Exception as exc:
                raise RuntimeError(
                    f"Failed to initialize PostgreSQL ({settings.postgres_dsn}). "
                    f"Ensure PostgreSQL is running and psycopg2-binary is installed, "
                    f"or set DB_BACKEND=sqlite in .env. Error: {exc}"
                ) from exc
        elif self.backend == "sqlite":
            settings.sqlite_path.parent.mkdir(parents=True, exist_ok=True)
            self._sqlite_conn = sqlite3.connect(str(settings.sqlite_path), check_same_thread=False)
            self._sqlite_conn.row_factory = sqlite3.Row
            self._sqlite_conn.execute("PRAGMA foreign_keys = ON;")
            self._init_sqlite()
            logger.info("Connected to SQLite database at %s", settings.sqlite_path)
        else:
            raise ValueError(f"Unsupported DB_BACKEND: {self.backend!r}. Use 'sqlite' or 'postgres'.")

        self.seed_cameras_from_file(settings.cameras_config_path)

    def close(self) -> None:
        with self._lock:
            if self._pg_conn is not None:
                self._pg_conn.close()
                self._pg_conn = None
            if self._sqlite_conn is not None:
                self._sqlite_conn.close()
                self._sqlite_conn = None

    def _init_postgres(self) -> None:
        schema_path = Path(__file__).with_name("schema.sql")
        sql = schema_path.read_text(encoding="utf-8")
        assert self._pg_conn is not None
        with self._pg_conn.cursor() as cur:
            cur.execute(sql)
        self._pg_conn.commit()

    def _init_sqlite(self) -> None:
        assert self._sqlite_conn is not None
        self._sqlite_conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS cameras (
                camera_id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                area TEXT NOT NULL,
                lat REAL NOT NULL,
                lng REAL NOT NULL,
                rtsp_url TEXT DEFAULT '',
                status TEXT DEFAULT 'ONLINE',
                created_at TEXT DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS incidents (
                incident_id INTEGER PRIMARY KEY AUTOINCREMENT,
                camera_id TEXT NOT NULL,
                timestamp TEXT NOT NULL,
                incident_type TEXT NOT NULL,
                ai_confidence REAL NOT NULL CHECK (ai_confidence >= 0.0 AND ai_confidence <= 1.0),
                status TEXT NOT NULL DEFAULT 'PENDING'
                    CHECK (status IN ('PENDING', 'UNDER_INVESTIGATION', 'VERIFIED', 'FALSE_ALARM')),
                description TEXT DEFAULT '',
                video_path TEXT NOT NULL,
                video_hash TEXT NOT NULL,
                ledger_tx_id TEXT,
                ledger_backend TEXT DEFAULT 'local',
                created_at TEXT NOT NULL,
                FOREIGN KEY (camera_id) REFERENCES cameras(camera_id)
            );

            CREATE INDEX IF NOT EXISTS idx_incidents_status ON incidents(status);
            CREATE INDEX IF NOT EXISTS idx_incidents_camera_id ON incidents(camera_id);
            CREATE INDEX IF NOT EXISTS idx_incidents_timestamp ON incidents(timestamp DESC);

            CREATE TABLE IF NOT EXISTS incident_history (
                history_id INTEGER PRIMARY KEY AUTOINCREMENT,
                incident_id INTEGER NOT NULL,
                status TEXT NOT NULL,
                notes TEXT DEFAULT '',
                updated_at TEXT NOT NULL,
                updated_by TEXT NOT NULL,
                ledger_tx_id TEXT,
                FOREIGN KEY (incident_id) REFERENCES incidents(incident_id) ON DELETE CASCADE
            );

            CREATE INDEX IF NOT EXISTS idx_incident_history_incident_id ON incident_history(incident_id);

            CREATE TABLE IF NOT EXISTS police_alerts (
                alert_id INTEGER PRIMARY KEY AUTOINCREMENT,
                incident_id INTEGER NOT NULL,
                camera_id TEXT NOT NULL,
                message TEXT NOT NULL,
                severity TEXT NOT NULL DEFAULT 'HIGH',
                status TEXT NOT NULL DEFAULT 'DISPATCHED'
                    CHECK (status IN ('DISPATCHED', 'ACKNOWLEDGED')),
                created_at TEXT NOT NULL,
                acknowledged_by TEXT,
                acknowledged_at TEXT,
                FOREIGN KEY (incident_id) REFERENCES incidents(incident_id) ON DELETE CASCADE
            );

            CREATE INDEX IF NOT EXISTS idx_police_alerts_status ON police_alerts(status);
            """
        )
        self._sqlite_conn.commit()

    def _ph(self) -> str:
        return "%s" if self.backend == "postgres" else "?"

    def _fetchall(self, query: str, params: tuple[Any, ...] = ()) -> list[dict[str, Any]]:
        with self._lock:
            if self.backend == "postgres":
                assert self._pg_conn is not None
                with self._pg_conn.cursor(cursor_factory=self._extras.RealDictCursor) as cur:
                    cur.execute(query, params)
                    return [self._normalize_row(dict(r)) for r in cur.fetchall()]
            assert self._sqlite_conn is not None
            cur = self._sqlite_conn.execute(query, params)
            return [self._normalize_row(dict(r)) for r in cur.fetchall()]

    def _fetchone(self, query: str, params: tuple[Any, ...] = ()) -> dict[str, Any] | None:
        rows = self._fetchall(query, params)
        return rows[0] if rows else None

    def _execute(self, query: str, params: tuple[Any, ...] = ()) -> None:
        with self._lock:
            if self.backend == "postgres":
                assert self._pg_conn is not None
                with self._pg_conn.cursor() as cur:
                    cur.execute(query, params)
                self._pg_conn.commit()
            else:
                assert self._sqlite_conn is not None
                self._sqlite_conn.execute(query, params)
                self._sqlite_conn.commit()

    @staticmethod
    def _normalize_row(row: dict[str, Any]) -> dict[str, Any]:
        for k, v in list(row.items()):
            if isinstance(v, datetime):
                row[k] = v.isoformat()
            elif k == "video_hash" and isinstance(v, str):
                row[k] = v.strip()
        return row

    def seed_cameras_from_file(self, config_path: Path) -> None:
        if not config_path.is_file():
            logger.warning("Camera config not found at %s", config_path)
            return
        cameras = json.loads(config_path.read_text(encoding="utf-8"))
        ph = self._ph()
        for cam in cameras:
            if self.backend == "postgres":
                self._execute(
                    f"""
                    INSERT INTO cameras (camera_id, name, area, lat, lng, rtsp_url, status)
                    VALUES ({ph}, {ph}, {ph}, {ph}, {ph}, {ph}, {ph})
                    ON CONFLICT (camera_id) DO UPDATE SET
                        name = EXCLUDED.name,
                        area = EXCLUDED.area,
                        lat = EXCLUDED.lat,
                        lng = EXCLUDED.lng,
                        rtsp_url = EXCLUDED.rtsp_url,
                        status = EXCLUDED.status
                    """,
                    (
                        cam["camera_id"],
                        cam["name"],
                        cam["area"],
                        float(cam["lat"]),
                        float(cam["lng"]),
                        cam.get("rtsp_url", ""),
                        cam.get("status", "ONLINE"),
                    ),
                )
            else:
                self._execute(
                    f"""
                    INSERT INTO cameras (camera_id, name, area, lat, lng, rtsp_url, status)
                    VALUES ({ph}, {ph}, {ph}, {ph}, {ph}, {ph}, {ph})
                    ON CONFLICT(camera_id) DO UPDATE SET
                        name = excluded.name,
                        area = excluded.area,
                        lat = excluded.lat,
                        lng = excluded.lng,
                        rtsp_url = excluded.rtsp_url,
                        status = excluded.status
                    """,
                    (
                        cam["camera_id"],
                        cam["name"],
                        cam["area"],
                        float(cam["lat"]),
                        float(cam["lng"]),
                        cam.get("rtsp_url", ""),
                        cam.get("status", "ONLINE"),
                    ),
                )

    def list_cameras(self) -> list[dict[str, Any]]:
        return self._fetchall(
            """
            SELECT
                c.camera_id, c.name, c.area, c.lat, c.lng, c.rtsp_url, c.status,
                COUNT(i.incident_id) AS incident_count,
                SUM(CASE WHEN i.status IN ('VERIFIED', 'UNDER_INVESTIGATION') THEN 1 ELSE 0 END) AS verified_count
            FROM cameras c
            LEFT JOIN incidents i ON i.camera_id = c.camera_id
            GROUP BY c.camera_id, c.name, c.area, c.lat, c.lng, c.rtsp_url, c.status
            ORDER BY c.camera_id
            """
        )

    def get_camera(self, camera_id: str) -> dict[str, Any] | None:
        ph = self._ph()
        return self._fetchone(
            f"SELECT camera_id, name, area, lat, lng, rtsp_url, status FROM cameras WHERE camera_id = {ph}",
            (camera_id,),
        )

    def add_camera(
        self,
        *,
        camera_id: str,
        name: str,
        area: str,
        lat: float,
        lng: float,
        rtsp_url: str = "",
        status: str = "ONLINE",
    ) -> dict[str, Any]:
        ph = self._ph()
        self._execute(
            f"""
            INSERT INTO cameras (camera_id, name, area, lat, lng, rtsp_url, status)
            VALUES ({ph}, {ph}, {ph}, {ph}, {ph}, {ph}, {ph})
            """,
            (camera_id, name, area, float(lat), float(lng), rtsp_url, status),
        )
        created = self.get_camera(camera_id)
        assert created is not None
        return created

    def update_camera(
        self,
        camera_id: str,
        *,
        name: str,
        area: str,
        lat: float,
        lng: float,
        rtsp_url: str,
        status: str,
    ) -> dict[str, Any] | None:
        if not self.get_camera(camera_id):
            return None
        ph = self._ph()
        self._execute(
            f"""
            UPDATE cameras
            SET name = {ph}, area = {ph}, lat = {ph}, lng = {ph}, rtsp_url = {ph}, status = {ph}
            WHERE camera_id = {ph}
            """,
            (name, area, float(lat), float(lng), rtsp_url, status, camera_id),
        )
        return self.get_camera(camera_id)

    def delete_camera(self, camera_id: str) -> tuple[bool, str]:
        if not self.get_camera(camera_id):
            return False, "not_found"
        ph = self._ph()
        row = self._fetchone(f"SELECT COUNT(*) AS cnt FROM incidents WHERE camera_id = {ph}", (camera_id,))
        if row and int(row["cnt"]) > 0:
            return False, f"Camera {camera_id} has {int(row['cnt'])} linked incident(s) and cannot be deleted."
        self._execute(f"DELETE FROM cameras WHERE camera_id = {ph}", (camera_id,))
        return True, "deleted"

    def update_camera_status(self, camera_id: str, status: str) -> dict[str, Any] | None:
        if not self.get_camera(camera_id):
            return None
        ph = self._ph()
        self._execute(
            f"UPDATE cameras SET status = {ph} WHERE camera_id = {ph}",
            (status, camera_id),
        )
        return self.get_camera(camera_id)

    def create_incident(
        self,
        *,
        camera_id: str,
        incident_type: str,
        ai_confidence: float,
        video_path: str,
        video_hash: str,
        description: str = "",
        timestamp: str | None = None,
        ledger_backend: str = "local",
    ) -> dict[str, Any]:
        ts = timestamp or utc_now_iso()
        now = utc_now_iso()
        ph = self._ph()
        with self._lock:
            if self.backend == "postgres":
                assert self._pg_conn is not None
                with self._pg_conn.cursor() as cur:
                    cur.execute(
                        f"""
                        INSERT INTO incidents
                            (camera_id, timestamp, incident_type, ai_confidence, status, description, video_path, video_hash, ledger_backend)
                        VALUES ({ph}, {ph}, {ph}, {ph}, 'PENDING', {ph}, {ph}, {ph}, {ph})
                        RETURNING incident_id
                        """,
                        (camera_id, ts, incident_type, ai_confidence, description, video_path, video_hash, ledger_backend),
                    )
                    incident_id = int(cur.fetchone()[0])
                    cur.execute(
                        f"""
                        INSERT INTO incident_history (incident_id, status, notes, updated_at, updated_by)
                        VALUES ({ph}, 'PENDING', {ph}, {ph}, 'AI_System')
                        """,
                        (incident_id, "Flagged by automated detection pipeline", now),
                    )
                self._pg_conn.commit()
            else:
                assert self._sqlite_conn is not None
                cur = self._sqlite_conn.execute(
                    f"""
                    INSERT INTO incidents
                        (camera_id, timestamp, incident_type, ai_confidence, status, description, video_path, video_hash, ledger_backend, created_at)
                    VALUES ({ph}, {ph}, {ph}, {ph}, 'PENDING', {ph}, {ph}, {ph}, {ph}, {ph})
                    """,
                    (
                        camera_id,
                        ts,
                        incident_type,
                        ai_confidence,
                        description,
                        video_path,
                        video_hash,
                        ledger_backend,
                        now,
                    ),
                )
                incident_id = int(cur.lastrowid)
                self._sqlite_conn.execute(
                    f"""
                    INSERT INTO incident_history (incident_id, status, notes, updated_at, updated_by)
                    VALUES ({ph}, 'PENDING', {ph}, {ph}, 'AI_System')
                    """,
                    (incident_id, "Flagged by automated detection pipeline", now),
                )
                self._sqlite_conn.commit()

        created = self.get_incident(incident_id)
        assert created is not None
        return created

    def attach_incident_tx(self, incident_id: int, tx_id: str, ledger_backend: str) -> None:
        ph = self._ph()
        self._execute(
            f"UPDATE incidents SET ledger_tx_id = {ph}, ledger_backend = {ph} WHERE incident_id = {ph}",
            (tx_id, ledger_backend, incident_id),
        )
        self._execute(
            f"""
            UPDATE incident_history
            SET ledger_tx_id = {ph}
            WHERE incident_id = {ph} AND status = 'PENDING' AND ledger_tx_id IS NULL
            """,
            (tx_id, incident_id),
        )

    def update_incident_status(
        self,
        *,
        incident_id: int,
        new_status: str,
        reviewer: str,
        notes: str = "",
        ledger_tx_id: str | None = None,
    ) -> dict[str, Any] | None:
        if not self.get_incident(incident_id):
            return None
        ph = self._ph()
        now = utc_now_iso()
        with self._lock:
            if self.backend == "postgres":
                assert self._pg_conn is not None
                with self._pg_conn.cursor() as cur:
                    cur.execute(
                        f"UPDATE incidents SET status = {ph}, ledger_tx_id = COALESCE({ph}, ledger_tx_id) WHERE incident_id = {ph}",
                        (new_status, ledger_tx_id, incident_id),
                    )
                    cur.execute(
                        f"""
                        INSERT INTO incident_history (incident_id, status, notes, updated_at, updated_by, ledger_tx_id)
                        VALUES ({ph}, {ph}, {ph}, {ph}, {ph}, {ph})
                        """,
                        (incident_id, new_status, notes, now, reviewer, ledger_tx_id),
                    )
                self._pg_conn.commit()
            else:
                assert self._sqlite_conn is not None
                self._sqlite_conn.execute(
                    f"UPDATE incidents SET status = {ph}, ledger_tx_id = COALESCE({ph}, ledger_tx_id) WHERE incident_id = {ph}",
                    (new_status, ledger_tx_id, incident_id),
                )
                self._sqlite_conn.execute(
                    f"""
                    INSERT INTO incident_history (incident_id, status, notes, updated_at, updated_by, ledger_tx_id)
                    VALUES ({ph}, {ph}, {ph}, {ph}, {ph}, {ph})
                    """,
                    (incident_id, new_status, notes, now, reviewer, ledger_tx_id),
                )
                self._sqlite_conn.commit()
        return self.get_incident(incident_id)

    def edit_incident(
        self,
        *,
        incident_id: int,
        camera_id: str | None = None,
        incident_type: str | None = None,
        description: str | None = None,
        editor: str = "Operator_1",
    ) -> dict[str, Any] | None:
        existing = self.get_incident(incident_id)
        if not existing:
            return None
        new_cam = camera_id or existing["camera_id"]
        new_type = incident_type or existing["incident_type"]
        new_desc = description if description is not None else existing["description"]
        ph = self._ph()
        now = utc_now_iso()
        with self._lock:
            if self.backend == "postgres":
                assert self._pg_conn is not None
                with self._pg_conn.cursor() as cur:
                    cur.execute(
                        f"UPDATE incidents SET camera_id = {ph}, incident_type = {ph}, description = {ph} WHERE incident_id = {ph}",
                        (new_cam, new_type, new_desc, incident_id),
                    )
                    cur.execute(
                        f"""
                        INSERT INTO incident_history (incident_id, status, notes, updated_at, updated_by)
                        VALUES ({ph}, {ph}, {ph}, {ph}, {ph})
                        """,
                        (incident_id, existing["status"], f"Edited metadata (camera={new_cam}, type={new_type})", now, editor),
                    )
                self._pg_conn.commit()
            else:
                assert self._sqlite_conn is not None
                self._sqlite_conn.execute(
                    f"UPDATE incidents SET camera_id = {ph}, incident_type = {ph}, description = {ph} WHERE incident_id = {ph}",
                    (new_cam, new_type, new_desc, incident_id),
                )
                self._sqlite_conn.execute(
                    f"""
                    INSERT INTO incident_history (incident_id, status, notes, updated_at, updated_by)
                    VALUES ({ph}, {ph}, {ph}, {ph}, {ph})
                    """,
                    (incident_id, existing["status"], f"Edited metadata (camera={new_cam}, type={new_type})", now, editor),
                )
                self._sqlite_conn.commit()
        return self.get_incident(incident_id)

    def delete_incident(self, incident_id: int) -> bool:
        if not self.get_incident(incident_id):
            return False
        ph = self._ph()
        self._execute(f"DELETE FROM incidents WHERE incident_id = {ph}", (incident_id,))
        return True

    def create_police_alert(
        self,
        *,
        incident_id: int,
        camera_id: str,
        message: str,
        severity: str = "HIGH",
    ) -> dict[str, Any]:
        ph = self._ph()
        now = utc_now_iso()
        with self._lock:
            if self.backend == "postgres":
                assert self._pg_conn is not None
                with self._pg_conn.cursor() as cur:
                    cur.execute(
                        f"""
                        INSERT INTO police_alerts (incident_id, camera_id, message, severity, status, created_at)
                        VALUES ({ph}, {ph}, {ph}, {ph}, 'DISPATCHED', {ph})
                        RETURNING alert_id
                        """,
                        (incident_id, camera_id, message, severity, now),
                    )
                    alert_id = int(cur.fetchone()[0])
                self._pg_conn.commit()
            else:
                assert self._sqlite_conn is not None
                cur = self._sqlite_conn.execute(
                    f"""
                    INSERT INTO police_alerts (incident_id, camera_id, message, severity, status, created_at)
                    VALUES ({ph}, {ph}, {ph}, {ph}, 'DISPATCHED', {ph})
                    """,
                    (incident_id, camera_id, message, severity, now),
                )
                alert_id = int(cur.lastrowid)
                self._sqlite_conn.commit()
        row = self._fetchone(f"SELECT * FROM police_alerts WHERE alert_id = {ph}", (alert_id,))
        assert row is not None
        return row

    def list_police_alerts(self, status: str | None = None, limit: int = 100) -> list[dict[str, Any]]:
        ph = self._ph()
        if status:
            return self._fetchall(
                f"SELECT * FROM police_alerts WHERE status = {ph} ORDER BY alert_id DESC LIMIT {ph}",
                (status.upper(), min(max(limit, 1), 500)),
            )
        return self._fetchall(
            f"SELECT * FROM police_alerts ORDER BY alert_id DESC LIMIT {ph}",
            (min(max(limit, 1), 500),),
        )

    def acknowledge_police_alert(self, alert_id: int, acknowledged_by: str) -> dict[str, Any] | None:
        ph = self._ph()
        existing = self._fetchone(f"SELECT * FROM police_alerts WHERE alert_id = {ph}", (alert_id,))
        if not existing:
            return None
        now = utc_now_iso()
        self._execute(
            f"""
            UPDATE police_alerts
            SET status = 'ACKNOWLEDGED', acknowledged_by = {ph}, acknowledged_at = {ph}
            WHERE alert_id = {ph}
            """,
            (acknowledged_by, now, alert_id),
        )
        return self._fetchone(f"SELECT * FROM police_alerts WHERE alert_id = {ph}", (alert_id,))

    def reset_incidents_and_alerts(self) -> None:
        with self._lock:
            if self.backend == "postgres":
                assert self._pg_conn is not None
                with self._pg_conn.cursor() as cur:
                    cur.execute("TRUNCATE TABLE police_alerts, incident_history, incidents RESTART IDENTITY CASCADE")
                self._pg_conn.commit()
            else:
                assert self._sqlite_conn is not None
                self._sqlite_conn.executescript(
                    """
                    DELETE FROM police_alerts;
                    DELETE FROM incident_history;
                    DELETE FROM incidents;
                    DELETE FROM sqlite_sequence WHERE name IN ('incidents', 'incident_history', 'police_alerts');
                    """
                )
                self._sqlite_conn.commit()

    def list_incidents(
        self,
        *,
        status: str | None = None,
        camera_id: str | None = None,
        incident_type: str | None = None,
        search: str | None = None,
        sort_by: str = "newest",
        limit: int = 200,
    ) -> list[dict[str, Any]]:
        ph = self._ph()
        clauses: list[str] = []
        params: list[Any] = []
        if status:
            clauses.append(f"i.status = {ph}")
            params.append(status.upper())
        if camera_id:
            clauses.append(f"i.camera_id = {ph}")
            params.append(camera_id)
        if incident_type:
            clauses.append(f"i.incident_type = {ph}")
            params.append(incident_type.lower())
        if search and search.strip():
            like_val = f"%{search.strip().lower()}%"
            clauses.append(
                f"(LOWER(i.description) LIKE {ph} OR LOWER(i.camera_id) LIKE {ph} "
                f"OR LOWER(c.area) LIKE {ph} OR LOWER(i.incident_type) LIKE {ph} "
                f"OR LOWER(i.video_hash) LIKE {ph})"
            )
            params.extend([like_val, like_val, like_val, like_val, like_val])

        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        params.append(min(max(limit, 1), 1000))
        rows = self._fetchall(
            f"""
            SELECT
                i.incident_id, i.camera_id, i.timestamp, i.incident_type,
                i.ai_confidence, i.status, i.description, i.video_path,
                i.video_hash, i.ledger_tx_id, i.ledger_backend, i.created_at,
                c.name AS camera_name, c.area AS camera_area, c.lat, c.lng
            FROM incidents i
            JOIN cameras c ON c.camera_id = i.camera_id
            {where_sql}
            ORDER BY i.timestamp DESC, i.incident_id DESC
            LIMIT {ph}
            """,
            tuple(params),
        )
        for r in rows:
            r["severity"] = compute_severity(r.get("incident_type", ""), r.get("ai_confidence", 0.0))

        mode = (sort_by or "newest").lower()
        if mode == "confidence":
            rows.sort(key=lambda r: float(r.get("ai_confidence", 0.0)), reverse=True)
        elif mode == "severity":
            rows.sort(
                key=lambda r: (SEVERITY_ORDER.get(r["severity"], 0), float(r.get("ai_confidence", 0.0))),
                reverse=True,
            )
        elif mode == "oldest":
            rows.sort(key=lambda r: (str(r.get("timestamp", "")), int(r.get("incident_id", 0))))
        return rows

    def get_incident(self, incident_id: int) -> dict[str, Any] | None:
        ph = self._ph()
        row = self._fetchone(
            f"""
            SELECT
                i.incident_id, i.camera_id, i.timestamp, i.incident_type,
                i.ai_confidence, i.status, i.description, i.video_path,
                i.video_hash, i.ledger_tx_id, i.ledger_backend, i.created_at,
                c.name AS camera_name, c.area AS camera_area, c.lat, c.lng
            FROM incidents i
            JOIN cameras c ON c.camera_id = i.camera_id
            WHERE i.incident_id = {ph}
            """,
            (incident_id,),
        )
        if not row:
            return None
        row["severity"] = compute_severity(row.get("incident_type", ""), row.get("ai_confidence", 0.0))
        row["history"] = self._fetchall(
            f"""
            SELECT history_id, incident_id, status, notes, updated_at, updated_by, ledger_tx_id
            FROM incident_history
            WHERE incident_id = {ph}
            ORDER BY history_id ASC
            """,
            (incident_id,),
        )
        return row

    def get_hotspots(self) -> list[dict[str, Any]]:
        """Aggregate ONLY human-verified / under-investigation incidents for the crime hotspot map."""
        return self._fetchall(
            """
            SELECT
                c.camera_id,
                c.name AS camera_name,
                c.area AS area_name,
                c.lat,
                c.lng,
                COUNT(i.incident_id) AS count,
                MAX(i.timestamp) AS last_incident_at
            FROM incidents i
            JOIN cameras c ON c.camera_id = i.camera_id
            WHERE i.status IN ('VERIFIED', 'UNDER_INVESTIGATION')
            GROUP BY c.camera_id, c.name, c.area, c.lat, c.lng
            ORDER BY count DESC
            """
        )

    def get_summary(self) -> dict[str, Any]:
        status_rows = self._fetchall(
            "SELECT status, COUNT(*) AS count FROM incidents GROUP BY status ORDER BY status"
        )
        type_rows = self._fetchall(
            """
            SELECT incident_type, COUNT(*) AS count
            FROM incidents
            WHERE status IN ('VERIFIED', 'UNDER_INVESTIGATION')
            GROUP BY incident_type
            ORDER BY count DESC
            """
        )
        camera_rows = self._fetchall(
            """
            SELECT c.camera_id, c.area, COUNT(i.incident_id) AS count
            FROM cameras c
            LEFT JOIN incidents i
                ON i.camera_id = c.camera_id AND i.status IN ('VERIFIED', 'UNDER_INVESTIGATION')
            GROUP BY c.camera_id, c.area
            ORDER BY count DESC, c.camera_id ASC
            """
        )
        verified_ts_rows = self._fetchall(
            """
            SELECT timestamp
            FROM incidents
            WHERE status IN ('VERIFIED', 'UNDER_INVESTIGATION')
            """
        )
        hourly_counts = [0] * 24
        for row in verified_ts_rows:
            raw_ts = row.get("timestamp")
            if not raw_ts:
                continue
            try:
                dt = datetime.fromisoformat(str(raw_ts).replace("Z", "+00:00"))
                hourly_counts[dt.hour] += 1
            except ValueError:
                continue

        by_status = {r["status"]: int(r["count"]) for r in status_rows}
        total = sum(by_status.values())
        return {
            "total_incidents": total,
            "by_status": {
                "PENDING": by_status.get("PENDING", 0),
                "UNDER_INVESTIGATION": by_status.get("UNDER_INVESTIGATION", 0),
                "VERIFIED": by_status.get("VERIFIED", 0),
                "FALSE_ALARM": by_status.get("FALSE_ALARM", 0),
            },
            "verified_by_type": [{"type": r["incident_type"], "count": int(r["count"])} for r in type_rows],
            "verified_by_area": [
                {"camera_id": r["camera_id"], "area": r["area"], "count": int(r["count"])} for r in camera_rows
            ],
            "hourly_trend": [{"hour": f"{h:02d}:00", "count": hourly_counts[h]} for h in range(24)],
        }

    def get_performance_metrics(self) -> dict[str, Any]:
        """Compute AI confidence distribution, per-camera precision proxy, and dispatch SLA metrics."""
        incidents = self.list_incidents(limit=1000)
        alerts = self.list_police_alerts(limit=500)

        conf_bands = {"high_80_plus": 0, "medium_65_79": 0, "low_under_65": 0}
        severity_counts = {"CRITICAL": 0, "HIGH": 0, "MEDIUM": 0, "LOW": 0}
        per_cam: dict[str, dict[str, Any]] = {}

        for inc in incidents:
            conf = float(inc.get("ai_confidence", 0.0))
            if conf >= 0.80:
                conf_bands["high_80_plus"] += 1
            elif conf >= 0.65:
                conf_bands["medium_65_79"] += 1
            else:
                conf_bands["low_under_65"] += 1

            sev = inc.get("severity", "LOW")
            severity_counts[sev] = severity_counts.get(sev, 0) + 1

            cid = inc["camera_id"]
            entry = per_cam.setdefault(
                cid,
                {
                    "camera_id": cid,
                    "area": inc.get("camera_area", ""),
                    "total": 0,
                    "verified": 0,
                    "false_alarm": 0,
                    "pending": 0,
                    "conf_sum": 0.0,
                },
            )
            entry["total"] += 1
            entry["conf_sum"] += conf
            st = inc.get("status", "PENDING")
            if st in ("VERIFIED", "UNDER_INVESTIGATION"):
                entry["verified"] += 1
            elif st == "FALSE_ALARM":
                entry["false_alarm"] += 1
            else:
                entry["pending"] += 1

        camera_reliability = []
        for entry in per_cam.values():
            reviewed = entry["verified"] + entry["false_alarm"]
            precision_pct = round((entry["verified"] / reviewed) * 100, 1) if reviewed > 0 else None
            avg_conf_pct = round((entry["conf_sum"] / entry["total"]) * 100, 1) if entry["total"] > 0 else 0.0
            camera_reliability.append(
                {
                    "camera_id": entry["camera_id"],
                    "area": entry["area"],
                    "total": entry["total"],
                    "verified": entry["verified"],
                    "false_alarm": entry["false_alarm"],
                    "pending": entry["pending"],
                    "avg_confidence_pct": avg_conf_pct,
                    "precision_pct": precision_pct,
                }
            )
        camera_reliability.sort(key=lambda r: (r["total"], r["verified"]), reverse=True)

        ack_durations: list[float] = []
        open_alerts = 0
        acked_alerts = 0
        for al in alerts:
            if al.get("status") == "ACKNOWLEDGED":
                acked_alerts += 1
                try:
                    c_dt = datetime.fromisoformat(str(al["created_at"]).replace("Z", "+00:00"))
                    a_dt = datetime.fromisoformat(str(al["acknowledged_at"]).replace("Z", "+00:00"))
                    ack_durations.append(max(0.0, (a_dt - c_dt).total_seconds()))
                except Exception:
                    pass
            else:
                open_alerts += 1

        avg_ack_sec = round(sum(ack_durations) / len(ack_durations), 1) if ack_durations else None

        # High-risk Area ranking & risk-weighted events (verified / under investigation)
        area_map: dict[str, dict[str, Any]] = {}
        verified_events: list[dict[str, Any]] = []
        for inc in incidents:
            if inc.get("status") not in ("VERIFIED", "UNDER_INVESTIGATION"):
                continue
            sev_name = inc.get("severity", "LOW")
            weight = SEVERITY_ORDER.get(sev_name, 1)
            area = inc.get("camera_area", "Unknown")
            a = area_map.setdefault(
                area,
                {
                    "area": area,
                    "incident_count": 0,
                    "raw_score": 0,
                    "critical_count": 0,
                    "high_count": 0,
                    "types": {},
                },
            )
            a["incident_count"] += 1
            a["raw_score"] += weight
            if sev_name == "CRITICAL":
                a["critical_count"] += 1
            elif sev_name == "HIGH":
                a["high_count"] += 1
            itype = inc.get("incident_type", "unknown")
            a["types"][itype] = a["types"].get(itype, 0) + 1
            verified_events.append(
                {
                    "area": area,
                    "timestamp": inc.get("timestamp"),
                    "severity": sev_name,
                    "weight": weight,
                }
            )

        max_raw = max((a["raw_score"] for a in area_map.values()), default=1) or 1
        area_risk_ranking = []
        for a in area_map.values():
            norm_score = round((a["raw_score"] / max_raw) * 100)
            if norm_score >= 75:
                level = "CRITICAL"
            elif norm_score >= 50:
                level = "HIGH"
            elif norm_score >= 25:
                level = "MODERATE"
            else:
                level = "LOW"
            top_type = max(a["types"].items(), key=lambda kv: kv[1])[0] if a["types"] else "—"
            area_risk_ranking.append(
                {
                    "area": a["area"],
                    "incident_count": a["incident_count"],
                    "raw_score": a["raw_score"],
                    "risk_score": norm_score,
                    "risk_level": level,
                    "critical_count": a["critical_count"],
                    "high_count": a["high_count"],
                    "top_type": top_type,
                }
            )
        area_risk_ranking.sort(key=lambda x: (x["risk_score"], x["incident_count"]), reverse=True)

        return {
            "confidence_bands": conf_bands,
            "severity_counts": severity_counts,
            "camera_reliability": camera_reliability,
            "area_risk_ranking": area_risk_ranking,
            "verified_events": verified_events,
            "dispatch_metrics": {
                "total_alerts": len(alerts),
                "open_alerts": open_alerts,
                "acknowledged_alerts": acked_alerts,
                "avg_ack_seconds": avg_ack_sec,
            },
        }
