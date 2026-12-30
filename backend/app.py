"""FastAPI backend for AI-powered CCTV incident detection, human verification,
tamper-evident blockchain logging (Hyperledger Fabric / local hash chain), and hotspot analytics.
"""

from __future__ import annotations

import csv
import io
import json
import logging
import re
import shutil
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, Response, StreamingResponse
from pydantic import BaseModel, Field

from backend.blockchain.fabric_client import LedgerClient
from backend.config import Settings, get_settings
from backend.database.db import IncidentRepository
from backend.utils.events import AlertBroker
from backend.utils.hashing import sha256_file

logger = logging.getLogger("cctv.api")
logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(name)s: %(message)s")

IncidentStatus = Literal["PENDING", "UNDER_INVESTIGATION", "VERIFIED", "FALSE_ALARM"]
CameraStatus = Literal["ONLINE", "OFFLINE", "MAINTENANCE"]


def _csv_safe(value: object) -> str:
    """Neutralize spreadsheet formula injection in exported CSV cells."""
    text = "" if value is None else str(value)
    if text and text[0] in ("=", "+", "-", "@", "\t", "\r"):
        return f"'{text}"
    return text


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


class SimulateIncidentRequest(BaseModel):
    camera_id: str = Field(..., examples=["CAM-01"])
    incident_type: str = Field(..., min_length=2, max_length=50, examples=["fight"])
    confidence: float = Field(default=0.86, ge=0.0, le=1.0)
    description: str = Field(default="Live simulated camera detection", max_length=500)


class CameraCreate(BaseModel):
    camera_id: str = Field(..., min_length=2, max_length=50, examples=["CAM-19"])
    name: str = Field(..., min_length=2, max_length=120, examples=["Royapettah Clock Tower"])
    area: str = Field(..., min_length=2, max_length=100, examples=["Royapettah"])
    lat: float = Field(..., ge=-90.0, le=90.0, examples=[13.0537])
    lng: float = Field(..., ge=-180.0, le=180.0, examples=[80.2641])
    rtsp_url: str = Field(default="", max_length=300)
    status: CameraStatus = "ONLINE"


class IncidentEdit(BaseModel):
    camera_id: str | None = Field(default=None, max_length=50)
    incident_type: str | None = Field(default=None, min_length=2, max_length=50)
    description: str | None = Field(default=None, max_length=500)
    editor: str = Field(default="Operator_1", min_length=2, max_length=80)


class BulkStatusUpdate(BaseModel):
    incident_ids: list[int] = Field(..., min_length=1, max_length=200)
    new_status: IncidentStatus
    reviewer: str = Field(..., min_length=2, max_length=80)
    notes: str = Field(default="", max_length=500)


class AlertAcknowledge(BaseModel):
    reviewer: str = Field(..., min_length=2, max_length=80)


class ResetDemoRequest(BaseModel):
    reseed: bool = True


class CameraUpdate(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    area: str = Field(..., min_length=2, max_length=100)
    lat: float = Field(..., ge=-90.0, le=90.0)
    lng: float = Field(..., ge=-180.0, le=180.0)
    rtsp_url: str = Field(default="", max_length=300)
    status: CameraStatus = "ONLINE"


class CameraStatusUpdate(BaseModel):
    status: CameraStatus


ALLOWED_UPLOAD_EXTS = {".mp4", ".webm", ".mov", ".avi", ".txt"}
MAX_UPLOAD_BYTES = 50 * 1024 * 1024  # 50 MiB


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
    broker = AlertBroker()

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
    app.state.broker = broker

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

    def _compute_integrity(incident: dict) -> dict:
        evidence_path = _resolve_evidence_path(incident["video_path"])
        file_exists = evidence_path.is_file()
        disk_hash = sha256_file(evidence_path) if file_exists else None

        db_hash = incident["video_hash"]
        ledger_record = ledger.query_incident(incident["incident_id"])
        ledger_hash = ledger_record.get("videoHash") if isinstance(ledger_record, dict) else None

        disk_matches_db = (disk_hash == db_hash) if disk_hash is not None else None
        db_matches_ledger = (db_hash == ledger_hash) if ledger_hash is not None else False
        disk_matches_ledger = (disk_hash == ledger_hash) if (disk_hash is not None and ledger_hash is not None) else None

        verified = bool(db_matches_ledger and (disk_matches_ledger is True))
        tampered = bool(
            (disk_hash is not None and disk_hash != db_hash)
            or (ledger_hash is not None and db_hash != ledger_hash)
            or (disk_hash is not None and ledger_hash is not None and disk_hash != ledger_hash)
        )
        return {
            "incident_id": incident["incident_id"],
            "camera_id": incident["camera_id"],
            "incident_type": incident["incident_type"],
            "status": incident["status"],
            "video_path": incident["video_path"],
            "verified": verified,
            "tampered": tampered,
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

    # ---- Routes ---- #

    @app.get("/events/stream")
    async def stream_events() -> StreamingResponse:
        """Real-time Server-Sent Events stream for live incident alerts & updates."""
        return StreamingResponse(
            broker.subscribe(),
            media_type="text/event-stream",
            headers={
                "Cache-Control": "no-cache",
                "Connection": "keep-alive",
                "X-Accel-Buffering": "no",
            },
        )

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

    @app.post("/cameras", status_code=201)
    def create_camera(payload: CameraCreate) -> dict:
        cam_id = payload.camera_id.strip().upper()
        if repo.get_camera(cam_id):
            raise HTTPException(status_code=409, detail=f"Camera {cam_id} already exists")
        created = repo.add_camera(
            camera_id=cam_id,
            name=payload.name.strip(),
            area=payload.area.strip(),
            lat=payload.lat,
            lng=payload.lng,
            rtsp_url=payload.rtsp_url.strip(),
            status=payload.status,
        )
        broker.publish("camera_updated", {"camera_id": cam_id, "action": "created"})
        return created

    @app.patch("/cameras/{camera_id}/status")
    def update_camera_status(camera_id: str, payload: CameraStatusUpdate) -> dict:
        updated = repo.update_camera_status(camera_id.strip(), payload.status)
        if not updated:
            raise HTTPException(status_code=404, detail=f"Unknown camera_id: {camera_id}")
        broker.publish("camera_updated", {"camera_id": camera_id, "status": payload.status})
        return updated

    @app.put("/cameras/{camera_id}")
    def update_camera(camera_id: str, payload: CameraUpdate) -> dict:
        updated = repo.update_camera(
            camera_id.strip(),
            name=payload.name.strip(),
            area=payload.area.strip(),
            lat=payload.lat,
            lng=payload.lng,
            rtsp_url=payload.rtsp_url.strip(),
            status=payload.status,
        )
        if not updated:
            raise HTTPException(status_code=404, detail=f"Unknown camera_id: {camera_id}")
        broker.publish("camera_updated", {"camera_id": camera_id, "action": "edited"})
        return updated

    @app.delete("/cameras/{camera_id}")
    def delete_camera(camera_id: str) -> dict:
        ok, reason = repo.delete_camera(camera_id.strip())
        if not ok:
            if reason == "not_found":
                raise HTTPException(status_code=404, detail=f"Unknown camera_id: {camera_id}")
            raise HTTPException(status_code=409, detail=reason)
        broker.publish("camera_updated", {"camera_id": camera_id, "action": "deleted"})
        return {"deleted": True, "camera_id": camera_id}

    @app.get("/alerts")
    def list_alerts(
        status: Literal["DISPATCHED", "ACKNOWLEDGED"] | None = Query(default=None),
        limit: int = Query(default=100, ge=1, le=500),
    ) -> list[dict]:
        return repo.list_police_alerts(status=status, limit=limit)

    @app.post("/alerts/{alert_id}/acknowledge")
    def acknowledge_alert(alert_id: int, payload: AlertAcknowledge) -> dict:
        updated = repo.acknowledge_police_alert(alert_id, payload.reviewer.strip())
        if not updated:
            raise HTTPException(status_code=404, detail=f"Alert {alert_id} not found")
        broker.publish("alert_acknowledged", {"alert_id": alert_id, "reviewer": payload.reviewer})
        return updated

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
        persisted_alert = repo.create_police_alert(
            incident_id=incident["incident_id"],
            camera_id=incident["camera_id"],
            message=alert["message"],
            severity="HIGH" if incident["ai_confidence"] >= 0.8 else "MEDIUM",
        )
        alert["alert_id"] = persisted_alert["alert_id"]
        broker.publish(
            "incident_created",
            {
                "incident_id": incident["incident_id"],
                "alert_id": persisted_alert["alert_id"],
                "camera_id": incident["camera_id"],
                "camera_area": incident["camera_area"],
                "incident_type": incident["incident_type"],
                "ai_confidence": incident["ai_confidence"],
                "alert_message": alert["message"],
            },
        )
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

    @app.post("/incidents/simulate", status_code=201)
    def simulate_incident(payload: SimulateIncidentRequest) -> dict:
        """Create a simulated CCTV alert with a real SHA-256 hashed evidence stub (for live demos)."""
        camera = repo.get_camera(payload.camera_id)
        if not camera:
            raise HTTPException(status_code=404, detail=f"Unknown camera_id: {payload.camera_id}")
        clip_name = f"sim_{payload.camera_id.lower()}_{uuid.uuid4().hex[:8]}.txt"
        clip_path = settings.incident_clips_dir / clip_name
        now_iso = datetime.now(timezone.utc).isoformat()
        clip_path.write_text(
            f"SIMULATED CCTV EVIDENCE STUB\n"
            f"Timestamp: {now_iso}\n"
            f"Camera: {payload.camera_id} ({camera['area']})\n"
            f"Type: {payload.incident_type}\n"
            f"Confidence: {payload.confidence:.4f}\n"
            f"Description: {payload.description}\n",
            encoding="utf-8",
        )
        rel_path = str(clip_path.relative_to(settings.project_root)).replace("\\", "/")
        return create_incident(
            IncidentCreate(
                camera_id=payload.camera_id,
                incident_type=payload.incident_type,
                confidence=payload.confidence,
                video_path=rel_path,
                description=f"[SIMULATED] {payload.description}",
                timestamp=now_iso,
            )
        )

    @app.post("/incidents/upload", status_code=201)
    async def upload_incident_clip(
        request: Request,
        camera_id: str = Query(...),
        incident_type: str = Query(..., min_length=2, max_length=50),
        confidence: float = Query(default=0.85, ge=0.0, le=1.0),
        filename: str = Query(default="evidence.mp4"),
        description: str = Query(default="Uploaded evidence clip for human verification", max_length=500),
    ) -> dict:
        """Accept raw binary video/evidence clip upload without requiring python-multipart."""
        camera = repo.get_camera(camera_id)
        if not camera:
            raise HTTPException(status_code=404, detail=f"Unknown camera_id: {camera_id}")
        safe_name = re.sub(r"[^a-zA-Z0-9._-]", "_", Path(filename).name)
        ext = Path(safe_name).suffix.lower()
        if ext not in ALLOWED_UPLOAD_EXTS:
            raise HTTPException(
                status_code=400,
                detail=f"Unsupported file type {ext!r}. Allowed: {', '.join(sorted(ALLOWED_UPLOAD_EXTS))}",
            )
        raw_bytes = await request.body()
        if not raw_bytes:
            raise HTTPException(status_code=400, detail="Uploaded file is empty")
        if len(raw_bytes) > MAX_UPLOAD_BYTES:
            raise HTTPException(status_code=413, detail="Uploaded file exceeds 50 MB limit")

        out_name = f"upload_{camera_id.lower()}_{uuid.uuid4().hex[:8]}{ext}"
        out_path = settings.incident_clips_dir / out_name
        out_path.write_bytes(raw_bytes)
        rel_path = str(out_path.relative_to(settings.project_root)).replace("\\", "/")
        return create_incident(
            IncidentCreate(
                camera_id=camera_id,
                incident_type=incident_type,
                confidence=confidence,
                video_path=rel_path,
                description=description,
            )
        )

    @app.post("/incidents/bulk-status")
    def bulk_update_status(payload: BulkStatusUpdate) -> dict:
        """Batch-verify, investigate, or dismiss multiple incidents with full DB + ledger logging."""
        updated_ids: list[int] = []
        skipped_ids: list[int] = []
        for iid in payload.incident_ids:
            existing = repo.get_incident(iid)
            if not existing:
                skipped_ids.append(iid)
                continue
            ledger_res = ledger.update_status(
                incident_id=iid,
                new_status=payload.new_status,
                authority=payload.reviewer,
            )
            tx_id = ledger_res.get("tx_id") if ledger_res.get("ok") else None
            repo.update_incident_status(
                incident_id=iid,
                new_status=payload.new_status,
                reviewer=payload.reviewer,
                notes=payload.notes or f"Bulk action set to {payload.new_status}",
                ledger_tx_id=tx_id,
            )
            updated_ids.append(iid)
        broker.publish(
            "incident_updated",
            {"bulk": True, "count": len(updated_ids), "new_status": payload.new_status, "reviewer": payload.reviewer},
        )
        return {"updated_count": len(updated_ids), "updated_ids": updated_ids, "skipped_ids": skipped_ids}

    @app.get("/incidents/export")
    def export_incidents_csv(
        status: IncidentStatus | None = Query(default=None),
        camera_id: str | None = Query(default=None),
        incident_type: str | None = Query(default=None),
        search: str | None = Query(default=None),
    ) -> Response:
        """Download filtered incidents as a CSV spreadsheet for reporting/analytics."""
        rows = repo.list_incidents(
            status=status,
            camera_id=camera_id,
            incident_type=incident_type,
            search=search,
            limit=1000,
        )
        buf = io.StringIO()
        writer = csv.writer(buf)
        writer.writerow(
            [
                "incident_id",
                "camera_id",
                "camera_area",
                "incident_type",
                "ai_confidence",
                "status",
                "timestamp",
                "description",
                "video_path",
                "video_hash",
                "ledger_backend",
                "ledger_tx_id",
            ]
        )
        for r in rows:
            writer.writerow(
                [
                    _csv_safe(r.get("incident_id")),
                    _csv_safe(r.get("camera_id")),
                    _csv_safe(r.get("camera_area")),
                    _csv_safe(r.get("incident_type")),
                    _csv_safe(r.get("ai_confidence")),
                    _csv_safe(r.get("status")),
                    _csv_safe(r.get("timestamp")),
                    _csv_safe(r.get("description")),
                    _csv_safe(r.get("video_path")),
                    _csv_safe(r.get("video_hash")),
                    _csv_safe(r.get("ledger_backend")),
                    _csv_safe(r.get("ledger_tx_id")),
                ]
            )
        return Response(
            content=buf.getvalue(),
            media_type="text/csv; charset=utf-8",
            headers={"Content-Disposition": 'attachment; filename="sentinelchain_incidents.csv"'},
        )

    @app.get("/incidents")
    def list_incidents(
        status: IncidentStatus | None = Query(default=None),
        camera_id: str | None = Query(default=None),
        incident_type: str | None = Query(default=None),
        search: str | None = Query(default=None),
        sort_by: Literal["newest", "oldest", "confidence", "severity"] = Query(default="newest"),
        limit: int = Query(default=200, ge=1, le=1000),
    ) -> list[dict]:
        return repo.list_incidents(
            status=status,
            camera_id=camera_id,
            incident_type=incident_type,
            search=search,
            sort_by=sort_by,
            limit=limit,
        )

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
        broker.publish(
            "incident_updated",
            {
                "incident_id": incident_id,
                "old_status": existing["status"],
                "new_status": payload.new_status,
                "reviewer": payload.reviewer,
            },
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

    @app.patch("/incidents/{incident_id}")
    def edit_incident(incident_id: int, payload: IncidentEdit) -> dict:
        if payload.camera_id and not repo.get_camera(payload.camera_id):
            raise HTTPException(status_code=404, detail=f"Unknown camera_id: {payload.camera_id}")
        updated = repo.edit_incident(
            incident_id=incident_id,
            camera_id=payload.camera_id,
            incident_type=payload.incident_type.strip().lower() if payload.incident_type else None,
            description=payload.description,
            editor=payload.editor,
        )
        if not updated:
            raise HTTPException(status_code=404, detail=f"Incident {incident_id} not found")
        broker.publish("incident_updated", {"incident_id": incident_id, "action": "edited", "reviewer": payload.editor})
        return updated

    @app.delete("/incidents/{incident_id}")
    def delete_incident(incident_id: int) -> dict:
        deleted = repo.delete_incident(incident_id)
        if not deleted:
            raise HTTPException(status_code=404, detail=f"Incident {incident_id} not found")
        broker.publish("incident_updated", {"incident_id": incident_id, "action": "deleted"})
        return {
            "deleted": True,
            "incident_id": incident_id,
            "ledger_note": "On-chain / hash-chained ledger blocks remain immutable for audit integrity.",
        }

    @app.get("/incidents/{incident_id}/verify")
    def verify_incident_integrity(incident_id: int) -> dict:
        """Compare SHA-256 of the clip on disk against DB record and blockchain ledger record."""
        incident = repo.get_incident(incident_id)
        if not incident:
            raise HTTPException(status_code=404, detail=f"Incident {incident_id} not found")
        return _compute_integrity(incident)

    @app.get("/incidents/{incident_id}/report")
    def export_incident_report(incident_id: int) -> Response:
        """Export a complete forensic chain-of-custody JSON report for one incident."""
        incident = repo.get_incident(incident_id)
        if not incident:
            raise HTTPException(status_code=404, detail=f"Incident {incident_id} not found")
        integrity = _compute_integrity(incident)
        report = {
            "report_type": "SentinelChain Forensic Chain-of-Custody Evidence Report",
            "generated_at": datetime.now(timezone.utc).isoformat(),
            "disclaimer": "AI detections flag candidate events for human review; simulated alerts are not official police dispatches.",
            "incident": incident,
            "integrity_verification": integrity,
        }
        return Response(
            content=json.dumps(report, indent=2),
            media_type="application/json",
            headers={"Content-Disposition": f'attachment; filename="incident_{incident_id}_evidence_report.json"'},
        )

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

    @app.get("/analytics/performance")
    def get_performance() -> dict:
        """AI confidence distribution, camera reliability/precision, and dispatch SLA metrics."""
        return repo.get_performance_metrics()

    @app.get("/public-sources")
    def list_public_sources() -> list[dict]:
        """Return curated Tamil Nadu public camera hubs + available open-source sample MP4 feeds."""
        sources_path = settings.project_root / "backend" / "camera" / "tamilnadu_sources.json"
        if not sources_path.is_file():
            return []
        sources = json.loads(sources_path.read_text(encoding="utf-8"))
        enriched: list[dict] = []
        for s in sources:
            sample_file = s.get("sample_file", "")
            sample_path = (settings.raw_videos_dir / sample_file).resolve() if sample_file else None
            available = bool(
                sample_path
                and sample_path.is_relative_to(settings.raw_videos_dir.resolve())
                and sample_path.is_file()
            )
            enriched.append(
                {
                    **s,
                    "sample_available": available,
                    "sample_video_url": f"/sample-videos/{sample_file}" if available else None,
                }
            )
        return enriched

    @app.get("/sample-videos/{filename}")
    def get_sample_video(filename: str) -> FileResponse:
        safe = Path(filename).name
        target = (settings.raw_videos_dir / safe).resolve()
        raw_root = settings.raw_videos_dir.resolve()
        if not target.is_relative_to(raw_root) or not target.is_file() or target.suffix.lower() not in {".mp4", ".webm"}:
            raise HTTPException(status_code=404, detail="Sample video not found")
        media_type = "video/mp4" if target.suffix.lower() == ".mp4" else "video/webm"
        return FileResponse(path=str(target), media_type=media_type, filename=target.name)

    @app.post("/public-sources/{source_id}/create-incident", status_code=201)
    def create_incident_from_public_source(source_id: str) -> dict:
        """Queue a real playable sample MP4 from a Tamil Nadu source card for human verification."""
        sources = list_public_sources()
        match = next((s for s in sources if s.get("source_id") == source_id), None)
        if not match:
            raise HTTPException(status_code=404, detail=f"Unknown source_id: {source_id}")
        if not match.get("sample_available") or not match.get("sample_file"):
            raise HTTPException(status_code=400, detail="No local sample video file available for this source.")

        src_file = settings.raw_videos_dir / Path(match["sample_file"]).name
        cam_id = match["camera_id"] if repo.get_camera(match["camera_id"]) else "CAM-01"
        dst_name = f"verify_{source_id.lower()}_{uuid.uuid4().hex[:8]}{src_file.suffix.lower()}"
        dst_file = settings.incident_clips_dir / dst_name
        shutil.copyfile(src_file, dst_file)
        rel_path = str(dst_file.relative_to(settings.project_root)).replace("\\", "/")

        return create_incident(
            IncidentCreate(
                camera_id=cam_id,
                incident_type="crowd_disturbance",
                confidence=0.84,
                video_path=rel_path,
                description=(
                    f"[TN PUBLIC FEED QUEUE • {match['city']} - {match['area']}] "
                    f"{match['attribution']}"
                ),
            )
        )

    @app.get("/ledger")
    def get_ledger() -> dict:
        return ledger.list_entries()

    @app.get("/ledger/audit")
    def audit_all_evidence() -> dict:
        """System-wide tamper audit: check hash chain and every incident's disk/DB/ledger hashes."""
        ledger_info = ledger.list_entries()
        all_incidents = repo.list_incidents(limit=1000)
        results = [_compute_integrity(inc) for inc in all_incidents]
        verified_count = sum(1 for r in results if r["verified"])
        tampered_count = sum(1 for r in results if r["tampered"])
        missing_count = sum(1 for r in results if not r["file_exists"])
        ledger_missing_count = sum(1 for r in results if r["ledger_hash"] is None)
        return {
            "audited_at": datetime.now(timezone.utc).isoformat(),
            "ledger_backend": ledger.backend,
            "ledger_simulated": ledger.backend == "local",
            "chain_valid": ledger_info.get("chain_valid", True),
            "broken_at_block": ledger_info.get("broken_at_block"),
            "total_incidents": len(results),
            "verified_count": verified_count,
            "tampered_count": tampered_count,
            "missing_file_count": missing_count,
            "ledger_missing_count": ledger_missing_count,
            "all_ok": bool(ledger_info.get("chain_valid", True) and verified_count == len(results) and tampered_count == 0),
            "results": results,
        }

    @app.post("/demo/seed")
    def seed_demo_data() -> dict:
        """Populate realistic DEMO incidents with evidence stub files so the dashboard & heatmap work instantly."""
        existing = repo.list_incidents(limit=1)
        if existing:
            return {"seeded": 0, "message": "Database already contains incidents. Skipping demo seed."}

        now = datetime.now(timezone.utc)
        demo_specs = [
            ("CAM-01", "fight", 0.92, "VERIFIED", "Officer_Rao", "Altercation near Pondy Bazaar pedestrian lane.", 25),
            ("CAM-01", "snatching", 0.87, "VERIFIED", "Officer_Rao", "Chain-snatching motion flagged near shopping arcade.", 95),
            ("CAM-02", "snatching", 0.85, "VERIFIED", "Officer_Menon", "Bag snatch attempt near Panagal Park signal.", 210),
            ("CAM-03", "fight", 0.90, "VERIFIED", "Officer_Rao", "Physical scuffle outside Chennai Central station gate.", 50),
            ("CAM-03", "crowd_disturbance", 0.76, "UNDER_INVESTIGATION", "Officer_Menon", "Unusual late-evening crowd clustering at concourse.", 170),
            ("CAM-04", "fall", 0.83, "VERIFIED", "Officer_Rao", "Passenger collapsed near Egmore railway plaza steps.", 310),
            ("CAM-05", "crowd_disturbance", 0.79, "UNDER_INVESTIGATION", "Officer_Menon", "Sudden gathering near Marina lighthouse promenade.", 140),
            ("CAM-07", "fight", 0.88, "VERIFIED", "Officer_Rao", "Altercation at Koyambedu CMBT bus bay 3.", 70),
            ("CAM-07", "snatching", 0.84, "VERIFIED", "Officer_Menon", "Suspect grabbed luggage near boarding platform.", 410),
            ("CAM-08", "fall", 0.81, "VERIFIED", "Officer_Rao", "Slip and fall near Velachery Vijayanagar junction.", 280),
            ("CAM-09", "intrusion", 0.86, "VERIFIED", "Officer_Menon", "After-hours restricted-zone entry near Adyar signal.", 520),
            ("CAM-10", "fight", 0.80, "PENDING", None, "Overlapping person boxes beneath Kathipara flyover.", 12),
            ("CAM-13", "snatching", 0.77, "PENDING", None, "Rapid snatch motion near Tambaram west bus stand.", 6),
            ("CAM-14", "intrusion", 0.82, "VERIFIED", "Officer_Rao", "Perimeter crossing near Sholinganallur OMR junction.", 610),
            ("CAM-15", "fall", 0.71, "PENDING", None, "Possible fall near Chromepet GST road crossing.", 3),
            ("CAM-06", "crowd_disturbance", 0.56, "FALSE_ALARM", "Officer_Rao", "Normal evening traffic around Anna Nagar Roundtana.", 195),
            ("CAM-16", "crowd_disturbance", 0.59, "FALSE_ALARM", "Officer_Menon", "Weekend beach footfall at Elliot's Beach, no incident.", 340),
        ]

        sample_mp4s = sorted(
            p for p in settings.raw_videos_dir.glob("*.mp4")
            if p.is_file() and p.name != "synthetic_demo.mp4"
        )
        cue_times = ["00:04", "00:06", "00:08", "00:05", "00:09", "00:07", "00:10", "00:03"]

        created_ids: list[int] = []
        for idx, (cam, itype, conf, target_status, reviewer, desc, mins_ago) in enumerate(demo_specs, start=1):
            cue = cue_times[(idx - 1) % len(cue_times)]
            if sample_mp4s:
                chosen = sample_mp4s[(idx - 1) % len(sample_mp4s)]
                clip_file = settings.incident_clips_dir / f"demo_{cam.lower()}_{itype}_{idx}.mp4"
                shutil.copyfile(chosen, clip_file)
                desc_prefix = f"[at {cue}] [DEMO • {chosen.name}]"
            else:
                clip_file = settings.incident_clips_dir / f"demo_{cam.lower()}_{itype}_{idx}.txt"
                clip_file.write_text(
                    f"DEMO EVIDENCE PLACEHOLDER\n"
                    f"Camera: {cam}\nType: {itype}\nConfidence: {conf}\n"
                    f"Description: {desc}\n"
                    f"Note: Replace with real MP4 clip produced by backend/detectors/detect.py\n",
                    encoding="utf-8",
                )
                desc_prefix = f"[at {cue}] [DEMO]"
            file_hash = sha256_file(clip_file)
            rel_path = str(clip_file.relative_to(settings.project_root)).replace("\\", "/")
            ts = (now - timedelta(minutes=mins_ago)).isoformat()

            inc = repo.create_incident(
                camera_id=cam,
                incident_type=itype,
                ai_confidence=conf,
                video_path=rel_path,
                video_hash=file_hash,
                description=f"{desc_prefix} {desc}",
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

        broker.publish("demo_seeded", {"seeded": len(created_ids)})
        return {"seeded": len(created_ids), "incident_ids": created_ids, "simulated_demo": True}

    @app.post("/admin/reset-demo")
    def reset_demo(payload: ResetDemoRequest | None = None) -> dict:
        """Clear incidents, alerts, and local demo ledger (optional reseed). Live Fabric stays immutable."""
        reseed = True if payload is None else payload.reseed
        repo.reset_incidents_and_alerts()
        ledger_reset = ledger.reset_local_ledger()
        for pattern in ("demo_*.txt", "demo_*.mp4", "sim_*.txt", "verify_*.mp4"):
            for f in settings.incident_clips_dir.glob(pattern):
                try:
                    f.unlink()
                except OSError:
                    pass
        repo.seed_cameras_from_file(settings.cameras_config_path)
        seeded = 0
        if reseed:
            seed_res = seed_demo_data()
            seeded = int(seed_res.get("seeded", 0))
        broker.publish("demo_seeded", {"reset": True, "seeded": seeded})
        return {
            "reset": True,
            "ledger_reset": ledger_reset,
            "seeded": seeded,
            "note": (
                "Local ledger reset cleanly."
                if ledger_reset
                else "Database cleared; live Hyperledger Fabric ledger remains immutable."
            ),
        }

    return app


app = create_app()
