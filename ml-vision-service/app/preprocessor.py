"""
OpenCV Strip Preprocessor for shiny aluminum blister packs:
1. Specular glare suppression via HSV highlight masking + Telea inpainting
2. CLAHE contrast enhancement on LAB luminance channel
3. Dual-image output (enhanced + clean resized) for multi-pass OCR reliability
"""

import cv2
import numpy as np


def suppress_specular_glare(img: np.ndarray) -> np.ndarray:
    """Detect saturated white/silver foil glare and smoothly inpaint it."""
    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
    _, s, v = cv2.split(hsv)
    glare_mask = cv2.inRange(v, 240, 255) & cv2.inRange(s, 0, 30)
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
    glare_mask = cv2.dilate(glare_mask, kernel, iterations=1)
    if np.count_nonzero(glare_mask) > 0:
        return cv2.inpaint(img, glare_mask, inpaintRadius=3, flags=cv2.INPAINT_TELEA)
    return img


def apply_clahe(img: np.ndarray) -> np.ndarray:
    """Enhance local text contrast on blister packs using LAB-space CLAHE."""
    lab = cv2.cvtColor(img, cv2.COLOR_BGR2LAB)
    l_ch, a_ch, b_ch = cv2.split(lab)
    clahe = cv2.createCLAHE(clipLimit=2.2, tileGridSize=(8, 8))
    cl = clahe.apply(l_ch)
    merged = cv2.merge((cl, a_ch, b_ch))
    return cv2.cvtColor(merged, cv2.COLOR_LAB2BGR)


def preprocess_strip_dual(image_bytes: bytes) -> tuple[np.ndarray, np.ndarray]:
    """Return (enhanced_bgr, clean_resized_bgr) without destructive rotation."""
    arr = np.frombuffer(image_bytes, dtype=np.uint8)
    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if img is None:
        raise ValueError("Invalid image file; could not decode bytes.")

    h, w = img.shape[:2]
    max_dim = max(h, w)
    if max_dim > 1600:
        scale = 1600.0 / max_dim
        img = cv2.resize(img, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_AREA)
    elif max_dim < 600:
        scale = 800.0 / max(max_dim, 1)
        img = cv2.resize(img, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_CUBIC)

    deglared = suppress_specular_glare(img)
    enhanced = apply_clahe(deglared)
    return enhanced, img


def preprocess_strip_image(image_bytes: bytes) -> np.ndarray:
    enhanced, _ = preprocess_strip_dual(image_bytes)
    return enhanced
