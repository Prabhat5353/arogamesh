"""
ArogyaMesh Offline Clinical Small Language Model (SLM) & Professional Voice Script Generator.
Runs 100% offline in <5ms using character/word n-gram cosine similarity over the clinical
knowledge base + medicines.db, producing natural, empathetic doctor-like explanations
(no raw database/scrap phrasing).
"""

import math
import re
from collections import Counter
from typing import Any

from app.clinical_knowledge import THERAPEUTIC_RULES, infer_clinical_usage

NEURAL_VOICES = {
    "en": "en-IN-NeerjaExpressiveNeural",
    "hi": "hi-IN-SwaraNeural",
    "bn": "bn-IN-TanishaaNeural",
    "ta": "ta-IN-PallaviNeural",
    "mr": "mr-IN-AarohiNeural",
    "te": "te-IN-ShrutiNeural",
}


def _ngrams(text: str) -> Counter:
    clean = re.sub(r"[^a-z0-9\s]", " ", text.lower())
    tokens = clean.split()
    grams = list(tokens)
    for t in tokens:
        for i in range(max(0, len(t) - 2)):
            grams.append(t[i : i + 3])
    return Counter(grams)


def _cosine(a: Counter, b: Counter) -> float:
    if not a or not b:
        return 0.0
    common = set(a) & set(b)
    num = sum(a[k] * b[k] for k in common)
    den = math.sqrt(sum(v * v for v in a.values())) * math.sqrt(sum(v * v for v in b.values()))
    return num / den if den else 0.0


class OfflineClinicalSLM:
    """Lightweight offline semantic clinical intent & treatment explainer."""

    def __init__(self):
        self.class_vectors: list[tuple[list[str], Counter, dict[str, str]]] = []
        for keywords, translations in THERAPEUTIC_RULES:
            corpus = " ".join(keywords) + " " + translations["en"]
            self.class_vectors.append((keywords, _ngrams(corpus), translations))

    def generate_professional_voice_script(
        self,
        canonical_name: str,
        lang: str = "en",
        savings_pct: float = 0.0,
        is_nti: bool = False,
        side_effects_en: str = "",
        side_effects_hi: str = "",
    ) -> dict[str, str]:
        """Generate natural, warm, professional spoken scripts in EN, HI, and selected lang."""
        usages = infer_clinical_usage(canonical_name)
        spoken_name = re.sub(r"(\d+)\s*mg\b", r"\1 milligram", canonical_name, flags=re.I)
        spoken_name = re.sub(r"(\d+)\s*mcg\b", r"\1 microgram", spoken_name, flags=re.I)

        # Clean English script (no raw DB/scrap labels)
        en_script = f"{spoken_name} is commonly prescribed for the following treatment: {usages['en']}"
        if is_nti:
            en_script += " Please note, this is a sensitive narrow-therapeutic-index medicine, so do not switch brands without your doctor's supervision."
        elif savings_pct > 0:
            en_script += f" By choosing an identical Jan Aushadhi generic equivalent, you can save up to {savings_pct} percent."
        if side_effects_en and "Consult package insert" not in side_effects_en:
            en_script += f" Mild side effects may include {side_effects_en.lower().rstrip('.')}."
        en_script += " Always take this medicine as directed by your doctor."

        # Clean Hindi script
        hi_script = f"यह दवा {canonical_name} है। {usages['hi']}"
        if is_nti:
            hi_script += " ध्यान दें, यह एक संवेदनशील दवा है, इसलिए डॉक्टर की सलाह के बिना इसका ब्रांड न बदलें।"
        elif savings_pct > 0:
            hi_script += f" यदि आप इसका जन औषधि या जेनेरिक विकल्प लेते हैं, तो आप {savings_pct} प्रतिशत तक की बचत कर सकते हैं।"
        if side_effects_hi and "दुष्प्रभावों की जानकारी के लिए" not in side_effects_hi:
            hi_script += f" इसके सामान्य दुष्प्रभावों में {side_effects_hi.rstrip('।')} शामिल हो सकते हैं।"
        hi_script += " कृपया इसे हमेशा अपने डॉक्टर के निर्देशानुसार ही लें।"

        sel_script = usages.get(lang, usages["en"])
        if lang == "en":
            sel_script = en_script
        elif lang == "hi":
            sel_script = hi_script
        else:
            sel_script = f"{canonical_name}: {sel_script}"

        return {
            "en": en_script,
            "hi": hi_script,
            "selected_lang": lang,
            "selected_text": sel_script,
        }

    def semantic_symptom_or_drug_lookup(self, query: str) -> dict[str, str] | None:
        """Offline semantic fallback when user asks about symptoms (e.g. 'acidity', 'fever', 'sugar')."""
        qv = _ngrams(query)
        best_score = 0.0
        best_trans = None
        for _, vec, trans in self.class_vectors:
            sc = _cosine(qv, vec)
            if sc > best_score:
                best_score = sc
                best_trans = trans
        return best_trans if best_score >= 0.12 else None


offline_slm = OfflineClinicalSLM()
