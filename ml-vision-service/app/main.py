"""
ArogyaMesh FastAPI Vision & Clinical Intelligence Engine (Port 8000)
"""

import json
from typing import Optional

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from app.bill_auditor import audit_medicine_bill
from app.clinical_engine import (
    answer_clinical_question,
    build_doctor_like_summary,
    check_drug_interactions,
    fetch_online_medicine_info,
    find_nearby_jan_aushadhi,
    get_db,
    lookup_medicine_and_generics,
    parse_prescription_and_labs,
    synthesize_tts_base64,
    synthesize_tts_fast,
    verify_salts_online_rxnorm_openfda,
)
from app.face_auth import extract_face_embedding, verify_face
from app.ocr_ner import extract_pharma_entities, reload_ner_model, run_ocr
from app.offline_slm import offline_slm
from app.preprocessor import preprocess_strip_dual, preprocess_strip_image

app = FastAPI(
    title="ArogyaMesh Clinical Vision & Intelligence Engine",
    version="2.0.0",
    description="OpenCV glare removal, PP-OCRv4 + Custom spaCy Pharma NER, 250k+ Generic Price Optimizer, 2000+ DDI Guard & Vernacular TTS",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class DDIRequest(BaseModel):
    active_salts: list[str]
    candidate_salts: list[str]


class TTSRequest(BaseModel):
    text: str
    lang: str = "hi"


@app.get("/health")
def health():
    return {"status": "ok", "service": "ml-vision-service", "ocr": "PP-OCRv4-ONNX", "ner": "spacy-pharma-ner"}


@app.post("/api/v1/scan-medicine")
async def scan_medicine(
    file: Optional[UploadFile] = File(None),
    ocr_text: Optional[str] = Form(None),
    brand_hint: Optional[str] = Form(None),
    active_cabinet_salts: Optional[str] = Form("[]"),
    lat: float = Form(28.6139),
    lon: float = Form(77.2090),
    lang: str = Form("hi"),
    include_tts: bool = Form(True),
):
    raw_text = (ocr_text or "").strip()
    ocr_lines: list[str] = []

    if file is not None:
        img_bytes = await file.read()
        if not img_bytes:
            raise HTTPException(status_code=400, detail="Uploaded image is empty.")
        try:
            enhanced, orig = preprocess_strip_dual(img_bytes)
            detected_text, ocr_lines = run_ocr(enhanced, fallback_img=orig)
            if detected_text:
                raw_text = f"{raw_text} {detected_text}".strip()
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))

    if not raw_text and not brand_hint:
        if file is not None:
            return {
                "extracted": {
                    "raw_text": "",
                    "ner_entities": [],
                    "salts": [],
                    "canonical_composition": "",
                    "brand_candidates": [],
                    "has_pharma_cues": False,
                    "release_type": "IR",
                    "dosage_form": "Tablet",
                    "mrp_inr": None,
                    "pack_size": None,
                },
                "ocr_lines": [],
                "clinical_match": {
                    "matched": False,
                    "reason": "No medicine text or prescription detected in this image. Please upload a clear photo of a medicine strip or prescription.",
                    "alternatives": [],
                    "online_price_comparison": [],
                    "nti_warning": None,
                },
                "online_fallback_info": None,
                "ddi_alerts": [],
                "nearby_jan_aushadhi_stores": [],
                "voice_transcript": None,
                "tts_audio_hi": None,
                "tts_audio_en": None,
                "tts_audio_selected": None,
            }
        raise HTTPException(status_code=400, detail="Provide either an image file, ocr_text, or brand_hint.")

    extracted = extract_pharma_entities(raw_text or brand_hint or "", ocr_lines=ocr_lines)
    match_res = lookup_medicine_and_generics(
        brand_query=brand_hint,
        brand_candidates=extracted["brand_candidates"],
        canonical_composition=extracted["canonical_composition"],
        release_type=extracted["release_type"],
        scanned_mrp=extracted["mrp_inr"],
        scanned_pack=extracted["pack_size"],
        has_pharma_cues=extracted.get("has_pharma_cues", False),
    )

    try:
        cabinet_salts = json.loads(active_cabinet_salts or "[]")
    except Exception:
        cabinet_salts = []

    candidate_salts = extracted["salts"]
    if not candidate_salts and match_res.get("matched"):
        candidate_salts = [s.strip() for s in match_res["salt_info"]["canonical_name"].split("+")]

    ddi_alerts = check_drug_interactions(cabinet_salts, candidate_salts)
    nearby_stores = await find_nearby_jan_aushadhi(lat, lon)

    tts_hi = None
    tts_en = None
    tts_selected = None
    voice_transcript = None
    if match_res.get("matched"):
        salt_info = match_res["salt_info"]
        savings = match_res.get("savings_percent", 0)
        voice_transcript = offline_slm.generate_professional_voice_script(
            canonical_name=salt_info["canonical_name"],
            lang=lang,
            savings_pct=savings,
            is_nti=bool(salt_info.get("is_nti")),
            side_effects_en=salt_info.get("side_effects_en", ""),
            side_effects_hi=salt_info.get("side_effects_hi", ""),
        )

        if include_tts:
            target_text = (
                voice_transcript["hi"]
                if lang == "hi"
                else (voice_transcript["en"] if lang == "en" else voice_transcript["selected_text"])
            )
            tts_selected = await synthesize_tts_fast(target_text, lang=lang, timeout_s=10.0)
            if lang == "hi":
                tts_hi = tts_selected
            elif lang == "en":
                tts_en = tts_selected

    # Online Mode Fallback if local 257k DB did not match (only when user typed a brand or OCR found pharma cues)
    online_fallback_info = None
    if not match_res.get("matched") and (brand_hint or extracted.get("has_pharma_cues")):
        query_term = brand_hint or (extracted["brand_candidates"][0] if extracted.get("brand_candidates") else raw_text)
        online_fallback_info = await fetch_online_medicine_info(query_term)

    return {
        "extracted": extracted,
        "ocr_lines": ocr_lines,
        "clinical_match": match_res,
        "online_fallback_info": online_fallback_info,
        "ddi_alerts": ddi_alerts,
        "nearby_jan_aushadhi_stores": nearby_stores[:5],
        "voice_transcript": voice_transcript,
        "tts_audio_hi": tts_hi,
        "tts_audio_en": tts_en,
        "tts_audio_selected": tts_selected,
    }


@app.post("/api/v1/scan-prescription")
async def scan_prescription(
    file: Optional[UploadFile] = File(None),
    prescription_text: Optional[str] = Form(None),
    active_cabinet_salts: Optional[str] = Form("[]"),
    include_tts: bool = Form(True),
):
    raw_text = (prescription_text or "").strip()
    ocr_lines: list[str] = []
    if file is not None:
        img_bytes = await file.read()
        enhanced, orig = preprocess_strip_dual(img_bytes)
        detected_text, ocr_lines = run_ocr(enhanced, fallback_img=orig)
        if ocr_lines:
            raw_text = f"{raw_text}\n" + "\n".join(ocr_lines) if raw_text else "\n".join(ocr_lines)

    if not raw_text:
        raise HTTPException(status_code=400, detail="Provide a prescription image or prescription_text.")

    parsed = parse_prescription_and_labs(raw_text)
    extracted = extract_pharma_entities(raw_text, ocr_lines=ocr_lines)

    try:
        cabinet_salts = json.loads(active_cabinet_salts or "[]")
    except Exception:
        cabinet_salts = []

    ddi_alerts = check_drug_interactions(cabinet_salts, extracted["salts"])
    online_verification = await verify_salts_online_rxnorm_openfda(extracted["salts"])
    doctor_summary = build_doctor_like_summary(
        extracted["salts"], parsed["medication_schedules"], parsed["lab_findings"], ddi_alerts
    )

    tts_hi = None
    if include_tts:
        parts = [doctor_summary["hi"]] + [m["instruction_hi"] for m in parsed["medication_schedules"][:2]]
        tts_hi = synthesize_tts_base64(" ".join(parts), lang="hi")

    return {
        "raw_text": raw_text,
        "ocr_lines": ocr_lines,
        "detected_salts": extracted["salts"],
        "medication_schedules": parsed["medication_schedules"],
        "lab_findings": parsed["lab_findings"],
        "ddi_alerts": ddi_alerts,
        "offline_vs_online_comparison": {
            "offline_ocr_engine": "PP-OCRv4 (ONNX) + 12,829-Salt Clinical NER",
            "offline_extracted_salts": extracted["salts"],
            "online_engine": "NIH RxNorm + OpenFDA Drug Label API",
            "online_reachable": online_verification["online_reachable"],
            "online_verified_salts": online_verification["verified_salts"],
        },
        "doctor_summary": doctor_summary,
        "tts_audio_hi": tts_hi,
    }


@app.post("/api/v1/ddi-check")
def api_ddi_check(req: DDIRequest):
    return {"ddi_alerts": check_drug_interactions(req.active_salts, req.candidate_salts)}


@app.get("/api/v1/nearby-stores")
async def api_nearby_stores(lat: float = 28.6139, lon: float = 77.2090, radius_m: int = 5000):
    stores = await find_nearby_jan_aushadhi(lat, lon, radius_m)
    return {"stores": stores}


@app.get("/api/v1/medicines/search")
def search_medicines(q: str = ""):
    conn = get_db()
    cur = conn.cursor()
    cur.execute(
        """
        SELECT m.*, s.canonical_name, s.is_nti, s.purpose_en, s.purpose_hi
        FROM medicines m
        JOIN salts s ON m.salt_hash = s.salt_hash
        WHERE LOWER(m.brand_name) LIKE ? OR LOWER(s.canonical_name) LIKE ?
        ORDER BY m.unit_price_inr ASC
        LIMIT 30
        """,
        (f"%{q.lower()}%", f"%{q.lower()}%"),
    )
    rows = [dict(r) for r in cur.fetchall()]
    conn.close()
    return {"results": rows}


class AssistantRequest(BaseModel):
    question: str
    lang: str = "en"
    active_salts: list[str] = []


@app.post("/api/v1/assistant/chat")
async def api_assistant_chat(req: AssistantRequest):
    return await answer_clinical_question(req.question, req.lang, req.active_salts)


class FaceExtractRequest(BaseModel):
    image_base64: str


class FaceVerifyRequest(BaseModel):
    stored_embedding: list[float]
    live_image_base64: Optional[str] = None
    live_embedding: Optional[list[float]] = None


@app.post("/api/v1/face/extract")
def api_face_extract(req: FaceExtractRequest):
    try:
        return extract_face_embedding(req.image_base64)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.post("/api/v1/face/verify")
def api_face_verify(req: FaceVerifyRequest):
    try:
        return verify_face(req.stored_embedding, req.live_image_base64, req.live_embedding)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.post("/api/v1/scan-bill")
async def api_scan_bill(
    file: Optional[UploadFile] = File(None),
    bill_text: Optional[str] = Form(None),
):
    raw_text = (bill_text or "").strip()
    ocr_lines: list[str] = []
    if file is not None:
        img_bytes = await file.read()
        enhanced, orig = preprocess_strip_dual(img_bytes)
        detected_text, ocr_lines = run_ocr(enhanced, fallback_img=orig)
        if ocr_lines:
            raw_text = f"{raw_text}\n" + "\n".join(ocr_lines) if raw_text else "\n".join(ocr_lines)
    if not raw_text:
        raise HTTPException(status_code=400, detail="Provide a bill photo or bill_text.")
    return audit_medicine_bill(raw_text, ocr_lines=ocr_lines if ocr_lines else None)


@app.post("/api/v1/tts")
def api_tts(req: TTSRequest):
    audio = synthesize_tts_base64(req.text, req.lang)
    return {"audio_data_uri": audio}


@app.get("/api/v1/models/stats")
def model_stats():
    conn = get_db()
    cur = conn.cursor()
    meds = cur.execute("SELECT COUNT(*) FROM medicines").fetchone()[0]
    ja = cur.execute("SELECT COUNT(*) FROM medicines WHERE is_jan_aushadhi = 1").fetchone()[0]
    salts = cur.execute("SELECT COUNT(*) FROM salts").fetchone()[0]
    ddi = cur.execute("SELECT COUNT(*) FROM ddi_rules").fetchone()[0]
    conn.close()
    return {
        "total_medicines": meds,
        "jan_aushadhi_generics": ja,
        "canonical_salts": salts,
        "ddi_pairs": ddi,
    }


@app.post("/api/v1/models/reload")
def hot_reload_models():
    ner_status = reload_ner_model()
    stats = model_stats()
    return {"status": "reloaded", "ner": ner_status, "db_stats": stats}
