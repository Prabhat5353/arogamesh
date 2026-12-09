"""
OCR (PaddleOCR PP-OCRv4 via RapidOCR ONNX) + Custom spaCy Pharmaceutical NER
+ Dynamic 12,829-Salt Index from medicines.db.
"""

import re
import sqlite3
from pathlib import Path
from typing import Any

import cv2
import numpy as np
try:
    import spacy
except ImportError:
    spacy = None  # Optional: 12,829-salt SQLite index + regex handles clinical NER without spaCy

try:
    from rapidocr import RapidOCR
    _RAPIDOCR_V3 = True
except ImportError:
    from rapidocr_onnxruntime import RapidOCR
    _RAPIDOCR_V3 = False

MODELS_DIR = Path(__file__).resolve().parent.parent / "models"
NER_PATH = MODELS_DIR / "ner_model_best"
DB_PATH = MODELS_DIR / "medicines.db"

_ocr_engine: RapidOCR | None = None
_nlp_ner: Any = None
_ner_mtime: float = 0.0
_salt_vocab: list[str] | None = None
_db_mtime: float = 0.0

STOPWORDS = {
    "ip", "bp", "usp", "tablets", "tablet", "capsules", "capsule", "syrup", "injection",
    "mfg", "lic", "no", "batch", "exp", "mrp", "rs", "inr", "incl", "all", "taxes",
    "composition", "each", "film", "coated", "uncoated", "contains", "excipients",
    "store", "cool", "dry", "place", "keep", "out", "reach", "children", "schedule",
    "warning", "caution", "dosage", "directed", "physician", "india", "ltd", "pvt",
    "pharma", "pharmaceuticals", "laboratories", "labs", "healthcare", "rx", "for",
    "use", "only", "sold", "retail", "without", "prescription", "registered", "medical",
    "the", "and", "with", "this", "that", "from", "your", "have", "has", "are", "was",
    "not", "but", "you", "can", "one", "two", "new", "now", "old", "day", "pro", "max",
    "air", "mini", "plus", "usb", "hdmi", "wifi", "made", "china", "open", "close",
    "home", "page", "menu", "file", "edit", "view", "help", "code", "data", "test",
    "app", "web", "com", "org", "net", "www", "http", "https", "free", "best", "good",
    "high", "low", "top", "box", "pack", "size", "item", "name", "date", "time", "year",
    "logo", "brand", "type", "mode", "auto", "info", "note", "read", "more", "back",
    "next", "save", "send", "load", "copy", "scan", "photo", "image", "camera", "screen",
    "phone", "laptop", "dell", "apple", "samsung", "sony", "lenovo", "asus", "nike",
}


def get_ocr_engine() -> RapidOCR:
    global _ocr_engine
    if _ocr_engine is None:
        _ocr_engine = RapidOCR()
    return _ocr_engine


def reload_ner_model() -> str:
    global _nlp_ner, _ner_mtime, _salt_vocab
    _salt_vocab = None  # force salt vocab reload too
    if spacy is None:
        _nlp_ner = None
        return "spaCy not installed; using 12,829-salt SQLite index + regex NER"
    if NER_PATH.exists():
        _nlp_ner = spacy.load(NER_PATH)
        _ner_mtime = NER_PATH.stat().st_mtime
        return f"Reloaded custom spaCy NER from {NER_PATH}"
    _nlp_ner = spacy.blank("en")
    return "Initialized blank spaCy model"


def get_ner_model() -> Any:
    global _nlp_ner, _ner_mtime
    if spacy is None:
        return None
    if NER_PATH.exists():
        cur_mtime = NER_PATH.stat().st_mtime
        if _nlp_ner is None or cur_mtime != _ner_mtime:
            reload_ner_model()
    elif _nlp_ner is None:
        _nlp_ner = spacy.blank("en")
    return _nlp_ner


def get_salt_vocabulary() -> list[str]:
    """Load all unique single chemical salt names from medicines.db (sorted longest-first)."""
    global _salt_vocab, _db_mtime
    if not DB_PATH.exists():
        return []
    cur_mtime = DB_PATH.stat().st_mtime
    if _salt_vocab is not None and cur_mtime == _db_mtime:
        return _salt_vocab

    conn = sqlite3.connect(DB_PATH)
    rows = conn.execute("SELECT canonical_name FROM salts").fetchall()
    conn.close()

    tokens: set[str] = set()
    for (canon,) in rows:
        for part in str(canon).split("+"):
            # Strip trailing strength like "40mg", "500 mg", "12.5mcg"
            cleaned = re.sub(r"\b\d+(?:\.\d+)?\s*(?:mg|mcg|g|ml|iu|%|w/v|w/w)\b", "", part, flags=re.IGNORECASE)
            cleaned = re.sub(r"\b(?:ip|bp|usp|sr|er|xr|cr|ec|mr|dr)\b", "", cleaned, flags=re.IGNORECASE)
            cleaned = re.sub(r"[^a-zA-Z\s\-]", " ", cleaned)
            cleaned = re.sub(r"\s+", " ", cleaned).strip().lower()
            if len(cleaned) >= 4 and cleaned not in STOPWORDS:
                tokens.add(cleaned)

    _salt_vocab = sorted(tokens, key=len, reverse=True)
    _db_mtime = cur_mtime
    return _salt_vocab


def _ocr_single(engine: RapidOCR, img: np.ndarray) -> list[str]:
    out = engine(img)
    if _RAPIDOCR_V3:
        txts = getattr(out, "txts", None)
        if not txts:
            return []
        return [str(t).strip() for t in txts if str(t).strip()]
    result, _ = out
    if not result:
        return []
    return [str(item[1]).strip() for item in result if len(item) >= 2 and str(item[1]).strip()]


def run_ocr(img: np.ndarray, fallback_img: np.ndarray | None = None) -> tuple[str, list[str]]:
    """Run PP-OCRv4 ONNX across enhanced + original + rotated orientations if needed."""
    engine = get_ocr_engine()
    best_lines = _ocr_single(engine, img)

    # If enhanced image yielded few lines, try clean original & 90/270 rotations
    if len(best_lines) < 3 and fallback_img is not None:
        orig_lines = _ocr_single(engine, fallback_img)
        if len(orig_lines) > len(best_lines):
            best_lines = orig_lines

    if len(best_lines) < 3:
        for rot in (cv2.ROTATE_90_CLOCKWISE, cv2.ROTATE_90_COUNTERCLOCKWISE):
            rot_lines = _ocr_single(engine, cv2.rotate(img, rot))
            if len(rot_lines) > len(best_lines):
                best_lines = rot_lines

    return " ".join(best_lines), best_lines


def extract_brand_candidates(ocr_lines: list[str], raw_text: str) -> list[str]:
    """Extract likely brand name tokens from prominent OCR lines."""
    candidates: list[str] = []
    seen: set[str] = set()

    for line in ocr_lines or [raw_text]:
        clean = re.sub(r"[^\w\s\-]", " ", line).strip()
        words = [w for w in clean.split() if len(w) >= 3 and w.lower() not in STOPWORDS]
        if not words:
            continue
        # Try 2-word and 1-word brand candidates
        if len(words) >= 2:
            two = f"{words[0]} {words[1]}"
            if two.lower() not in seen and not two.isdigit():
                seen.add(two.lower())
                candidates.append(two)
        for w in words[:3]:
            if w.lower() not in seen and not w.isdigit() and not re.match(r"^\d+(?:mg|mcg|ml)$", w, re.I):
                seen.add(w.lower())
                candidates.append(w)

    return candidates[:12]


def extract_pharma_entities(raw_text: str, ocr_lines: list[str] | None = None) -> dict[str, Any]:
    """Combine custom spaCy NER, dynamic 12,829-salt index, and regex normalization."""
    nlp = get_ner_model()
    ner_entities = [{"text": ent.text, "label": ent.label_} for ent in nlp(raw_text).ents] if nlp is not None else []

    normalized = raw_text.lower().replace("rng", "mg").replace("1p", "ip")
    salts_found: list[str] = []
    matched_salt_names: set[str] = set()

    for salt in get_salt_vocabulary():
        # Match whole word or start of word
        if re.search(rf"\b{re.escape(salt)}\b", normalized):
            # Avoid substring duplicates (e.g., "cillin" inside "amoxicillin")
            if any(salt in existing for existing in matched_salt_names):
                continue
            matched_salt_names.add(salt)
            m = re.search(
                rf"\b{re.escape(salt)}\b\s*(?:ip|bp|usp)?\s*(\d+(?:\.\d+)?\s*(?:mg|mcg|g|ml|iu))",
                normalized,
            )
            if m:
                salts_found.append(f"{salt.title()} {m.group(1).replace(' ', '')}")
            else:
                salts_found.append(salt.title())
            if len(salts_found) >= 4:
                break

    # Fallback to custom spaCy NER entities
    if not salts_found:
        ner_salts = [e["text"] for e in ner_entities if e["label"] == "SALT_NAME"]
        ner_strengths = [e["text"] for e in ner_entities if e["label"] == "STRENGTH"]
        for i, s in enumerate(ner_salts):
            st = ner_strengths[i] if i < len(ner_strengths) else ""
            salts_found.append(f"{s} {st}".strip())

    rel_match = re.search(r"\b(SR|ER|XR|CR|EC|MR|DR)\b", raw_text, re.IGNORECASE)
    release_type = rel_match.group(1).upper() if rel_match else "IR"

    form_match = re.search(r"\b(Tablets?|Capsules?|Syrup|Injection|Drops|Gel|Cream)\b", raw_text, re.IGNORECASE)
    dosage_form = form_match.group(1).rstrip("s").title() if form_match else "Tablet"

    mrp_match = re.search(r"(?:MRP|Rs\.?|INR|₹)\s*[:\-]?\s*(\d+(?:\.\d{1,2})?)", raw_text, re.IGNORECASE)
    mrp = float(mrp_match.group(1)) if mrp_match else None

    pack_match = re.search(r"(\d+)\s*(?:Tablets?|Tabs?|Capsules?|Caps?)\b", raw_text, re.IGNORECASE)
    pack_size = int(pack_match.group(1)) if pack_match else None

    brand_candidates = extract_brand_candidates(ocr_lines or [], raw_text)
    pharma_cue = bool(
        salts_found
        or re.search(r"\b\d+(?:\.\d+)?\s*(?:mg|mcg|g|ml|iu)\b", raw_text, re.IGNORECASE)
        or re.search(
            r"\b(?:tablets?|tabs?|capsules?|caps?|syrup|injection|drops|ointment|gel|cream|mrp|batch|exp|mfg|composition|ip|bp|usp|rx|pharma|strip)\b",
            raw_text,
            re.IGNORECASE,
        )
    )

    return {
        "raw_text": raw_text,
        "ner_entities": ner_entities,
        "salts": salts_found,
        "canonical_composition": " + ".join(salts_found),
        "brand_candidates": brand_candidates,
        "has_pharma_cues": pharma_cue,
        "release_type": release_type,
        "dosage_form": dosage_form,
        "mrp_inr": mrp,
        "pack_size": pack_size,
    }
