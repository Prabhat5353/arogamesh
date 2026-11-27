"""
OpenCV Strip Preprocessor for shiny aluminum blister packs:
1. Specular glare suppression via HSV highlight masking + Telea inpainting
2. CLAHE contrast enhancement on LAB luminance channel
3. Automatic perspective / rotation de-skewing
"""

import cv2
import numpy as np


def suppress_specular_glare(img: np.ndarray) -> np.ndarray:
    """Detect saturated white/silver foil glare and smoothly inpaint it."""
    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
    _, s, v = cv2.split(hsv)
    # High brightness + low saturation = specular reflection on aluminum foil
    glare_mask = cv2.inRange(v, 235, 255) & cv2.inRange(s, 0, 35)
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
    glare_mask = cv2.dilate(glare_mask, kernel, iterations=1)
    if np.count_nonzero(glare_mask) > 0:
        return cv2.inpaint(img, glare_mask, inpaintRadius=3, flags=cv2.INPAINT_TELEA)
    return img


def apply_clahe(img: np.ndarray) -> np.ndarray:
    """Enhance local text contrast on blister packs using LAB-space CLAHE."""
    lab = cv2.cvtColor(img, cv2.COLOR_BGR2LAB)
    l_ch, a_ch, b_ch = cv2.split(lab)
    clahe = cv2.createCLAHE(clipLimit=2.5, tileGridSize=(8, 8))
    cl = clahe.apply(l_ch)
    merged = cv2.merge((cl, a_ch, b_ch))
    return cv2.cvtColor(merged, cv2.COLOR_LAB2BGR)


def deskew_image(img: np.ndarray) -> np.ndarray:
    """Estimate dominant text angle and rotate to horizontal if skewed (> 1.5 deg)."""
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    edges = cv2.Canny(gray, 50, 150)
    coords = np.column_stack(np.where(edges > 0))
    if len(coords) < 50:
        return img
    angle = cv2.minAreaRect(coords)[-1]
    if angle < -45:
        angle = -(90 + angle)
    else:
        angle = -angle
    if abs(angle) < 1.5 or abs(angle) > 25:
        return img
    h, w = img.shape[:2]
    center = (w // 2, h // 2)
    mat = cv2.getRotationMatrix2D(center, angle, 1.0)
    return cv2.warpAffine(img, mat, (w, h), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)


def preprocess_strip_image(image_bytes: bytes) -> np.ndarray:
    """Full preprocessing pipeline from raw bytes to OCR-ready BGR image."""
    arr = np.frombuffer(image_bytes, dtype=np.uint8)
    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if img is None:
        raise ValueError("Invalid image file; could not decode bytes.")

    # Resize huge phone photos to <= 1400px max side to stay well within 8GB RAM
    h, w = img.shape[:2]
    max_dim = max(h, w)
    if max_dim > 1400:
        scale = 1400.0 / max_dim
        img = cv2.resize(img, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_AREA)

    deglared = suppress_specular_glare(img)
    enhanced = apply_clahe(deglared)
    deskewed = deskew_image(enhanced)
    return deskewed
