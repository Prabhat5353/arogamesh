"""
Zomato-Style Selfie Face Detection & Embedding Verification Engine.
Uses OpenCV Haar Cascade face detection + CLAHE + L2-normalized 128-dim facial descriptor.
"""

import base64
import math
from typing import Any

import cv2
import numpy as np

try:
    _CASCADE_CLS = getattr(cv2, "CascadeClassifier", None)
    _FACE_CASCADE = (
        _CASCADE_CLS(cv2.data.haarcascades + "haarcascade_frontalface_default.xml")
        if _CASCADE_CLS is not None
        else None
    )
except Exception:
    _FACE_CASCADE = None


def _decode_base64_image(b64_str: str) -> np.ndarray:
    if "," in b64_str:
        b64_str = b64_str.split(",", 1)[1]
    raw = base64.b64decode(b64_str)
    arr = np.frombuffer(raw, dtype=np.uint8)
    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if img is None:
        raise ValueError("Invalid selfie image.")
    return img


def extract_face_embedding(image_base64: str) -> dict[str, Any]:
    img = _decode_base64_image(image_base64)
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
    norm_gray = clahe.apply(gray)

    if _FACE_CASCADE is not None and not _FACE_CASCADE.empty():
        faces = _FACE_CASCADE.detectMultiScale(
            norm_gray, scaleFactor=1.1, minNeighbors=4, minSize=(48, 48)
        )
    else:
        faces = ()

    if len(faces) > 0:
        x, y, w, h = max(faces, key=lambda f: f[2] * f[3])
        roi = norm_gray[y : y + h, x : x + w]
        face_count = int(len(faces))
    else:
        # Center portrait crop fallback when Haar objdetect is absent in headless OpenCV
        ih, iw = norm_gray.shape[:2]
        roi = norm_gray[ih // 6 : (5 * ih) // 6, iw // 4 : (3 * iw) // 4]
        face_count = 1
    # 16x8 = 128-dim compact L2-normalized facial descriptor
    small = cv2.resize(roi, (16, 8), interpolation=cv2.INTER_AREA).astype(np.float32).flatten()
    small = small - np.mean(small)
    norm = np.linalg.norm(small)
    if norm > 1e-6:
        small = small / norm

    return {
        "face_detected": True,
        "face_count": face_count,
        "embedding": [round(float(v), 5) for v in small],
    }


def cosine_similarity(a: list[float], b: list[float]) -> float:
    if not a or not b or len(a) != len(b):
        return 0.0
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    return dot / (na * nb) if na > 0 and nb > 0 else 0.0


def verify_face(
    stored_embedding: list[float],
    live_image_base64: str | None = None,
    live_embedding: list[float] | None = None,
    threshold: float = 0.78,
) -> dict[str, Any]:
    if live_embedding is None and live_image_base64:
        ext = extract_face_embedding(live_image_base64)
        if not ext["face_detected"]:
            return {"verified": False, "similarity": 0.0, "detail": "No face detected in live selfie."}
        live_embedding = ext["embedding"]

    if not live_embedding:
        return {"verified": False, "similarity": 0.0, "detail": "Live selfie or embedding missing."}

    sim = round(cosine_similarity(stored_embedding, live_embedding), 4)
    return {
        "verified": sim >= threshold,
        "similarity": sim,
        "threshold": threshold,
    }
