"""backend/utils/deepface_engine.py

DeepFace wrapper used by FaceAuth Pro.

Goal:
- Convert uploaded image -> DeepFace embedding
- Compare uploaded embedding against stored embeddings

Notes:
- DeepFace can auto-detect/align faces during `represent()`.
- We store embeddings + model name in Mongo.
"""

from __future__ import annotations

import os
from typing import Any, Optional

try:
    from deepface import DeepFace  # type: ignore
except Exception as e:  # pragma: no cover
    DeepFace = None  # type: ignore
    _import_error = e



def _model_name() -> str:
    return os.getenv("DEEPFACE_MODEL", "Facenet512")


def _distance_metric() -> str:
    # DeepFace supports metrics like 'cosine', 'euclidean', 'euclidean_l2', ...
    return os.getenv("DEEPFACE_DISTANCE_METRIC", "cosine")


def _threshold() -> float:
    # DeepFace distance metrics are not universal. We use DeepFace cosine distance default.
    # Threshold is expected to be a DISTANCE upper bound when metric is cosine.
    return float(os.getenv("DEEPFACE_THRESHOLD", "0.4"))



def represent(image_bytes: bytes) -> tuple[Optional[list[float]], Optional[str]]:
    """Return a single embedding for the given image.

    - Uses DeepFace.represent with detector backend.
    - If multiple faces are detected, we pick the best/first.
    """
    try:
        if DeepFace is None:
            return None, f"DeepFace import failed: {_import_error}"

        model_name = _model_name()
        detector_backend = os.getenv("DEEPFACE_DETECTOR_BACKEND", "opencv")

        # DeepFace.represent accepts numpy arrays or paths.

        import numpy as np
        import cv2

        arr = np.frombuffer(image_bytes, dtype=np.uint8)
        img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
        if img is None:
            return None, "Could not decode image. Send a valid JPEG/PNG."

        # enforce_detection=False allows represent to still output embedding.
        # DeepFace.represent accepts arrays/images; pass numpy array directly.
        rep = DeepFace.represent(
            img_path=img,
            model_name=model_name,

            detector_backend=detector_backend,
            enforce_detection=False,
            align=True,
        )

        # DeepFace may return list[dict] when multiple faces found
        if isinstance(rep, list):
            if not rep:
                return None, "No face found in image."
            rep0 = rep[0]
        else:
            rep0 = rep

        emb = rep0.get("embedding")
        if emb is None:
            return None, "DeepFace failed to produce an embedding."

        emb = [float(x) for x in emb]
        return emb, None

    except Exception as e:
        return None, f"DeepFace represent error: {e}"


def embedding_distance(emb_a: list[float], emb_b: list[float]) -> float:
    """Compute distance between two embeddings.

    For production you may want to rely fully on DeepFace verification.
    Here we compute using numpy and interpret cosine metric in a compatible way.
    """
    import numpy as np

    a = np.asarray(emb_a, dtype=np.float64)
    b = np.asarray(emb_b, dtype=np.float64)

    metric = _distance_metric().lower()

    if metric == "cosine":
        # cosine distance = 1 - cosine similarity
        denom = (np.linalg.norm(a) * np.linalg.norm(b))
        if denom == 0:
            return 1.0
        cos_sim = float(np.dot(a, b) / denom)
        return 1.0 - cos_sim

    # default to euclidean
    return float(np.linalg.norm(a - b))


def find_best_match(
    unknown_emb: list[float],
    candidates: list[dict],
    threshold: Optional[float] = None,
) -> Optional[dict]:
    """Return best matching candidate using embedding_distance."""
    if threshold is None:
        threshold = _threshold()

    best = None
    best_dist = float("inf")

    for c in candidates:
        enc = c.get("face_embedding")
        if not enc:
            continue
        dist = embedding_distance(enc, unknown_emb)
        if dist <= threshold and dist < best_dist:
            best_dist = dist
            best = {**c, "_match_dist": dist}

    # Additionally provide a similarity-like score for UI/logs
    if best is not None:
        if _distance_metric().lower() == "cosine":
            best["_match_score"] = 1.0 - float(best.get("_match_dist", 0))
        else:
            best["_match_score"] = -float(best.get("_match_dist", 0))

    return best

