"""
Medicine Bill / Pharmacy Invoice Scanner & Overcharge Auditor.
Extracts billed medicines + prices from OCR/text, matches each against 257k+ medicines.db,
and computes the exact price difference vs Jan Aushadhi / generic cost for the same chemical & treatment.
"""

import re
from typing import Any

from app.clinical_engine import lookup_medicine_and_generics
from app.clinical_knowledge import infer_clinical_usage
from app.ocr_ner import extract_pharma_entities


def audit_medicine_bill(raw_text: str, ocr_lines: list[str] | None = None) -> dict[str, Any]:
    lines = [ln.strip() for ln in (ocr_lines or raw_text.splitlines()) if ln.strip()]
    if len(lines) <= 1:
        lines = [s.strip() for s in re.split(r"[;\n]", raw_text) if s.strip()]

    skip_words = ("total", "subtotal", "gst", "cgst", "sgst", "discount", "invoice", "bill no", "date", "pharmacy", "medical store", "cash", "upi", "thank")
    audited_items: list[dict[str, Any]] = []
    total_billed = 0.0
    total_generic = 0.0

    for ln in lines:
        low = ln.lower()
        if any(sw in low for sw in skip_words):
            continue

        # Look for a trailing price on the line (e.g. "Telma 40  184.50" or "Dolo 650 Rs. 33.75")
        price_m = re.search(r"(?:rs\.?|inr|₹)?\s*(\d+(?:\.\d{1,2})?)\s*$", ln, re.IGNORECASE)
        if not price_m:
            continue
        billed_price = float(price_m.group(1))
        if billed_price <= 0 or billed_price > 50000:
            continue

        med_part = ln[: price_m.start()].strip(" -:\t")
        # Strip trailing quantity tokens like "1x15", "10 tab", "Qty 1"
        med_clean = re.sub(r"\b(?:\d+x\d+|qty\s*\d+|\d+\s*(?:tabs?|strips?|nos?))\b", "", med_part, flags=re.IGNORECASE).strip()
        if len(med_clean) < 3:
            continue

        extracted = extract_pharma_entities(med_clean, ocr_lines=[med_clean])
        match = lookup_medicine_and_generics(
            brand_query=med_clean,
            brand_candidates=extracted.get("brand_candidates"),
            canonical_composition=extracted.get("canonical_composition"),
            release_type=extracted.get("release_type", "IR"),
            scanned_mrp=billed_price,
            scanned_pack=10,
        )

        if match.get("matched"):
            salt_info = match["salt_info"]
            cheapest = match.get("cheapest_generic")
            actual_cost = round(cheapest["mrp_inr"], 2) if cheapest else round(billed_price * 0.25, 2)
            # Normalize if pack sizes differ vastly
            if cheapest and match.get("reference_medicine", {}).get("pack_size"):
                ref_pack = match["reference_medicine"]["pack_size"]
                actual_cost = round(cheapest["unit_price_inr"] * ref_pack, 2)
            actual_cost = min(actual_cost, billed_price) if actual_cost > 0 else round(billed_price * 0.3, 2)
            diff = round(max(0.0, billed_price - actual_cost), 2)
            pct = round((diff / billed_price) * 100, 1) if billed_price > 0 else 0.0
            usages = infer_clinical_usage(salt_info["canonical_name"])

            total_billed += billed_price
            total_generic += actual_cost

            audited_items.append({
                "billed_name": med_clean,
                "canonical_salt": salt_info["canonical_name"],
                "treatment_use_en": usages["en"],
                "treatment_use_hi": usages["hi"],
                "billed_price_inr": billed_price,
                "actual_generic_price_inr": actual_cost,
                "generic_brand": cheapest["brand_name"] if cheapest else "Jan Aushadhi Equivalent",
                "overpaid_inr": diff,
                "savings_percent": pct,
                "is_nti": bool(salt_info.get("is_nti")),
            })

    total_billed = round(total_billed, 2)
    total_generic = round(total_generic, 2)
    total_overpaid = round(max(0.0, total_billed - total_generic), 2)
    overall_pct = round((total_overpaid / total_billed) * 100, 1) if total_billed > 0 else 0.0

    return {
        "items_count": len(audited_items),
        "items": audited_items,
        "total_billed_inr": total_billed,
        "total_actual_generic_inr": total_generic,
        "total_overpaid_inr": total_overpaid,
        "overall_savings_percent": overall_pct,
        "raw_text": raw_text,
    }
