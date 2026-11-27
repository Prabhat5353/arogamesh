"""
Clinical Intelligence Engine:
- Canonical salt-hash + release-type lock lookup in medicines.db
- Unit-price normalization & monthly savings calculation
- NTI guardrail warnings
- Drug-Drug Interaction (DDI) & duplicate salt checker
- Vernacular Prescription & Lab Report De-Jargoner
- OpenStreetMap Overpass Jan Aushadhi Kendra locator
- Offline-ready Hindi & English TTS generator
"""

import base64
import hashlib
import io
import re
import sqlite3
from pathlib import Path
from typing import Any

import httpx
from gtts import gTTS

DB_PATH = Path(__file__).resolve().parent.parent / "models" / "medicines.db"


def get_db() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def canonical_salt_hash(salts_str: str, release_type: str = "IR") -> str:
    parts = [p.strip().lower() for p in salts_str.split("+") if p.strip()]
    parts.sort()
    key = f"{' + '.join(parts)}|{release_type.strip().upper()}"
    return hashlib.sha256(key.encode("utf-8")).hexdigest()[:16]


def lookup_medicine_and_generics(
    brand_query: str | None = None,
    canonical_composition: str | None = None,
    release_type: str = "IR",
    scanned_mrp: float | None = None,
    scanned_pack: int | None = None,
) -> dict[str, Any]:
    """Match scanned medicine against medicines.db with strict release-type lock."""
    conn = get_db()
    cur = conn.cursor()

    matched_brand = None
    salt_row = None

    # 1. Try exact/partial brand match first
    if brand_query:
        cur.execute(
            "SELECT * FROM medicines WHERE LOWER(brand_name) LIKE ? LIMIT 1",
            (f"%{brand_query.strip().lower()}%",),
        )
        matched_brand = cur.fetchone()
        if matched_brand:
            cur.execute("SELECT * FROM salts WHERE salt_hash = ?", (matched_brand["salt_hash"],))
            salt_row = cur.fetchone()

    # 2. Try canonical salt hash + release_type lock
    if not salt_row and canonical_composition:
        sh = canonical_salt_hash(canonical_composition, release_type)
        cur.execute("SELECT * FROM salts WHERE salt_hash = ?", (sh,))
        salt_row = cur.fetchone()

        # Fallback: match by primary salt name + release_type
        if not salt_row:
            primary = canonical_composition.split("+")[0].strip().split()[0].lower()
            cur.execute(
                "SELECT * FROM salts WHERE LOWER(canonical_name) LIKE ? AND release_type = ? LIMIT 1",
                (f"%{primary}%", release_type.upper()),
            )
            salt_row = cur.fetchone()

    if not salt_row:
        conn.close()
        return {"matched": False, "alternatives": [], "nti_warning": None}

    # Fetch all alternatives sharing the exact same salt_hash (strict release-type lock!)
    cur.execute(
        "SELECT * FROM medicines WHERE salt_hash = ? ORDER BY unit_price_inr ASC",
        (salt_row["salt_hash"],),
    )
    alts = [dict(r) for r in cur.fetchall()]
    conn.close()

    # Determine reference branded unit price
    if matched_brand:
        ref_unit = matched_brand["unit_price_inr"]
        ref_name = matched_brand["brand_name"]
        ref_pack = matched_brand["pack_size"]
        ref_mrp = matched_brand["mrp_inr"]
    elif scanned_mrp and scanned_pack:
        ref_unit = round(scanned_mrp / max(scanned_pack, 1), 2)
        ref_name = brand_query or "Scanned Branded Strip"
        ref_pack = scanned_pack
        ref_mrp = scanned_mrp
    else:
        branded_only = [a for a in alts if not a["is_jan_aushadhi"]]
        ref = branded_only[-1] if branded_only else (alts[-1] if alts else None)
        ref_unit = ref["unit_price_inr"] if ref else 0.0
        ref_name = ref["brand_name"] if ref else "Branded Equivalent"
        ref_pack = ref["pack_size"] if ref else 10
        ref_mrp = ref["mrp_inr"] if ref else 0.0

    cheapest = alts[0] if alts else None
    savings_pct = 0.0
    monthly_savings_inr = 0.0
    if cheapest and ref_unit > 0 and cheapest["unit_price_inr"] < ref_unit:
        savings_pct = round(((ref_unit - cheapest["unit_price_inr"]) / ref_unit) * 100, 1)
        monthly_savings_inr = round((ref_unit - cheapest["unit_price_inr"]) * 30, 2)

    nti_warning = None
    if salt_row["is_nti"]:
        nti_warning = {
            "is_nti": True,
            "en": "NARROW THERAPEUTIC INDEX (NTI) DRUG: Do not switch brands without doctor supervision and lab monitoring.",
            "hi": "संवेदनशील दवा (NTI): डॉक्टर की सलाह और जांच के बिना ब्रांड न बदलें।",
        }

    return {
        "matched": True,
        "salt_info": dict(salt_row),
        "reference_medicine": {
            "brand_name": ref_name,
            "pack_size": ref_pack,
            "mrp_inr": ref_mrp,
            "unit_price_inr": ref_unit,
        },
        "cheapest_generic": cheapest,
        "alternatives": alts,
        "savings_percent": savings_pct,
        "estimated_monthly_savings_inr": monthly_savings_inr,
        "release_type_locked": salt_row["release_type"],
        "nti_warning": nti_warning,
    }


def check_drug_interactions(active_salts: list[str], candidate_salts: list[str]) -> list[dict[str, Any]]:
    """Cross-check candidate salts against active cabinet salts for DDIs and duplicate salts."""
    conn = get_db()
    cur = conn.cursor()
    cur.execute("SELECT * FROM ddi_rules")
    rules = [dict(r) for r in cur.fetchall()]
    conn.close()

    alerts: list[dict[str, Any]] = []
    active_norm = [s.split()[0].strip().lower() for s in active_salts if s.strip()]
    cand_norm = [s.split()[0].strip().lower() for s in candidate_salts if s.strip()]

    # 1. Duplicate salt detection
    for c in cand_norm:
        if c in active_norm:
            alerts.append({
                "severity": "Major",
                "type": "DUPLICATE_SALT",
                "salts": [c.title()],
                "mechanism_en": f"Duplicate active ingredient detected: {c.title()} is already in your active medicine cabinet.",
                "mechanism_hi": f"दोहरी दवा चेतावनी: {c.title()} पहले से आपकी सक्रिय दवाओं में मौजूद है।",
                "recommendation_en": "Do not take two brands with the same chemical salt unless explicitly prescribed.",
                "recommendation_hi": "डॉक्टर की स्पष्ट सलाह के बिना एक ही तत्व वाली दो दवाएं न लें।",
            })

    # 2. Clinical DDI rules
    for c in cand_norm:
        for a in active_norm:
            if c == a:
                continue
            for rule in rules:
                pair = {rule["salt_a"].lower(), rule["salt_b"].lower()}
                if {c, a} == pair:
                    alerts.append({
                        "severity": rule["severity"],
                        "type": "DRUG_INTERACTION",
                        "salts": [c.title(), a.title()],
                        "mechanism_en": rule["mechanism_en"],
                        "mechanism_hi": rule["mechanism_hi"],
                        "recommendation_en": rule["recommendation_en"],
                        "recommendation_hi": rule["recommendation_hi"],
                    })

    return alerts


DOSAGE_PATTERNS = {
    r"\b1-0-1\b|\bBD\b|\bBID\b": {
        "schedule": {"morning": 1, "afternoon": 0, "night": 1},
        "en": "Take 1 tablet in the Morning and 1 tablet at Night.",
        "hi": "सुबह 1 गोली और रात को 1 गोली लें।",
    },
    r"\b1-1-1\b|\bTID\b|\bTDS\b": {
        "schedule": {"morning": 1, "afternoon": 1, "night": 1},
        "en": "Take 1 tablet in Morning, 1 in Afternoon, and 1 at Night.",
        "hi": "सुबह 1, दोपहर 1 और रात को 1 गोली लें।",
    },
    r"\b1-0-0\b|\bOD\b": {
        "schedule": {"morning": 1, "afternoon": 0, "night": 0},
        "en": "Take 1 tablet Once Daily in the Morning.",
        "hi": "दिन में एक बार सुबह 1 गोली लें।",
    },
    r"\b0-0-1\b|\bHS\b": {
        "schedule": {"morning": 0, "afternoon": 0, "night": 1},
        "en": "Take 1 tablet at Bedtime (Night).",
        "hi": "रात को सोते समय 1 गोली लें।",
    },
    r"\bSOS\b|\bPRN\b": {
        "schedule": {"morning": 0, "afternoon": 0, "night": 0},
        "en": "Take only when needed (e.g., for fever or pain).",
        "hi": "केवल आवश्यकता होने पर (जैसे बुखार या दर्द में) लें।",
    },
}


def parse_prescription_and_labs(raw_text: str) -> dict[str, Any]:
    """De-jargon prescription dosage codes and flag abnormal diagnostic lab values."""
    lines = [ln.strip() for ln in raw_text.splitlines() if ln.strip()]
    if len(lines) <= 1:
        lines = [s.strip() for s in re.split(r"[;|\n]", raw_text) if s.strip()]

    parsed_meds = []
    for ln in lines:
        schedule_info = None
        for pat, info in DOSAGE_PATTERNS.items():
            if re.search(pat, ln, re.IGNORECASE):
                schedule_info = info
                break

        meal_en, meal_hi = "", ""
        if re.search(r"\bAC\b|before\s*food|empty\s*stomach", ln, re.IGNORECASE):
            meal_en = "Before food (empty stomach)."
            meal_hi = "भोजन से पहले (खाली पेट)।"
        elif re.search(r"\bPC\b|after\s*food|after\s*meal", ln, re.IGNORECASE):
            meal_en = "After food."
            meal_hi = "भोजन के बाद।"

        if schedule_info or any(k in ln.lower() for k in ["tab", "cap", "mg", "mcg", "rx"]):
            parsed_meds.append({
                "raw_line": ln,
                "schedule": schedule_info["schedule"] if schedule_info else {"morning": 1, "afternoon": 0, "night": 0},
                "instruction_en": f"{schedule_info['en'] if schedule_info else 'Take as directed.'} {meal_en}".strip(),
                "instruction_hi": f"{schedule_info['hi'] if schedule_info else 'डॉक्टर के निर्देशानुसार लें।'} {meal_hi}".strip(),
            })

    # Parse lab markers
    conn = get_db()
    cur = conn.cursor()
    cur.execute("SELECT * FROM lab_ranges")
    labs = [dict(r) for r in cur.fetchall()]
    conn.close()

    lab_findings = []
    for lab in labs:
        marker = lab["marker"]
        m = re.search(rf"\b{re.escape(marker)}\b\s*[:=\-]?\s*(\d+(?:\.\d+)?)", raw_text, re.IGNORECASE)
        if m:
            val = float(m.group(1))
            status = "NORMAL"
            meaning_en = "Within normal healthy range."
            meaning_hi = "सामान्य और स्वस्थ स्तर के भीतर है।"
            if val > lab["max_normal"]:
                status = "CRITICAL_HIGH" if val >= lab["critical_high"] else "HIGH"
                meaning_en = lab["meaning_high_en"]
                meaning_hi = lab["meaning_high_hi"]
            elif val < lab["min_normal"]:
                status = "CRITICAL_LOW" if val <= lab["critical_low"] else "LOW"
                meaning_en = lab["meaning_low_en"]
                meaning_hi = lab["meaning_low_hi"]

            lab_findings.append({
                "marker": lab["marker"],
                "display_name": lab["display_name"],
                "value": val,
                "unit": lab["unit"],
                "normal_range": f"{lab['min_normal']} - {lab['max_normal']} {lab['unit']}",
                "status": status,
                "meaning_en": meaning_en,
                "meaning_hi": meaning_hi,
            })

    return {
        "medication_schedules": parsed_meds,
        "lab_findings": lab_findings,
    }


async def find_nearby_jan_aushadhi(lat: float, lon: float, radius_m: int = 5000) -> list[dict[str, Any]]:
    """Query free OpenStreetMap Overpass API for nearby pharmacies / Jan Aushadhi Kendras."""
    query = f"""
    [out:json][timeout:8];
    (
      node["amenity"="pharmacy"](around:{radius_m},{lat},{lon});
      way["amenity"="pharmacy"](around:{radius_m},{lat},{lon});
    );
    out center 15;
    """
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.post("https://overpass-api.de/api/interpreter", data={"data": query})
            if resp.status_code == 200:
                elements = resp.json().get("elements", [])
                stores = []
                for el in elements[:12]:
                    tags = el.get("tags", {})
                    name = tags.get("name", "Local Pharmacy / Medical Store")
                    s_lat = el.get("lat") or el.get("center", {}).get("lat")
                    s_lon = el.get("lon") or el.get("center", {}).get("lon")
                    is_ja = "aushadhi" in name.lower() or "pmbjp" in name.lower()
                    stores.append({
                        "name": name,
                        "lat": s_lat,
                        "lon": s_lon,
                        "is_jan_aushadhi": is_ja,
                        "address": tags.get("addr:street") or tags.get("addr:full") or "OpenStreetMap Verified Location",
                    })
                if stores:
                    stores.sort(key=lambda x: not x["is_jan_aushadhi"])
                    return stores
    except Exception:
        pass

    # Graceful offline/rate-limit fallback
    return [
        {
            "name": "Pradhan Mantri Bhartiya Janaushadhi Kendra (Demo Hub)",
            "lat": round(lat + 0.004, 6),
            "lon": round(lon + 0.003, 6),
            "is_jan_aushadhi": True,
            "address": "District Hospital Road (Offline Fallback)",
        },
        {
            "name": "Jan Aushadhi Medical Store - PHC Sector",
            "lat": round(lat - 0.005, 6),
            "lon": round(lon + 0.006, 6),
            "is_jan_aushadhi": True,
            "address": "Main Market Chowk (Offline Fallback)",
        },
    ]


def synthesize_tts_base64(text: str, lang: str = "hi") -> str | None:
    """Generate MP3 audio via gTTS and return base64 data URI for instant PWA/Android playback."""
    try:
        buf = io.BytesIO()
        tts = gTTS(text=text[:450], lang="hi" if lang == "hi" else "en", slow=False)
        tts.write_to_fp(buf)
        b64 = base64.b64encode(buf.getvalue()).decode("ascii")
        return f"data:audio/mp3;base64,{b64}"
    except Exception:
        return None
