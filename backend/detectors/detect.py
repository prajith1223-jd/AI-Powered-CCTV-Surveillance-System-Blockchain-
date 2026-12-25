"""Real-time CCTV incident detector using OpenCV + YOLOv8 (Ultralytics).

Usage:
    python -m backend.detectors.detect --source data/raw_videos/demo.mp4 --camera-id CAM-01
    python -m backend.detectors.detect --source rtsp://... --camera-id CAM-02 --dry-run

Requires optional CV dependencies:
    pip install opencv-python ultralytics torch requests
"""

from __future__ import annotations

import argparse
import logging
import os
import sys
import time
from collections import deque
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from backend.detectors.heuristics import BBox, analyze_person_boxes
from backend.utils.hashing import sha256_file

logger = logging.getLogger("cctv.detector")
logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")


def save_clip(frames: list[Any], out_path: Path, fps: float, cv2: Any) -> Path:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    height, width = frames[0].shape[:2]
    fourcc = cv2.VideoWriter_fourcc(*"mp4v")
    writer = cv2.VideoWriter(str(out_path), fourcc, max(fps, 10.0), (width, height))
    try:
        for frame in frames:
            writer.write(frame)
    finally:
        writer.release()
    return out_path


def post_incident(api_url: str, payload: dict[str, Any]) -> dict[str, Any]:
    import requests  # type: ignore

    url = f"{api_url.rstrip('/')}/incidents"
    resp = requests.post(url, json=payload, timeout=15)
    resp.raise_for_status()
    return resp.json()


def run_detector(
    *,
    source: str,
    camera_id: str,
    model_path: str,
    clips_dir: Path,
    api_url: str,
    conf_threshold: float,
    buffer_seconds: float,
    cooldown_seconds: float,
    frame_stride: int,
    dry_run: bool,
) -> int:
    try:
        import cv2  # type: ignore
        from ultralytics import YOLO  # type: ignore
    except ImportError as exc:
        logger.error(
            "Missing CV dependencies (%s). Install with: pip install opencv-python ultralytics torch requests",
            exc,
        )
        return 1

    video_source: Any = int(source) if source.isdigit() else source
    logger.info("Loading YOLO model from %s", model_path)
    model = YOLO(model_path)

    cap = cv2.VideoCapture(video_source)
    if not cap.isOpened():
        logger.error("Failed to open video source: %s", source)
        return 1

    fps = cap.get(cv2.CAP_PROP_FPS) or 25.0
    max_buffer = max(int(fps * buffer_seconds), 15)
    frame_buffer: deque[Any] = deque(maxlen=max_buffer)
    last_trigger_ts = 0.0
    frame_idx = 0
    flagged_count = 0

    logger.info(
        "Scanning source=%s camera_id=%s fps=%.1f buffer=%d frames dry_run=%s",
        source,
        camera_id,
        fps,
        max_buffer,
        dry_run,
    )

    try:
        while True:
            ret, frame = cap.read()
            if not ret:
                break
            frame_idx += 1
            frame_buffer.append(frame)

            if frame_idx % max(frame_stride, 1) != 0:
                continue

            results = model(frame, conf=conf_threshold, verbose=False)
            person_boxes: list[BBox] = []
            person_confs: list[float] = []

            for box in results[0].boxes:
                cls_id = int(box.cls[0].item())
                if cls_id != 0:  # COCO class 0 == person
                    continue
                x1, y1, x2, y2 = box.xyxy[0].tolist()
                person_boxes.append((x1, y1, x2, y2))
                person_confs.append(float(box.conf[0].item()))

            signal = analyze_person_boxes(person_boxes, person_confs)
            now = time.monotonic()
            if signal and (now - last_trigger_ts) >= cooldown_seconds:
                last_trigger_ts = now
                flagged_count += 1
                ts_label = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S_%f")
                clip_name = f"inc_{camera_id}_{signal.incident_type}_{ts_label}.mp4"
                clip_path = clips_dir / clip_name

                save_clip(list(frame_buffer), clip_path, fps, cv2)
                video_hash = sha256_file(clip_path)
                rel_path = str(clip_path)

                payload = {
                    "camera_id": camera_id,
                    "incident_type": signal.incident_type,
                    "confidence": signal.confidence,
                    "video_path": rel_path,
                    "video_hash": video_hash,
                    "description": signal.reason,
                }
                logger.info(
                    "FLAGGED [%s] cam=%s conf=%.2f clip=%s sha256=%s... (%s)",
                    signal.incident_type,
                    camera_id,
                    signal.confidence,
                    clip_name,
                    video_hash[:12],
                    signal.reason,
                )

                if not dry_run:
                    try:
                        created = post_incident(api_url, payload)
                        logger.info(
                            "Reported incident_id=%s status=%s tx=%s",
                            created.get("incident_id"),
                            created.get("status"),
                            created.get("ledger_tx_id"),
                        )
                    except Exception as exc:
                        logger.error("Failed to POST incident to %s: %s", api_url, exc)
    finally:
        cap.release()

    logger.info("Finished scanning %d frames. Incidents flagged: %d", frame_idx, flagged_count)
    return 0


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="YOLOv8 + OpenCV CCTV incident detector")
    parser.add_argument("--source", required=True, help="Video file path, RTSP URL, or webcam index (e.g. 0)")
    parser.add_argument("--camera-id", default="CAM-01", help="Registered camera ID from cameras.json")
    parser.add_argument("--model", default=os.getenv("YOLO_MODEL_PATH", "models/yolov8n.pt"), help="YOLO weights path")
    parser.add_argument(
        "--clips-dir",
        type=Path,
        default=Path(os.getenv("INCIDENT_CLIPS_DIR", "data/incident_clips")),
        help="Directory for saved evidence clips",
    )
    parser.add_argument("--api-url", default=os.getenv("BACKEND_API_URL", "http://localhost:8000"))
    parser.add_argument("--conf", type=float, default=float(os.getenv("DETECTOR_CONFIDENCE", "0.45")))
    parser.add_argument("--buffer-seconds", type=float, default=float(os.getenv("CLIP_BUFFER_SECONDS", "6")))
    parser.add_argument("--cooldown", type=float, default=float(os.getenv("DETECTOR_COOLDOWN_SECONDS", "8")))
    parser.add_argument("--stride", type=int, default=3, help="Run inference every Nth frame")
    parser.add_argument("--dry-run", action="store_true", help="Save clips & print hashes without posting to API")
    return parser.parse_args()


if __name__ == "__main__":
    args = parse_args()
    sys.exit(
        run_detector(
            source=args.source,
            camera_id=args.camera_id,
            model_path=args.model,
            clips_dir=args.clips_dir,
            api_url=args.api_url,
            conf_threshold=args.conf,
            buffer_seconds=args.buffer_seconds,
            cooldown_seconds=args.cooldown,
            frame_stride=args.stride,
            dry_run=args.dry_run,
        )
    )
