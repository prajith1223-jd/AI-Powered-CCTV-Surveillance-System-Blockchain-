"""End-to-end tests for detection heuristics, hashing, FastAPI endpoints,
human-in-the-loop workflow, hotspot filtering, and SHA-256 tamper detection.

Uses Python's built-in unittest + direct ASGI invocation (no httpx/pytest required).
"""

from __future__ import annotations

import asyncio
import json
import tempfile
import unittest
from pathlib import Path

from backend.app import create_app
from backend.config import Settings
from backend.detectors.heuristics import analyze_person_boxes, compute_iou
from backend.utils.hashing import sha256_file


async def _asgi_request(app, method: str, path: str, body: dict | None = None, query: str = "") -> tuple[int, dict | list]:
    raw_body = json.dumps(body).encode("utf-8") if body is not None else b""
    headers = [(b"content-type", b"application/json")] if body is not None else []
    scope = {
        "type": "http",
        "asgi": {"version": "3.0"},
        "http_version": "1.1",
        "method": method.upper(),
        "scheme": "http",
        "path": path,
        "raw_path": path.encode("ascii"),
        "query_string": query.encode("ascii"),
        "headers": headers,
        "client": ("127.0.0.1", 12345),
        "server": ("testserver", 80),
    }

    sent = False
    status_code = 500
    chunks: list[bytes] = []

    async def receive():
        nonlocal sent
        if not sent:
            sent = True
            return {"type": "http.request", "body": raw_body, "more_body": False}
        return {"type": "http.disconnect"}

    async def send(message):
        nonlocal status_code
        if message["type"] == "http.response.start":
            status_code = message["status"]
        elif message["type"] == "http.response.body":
            chunks.append(message.get("body", b""))

    await app(scope, receive, send)
    raw = b"".join(chunks).decode("utf-8")
    return status_code, json.loads(raw) if raw else {}


class TestHeuristics(unittest.TestCase):
    def test_iou_overlap_triggers_fight_signal(self):
        box_a = (100, 100, 220, 300)
        box_b = (140, 110, 260, 310)
        self.assertGreater(compute_iou(box_a, box_b), 0.3)
        sig = analyze_person_boxes([box_a, box_b], [0.9, 0.85])
        self.assertIsNotNone(sig)
        self.assertEqual(sig.incident_type, "fight")

    def test_horizontal_person_triggers_fall_signal(self):
        box_fall = (100, 240, 300, 330)
        sig = analyze_person_boxes([box_fall], [0.88])
        self.assertIsNotNone(sig)
        self.assertEqual(sig.incident_type, "fall")

    def test_separated_upright_people_no_alert(self):
        box_a = (20, 50, 90, 260)
        box_b = (400, 50, 470, 260)
        self.assertIsNone(analyze_person_boxes([box_a, box_b], [0.9, 0.9]))


class TestBackendFlow(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        root = Path(self.tmp.name)
        (root / "data" / "raw_videos").mkdir(parents=True)
        (root / "data" / "incident_clips").mkdir(parents=True)
        cameras_src = Path(__file__).resolve().parent.parent / "camera" / "cameras.json"
        self.settings = Settings(
            project_root=root,
            db_backend="sqlite",
            sqlite_path=root / "data" / "test.db",
            ledger_backend="local",
            local_ledger_path=root / "data" / "test_ledger.json",
            raw_videos_dir=root / "data" / "raw_videos",
            incident_clips_dir=root / "data" / "incident_clips",
            cameras_config_path=cameras_src,
        )
        self.app = create_app(self.settings)

    def tearDown(self):
        self.app.state.repo.close()
        self.tmp.cleanup()

    def req(self, method: str, path: str, body: dict | None = None, query: str = ""):
        return asyncio.run(_asgi_request(self.app, method, path, body, query))

    def test_end_to_end_create_verify_hotspot_and_tamper_detection(self):
        # 1. Health check
        code, health = self.req("GET", "/health")
        self.assertEqual(code, 200)
        self.assertEqual(health["status"], "ok")
        self.assertTrue(health["ledger_chain_valid"])

        # 2. Create two real clip files inside incident_clips
        clip_verified = self.settings.incident_clips_dir / "clip_1.mp4"
        clip_verified.write_bytes(b"fake-mp4-content-verified-incident")
        clip_false = self.settings.incident_clips_dir / "clip_2.mp4"
        clip_false.write_bytes(b"fake-mp4-content-false-alarm")

        # 3. Ingest incident #1 (will be VERIFIED)
        code, inc1 = self.req(
            "POST",
            "/incidents",
            {
                "camera_id": "CAM-01",
                "incident_type": "fight",
                "confidence": 0.91,
                "video_path": "data/incident_clips/clip_1.mp4",
                "description": "Test overlap event",
            },
        )
        self.assertEqual(code, 201)
        self.assertEqual(inc1["status"], "PENDING")
        self.assertEqual(inc1["video_hash"], sha256_file(clip_verified))
        self.assertTrue(inc1["ledger_result"]["ok"])

        # 4. Ingest incident #2 (will be FALSE_ALARM)
        code, inc2 = self.req(
            "POST",
            "/incidents",
            {
                "camera_id": "CAM-06",
                "incident_type": "crowd_disturbance",
                "confidence": 0.61,
                "video_path": "data/incident_clips/clip_2.mp4",
            },
        )
        self.assertEqual(code, 201)

        # Pending incidents must NOT appear on hotspot map
        code, hotspots = self.req("GET", "/analytics/hotspots")
        self.assertEqual(code, 200)
        self.assertEqual(len(hotspots), 0)

        # 5. Human verifies #1 and rejects #2
        code, upd1 = self.req(
            "PUT",
            f"/incidents/{inc1['incident_id']}/status",
            {"new_status": "VERIFIED", "reviewer": "Officer_Rao", "notes": "Confirmed altercation"},
        )
        self.assertEqual(code, 200)
        self.assertEqual(upd1["status"], "VERIFIED")

        code, upd2 = self.req(
            "PUT",
            f"/incidents/{inc2['incident_id']}/status",
            {"new_status": "FALSE_ALARM", "reviewer": "Officer_Rao", "notes": "Pedestrians passing"},
        )
        self.assertEqual(code, 200)
        self.assertEqual(upd2["status"], "FALSE_ALARM")

        # Only CAM-01 should appear in hotspots
        code, hotspots = self.req("GET", "/analytics/hotspots")
        self.assertEqual(code, 200)
        self.assertEqual(len(hotspots), 1)
        self.assertEqual(hotspots[0]["camera_id"], "CAM-01")
        self.assertEqual(hotspots[0]["count"], 1)

        # 6. Integrity check passes before tampering
        code, verify_ok = self.req("GET", f"/incidents/{inc1['incident_id']}/verify")
        self.assertEqual(code, 200)
        self.assertTrue(verify_ok["verified"])
        self.assertFalse(verify_ok["tampered"])

        # 7. Tamper with clip on disk -> integrity check MUST fail
        clip_verified.write_bytes(b"TAMPERED-BYTES")
        code, verify_bad = self.req("GET", f"/incidents/{inc1['incident_id']}/verify")
        self.assertEqual(code, 200)
        self.assertFalse(verify_bad["verified"])
        self.assertTrue(verify_bad["tampered"])

        # 8. Path traversal attempt MUST be rejected
        code, _err = self.req(
            "POST",
            "/incidents",
            {
                "camera_id": "CAM-01",
                "incident_type": "fight",
                "confidence": 0.5,
                "video_path": "../secret.mp4",
            },
        )
        self.assertEqual(code, 400)

        # 9. Ledger remains valid hash chain with 4 blocks (2 record + 2 status updates)
        code, ledger = self.req("GET", "/ledger")
        self.assertEqual(code, 200)
        self.assertTrue(ledger["chain_valid"])
        self.assertEqual(ledger["block_count"], 4)

    def test_demo_seed_is_idempotent(self):
        code, res1 = self.req("POST", "/demo/seed")
        self.assertEqual(code, 200)
        self.assertGreater(res1["seeded"], 0)

        code, res2 = self.req("POST", "/demo/seed")
        self.assertEqual(code, 200)
        self.assertEqual(res2["seeded"], 0)

        code, hotspots = self.req("GET", "/analytics/hotspots")
        self.assertEqual(code, 200)
        self.assertGreater(len(hotspots), 0)
        # CAM-06 is seeded solely as FALSE_ALARM, must not appear in hotspots
        cam_ids = {h["camera_id"] for h in hotspots}
        self.assertNotIn("CAM-06", cam_ids)


if __name__ == "__main__":
    unittest.main()
