"""Generate a harmless synthetic CCTV test clip (no real people or violent footage).

Usage:
    python -m backend.utils.generate_sample_video --out data/raw_videos/synthetic_demo.mp4
"""

from __future__ import annotations

import argparse
from pathlib import Path


def generate_synthetic_clip(out_path: Path, seconds: int = 8, fps: int = 15) -> None:
    try:
        import cv2  # type: ignore
        import numpy as np  # type: ignore
    except ImportError as exc:
        raise SystemExit(
            "Install opencv-python and numpy to generate MP4 clips: pip install opencv-python numpy"
        ) from exc

    out_path.parent.mkdir(parents=True, exist_ok=True)
    width, height = 640, 360
    fourcc = cv2.VideoWriter_fourcc(*"mp4v")
    writer = cv2.VideoWriter(str(out_path), fourcc, float(fps), (width, height))
    total_frames = seconds * fps

    try:
        for i in range(total_frames):
            frame = np.full((height, width, 3), (24, 30, 38), dtype=np.uint8)
            # Subtle grid background
            for x in range(0, width, 40):
                cv2.line(frame, (x, 0), (x, height), (36, 44, 56), 1)
            for y in range(0, height, 40):
                cv2.line(frame, (0, y), (width, y), (36, 44, 56), 1)

            # Moving synthetic silhouettes (boxes representing two moving subjects)
            t = i / max(total_frames - 1, 1)
            cx_a = int(160 + t * 180)
            cx_b = int(480 - t * 180)
            cv2.rectangle(frame, (cx_a - 28, 120), (cx_a + 28, 290), (88, 166, 255), -1)
            cv2.rectangle(frame, (cx_b - 28, 120), (cx_b + 28, 290), (248, 113, 113), -1)

            overlap = abs(cx_a - cx_b) < 56
            status_text = "PROXIMITY EVENT (SYNTHETIC)" if overlap else "NORMAL MONITORING (SYNTHETIC)"
            color = (80, 90, 255) if overlap else (120, 220, 140)
            cv2.putText(frame, "CAM-01 | SYNTHETIC TEST FEED", (16, 28), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (220, 230, 240), 1)
            cv2.putText(frame, status_text, (16, height - 18), cv2.FONT_HERSHEY_SIMPLEX, 0.55, color, 2)
            writer.write(frame)
    finally:
        writer.release()

    print(f"Generated synthetic test video: {out_path} ({total_frames} frames @ {fps} fps)")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Create a synthetic CCTV test MP4 clip")
    parser.add_argument("--out", type=Path, default=Path("data/raw_videos/synthetic_demo.mp4"))
    parser.add_argument("--seconds", type=int, default=8)
    parser.add_argument("--fps", type=int, default=15)
    args = parser.parse_args()
    generate_synthetic_clip(args.out, seconds=args.seconds, fps=args.fps)
