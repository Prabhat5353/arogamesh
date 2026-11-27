"""
ArogyaMesh Local Bootstrap Builder
Builds normalized medicines.db (with RxNorm/OpenFDA enrichment + PMBJP Jan Aushadhi generics + DDI rules + Lab ranges)
and trains a lightweight custom spaCy Pharmaceutical NER model into ../ml-vision-service/models/.
"""

import hashlib
import json
import os
import random
import sqlite3
from pathlib import Path

import httpx
import spacy
from spacy.training import Example

ROOT_DIR = Path(__file__).resolve().parent.parent
MODELS_DIR = ROOT_DIR / "ml-vision-service" / "models"
MODELS_DIR.mkdir(parents=True, exist_ok=True)
DB_PATH = MODELS_DIR / "medicines.db"
NER_OUT = MODELS_DIR / "ner_model_best"


def canonical_salt_hash(salts_str: str, release_type: str = "IR") -> str:
    """Deterministic SHA-256 hash of sorted canonical salt+strength + release profile."""
    parts = [p.strip().lower() for p in salts_str.split("+") if p.strip()]
    parts.sort()
    key = f"{' + '.join(parts)}|{release_type.strip().upper()}"
    return hashlib.sha256(key.encode("utf-8")).hexdigest()[:16]


CURATED_SALTS = [
    {
        "canonical_name": "Telmisartan 40mg",
        "release_type": "IR",
        "is_nti": 0,
        "purpose_en": "Controls high blood pressure (hypertension) and protects kidneys and heart.",
        "purpose_hi": "उच्च रक्तचाप (हाई बीपी) को नियंत्रित करता है और हृदय व गुर्दे की रक्षा करता है।",
        "side_effects_en": "Dizziness, mild back pain, sinus congestion.",
        "side_effects_hi": "चक्कर आना, हल्का कमर दर्द, नाक बंद होना।",
        "contraindications_en": "Avoid during pregnancy; caution in severe kidney or liver disease.",
    },
    {
        "canonical_name": "Telmisartan 40mg + Amlodipine 5mg",
        "release_type": "IR",
        "is_nti": 0,
        "purpose_en": "Dual-action blood pressure medicine relaxing blood vessels.",
        "purpose_hi": "रक्त वाहिकाओं को आराम देकर हाई ब्लड प्रेशर को नियंत्रित करने की दोहरी दवा।",
        "side_effects_en": "Ankle swelling, dizziness, flushing.",
        "side_effects_hi": "टखनों में सूजन, चक्कर आना, चेहरे पर लालिमा।",
        "contraindications_en": "Avoid in pregnancy and severe aortic stenosis.",
    },
    {
        "canonical_name": "Metformin 500mg",
        "release_type": "SR",
        "is_nti": 0,
        "purpose_en": "Sustained-release medicine to control blood sugar in Type 2 Diabetes.",
        "purpose_hi": "टाइप 2 मधुमेह (शुगर) में ब्लड शुगर को धीरे-धीरे नियंत्रित करने की दवा।",
        "side_effects_en": "Mild stomach upset, nausea, metallic taste.",
        "side_effects_hi": "हल्का पेट खराब, मतली, मुंह का स्वाद बदलना।",
        "contraindications_en": "Avoid in severe kidney impairment (eGFR < 30) or metabolic acidosis.",
    },
    {
        "canonical_name": "Metformin 500mg",
        "release_type": "IR",
        "is_nti": 0,
        "purpose_en": "Immediate-release medicine to lower blood sugar in Type 2 Diabetes.",
        "purpose_hi": "टाइप 2 डायबिटीज में ब्लड शुगर कम करने की तुरंत असर करने वाली दवा।",
        "side_effects_en": "Stomach upset, diarrhea, nausea (take with meals).",
        "side_effects_hi": "पेट खराब, दस्त, मतली (भोजन के साथ लें)।",
        "contraindications_en": "Avoid in severe kidney disease or before contrast dye scans.",
    },
    {
        "canonical_name": "Atorvastatin 10mg",
        "release_type": "IR",
        "is_nti": 0,
        "purpose_en": "Lowers bad cholesterol (LDL) and triglycerides to prevent heart attack and stroke.",
        "purpose_hi": "खराब कोलेस्ट्रॉल (LDL) कम करके हार्ट अटैक और स्ट्रोक से बचाता है।",
        "side_effects_en": "Mild muscle ache, headache, indigestion.",
        "side_effects_hi": "मांसपेशियों में हल्का दर्द, सिरदर्द, अपच।",
        "contraindications_en": "Avoid in active liver disease and pregnancy.",
    },
    {
        "canonical_name": "Atorvastatin 20mg",
        "release_type": "IR",
        "is_nti": 0,
        "purpose_en": "Higher-strength statin to lower LDL cholesterol and stabilize heart plaque.",
        "purpose_hi": "कोलेस्ट्रॉल और हृदय की नसों में जमाव को कम करने की दवा।",
        "side_effects_en": "Muscle soreness, joint pain, mild nausea.",
        "side_effects_hi": "मांसपेशियों में दर्द, जोड़ों में दर्द, हल्की मतली।",
        "contraindications_en": "Avoid in active liver disease and pregnancy.",
    },
    {
        "canonical_name": "Paracetamol 650mg",
        "release_type": "IR",
        "is_nti": 0,
        "purpose_en": "Reduces fever and relieves mild-to-moderate pain (headache, body ache).",
        "purpose_hi": "बुखार कम करने और सिरदर्द व शरीर दर्द से राहत देने की दवा।",
        "side_effects_en": "Generally well tolerated; rare rash.",
        "side_effects_hi": "आमतौर पर सुरक्षित; कभी-कभी त्वचा पर दाने।",
        "contraindications_en": "Do not exceed 4g/day; caution in severe liver disease or alcohol use.",
    },
    {
        "canonical_name": "Amoxicillin 500mg + Clavulanic Acid 125mg",
        "release_type": "IR",
        "is_nti": 0,
        "purpose_en": "Broad-spectrum antibiotic for bacterial infections (throat, ear, chest, UTI).",
        "purpose_hi": "बैक्टीरियल संक्रमण (गले, कान, छाती, यूरिन इंफेक्शन) के लिए एंटीबायोटिक।",
        "side_effects_en": "Loose motions, mild nausea, gastric discomfort.",
        "side_effects_hi": "दस्त, हल्की मतली, पेट में गैस।",
        "contraindications_en": "Avoid if allergic to penicillin antibiotics.",
    },
    {
        "canonical_name": "Pantoprazole 40mg",
        "release_type": "ER",
        "is_nti": 0,
        "purpose_en": "Reduces stomach acid; treats acidity, GERD, and gastric ulcers.",
        "purpose_hi": "पेट के एसिड को कम करता है; गैस, जलन और अल्सर के इलाज के लिए।",
        "side_effects_en": "Headache, mild bloating.",
        "side_effects_hi": "सिरदर्द, हल्का पेट फूलना।",
        "contraindications_en": "Long-term use may lower Vitamin B12 and magnesium.",
    },
    {
        "canonical_name": "Azithromycin 500mg",
        "release_type": "IR",
        "is_nti": 0,
        "purpose_en": "Macrolide antibiotic for respiratory, throat, and skin bacterial infections.",
        "purpose_hi": "श्वसन, गले और त्वचा के बैक्टीरियल संक्रमण के लिए एंटीबायोटिक।",
        "side_effects_en": "Stomach cramps, diarrhea, nausea.",
        "side_effects_hi": "पेट में मरोड़, दस्त, मतली।",
        "contraindications_en": "Caution in heart rhythm disorders (QT prolongation) and liver disease.",
    },
    {
        "canonical_name": "Warfarin 5mg",
        "release_type": "IR",
        "is_nti": 1,
        "purpose_en": "Blood thinner (anticoagulant) to prevent dangerous blood clots.",
        "purpose_hi": "खून को पतला करने वाली दवा, जो खतरनाक थक्के बनने से रोकती है।",
        "side_effects_en": "Easy bruising, nosebleeds, prolonged bleeding.",
        "side_effects_hi": "आसानी से नील पड़ना, नाक से खून आना, अधिक रक्तस्राव।",
        "contraindications_en": "NTI Drug: Strict INR monitoring required. Avoid in active bleeding or pregnancy.",
    },
    {
        "canonical_name": "Levothyroxine 50mcg",
        "release_type": "IR",
        "is_nti": 1,
        "purpose_en": "Thyroid hormone replacement for hypothyroidism (underactive thyroid).",
        "purpose_hi": "हाइपोथायरायडिज्म (थायरॉइड की कमी) के इलाज के लिए हार्मोन दवा।",
        "side_effects_en": "Palpitations or weight loss if dose is too high.",
        "side_effects_hi": "खुराक अधिक होने पर दिल की धड़कन तेज होना या वजन घटना।",
        "contraindications_en": "NTI Drug: Take on empty stomach. Do not switch brands without TSH check.",
    },
    {
        "canonical_name": "Carbamazepine 200mg",
        "release_type": "CR",
        "is_nti": 1,
        "purpose_en": "Controls seizures (epilepsy) and nerve pain (trigeminal neuralgia).",
        "purpose_hi": "मिर्गी के दौरे और नसों के दर्द को नियंत्रित करने की दवा।",
        "side_effects_en": "Drowsiness, dizziness, unsteadiness.",
        "side_effects_hi": "नींद आना, चक्कर आना, अस्थिरता।",
        "contraindications_en": "NTI Drug: Do not switch brands abruptly; monitor blood counts.",
    },
    {
        "canonical_name": "Clopidogrel 75mg",
        "release_type": "IR",
        "is_nti": 0,
        "purpose_en": "Antiplatelet blood thinner to prevent heart attacks and stent clots.",
        "purpose_hi": "हार्ट अटैक और स्टेंट में थक्के रोकने के लिए खून पतला करने की दवा।",
        "side_effects_en": "Bruising, mild stomach upset.",
        "side_effects_hi": "नील पड़ना, हल्का पेट दर्द।",
        "contraindications_en": "Avoid in active bleeding; do not combine with NSAIDs without doctor advice.",
    },
    {
        "canonical_name": "Ibuprofen 400mg",
        "release_type": "IR",
        "is_nti": 0,
        "purpose_en": "NSAID painkiller and anti-inflammatory for joint, tooth, and muscle pain.",
        "purpose_hi": "जोड़ों, दांत और मांसपेशियों के दर्द व सूजन को कम करने की दवा।",
        "side_effects_en": "Acidity, stomach irritation, kidney strain on prolonged use.",
        "side_effects_hi": "एसिडिटी, पेट में जलन, लंबे समय तक लेने पर किडनी पर असर।",
        "contraindications_en": "Avoid with blood thinners, stomach ulcers, or kidney disease.",
    },
    {
        "canonical_name": "Aspirin 75mg",
        "release_type": "EC",
        "is_nti": 0,
        "purpose_en": "Low-dose blood thinner for heart protection.",
        "purpose_hi": "हृदय की सुरक्षा के लिए कम खुराक वाली खून पतला करने की दवा।",
        "side_effects_en": "Gastric irritation, easy bruising.",
        "side_effects_hi": "पेट में जलन, आसानी से नील पड़ना।",
        "contraindications_en": "Avoid in active peptic ulcer or bleeding disorders.",
    },
    {
        "canonical_name": "Amlodipine 5mg",
        "release_type": "IR",
        "is_nti": 0,
        "purpose_en": "Calcium channel blocker for high blood pressure and chest pain (angina).",
        "purpose_hi": "हाई ब्लड प्रेशर और सीने के दर्द (एंजाइना) के इलाज की दवा।",
        "side_effects_en": "Swelling in ankles/feet, mild dizziness.",
        "side_effects_hi": "पैरों/टखनों में सूजन, हल्का चक्कर।",
        "contraindications_en": "Caution in severe low blood pressure.",
    },
    {
        "canonical_name": "Glimepiride 2mg",
        "release_type": "IR",
        "is_nti": 0,
        "purpose_en": "Stimulates insulin release to lower blood sugar in Type 2 Diabetes.",
        "purpose_hi": "टाइप 2 डायबिटीज में इंसुलिन बढ़ाकर शुगर कम करने की दवा।",
        "side_effects_en": "Low blood sugar (hypoglycemia) if meals are skipped.",
        "side_effects_hi": "भोजन छोड़ने पर शुगर का स्तर बहुत कम (हाइपोग्लाइसीमिया) हो सकता है।",
        "contraindications_en": "Avoid in Type 1 Diabetes or severe kidney/liver failure.",
    },
    {
        "canonical_name": "Cetirizine 10mg",
        "release_type": "IR",
        "is_nti": 0,
        "purpose_en": "Antihistamine for allergies, sneezing, runny nose, and skin itching.",
        "purpose_hi": "एलर्जी, छींक, नाक बहना और त्वचा की खुजली से राहत।",
        "side_effects_en": "Mild drowsiness, dry mouth.",
        "side_effects_hi": "हल्की नींद आना, मुंह सूखना।",
        "contraindications_en": "Caution when driving if drowsy; adjust dose in kidney disease.",
    },
    {
        "canonical_name": "Losartan 50mg",
        "release_type": "IR",
        "is_nti": 0,
        "purpose_en": "Controls high blood pressure and protects kidneys in diabetes.",
        "purpose_hi": "हाई बीपी को नियंत्रित करता है और डायबिटीज में किडनी की रक्षा करता है।",
        "side_effects_en": "Dizziness, mild fatigue.",
        "side_effects_hi": "चक्कर आना, हल्की थकान।",
        "contraindications_en": "Avoid in pregnancy.",
    },
]

CURATED_MEDICINES = [
    # Branded vs Jan Aushadhi & Generic pairs
    ("Telma 40", "Glenmark Pharmaceuticals", "Telmisartan 40mg", "Tablet", "IR", 15, 184.50, 0, ""),
    ("Telmikind 40", "Mankind Pharma", "Telmisartan 40mg", "Tablet", "IR", 10, 62.00, 0, ""),
    ("Jan Aushadhi Telmisartan 40mg", "BPPI / PMBJP", "Telmisartan 40mg", "Tablet", "IR", 10, 14.00, 1, "PMBJP-0412"),

    ("Telma AM", "Glenmark Pharmaceuticals", "Telmisartan 40mg + Amlodipine 5mg", "Tablet", "IR", 15, 298.00, 0, ""),
    ("Tazloc AM", "USV Pvt Ltd", "Telmisartan 40mg + Amlodipine 5mg", "Tablet", "IR", 15, 245.00, 0, ""),
    ("Jan Aushadhi Telmisartan + Amlodipine", "BPPI / PMBJP", "Telmisartan 40mg + Amlodipine 5mg", "Tablet", "IR", 10, 22.00, 1, "PMBJP-0418"),

    ("Glycomet-SR 500", "USV Pvt Ltd", "Metformin 500mg", "Tablet", "SR", 20, 48.00, 0, ""),
    ("Gluconorm-SR 500", "Lupin Ltd", "Metformin 500mg", "Tablet", "SR", 15, 42.00, 0, ""),
    ("Jan Aushadhi Metformin SR 500mg", "BPPI / PMBJP", "Metformin 500mg", "Tablet", "SR", 10, 9.00, 1, "PMBJP-0205"),

    ("Glycomet 500", "USV Pvt Ltd", "Metformin 500mg", "Tablet", "IR", 10, 21.00, 0, ""),
    ("Jan Aushadhi Metformin 500mg", "BPPI / PMBJP", "Metformin 500mg", "Tablet", "IR", 10, 6.50, 1, "PMBJP-0204"),

    ("Atorva 10", "Zydus Cadila", "Atorvastatin 10mg", "Tablet", "IR", 15, 112.00, 0, ""),
    ("Lipitor 10", "Pfizer", "Atorvastatin 10mg", "Tablet", "IR", 10, 185.00, 0, ""),
    ("Jan Aushadhi Atorvastatin 10mg", "BPPI / PMBJP", "Atorvastatin 10mg", "Tablet", "IR", 10, 11.00, 1, "PMBJP-0115"),

    ("Atorva 20", "Zydus Cadila", "Atorvastatin 20mg", "Tablet", "IR", 15, 215.00, 0, ""),
    ("Jan Aushadhi Atorvastatin 20mg", "BPPI / PMBJP", "Atorvastatin 20mg", "Tablet", "IR", 10, 18.00, 1, "PMBJP-0116"),

    ("Dolo 650", "Micro Labs Ltd", "Paracetamol 650mg", "Tablet", "IR", 15, 33.75, 0, ""),
    ("Calpol 650", "GSK", "Paracetamol 650mg", "Tablet", "IR", 15, 35.00, 0, ""),
    ("Jan Aushadhi Paracetamol 650mg", "BPPI / PMBJP", "Paracetamol 650mg", "Tablet", "IR", 10, 7.50, 1, "PMBJP-0018"),

    ("Augmentin 625 Duo", "GSK", "Amoxicillin 500mg + Clavulanic Acid 125mg", "Tablet", "IR", 10, 223.00, 0, ""),
    ("Moxikind-CV 625", "Mankind Pharma", "Amoxicillin 500mg + Clavulanic Acid 125mg", "Tablet", "IR", 10, 185.00, 0, ""),
    ("Jan Aushadhi Amoxycillin + Clavulanic 625", "BPPI / PMBJP", "Amoxicillin 500mg + Clavulanic Acid 125mg", "Tablet", "IR", 6, 42.00, 1, "PMBJP-0042"),

    ("Pan 40", "Alkem Laboratories", "Pantoprazole 40mg", "Tablet", "ER", 15, 165.00, 0, ""),
    ("Pantocid 40", "Sun Pharma", "Pantoprazole 40mg", "Tablet", "ER", 15, 158.00, 0, ""),
    ("Jan Aushadhi Pantoprazole 40mg", "BPPI / PMBJP", "Pantoprazole 40mg", "Tablet", "ER", 10, 12.00, 1, "PMBJP-0310"),

    ("Azithral 500", "Alembic Pharma", "Azithromycin 500mg", "Tablet", "IR", 5, 119.00, 0, ""),
    ("Jan Aushadhi Azithromycin 500mg", "BPPI / PMBJP", "Azithromycin 500mg", "Tablet", "IR", 5, 32.00, 1, "PMBJP-0055"),

    ("Warf 5", "Cipla Ltd", "Warfarin 5mg", "Tablet", "IR", 30, 88.00, 0, ""),
    ("Jan Aushadhi Warfarin 5mg", "BPPI / PMBJP", "Warfarin 5mg", "Tablet", "IR", 10, 12.00, 1, "PMBJP-0510"),

    ("Thyronorm 50mcg", "Abbott India", "Levothyroxine 50mcg", "Tablet", "IR", 120, 210.00, 0, ""),
    ("Eltroxin 50mcg", "GSK", "Levothyroxine 50mcg", "Tablet", "IR", 120, 195.00, 0, ""),
    ("Jan Aushadhi Levothyroxine 50mcg", "BPPI / PMBJP", "Levothyroxine 50mcg", "Tablet", "IR", 100, 38.00, 1, "PMBJP-0602"),

    ("Tegretol CR 200", "Novartis", "Carbamazepine 200mg", "Tablet", "CR", 10, 42.00, 0, ""),
    ("Jan Aushadhi Carbamazepine CR 200", "BPPI / PMBJP", "Carbamazepine 200mg", "Tablet", "CR", 10, 14.00, 1, "PMBJP-0701"),

    ("Clopilet 75", "Sun Pharma", "Clopidogrel 75mg", "Tablet", "IR", 15, 138.00, 0, ""),
    ("Jan Aushadhi Clopidogrel 75mg", "BPPI / PMBJP", "Clopidogrel 75mg", "Tablet", "IR", 10, 15.00, 1, "PMBJP-0130"),

    ("Brufen 400", "Abbott India", "Ibuprofen 400mg", "Tablet", "IR", 15, 29.00, 0, ""),
    ("Jan Aushadhi Ibuprofen 400mg", "BPPI / PMBJP", "Ibuprofen 400mg", "Tablet", "IR", 10, 8.00, 1, "PMBJP-0022"),

    ("Ecosprin 75", "USV Pvt Ltd", "Aspirin 75mg", "Tablet", "EC", 14, 5.50, 0, ""),
    ("Jan Aushadhi Aspirin 75mg", "BPPI / PMBJP", "Aspirin 75mg", "Tablet", "EC", 14, 3.00, 1, "PMBJP-0102"),

    ("Amlong 5", "Micro Labs Ltd", "Amlodipine 5mg", "Tablet", "IR", 15, 45.00, 0, ""),
    ("Jan Aushadhi Amlodipine 5mg", "BPPI / PMBJP", "Amlodipine 5mg", "Tablet", "IR", 10, 5.50, 1, "PMBJP-0401"),

    ("Amaryl 2mg", "Sanofi India", "Glimepiride 2mg", "Tablet", "IR", 15, 198.00, 0, ""),
    ("Jan Aushadhi Glimepiride 2mg", "BPPI / PMBJP", "Glimepiride 2mg", "Tablet", "IR", 10, 11.00, 1, "PMBJP-0212"),

    ("Cetzine 10", "Dr. Reddy's", "Cetirizine 10mg", "Tablet", "IR", 10, 22.00, 0, ""),
    ("Jan Aushadhi Cetirizine 10mg", "BPPI / PMBJP", "Cetirizine 10mg", "Tablet", "IR", 10, 4.50, 1, "PMBJP-0801"),

    ("Losar 50", "Unichem Labs", "Losartan 50mg", "Tablet", "IR", 15, 118.00, 0, ""),
    ("Jan Aushadhi Losartan 50mg", "BPPI / PMBJP", "Losartan 50mg", "Tablet", "IR", 10, 13.00, 1, "PMBJP-0420"),
]

DDI_RULES = [
    ("warfarin", "ibuprofen", "Contraindicated",
     "Combining Warfarin with Ibuprofen severely increases the risk of life-threatening gastrointestinal and internal bleeding.",
     "वारफेरिन और इबुप्रोफेन को एक साथ लेने से पेट और शरीर के अंदर गंभीर रक्तस्राव का खतरा कई गुना बढ़ जाता है।",
     "Do NOT take Ibuprofen with Warfarin. Ask your doctor for Paracetamol if pain relief is needed.",
     "वारफेरिन के साथ इबुप्रोफेन न लें। दर्द के लिए डॉक्टर से पैरासिटामोल के बारे में पूछें।"),
    ("warfarin", "aspirin", "Contraindicated",
     "Dual blood-thinning effect dramatically elevates hemorrhage risk.",
     "दो खून पतला करने वाली दवाएं एक साथ लेने से भारी रक्तस्राव का खतरा बहुत बढ़ जाता है।",
     "Only combine under strict cardiologist/hematologist supervision with frequent INR checks.",
     "केवल हृदय रोग विशेषज्ञ की देखरेख और नियमित INR जांच के साथ ही लें।"),
    ("clopidogrel", "ibuprofen", "Major",
     "NSAIDs like Ibuprofen increase bleeding risk and may reduce Clopidogrel's heart-protective effect.",
     "इबुप्रोफेन जैसी दर्द निवारक दवाएं क्लोपिडोग्रेल के साथ लेने पर रक्तस्राव का खतरा बढ़ाती हैं।",
     "Avoid NSAIDs; consult your physician for safer pain alternatives.",
     "दर्द निवारक NSAID दवाओं से बचें; सुरक्षित विकल्प के लिए डॉक्टर से सलाह लें।"),
    ("clopidogrel", "pantoprazole", "Moderate",
     "Certain PPIs can modestly alter antiplatelet activation; Pantoprazole has minimal effect compared to Omeprazole, but monitor.",
     "कुछ एसिडिटी की दवाएं क्लोपिडोग्रेल के असर को थोड़ा प्रभावित कर सकती हैं।",
     "Space doses or confirm with your cardiologist.",
     "दवाओं के बीच समय का अंतर रखें या अपने डॉक्टर से पुष्टि करें।"),
    ("telmisartan", "ibuprofen", "Major",
     "NSAIDs reduce blood pressure control of Telmisartan and can cause acute kidney injury ('Triple Whammy' risk).",
     "इबुप्रोफेन टेलमीसार्टन के बीपी नियंत्रण को कम करता है और किडनी पर दबाव डाल सकता है।",
     "Avoid regular Ibuprofen use; monitor blood pressure and kidney function.",
     "नियमित रूप से इबुप्रोफेन न लें; बीपी और किडनी की जांच कराएं।"),
    ("losartan", "ibuprofen", "Major",
     "NSAIDs blunt Losartan's antihypertensive effect and increase risk of kidney strain.",
     "इबुप्रोफेन लोसार्टन का असर कम करता है और किडनी को नुकसान पहुंचा सकता है।",
     "Use Paracetamol for occasional pain after consulting your doctor.",
     "दर्द के लिए डॉक्टर की सलाह से पैरासिटामोल का उपयोग करें।"),
    ("telmisartan", "losartan", "Contraindicated",
     "Duplicate Angiotensin Receptor Blocker (ARB) therapy risks severe hypotension, high potassium, and kidney failure.",
     "एक ही वर्ग की दो बीपी दवाएं (टेलमीसार्टन + लोसार्टन) एक साथ लेने से बीपी खतरनाक रूप से गिर सकता है और किडनी खराब हो सकती है।",
     "Never take two ARBs together. Stop duplicate therapy immediately and contact your doctor.",
     "दोनों दवाएं एक साथ न लें। तुरंत अपने डॉक्टर से संपर्क करें।"),
    ("metformin", "glimepiride", "Moderate",
     "Combined blood-sugar lowering increases risk of hypoglycemia (low blood sugar) if meals are delayed.",
     "दोनों शुगर की दवाएं एक साथ लेने पर खाना देर से खाने से शुगर बहुत कम हो सकता है।",
     "Take with meals and carry glucose/sugar for dizziness or sweating.",
     "भोजन के साथ लें और चक्कर या पसीना आने पर तुरंत ग्लूकोज लें।"),
]

LAB_RANGES = [
    ("HbA1c", "Glycated Hemoglobin (HbA1c)", "%", 4.0, 5.6, 3.5, 9.0,
     "Elevated HbA1c indicates average blood sugar over the past 3 months is above normal (Diabetes >= 6.5%).",
     "बढ़ा हुआ HbA1c दर्शाता है कि पिछले 3 महीनों का औसत ब्लड शुगर सामान्य से अधिक है (6.5% या अधिक मधुमेह का संकेत है)।",
     "Below normal range; evaluate for anemia or frequent low blood sugar.",
     "सामान्य से कम; एनीमिया या बार-बार शुगर कम होने की जांच कराएं।"),
    ("Hemoglobin", "Hemoglobin (Hb)", "g/dL", 12.0, 17.5, 7.0, 20.0,
     "High hemoglobin may indicate dehydration or polycythemia.",
     "अधिक हीमोग्लोबिन पानी की कमी या अन्य कारणों का संकेत हो सकता है।",
     "Low hemoglobin indicates anemia (weakness, fatigue). Check iron, B12, and diet.",
     "कम हीमोग्लोबिन खून की कमी (एनीमिया) का संकेत है। आयरन और विटामिन B12 की जांच कराएं।"),
    ("LDL", "LDL Cholesterol (Bad Cholesterol)", "mg/dL", 0.0, 100.0, 0.0, 190.0,
     "High LDL cholesterol increases risk of artery blockage and heart disease.",
     "बढ़ा हुआ LDL (खराब कोलेस्ट्रॉल) नसों में रुकावट और हृदय रोग का खतरा बढ़ाता है।",
     "Optimal low LDL.",
     "सामान्य स्तर।"),
    ("Creatinine", "Serum Creatinine", "mg/dL", 0.6, 1.3, 0.3, 3.0,
     "Elevated creatinine may indicate reduced kidney filtration; review nephrotoxic drugs (NSAIDs).",
     "बढ़ा हुआ क्रिएटिनिन किडनी के कामकाज में कमी का संकेत हो सकता है; दर्द निवारक दवाओं से बचें।",
     "Low creatinine is usually benign (low muscle mass).",
     "कम क्रिएटिनिन आमतौर पर चिंताजनक नहीं होता।"),
    ("TSH", "Thyroid Stimulating Hormone (TSH)", "mIU/L", 0.4, 4.5, 0.1, 10.0,
     "High TSH suggests an underactive thyroid (Hypothyroidism).",
     "बढ़ा हुआ TSH कम सक्रिय थायरॉइड (हाइपोथायरायडिज्म) का संकेत देता है।",
     "Low TSH suggests an overactive thyroid (Hyperthyroidism) or excess thyroid dose.",
     "कम TSH अधिक सक्रिय थायरॉइड या दवा की अधिक खुराक का संकेत है।"),
]


def enrich_with_rxnorm(canonical_name: str) -> str:
    """Best-effort free NIH RxNorm lookup for primary salt."""
    primary = canonical_name.split("+")[0].strip().split()[0]
    try:
        r = httpx.get(
            f"https://rxnav.nlm.nih.gov/REST/rxcui.json?name={primary}",
            timeout=3.0,
        )
        if r.status_code == 200:
            ids = r.json().get("idGroup", {}).get("rxnormId", [])
            if ids:
                return str(ids[0])
    except Exception:
        pass
    return ""


def build_database():
    if DB_PATH.exists():
        DB_PATH.unlink()
    conn = sqlite3.connect(DB_PATH)
    cur = conn.cursor()

    cur.executescript(
        """
        CREATE TABLE salts (
            salt_hash TEXT PRIMARY KEY,
            canonical_name TEXT NOT NULL,
            release_type TEXT NOT NULL,
            is_nti INTEGER NOT NULL DEFAULT 0,
            purpose_en TEXT NOT NULL,
            purpose_hi TEXT NOT NULL,
            side_effects_en TEXT NOT NULL,
            side_effects_hi TEXT NOT NULL,
            contraindications_en TEXT NOT NULL,
            rxnorm_cui TEXT DEFAULT ''
        );

        CREATE TABLE medicines (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            brand_name TEXT NOT NULL,
            manufacturer TEXT NOT NULL,
            salt_hash TEXT NOT NULL,
            dosage_form TEXT NOT NULL,
            release_type TEXT NOT NULL,
            pack_size INTEGER NOT NULL,
            mrp_inr REAL NOT NULL,
            unit_price_inr REAL NOT NULL,
            is_jan_aushadhi INTEGER NOT NULL DEFAULT 0,
            jan_aushadhi_code TEXT DEFAULT '',
            FOREIGN KEY (salt_hash) REFERENCES salts(salt_hash)
        );

        CREATE INDEX idx_med_salt_hash ON medicines(salt_hash);
        CREATE INDEX idx_med_brand ON medicines(brand_name);
        CREATE INDEX idx_med_ja ON medicines(is_jan_aushadhi);

        CREATE TABLE ddi_rules (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            salt_a TEXT NOT NULL,
            salt_b TEXT NOT NULL,
            severity TEXT NOT NULL,
            mechanism_en TEXT NOT NULL,
            mechanism_hi TEXT NOT NULL,
            recommendation_en TEXT NOT NULL,
            recommendation_hi TEXT NOT NULL
        );

        CREATE TABLE lab_ranges (
            marker TEXT PRIMARY KEY,
            display_name TEXT NOT NULL,
            unit TEXT NOT NULL,
            min_normal REAL NOT NULL,
            max_normal REAL NOT NULL,
            critical_low REAL NOT NULL,
            critical_high REAL NOT NULL,
            meaning_high_en TEXT NOT NULL,
            meaning_high_hi TEXT NOT NULL,
            meaning_low_en TEXT NOT NULL,
            meaning_low_hi TEXT NOT NULL
        );
        """
    )

    for s in CURATED_SALTS:
        sh = canonical_salt_hash(s["canonical_name"], s["release_type"])
        cui = enrich_with_rxnorm(s["canonical_name"])
        cur.execute(
            """
            INSERT OR REPLACE INTO salts
            (salt_hash, canonical_name, release_type, is_nti, purpose_en, purpose_hi,
             side_effects_en, side_effects_hi, contraindications_en, rxnorm_cui)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                sh,
                s["canonical_name"],
                s["release_type"],
                s["is_nti"],
                s["purpose_en"],
                s["purpose_hi"],
                s["side_effects_en"],
                s["side_effects_hi"],
                s["contraindications_en"],
                cui,
            ),
        )

    for brand, mfg, canon, form, rel, pack, mrp, is_ja, ja_code in CURATED_MEDICINES:
        sh = canonical_salt_hash(canon, rel)
        unit_price = round(mrp / max(pack, 1), 2)
        cur.execute(
            """
            INSERT INTO medicines
            (brand_name, manufacturer, salt_hash, dosage_form, release_type, pack_size,
             mrp_inr, unit_price_inr, is_jan_aushadhi, jan_aushadhi_code)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (brand, mfg, sh, form, rel, pack, mrp, unit_price, is_ja, ja_code),
        )

    for rule in DDI_RULES:
        cur.execute(
            """
            INSERT INTO ddi_rules
            (salt_a, salt_b, severity, mechanism_en, mechanism_hi, recommendation_en, recommendation_hi)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            rule,
        )

    for lab in LAB_RANGES:
        cur.execute(
            """
            INSERT INTO lab_ranges
            (marker, display_name, unit, min_normal, max_normal, critical_low, critical_high,
             meaning_high_en, meaning_high_hi, meaning_low_en, meaning_low_hi)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            lab,
        )

    conn.commit()
    conn.close()
    print(f"[OK] Built SQLite database at {DB_PATH} ({DB_PATH.stat().st_size / 1024:.1f} KB)")


def add_ocr_noise(text: str) -> str:
    """Simulate aluminum blister-pack OCR artifacts."""
    if random.random() < 0.2:
        text = text.replace("mg", "rng")
    if random.random() < 0.15:
        text = text.replace("0", "O")
    if random.random() < 0.15:
        text = text.replace("IP", "1P")
    return text


def train_spacy_ner(n_samples: int = 1800):
    """Train a lightweight custom spaCy Pharmaceutical NER model for strip text."""
    salts = [
        "Telmisartan", "Amlodipine", "Metformin", "Atorvastatin", "Paracetamol",
        "Amoxicillin", "Clavulanic Acid", "Pantoprazole", "Azithromycin",
        "Warfarin", "Levothyroxine", "Carbamazepine", "Clopidogrel",
        "Ibuprofen", "Aspirin", "Glimepiride", "Cetirizine", "Losartan",
    ]
    strengths = ["40mg", "5mg", "500mg", "10mg", "20mg", "650mg", "125mg", "50mcg", "200mg", "75mg", "400mg", "2mg"]
    forms = ["Tablets", "Tablet", "Capsules", "Capsule", "Syrup", "Injection"]
    releases = ["IP", "SR", "ER", "XR", "CR", "EC"]
    mrps = ["184.50", "48.00", "33.75", "223.00", "165.00", "112.00", "42.00", "298.00"]

    nlp = spacy.blank("en")
    ner = nlp.add_pipe("ner")
    for label in ["SALT_NAME", "STRENGTH", "DOSAGE_FORM", "RELEASE_TYPE", "MRP"]:
        ner.add_label(label)

    train_data = []
    for _ in range(n_samples):
        s1 = random.choice(salts)
        st1 = random.choice(strengths)
        form = random.choice(forms)
        rel = random.choice(releases)
        mrp = random.choice(mrps)

        # Build clean string with exact character offsets
        parts = []
        entities = []
        cursor = 0

        def append_tok(tok, label=None):
            nonlocal cursor
            if parts:
                parts.append(" ")
                cursor += 1
            start = cursor
            parts.append(tok)
            cursor += len(tok)
            if label:
                entities.append((start, cursor, label))

        append_tok("Rx")
        append_tok(s1, "SALT_NAME")
        append_tok(st1, "STRENGTH")
        if random.random() < 0.4:
            s2 = random.choice([s for s in salts if s != s1])
            st2 = random.choice(strengths)
            append_tok("+")
            append_tok(s2, "SALT_NAME")
            append_tok(st2, "STRENGTH")
        append_tok(rel, "RELEASE_TYPE")
        append_tok(form, "DOSAGE_FORM")
        append_tok("MRP Rs.")
        append_tok(mrp, "MRP")

        text = "".join(parts)
        train_data.append((text, {"entities": entities}))

    optimizer = nlp.initialize()
    random.seed(42)
    for epoch in range(8):
        random.shuffle(train_data)
        losses = {}
        for i in range(0, len(train_data), 64):
            batch = train_data[i : i + 64]
            examples = [Example.from_dict(nlp.make_doc(t), ann) for t, ann in batch]
            nlp.update(examples, sgd=optimizer, drop=0.2, losses=losses)
        print(f"  Epoch {epoch + 1}/8 - loss: {losses.get('ner', 0.0):.2f}")

    if NER_OUT.exists():
        import shutil
        shutil.rmtree(NER_OUT)
    nlp.to_disk(NER_OUT)
    print(f"[OK] Saved custom spaCy Pharma NER model to {NER_OUT}")


if __name__ == "__main__":
    build_database()
    train_spacy_ner()
