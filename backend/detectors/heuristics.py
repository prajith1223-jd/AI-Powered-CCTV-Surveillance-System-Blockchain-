"""Pure-Python detection heuristics for flagging suspicious CCTV activity from person boxes."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Sequence

BBox = tuple[float, float, float, float]  # (x1, y1, x2, y2)


@dataclass(frozen=True)
class DetectionSignal:
    incident_type: str
    confidence: float
    reason: str


def compute_iou(a: BBox, b: BBox) -> float:
    """Compute Intersection-over-Union between two axis-aligned bounding boxes."""
    ax1, ay1, ax2, ay2 = a
    bx1, by1, bx2, by2 = b

    ix1, iy1 = max(ax1, bx1), max(ay1, by1)
    ix2, iy2 = min(ax2, bx2), min(ay2, by2)
    iw, ih = max(0.0, ix2 - ix1), max(0.0, iy2 - iy1)
    inter = iw * ih
    if inter == 0.0:
        return 0.0

    area_a = max(0.0, ax2 - ax1) * max(0.0, ay2 - ay1)
    area_b = max(0.0, bx2 - bx1) * max(0.0, by2 - by1)
    union = area_a + area_b - inter
    return inter / union if union > 0.0 else 0.0


def box_center(box: BBox) -> tuple[float, float]:
    x1, y1, x2, y2 = box
    return ((x1 + x2) / 2.0, (y1 + y2) / 2.0)


def analyze_person_boxes(
    person_boxes: Sequence[BBox],
    confidences: Sequence[float],
    *,
    fight_iou_threshold: float = 0.22,
    fall_aspect_ratio_threshold: float = 1.35,
    crowd_threshold: int = 6,
) -> DetectionSignal | None:
    """
    Evaluate person detections in a single frame for MVP suspicious-activity heuristics.

    Note: This is an illustrative heuristic layer meant to flag candidate incidents for
    human review — NOT an automated proof of crime. Replace or augment with a fine-tuned
    action recognition model (e.g. RWF-2000 / Kinetics) for production accuracy.
    """
    if not person_boxes:
        return None

    # 1. Fight / physical scuffle proxy: overlapping person bounding boxes
    best_iou = 0.0
    best_pair_conf = 0.0
    n = len(person_boxes)
    for i in range(n):
        for j in range(i + 1, n):
            iou = compute_iou(person_boxes[i], person_boxes[j])
            if iou > best_iou:
                best_iou = iou
                ci = confidences[i] if i < len(confidences) else 0.5
                cj = confidences[j] if j < len(confidences) else 0.5
                best_pair_conf = (ci + cj) / 2.0

    if best_iou >= fight_iou_threshold:
        score = min(0.99, round(0.55 * best_pair_conf + 0.45 * min(1.0, best_iou / 0.5), 4))
        return DetectionSignal(
            incident_type="fight",
            confidence=score,
            reason=f"Close overlapping person boxes detected (max IoU={best_iou:.2f})",
        )

    # 2. Fall / collapse proxy: horizontal bounding box (width noticeably exceeds height)
    for idx, (x1, y1, x2, y2) in enumerate(person_boxes):
        w = max(1.0, x2 - x1)
        h = max(1.0, y2 - y1)
        ratio = w / h
        if ratio >= fall_aspect_ratio_threshold and w > 60:
            conf = confidences[idx] if idx < len(confidences) else 0.5
            score = min(0.95, round(0.6 * conf + 0.35 * min(1.0, ratio / 2.2), 4))
            return DetectionSignal(
                incident_type="fall",
                confidence=score,
                reason=f"Horizontal person posture detected (width/height={ratio:.2f})",
            )

    # 3. Sudden crowding / gathering proxy
    if n >= crowd_threshold:
        avg_conf = sum(confidences) / len(confidences) if confidences else 0.5
        score = min(0.92, round(0.5 * avg_conf + 0.4 * min(1.0, n / 10.0), 4))
        return DetectionSignal(
            incident_type="crowd_disturbance",
            confidence=score,
            reason=f"High person count in single zone (count={n})",
        )

    return None
