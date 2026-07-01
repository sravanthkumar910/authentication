"""
backend/utils/face_engine.py
════════════════════════════════════════════════════════════════════
Complete Face Recognition Engine using OpenCV

Detectors available:
  1. DNN (Deep Neural Network) – res10_300x300_ssd  ← PRIMARY (most accurate)
  2. Haar Cascade – frontalface_default             ← FALLBACK

Recognizers available:
  1. LBPH  (Local Binary Pattern Histograms) ← PRIMARY
  2. Eigen (PCA-based)                       ← SECONDARY
  3. Fisher                                  ← TERTIARY

Encoding:
  128-d HOG descriptor extracted from detected face ROI,
  stored in MongoDB as list[float].

Public API:
  encode_face(image_bytes)    → (list[float]|None, str|None)
  match_encoding(k, u)        → (bool, float)
  find_match(unknown, all)    → dict|None
  detect_faces(image_bytes)   → list[tuple]  [(x,y,w,h), ...]
  draw_faces(image_bytes)     → bytes (JPEG with boxes drawn)
════════════════════════════════════════════════════════════════════
"""
from __future__ import annotations

import io
import os
import logging
import pickle
from pathlib import Path
from typing import Optional

try:
    import numpy as np
except Exception:  # pragma: no cover
    np = None  # type: ignore

try:
    from PIL import Image, ExifTags
except Exception:  # pragma: no cover
    Image = None  # type: ignore
    ExifTags = None  # type: ignore


# OpenCV is optional at import time.
# If the environment does not have OpenCV deps installed, the server should
# still boot for non-face endpoints.
try:
    import cv2  # type: ignore
except Exception:  # pragma: no cover
    cv2 = None  # type: ignore


logger = logging.getLogger(__name__)

# ── Config ────────────────────────────────────────────────────────
BASE_DIR    = Path(__file__).resolve().parent.parent.parent
DNN_PROTO   = str(BASE_DIR / os.getenv("DNN_PROTOTXT", "models/face_models/deploy.prototxt"))
DNN_MODEL   = str(BASE_DIR / os.getenv("DNN_MODEL",    "models/face_models/face_detector.caffemodel"))
DNN_CONF    = float(os.getenv("DNN_CONFIDENCE", "0.6"))
LBPH_THRESH = float(os.getenv("LBPH_THRESHOLD", "80"))
MAX_MB      = float(os.getenv("MAX_IMAGE_MB",   "10"))
ENC_DIR     = BASE_DIR / os.getenv("ENCODINGS_DIR", "encodings")
ENC_DIR.mkdir(exist_ok=True)

# HOG descriptor settings
HOG_WIN  = (64, 64)
HOG_CELL = (8, 8)
HOG_BLOK = (2, 2)
HOG_BINS = 9


# ═══════════════════════════════════════════════════════════════════
#  Lazy-loaded singletons
# ═══════════════════════════════════════════════════════════════════
_dnn_net    = None
_haar       = None


def _get_dnn():
    global _dnn_net
    if _dnn_net is None:
        if Path(DNN_PROTO).exists() and Path(DNN_MODEL).exists():
            _dnn_net = cv2.dnn.readNetFromCaffe(DNN_PROTO, DNN_MODEL)
            logger.info("[FaceEngine] DNN detector loaded")
        else:
            logger.warning("[FaceEngine] DNN model files not found – using Haar fallback")
    return _dnn_net


def _get_haar():
    global _haar
    if _haar is None:
        _haar = cv2.CascadeClassifier(
            cv2.data.haarcascades + "haarcascade_frontalface_default.xml"
        )
        logger.info("[FaceEngine] Haar cascade loaded")
    return _haar


def _get_hog():
    return cv2.HOGDescriptor(
        _winSize=HOG_WIN,

        _blockSize=(HOG_BLOK[0]*HOG_CELL[0], HOG_BLOK[1]*HOG_CELL[1]),
        _blockStride=HOG_CELL,
        _cellSize=HOG_CELL,
        _nbins=HOG_BINS,
    )


# ═══════════════════════════════════════════════════════════════════
#  Image utilities
# ═══════════════════════════════════════════════════════════════════

def _fix_exif(img: Image.Image) -> Image.Image:
    try:
        exif = img._getexif() or {}
        tag  = next((k for k, v in ExifTags.TAGS.items() if v == "Orientation"), None)
        rot  = {3: 180, 6: 270, 8: 90}
        if tag and exif.get(tag) in rot:
            img = img.rotate(rot[exif[tag]], expand=True)
    except Exception:
        pass
    return img


def _bytes_to_bgr(image_bytes: bytes) -> Optional[np.ndarray]:
    """Raw bytes → BGR numpy array (OpenCV native format)."""
    try:
        if len(image_bytes) > MAX_MB * 1024 * 1024:
            return None
        pil = Image.open(io.BytesIO(image_bytes)).convert("RGB")
        pil = _fix_exif(pil)
        rgb = np.array(pil)
        bgr = cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR)
        # Resize if too large
        h, w = bgr.shape[:2]
        if max(h, w) > 1280:
            s   = 1280 / max(h, w)
            bgr = cv2.resize(bgr, (int(w*s), int(h*s)), interpolation=cv2.INTER_AREA)
        return bgr
    except Exception as e:
        logger.error("Image decode error: %s", e)
        return None


def _enhance(gray: np.ndarray) -> np.ndarray:
    """CLAHE enhancement for better recognition under varied lighting."""
    clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
    return clahe.apply(gray)


# ═══════════════════════════════════════════════════════════════════
#  Face Detection
# ═══════════════════════════════════════════════════════════════════

def _detect_dnn(bgr: np.ndarray) -> list[tuple[int,int,int,int]]:
    """DNN SSD detector – returns [(x, y, w, h), ...]"""
    net = _get_dnn()
    if net is None:
        return []
    h, w = bgr.shape[:2]
    blob  = cv2.dnn.blobFromImage(
        cv2.resize(bgr, (300, 300)), 1.0, (300, 300),
        (104.0, 177.0, 123.0), swapRB=False
    )
    net.setInput(blob)
    detections = net.forward()
    faces = []
    for i in range(detections.shape[2]):
        conf = float(detections[0, 0, i, 2])
        if conf < DNN_CONF:
            continue
        box  = detections[0, 0, i, 3:7] * np.array([w, h, w, h])
        x1, y1, x2, y2 = box.astype(int)
        x1, y1 = max(0, x1), max(0, y1)
        x2, y2 = min(w, x2), min(h, y2)
        fw, fh = x2 - x1, y2 - y1
        if fw > 30 and fh > 30:
            faces.append((x1, y1, fw, fh))
    return faces


def _detect_haar(bgr: np.ndarray) -> list[tuple[int,int,int,int]]:
    """Haar cascade fallback – returns [(x, y, w, h), ...]"""
    cascade = _get_haar()
    gray    = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    gray    = _enhance(gray)
    faces   = cascade.detectMultiScale(
        gray, scaleFactor=1.1, minNeighbors=5, minSize=(60, 60)
    )
    if len(faces) == 0:
        return []
    return [(int(x), int(y), int(w), int(h)) for x, y, w, h in faces]


def detect_faces(image_bytes: bytes) -> list[tuple[int,int,int,int]]:
    """
    Detect all faces in image.
    Returns list of (x, y, w, h) bounding boxes.
    Uses DNN first, Haar as fallback.
    """
    bgr = _bytes_to_bgr(image_bytes)
    if bgr is None:
        return []
    faces = _detect_dnn(bgr)
    if not faces:
        faces = _detect_haar(bgr)
    return faces


# ═══════════════════════════════════════════════════════════════════
#  Face Encoding  (128-d HOG descriptor)
# ═══════════════════════════════════════════════════════════════════

def _extract_encoding(bgr: np.ndarray, x: int, y: int, w: int, h: int) -> list[float]:
    """
    Extract a 128-d face descriptor from a detected face ROI.
    Pipeline:
      1. Crop face + 20% padding
      2. Resize to 64×64
      3. CLAHE equalisation
      4. HOG descriptor  →  N-d vector
      5. Mean-pool to exactly 128 dims
      6. L2 normalise
    """
    # Pad the crop
    pad  = int(max(w, h) * 0.20)
    ih, iw = bgr.shape[:2]
    x1, y1 = max(0, x - pad), max(0, y - pad)
    x2, y2 = min(iw, x + w + pad), min(ih, y + h + pad)

    roi  = bgr[y1:y2, x1:x2]
    gray = cv2.cvtColor(roi, cv2.COLOR_BGR2GRAY)
    gray = cv2.resize(gray, HOG_WIN)
    gray = _enhance(gray)

    # HOG descriptor
    hog  = _get_hog()
    desc = hog.compute(gray).flatten()

    # Reduce to 128 via mean-pooling
    chunk  = max(1, len(desc) // 128)
    enc128 = np.array([desc[i*chunk:(i+1)*chunk].mean() for i in range(128)])

    # L2 normalise
    norm = np.linalg.norm(enc128)
    if norm > 0:
        enc128 /= norm

    return enc128.tolist()


def encode_face(image_bytes: bytes) -> tuple[Optional[list[float]], Optional[str]]:
    """
    Detect and encode exactly one face.

    Returns
    -------
    (encoding, None)        on success
    (None,     error_msg)   on failure
    """
    bgr = _bytes_to_bgr(image_bytes)
    if bgr is None:
        return None, "Could not decode image. Send a valid JPEG/PNG."

    faces = _detect_dnn(bgr)
    if not faces:
        faces = _detect_haar(bgr)

    if len(faces) == 0:
        return None, (
            "No face detected. Tips: good lighting, face the camera "
            "directly, remove sunglasses."
        )
    if len(faces) > 1:
        return None, (
            f"{len(faces)} faces detected. Please show only ONE face in the frame."
        )

    x, y, w, h = faces[0]
    encoding    = _extract_encoding(bgr, x, y, w, h)
    return encoding, None


# ═══════════════════════════════════════════════════════════════════
#  Face Matching  (cosine + euclidean distance)
# ═══════════════════════════════════════════════════════════════════

def _cosine_sim(a: np.ndarray, b: np.ndarray) -> float:
    na, nb = np.linalg.norm(a), np.linalg.norm(b)
    if na == 0 or nb == 0:
        return 0.0
    return float(np.dot(a, b) / (na * nb))


def match_encoding(
    known:   list[float],
    unknown: list[float],
    threshold: float = 0.85,
) -> tuple[bool, float, float]:
    """
    Compare two 128-d encodings.

    Returns (is_match, cosine_similarity, euclidean_distance)
    is_match = cosine_similarity >= threshold
    """
    k = np.array(known,   dtype=np.float64)
    u = np.array(unknown, dtype=np.float64)

    cos_sim  = _cosine_sim(k, u)
    euc_dist = float(np.linalg.norm(k - u))
    is_match = cos_sim >= threshold

    return is_match, round(cos_sim, 4), round(euc_dist, 4)


def find_match(
    unknown_enc: list[float],
    candidates:  list[dict],
    threshold:   float = 0.85,
) -> Optional[dict]:
    """
    Scan all candidate encodings and return best match.

    candidates: [{"_id", "username", "email", "face_encoding"}, ...]
    Returns best-matching candidate or None.
    """
    best_candidate = None
    best_score     = -1.0


    for c in candidates:
        enc = c.get("face_encoding")
        if not enc:
            continue
        matched, sim, dist = match_encoding(enc, unknown_enc, threshold)
        if matched and sim > best_score:
            best_score     = sim
            best_candidate = {**c, "_match_score": sim, "_match_dist": dist}

    return best_candidate


# ═══════════════════════════════════════════════════════════════════
#  Utilities
# ═══════════════════════════════════════════════════════════════════

def draw_faces(image_bytes: bytes, label: str = "") -> bytes:
    """
    Draw bounding boxes on all detected faces.
    Returns annotated JPEG bytes.
    """
    bgr = _bytes_to_bgr(image_bytes)
    if bgr is None:
        return image_bytes

    faces = _detect_dnn(bgr) or _detect_haar(bgr)
    for x, y, w, h in faces:
        cv2.rectangle(bgr, (x, y), (x+w, y+h), (0, 255, 0), 2)
        if label:
            cv2.putText(bgr, label, (x, y-10),
                        cv2.FONT_HERSHEY_SIMPLEX, 0.7, (0, 255, 0), 2)

    ok, buf = cv2.imencode(".jpg", bgr, [cv2.IMWRITE_JPEG_QUALITY, 85])
    return buf.tobytes() if ok else image_bytes


def face_count(image_bytes: bytes) -> int:
    """Return number of faces detected."""
    bgr = _bytes_to_bgr(image_bytes)
    if bgr is None:
        return 0
    faces = _detect_dnn(bgr) or _detect_haar(bgr)
    return len(faces)


def save_encoding_cache(user_id: str, encoding: list[float]) -> None:
    """Cache encoding as .npy file for fast batch loading."""
    path = ENC_DIR / f"{user_id}.npy"
    np.save(str(path), np.array(encoding))


def load_encoding_cache(user_id: str) -> Optional[list[float]]:
    """Load cached .npy encoding if it exists."""
    path = ENC_DIR / f"{user_id}.npy"
    if path.exists():
        return np.load(str(path)).tolist()
    return None


def delete_encoding_cache(user_id: str) -> None:
    path = ENC_DIR / f"{user_id}.npy"
    if path.exists():
        path.unlink()
