"""
OCR (PaddleOCR PP-OCRv4 via RapidOCR ONNX) + Custom spaCy Pharmaceutical NER.
Extracts brand_name, salts, strengths, dosage_form, release_type, mrp, pack_size.
"""

import re
from pathlib import Path
from typing import Any

import numpy as np
import spacy
from rapidocr_onnxruntime import RapidOCR

MODELS_DIR = Path(__file__).resolve().parent.parent / "models"
NER_PATH = MODELS_DIR / "ner_model_best"

_ocr_engine: RapidOCR | None = None
_nlp_ner: spacy.language.Language | None = None
_ner_mtime: float = 0.0


def get_ocr_engine() -> RapidOCR:
    global _ocr_engine
    if _ocr_engine is None:
        _ocr_engine = RapidOCR()
    return _ocr_engine


def reload_ner_model() -> str:
    """Force reload custom spaCy NER model from disk (used after dropping Colab artifacts)."""
    global _nlp_ner, _ner_mtime
    if NER_PATH.exists():
        _nlp_ner = spacy.load(NER_PATH)
        _ner_mtime = NER_PATH.stat().st_mtime
        return f"Reloaded custom spaCy NER from {NER_PATH}"
    _nlp_ner = spacy.blank("en")
    return "Initialized blank spaCy model (ner_model_best not found)"


def get_ner_model() -> spacy.language.Language:
    global _nlp_ner, _ner_mtime
    if NER_PATH.exists():
        cur_mtime = NER_PATH.stat().st_mtime
        if _nlp_ner is None or cur_mtime != _ner_mtime:
            reload_ner_model()
    elif _nlp_ner is None:
        _nlp_ner = spacy.blank("en")
    return _nlp_ner


def run_ocr(img: np.ndarray) -> tuple[str, list[str]]:
    """Run PP-OCRv4 ONNX on preprocessed image and return joined text + lines."""
    engine = get_ocr_engine()
    result, _ = engine(img)
    if not result:
        return "", []
    lines = [str(item[1]).strip() for item in result if len(item) >= 2 and str(item[1]).strip()]
    return " ".join(lines), lines


KNOWN_SALTS = [
    "telmisartan", "amlodipine", "metformin", "atorvastatin", "paracetamol",
    "amoxicillin", "clavulanic acid", "pantoprazole", "azithromycin", "warfarin",
    "levothyroxine", "carbamazepine", "clopidogrel", "ibuprofen", "aspirin",
    "glimepiride", "cetirizine", "losartan",
]


def extract_pharma_entities(raw_text: str) -> dict[str, Any]:
    """Combine custom spaCy NER with deterministic regex normalization."""
    nlp = get_ner_model()
    doc = nlp(raw_text)

    ner_entities = [{"text": ent.text, "label": ent.label_} for ent in doc.ents]

    # Deterministic extraction + normalization
    salts_found: list[str] = []
    lower = raw_text.lower()
    # Normalize common OCR typos
    normalized = lower.replace("rng", "mg").replace("1p", "ip")

    for salt in KNOWN_SALTS:
        if salt in normalized:
            # Look for strength right after salt name
            m = re.search(rf"{re.escape(salt)}\s*(?:ip|bp|usp)?\s*(\d+(?:\.\d+)?\s*(?:mg|mcg|g|ml))", normalized)
            if m:
                salts_found.append(f"{salt.title()} {m.group(1).replace(' ', '')}")
            else:
                salts_found.append(salt.title())

    # Fallback to NER SALT_NAME + STRENGTH if regex missed
    if not salts_found:
        ner_salts = [e["text"] for e in ner_entities if e["label"] == "SALT_NAME"]
        ner_strengths = [e["text"] for e in ner_entities if e["label"] == "STRENGTH"]
        for i, s in enumerate(ner_salts):
            st = ner_strengths[i] if i < len(ner_strengths) else ""
            salts_found.append(f"{s} {st}".strip())

    # Release type lock (IR vs SR/ER/XR/CR/EC)
    rel_match = re.search(r"\b(SR|ER|XR|CR|EC|MR)\b", raw_text, re.IGNORECASE)
    release_type = rel_match.group(1).upper() if rel_match else "IR"

    # Dosage form
    form_match = re.search(r"\b(Tablets?|Capsules?|Syrup|Injection|Drops)\b", raw_text, re.IGNORECASE)
    dosage_form = form_match.group(1).rstrip("s").title() if form_match else "Tablet"

    # MRP
    mrp_match = re.search(r"(?:MRP|Rs\.?|INR|₹)\s*[:\-]?\s*(\d+(?:\.\d{1,2})?)", raw_text, re.IGNORECASE)
    mrp = float(mrp_match.group(1)) if mrp_match else None

    # Pack size
    pack_match = re.search(r"(\d+)\s*(?:Tablets?|Tabs?|Capsules?|Caps?)\b", raw_text, re.IGNORECASE)
    pack_size = int(pack_match.group(1)) if pack_match else None

    return {
        "raw_text": raw_text,
        "ner_entities": ner_entities,
        "salts": salts_found,
        "canonical_composition": " + ".join(salts_found),
        "release_type": release_type,
        "dosage_form": dosage_form,
        "mrp_inr": mrp,
        "pack_size": pack_size,
    }
