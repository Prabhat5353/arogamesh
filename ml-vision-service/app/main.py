"""
ArogyaMesh FastAPI Vision & Clinical Intelligence Engine (Port 8000)
"""

import json
from typing import Optional

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from app.clinical_engine import (
    answer_clinical_question,
    build_doctor_like_summary,
    check_drug_interactions,
    find_nearby_jan_aushadhi,
    get_db,
    lookup_medicine_and_generics,
    parse_prescription_and_labs,
    synthesize_tts_base64,
    synthesize_tts_fast,
    verify_salts_online_rxnorm_openfda,
)
from app.ocr_ner import extract_pharma_entities, reload_ner_model, run_ocr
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
        raise HTTPException(status_code=400, detail="Provide either an image file, ocr_text, or brand_hint.")

    extracted = extract_pharma_entities(raw_text or brand_hint or "", ocr_lines=ocr_lines)
    match_res = lookup_medicine_and_generics(
        brand_query=brand_hint,
        brand_candidates=extracted["brand_candidates"],
        canonical_composition=extracted["canonical_composition"],
        release_type=extracted["release_type"],
        scanned_mrp=extracted["mrp_inr"],
        scanned_pack=extracted["pack_size"],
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
        usages = salt_info.get("purpose_multilingual", {})
        use_en = usages.get("en", salt_info["purpose_en"])
        use_hi = usages.get("hi", salt_info["purpose_hi"])
        use_sel = usages.get(lang, use_en)

        transcript_en = (
            f"Medicine: {salt_info['canonical_name']}. "
            f"Treatment / Use: {use_en} "
            f"Side effects: {salt_info['side_effects_en']}"
        )
        if savings > 0:
            transcript_en += f" You can save up to {savings}% with a Jan Aushadhi generic."

        transcript_hi = (
            f"यह दवा {salt_info['canonical_name']} है। "
            f"किस इलाज में काम आती है: {use_hi} "
            f"सामान्य दुष्प्रभाव: {salt_info['side_effects_hi']}"
        )
        if savings > 0:
            transcript_hi += f" जन औषधि विकल्प से आप {savings}% तक बचा सकते हैं।"

        transcript_sel = f"{salt_info['canonical_name']}: {use_sel}" if lang not in ("en", "hi") else (
            transcript_hi if lang == "hi" else transcript_en
        )

        voice_transcript = {
            "en": transcript_en,
            "hi": transcript_hi,
            "selected_lang": lang,
            "selected_text": transcript_sel,
        }

        if include_tts:
            target_text = transcript_hi if lang == "hi" else (transcript_en if lang == "en" else transcript_sel)
            tts_selected = await synthesize_tts_fast(target_text, lang=lang, timeout_s=3.5)
            if lang == "hi":
                tts_hi = tts_selected
            elif lang == "en":
                tts_en = tts_selected

    return {
        "extracted": extracted,
        "ocr_lines": ocr_lines,
        "clinical_match": match_res,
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
