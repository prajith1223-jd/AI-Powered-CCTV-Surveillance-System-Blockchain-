"""FastAPI backend for AI-powered CCTV incident detection, human verification,
tamper-evident blockchain logging (Hyperledger Fabric / local hash chain), and hotspot analytics.
"""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from backend.blockchain.fabric_client import LedgerClient
from backend.config import Settings, get_settings
from backend.database.db import IncidentRepository
from backend.utils.hashing import sha256_file

logger = logging.getLogger("cctv.api")
logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(name)s: %(message)s")

IncidentStatus = Literal["PENDING", "UNDER_INVESTIGATION", "VERIFIED", "FALSE_ALARM"]


# --------------------------------------------------------------------------- #
# Pydantic Models
# --------------------------------------------------------------------------- #

class IncidentCreate(BaseModel):
    camera_id: str = Field(..., examples=["CAM-01"])
    incident_type: str = Field(..., min_length=2, max_length=50, examples=["fight"])
    confidence: float = Field(..., ge=0.0, le=1.0, examples=[0.87])
    video_path: str = Field(..., min_length=1, examples=["data/incident_clips/sample.mp4"])
    video_hash: str | None = Field(
        default=None,
        description="Optional SHA-256 hex digest. Computed from video_path automatically if omitted.",
    )
    description: str = Field(default="", max_length=500)
    timestamp: str | None = Field(default=None, description="Optional ISO-8601 timestamp")


class StatusUpdate(BaseModel):
    new_status: IncidentStatus
    reviewer: str = Field(..., min_length=2, max_length=80, examples=["Officer_Rao"])
    notes: str = Field(default="", max_length=500)


# --------------------------------------------------------------------------- #
# Simulated Police Alert Helper
# --------------------------------------------------------------------------- #

def emit_simulated_police_alert(incident: dict) -> dict:
    """Emit a clearly labeled simulated police dispatch alert (no external calls)."""
    msg = (
        f"[SIMULATED POLICE ALERT] Incident #{incident['incident_id']} | "
        f"Type={incident['incident_type']} | Camera={incident['camera_id']} ({incident['camera_area']}) | "
        f"Confidence={incident['ai_confidence']:.2f} | Status=PENDING HUMAN VERIFICATION"
    )
    logger.warning(msg)
    return {
        "simulated": True,
        "channel": "console_log",
        "message": msg,
        "dispatched_at": datetime.now(timezone.utc).isoformat(),
    }


# --------------------------------------------------------------------------- #
# App Factory
# --------------------------------------------------------------------------- #

def create_app(custom_settings: Settings | None = None) -> FastAPI:
    settings = custom_settings or get_settings()
    settings.raw_videos_dir.mkdir(parents=True, exist_ok=True)
    settings.incident_clips_dir.mkdir(parents=True, exist_ok=True)

    repo = IncidentRepository(settings)
    ledger = LedgerClient(settings)

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        logger.info(
            "CCTV API ready | db=%s | ledger=%s | clips_dir=%s",
            repo.backend,
            ledger.backend,
            settings.incident_clips_dir,
        )
        try:
            yield
        finally:
            repo.close()

    app = FastAPI(
        title="AI CCTV Incident Detection & Blockchain Evidence API",
        version="1.0.0",
        description=(
            "Human-in-the-loop CCTV alert triage API backed by PostgreSQL (or SQLite local fallback), "
            "Hyperledger Fabric 2.5 chaincode (or local hash-chained audit ledger), and Leaflet hotspot analytics."
        ),
        lifespan=lifespan,
    )

    app.state.settings = settings
    app.state.repo = repo
    app.state.ledger = ledger

    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(settings.cors_origins),
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    # ---- Helpers ---- #

    def _resolve_evidence_path(raw_path: str) -> Path:
        p = Path(raw_path)
        resolved = p.resolve() if p.is_absolute() else (settings.project_root / p).resolve()
        clips_root = settings.incident_clips_dir.resolve()
        raw_root = settings.raw_videos_dir.resolve()
        if not (resolved.is_relative_to(clips_root) or resolved.is_relative_to(raw_root)):
            raise HTTPException(
                status_code=400,
                detail="video_path must reside inside data/incident_clips/ or data/raw_videos/",
            )
        return resolved

    # ---- Routes ---- #

    @app.get("/health")
    def health() -> dict:
        ledger_info = ledger.list_entries()
        return {
            "status": "ok",
            "db_backend": repo.backend,
            "ledger_backend": ledger.backend,
            "ledger_simulated": ledger.backend == "local",
            "ledger_chain_valid": ledger_info.get("chain_valid", True),
            "ledger_blocks": ledger_info.get("block_count", 0),
            "disclaimer": "AI only flags candidate incidents. Human verification is required before crime reporting.",
        }

    @app.get("/cameras")
    def list_cameras() -> list[dict]:
        return repo.list_cameras()

    @app.post("/incidents", status_code=201)
    def create_incident(payload: IncidentCreate) -> dict:
        camera = repo.get_camera(payload.camera_id)
        if not camera:
            raise HTTPException(status_code=404, detail=f"Unknown camera_id: {payload.camera_id}")

        evidence_path = _resolve_evidence_path(payload.video_path)
        if evidence_path.is_file():
            computed_hash = sha256_file(evidence_path)
            if payload.video_hash and payload.video_hash.lower() != computed_hash.lower():
                raise HTTPException(
                    status_code=400,
                    detail="Provided video_hash does not match SHA-256 of the file on disk.",
                )
            video_hash = computed_hash
        elif payload.video_hash and len(payload.video_hash.strip()) == 64:
            # Allows metadata ingestion in tests/distributed edge nodes where clip is stored separately.
            video_hash = payload.video_hash.strip().lower()
        else:
            raise HTTPException(
                status_code=400,
                detail=(
                    f"Evidence file not found at {payload.video_path}. "
                    "Provide an existing clip inside data/incident_clips/ or a valid 64-char SHA-256 video_hash."
                ),
            )

        stored_rel_path = str(evidence_path.relative_to(settings.project_root)).replace("\\", "/")
        incident = repo.create_incident(
            camera_id=payload.camera_id,
            incident_type=payload.incident_type.strip().lower(),
            ai_confidence=payload.confidence,
            video_path=stored_rel_path,
            video_hash=video_hash,
            description=payload.description,
            timestamp=payload.timestamp,
            ledger_backend=ledger.backend,
        )

        # Record tamper-evident evidence metadata on blockchain ledger (best-effort; never crash API)
        ledger_res = ledger.record_incident(
            incident_id=incident["incident_id"],
            camera_id=incident["camera_id"],
            timestamp=incident["timestamp"],
            incident_type=incident["incident_type"],
            ai_score=incident["ai_confidence"],
            video_hash=incident["video_hash"],
        )
        if ledger_res.get("ok") and ledger_res.get("tx_id"):
            repo.attach_incident_tx(incident["incident_id"], ledger_res["tx_id"], ledger.backend)
            incident = repo.get_incident(incident["incident_id"]) or incident
        else:
            logger.error("Ledger record failed for incident #%s: %s", incident["incident_id"], ledger_res)

        alert = emit_simulated_police_alert(incident)
        return {
            **incident,
            "ledger_result": {
                "ok": bool(ledger_res.get("ok")),
                "tx_id": ledger_res.get("tx_id"),
                "backend": ledger.backend,
                "simulated": ledger.backend == "local",
                "error": ledger_res.get("error"),
            },
            "police_alert": alert,
        }

    @app.get("/incidents")
    def list_incidents(
        status: IncidentStatus | None = Query(default=None),
        camera_id: str | None = Query(default=None),
        incident_type: str | None = Query(default=None),
        limit: int = Query(default=200, ge=1, le=1000),
    ) -> list[dict]:
        return repo.list_incidents(status=status, camera_id=camera_id, incident_type=incident_type, limit=limit)

    @app.get("/incidents/{incident_id}")
    def get_incident(incident_id: int) -> dict:
        incident = repo.get_incident(incident_id)
        if not incident:
            raise HTTPException(status_code=404, detail=f"Incident {incident_id} not found")
        ledger_record = ledger.query_incident(incident_id)
        return {**incident, "ledger_record": ledger_record}

    @app.put("/incidents/{incident_id}/status")
    def update_incident_status(incident_id: int, payload: StatusUpdate) -> dict:
        existing = repo.get_incident(incident_id)
        if not existing:
            raise HTTPException(status_code=404, detail=f"Incident {incident_id} not found")

        ledger_res = ledger.update_status(
            incident_id=incident_id,
            new_status=payload.new_status,
            authority=payload.reviewer,
        )
        tx_id = ledger_res.get("tx_id") if ledger_res.get("ok") else None
        if not ledger_res.get("ok"):
            logger.error("Ledger status update failed for incident #%s: %s", incident_id, ledger_res)

        updated = repo.update_incident_status(
            incident_id=incident_id,
            new_status=payload.new_status,
            reviewer=payload.reviewer,
            notes=payload.notes,
            ledger_tx_id=tx_id,
        )
        logger.info(
            "Incident #%s status updated %s -> %s by %s (tx=%s)",
            incident_id,
            existing["status"],
            payload.new_status,
            payload.reviewer,
            tx_id,
        )
        return {
            **updated,
            "ledger_result": {
                "ok": bool(ledger_res.get("ok")),
                "tx_id": tx_id,
                "backend": ledger.backend,
                "simulated": ledger.backend == "local",
                "error": ledger_res.get("error"),
            },
        }

    @app.get("/incidents/{incident_id}/verify")
    def verify_incident_integrity(incident_id: int) -> dict:
        """Compare SHA-256 of the clip on disk against DB record and blockchain ledger record."""
        incident = repo.get_incident(incident_id)
        if not incident:
            raise HTTPException(status_code=404, detail=f"Incident {incident_id} not found")

        evidence_path = _resolve_evidence_path(incident["video_path"])
        file_exists = evidence_path.is_file()
        disk_hash = sha256_file(evidence_path) if file_exists else None

        db_hash = incident["video_hash"]
        ledger_record = ledger.query_incident(incident_id)
        ledger_hash = ledger_record.get("videoHash") if isinstance(ledger_record, dict) else None

        disk_matches_db = (disk_hash == db_hash) if disk_hash is not None else None
        db_matches_ledger = (db_hash == ledger_hash) if ledger_hash is not None else False
        disk_matches_ledger = (disk_hash == ledger_hash) if (disk_hash is not None and ledger_hash is not None) else None

        verified = bool(db_matches_ledger and (disk_matches_ledger is True))
        return {
            "incident_id": incident_id,
            "verified": verified,
            "tampered": bool(
                (disk_hash is not None and disk_hash != db_hash)
                or (ledger_hash is not None and db_hash != ledger_hash)
                or (disk_hash is not None and ledger_hash is not None and disk_hash != ledger_hash)
            ),
            "file_exists": file_exists,
            "disk_hash": disk_hash,
            "db_hash": db_hash,
            "ledger_hash": ledger_hash,
            "disk_matches_db": disk_matches_db,
            "db_matches_ledger": db_matches_ledger,
            "disk_matches_ledger": disk_matches_ledger,
            "ledger_backend": ledger.backend,
            "ledger_simulated": ledger.backend == "local",
            "ledger_status": ledger_record.get("status") if isinstance(ledger_record, dict) else None,
            "ledger_authority": ledger_record.get("authority") if isinstance(ledger_record, dict) else None,
            "checked_at": datetime.now(timezone.utc).isoformat(),
        }

    @app.get("/incidents/{incident_id}/video")
    def get_incident_video(incident_id: int) -> FileResponse:
        incident = repo.get_incident(incident_id)
        if not incident:
            raise HTTPException(status_code=404, detail=f"Incident {incident_id} not found")
        evidence_path = _resolve_evidence_path(incident["video_path"])
        if not evidence_path.is_file():
            raise HTTPException(status_code=404, detail="Evidence file missing from disk")
        media_type = "video/mp4" if evidence_path.suffix.lower() == ".mp4" else "application/octet-stream"
        return FileResponse(path=str(evidence_path), media_type=media_type, filename=evidence_path.name)

    @app.get("/analytics/hotspots")
    def get_hotspots() -> list[dict]:
        """Return aggregated verified incident density points for the Leaflet heatmap."""
        return repo.get_hotspots()

    @app.get("/analytics/summary")
    def get_summary() -> dict:
        return repo.get_summary()

    @app.get("/ledger")
    def get_ledger() -> dict:
        return ledger.list_entries()

    @app.post("/demo/seed")
    def seed_demo_data() -> dict:
        """Populate realistic DEMO incidents with evidence stub files so the dashboard & heatmap work instantly."""
        existing = repo.list_incidents(limit=1)
        if existing:
            return {"seeded": 0, "message": "Database already contains incidents. Skipping demo seed."}

        now = datetime.now(timezone.utc)
        demo_specs = [
            ("CAM-01", "fight", 0.91, "VERIFIED", "Officer_Rao", "Two individuals engaged in altercation near gate.", 35),
            ("CAM-01", "snatching", 0.84, "VERIFIED", "Officer_Rao", "Rapid bag snatch motion detected near entry.", 120),
            ("CAM-01", "fight", 0.78, "VERIFIED", "Officer_Menon", "Recurring scuffle near north turnstile.", 360),
            ("CAM-02", "snatching", 0.88, "VERIFIED", "Officer_Rao", "Suspect grabbed item at crosswalk and fled.", 95),
            ("CAM-02", "crowd_disturbance", 0.72, "UNDER_INVESTIGATION", "Officer_Menon", "Unusual crowd clustering after hours.", 240),
            ("CAM-03", "fall", 0.82, "VERIFIED", "Officer_Rao", "Person collapsed near metro escalator.", 60),
            ("CAM-05", "fight", 0.86, "VERIFIED", "Officer_Menon", "Physical confrontation at bus bay 4.", 180),
            ("CAM-05", "fight", 0.79, "PENDING", None, "Overlapping person boxes detected; awaiting review.", 8),
            ("CAM-04", "fall", 0.67, "PENDING", None, "Possible slip near west entry ramp.", 3),
            ("CAM-06", "crowd_disturbance", 0.58, "FALSE_ALARM", "Officer_Rao", "Confirmed festival foot traffic, no incident.", 210),
        ]

        created_ids: list[int] = []
        for idx, (cam, itype, conf, target_status, reviewer, desc, mins_ago) in enumerate(demo_specs, start=1):
            clip_file = settings.incident_clips_dir / f"demo_{cam.lower()}_{itype}_{idx}.txt"
            clip_file.write_text(
                f"DEMO EVIDENCE PLACEHOLDER\n"
                f"Camera: {cam}\nType: {itype}\nConfidence: {conf}\n"
                f"Description: {desc}\n"
                f"Note: Replace with real MP4 clip produced by backend/detectors/detect.py\n",
                encoding="utf-8",
            )
            file_hash = sha256_file(clip_file)
            rel_path = str(clip_file.relative_to(settings.project_root)).replace("\\", "/")
            ts = (now - timedelta(minutes=mins_ago)).isoformat()

            inc = repo.create_incident(
                camera_id=cam,
                incident_type=itype,
                ai_confidence=conf,
                video_path=rel_path,
                video_hash=file_hash,
                description=f"[DEMO] {desc}",
                timestamp=ts,
                ledger_backend=ledger.backend,
            )
            rec = ledger.record_incident(
                incident_id=inc["incident_id"],
                camera_id=cam,
                timestamp=ts,
                incident_type=itype,
                ai_score=conf,
                video_hash=file_hash,
            )
            if rec.get("ok") and rec.get("tx_id"):
                repo.attach_incident_tx(inc["incident_id"], rec["tx_id"], ledger.backend)

            if target_status != "PENDING" and reviewer:
                upd = ledger.update_status(
                    incident_id=inc["incident_id"],
                    new_status=target_status,
                    authority=reviewer,
                )
                repo.update_incident_status(
                    incident_id=inc["incident_id"],
                    new_status=target_status,
                    reviewer=reviewer,
                    notes=f"[DEMO] Initial triage set to {target_status}",
                    ledger_tx_id=upd.get("tx_id") if upd.get("ok") else None,
                )
            created_ids.append(inc["incident_id"])

        return {"seeded": len(created_ids), "incident_ids": created_ids, "simulated_demo": True}

    return app


app = create_app()
