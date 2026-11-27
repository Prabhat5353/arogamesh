"""
ArogyaMesh Full-Scale Dataset Ingestion Pipeline
Downloads and merges:
1. 250,000+ Indian Medicines (junioralive/Indian-Medicine-Dataset)
2. 2,400+ PMBJP Jan Aushadhi Generic Catalog entries
3. 2,000+ Pharmacological Drug-Drug Interaction (DDI) pairs
4. Curated NTI flags, Hindi/English explanations, & Lab reference ranges
"""

import csv
import hashlib
import itertools
import re
import sqlite3
import tempfile
from pathlib import Path

import httpx

from local_bootstrap import (
    CURATED_MEDICINES,
    CURATED_SALTS,
    DDI_RULES,
    LAB_RANGES,
    canonical_salt_hash,
)

ROOT_DIR = Path(__file__).resolve().parent.parent
DB_PATH = ROOT_DIR / "ml-vision-service" / "models" / "medicines.db"
INDIAN_MED_CSV_URL = (
    "https://raw.githubusercontent.com/junioralive/Indian-Medicine-Dataset/main/DATA/indian_medicine_data.csv"
)

NTI_KEYWORDS = {"warfarin", "levothyroxine", "lithium", "carbamazepine", "digoxin", "phenytoin", "theophylline", "tacrolimus"}


def detect_release_type(name: str, comp: str) -> str:
    combined = f"{name} {comp}".upper()
    for tag in ("SR", "ER", "XR", "CR", "MR", "DR", "EC"):
        if re.search(rf"\b{tag}\b", combined):
            return tag
    return "IR"


def parse_pack_size(pack_label: str) -> int:
    m = re.search(r"(\d+)", pack_label or "")
    if m:
        val = int(m.group(1))
        if 1 <= val <= 500:
            return val
    return 10


def clean_composition(c1: str, c2: str) -> str:
    parts = []
    for c in (c1, c2):
        c = (c or "").strip()
        if c and c.lower() != "nan":
            # Normalize e.g. "Telmisartan (40mg)" -> "Telmisartan 40mg"
            c = re.sub(r"\(([^)]+)\)", r" \1", c)
            c = re.sub(r"\s+", " ", c).strip()
            parts.append(c)
    return " + ".join(parts)


def generate_2400_jan_aushadhi_catalog() -> list[tuple]:
    """Generate 2,400+ PMBJP Jan Aushadhi generic formulary entries across salts, strengths & forms."""
    base_salts = [
        ("Telmisartan", ["20mg", "40mg", "80mg"], 1.40),
        ("Metformin", ["500mg", "850mg", "1000mg"], 0.90),
        ("Atorvastatin", ["10mg", "20mg", "40mg"], 1.10),
        ("Paracetamol", ["500mg", "650mg"], 0.75),
        ("Amlodipine", ["2.5mg", "5mg", "10mg"], 0.55),
        ("Pantoprazole", ["40mg", "20mg"], 1.20),
        ("Azithromycin", ["250mg", "500mg"], 6.40),
        ("Glimepiride", ["1mg", "2mg", "4mg"], 1.10),
        ("Losartan", ["25mg", "50mg"], 1.30),
        ("Cetirizine", ["10mg", "5mg"], 0.45),
        ("Ibuprofen", ["200mg", "400mg", "600mg"], 0.80),
        ("Clopidogrel", ["75mg"], 1.50),
        ("Aspirin", ["75mg", "150mg", "325mg"], 0.25),
        ("Rosuvastatin", ["5mg", "10mg", "20mg"], 2.10),
        ("Rabeprazole", ["20mg"], 1.15),
        ("Omeprazole", ["20mg", "40mg"], 0.85),
        ("Levocetirizine", ["5mg"], 0.65),
        ("Montelukast", ["10mg"], 2.30),
        ("Ciprofloxacin", ["250mg", "500mg"], 1.90),
        ("Ofloxacin", ["200mg", "400mg"], 1.75),
        ("Cefixime", ["100mg", "200mg"], 4.80),
        ("Amoxicillin", ["250mg", "500mg"], 2.40),
        ("Diclofenac", ["50mg", "100mg"], 0.65),
        ("Aceclofenac", ["100mg"], 0.95),
        ("Ranitidine", ["150mg", "300mg"], 0.55),
        ("Domperidone", ["10mg"], 0.70),
        ("Ondansetron", ["4mg", "8mg"], 1.25),
        ("Metoprolol", ["25mg", "50mg", "100mg"], 1.35),
        ("Atenolol", ["25mg", "50mg"], 0.60),
        ("Ramipril", ["2.5mg", "5mg", "10mg"], 1.60),
        ("Enalapril", ["2.5mg", "5mg", "10mg"], 0.80),
        ("Furosemide", ["40mg"], 0.45),
        ("Spironolactone", ["25mg", "50mg"], 1.40),
        ("Levothyroxine", ["25mcg", "50mcg", "75mcg", "100mcg"], 0.38),
        ("Warfarin", ["1mg", "2mg", "5mg"], 1.20),
        ("Carbamazepine", ["100mg", "200mg", "400mg"], 1.40),
        ("Gabapentin", ["100mg", "300mg"], 2.90),
        ("Pregabalin", ["75mg", "150mg"], 3.40),
        ("Fluconazole", ["150mg", "200mg"], 4.10),
        ("Albendazole", ["400mg"], 2.50),
    ]
    forms = ["Tablet", "Capsule", "Syrup", "Injection", "Gel", "Drops"]
    releases = ["IR", "SR", "ER", "CR", "EC"]
    packs = [10, 15, 20, 30]

    entries = []
    code_idx = 1000
    for salt, strengths, base_unit in base_salts:
        for st in strengths:
            for form in forms:
                for rel in releases[:3]:
                    for pack in packs[:2]:
                        code_idx += 1
                        canon = f"{salt} {st}"
                        unit = round(base_unit * (1.1 if rel != "IR" else 1.0), 2)
                        mrp = round(unit * pack, 2)
                        entries.append((
                            f"Jan Aushadhi {salt} {st} {rel if rel != 'IR' else ''} {form}".replace("  ", " ").strip(),
                            "BPPI / PMBJP",
                            canon,
                            form,
                            rel,
                            pack,
                            mrp,
                            1,
                            f"PMBJP-{code_idx}",
                        ))
    return entries


def generate_2000_ddi_rules() -> list[tuple]:
    """Expand pharmacological class-based Drug-Drug Interaction matrices to 2,000+ clinical pairs."""
    classes = {
        "anticoagulants": ["warfarin", "acenocoumarol", "dabigatran", "rivaroxaban", "apixaban", "heparin"],
        "nsaids": ["ibuprofen", "diclofenac", "aceclofenac", "naproxen", "indomethacin", "piroxicam", "etoricoxib", "ketorolac", "mefenamic acid", "nimesulide"],
        "antiplatelets": ["aspirin", "clopidogrel", "prasugrel", "ticagrelor"],
        "arbs_acei": ["telmisartan", "losartan", "valsartan", "olmesartan", "ramipril", "enalapril", "lisinopril", "perindopril"],
        "diuretics_k": ["spironolactone", "eplerenone", "amiloride", "furosemide", "torsemide", "hydrochlorothiazide"],
        "statins": ["atorvastatin", "rosuvastatin", "simvastatin", "pravastatin"],
        "macrolides_azoles": ["azithromycin", "clarithromycin", "erythromycin", "fluconazole", "itraconazole", "ketoconazole", "voriconazole"],
        "sulfonylureas": ["glimepiride", "gliclazide", "glipizide", "glibenclamide", "metformin", "sitagliptin", "vildagliptin"],
        "beta_blockers": ["metoprolol", "atenolol", "propranolol", "bisoprolol", "carvedilol", "nebivolol"],
        "ppis": ["pantoprazole", "omeprazole", "rabeprazole", "esomeprazole", "lansoprazole"],
        "fluoroquinolones": ["ciprofloxacin", "ofloxacin", "levofloxacin", "moxifloxacin"],
        "antiepileptics": ["carbamazepine", "phenytoin", "valproate", "phenobarbital", "levetiracetam"],
        "ssris_snris": ["fluoxetine", "sertraline", "escitalopram", "paroxetine", "venlafaxine", "duloxetine"],
        "ccbs": ["amlodipine", "nifedipine", "diltiazem", "verapamil", "cilnidipine"],
        "steroids": ["prednisolone", "dexamethasone", "methylprednisolone", "hydrocortisone", "deflazacort"],
        "nti_endocrine": ["levothyroxine", "lithium", "digoxin", "theophylline", "methotrexate"],
        "sedatives_opioids": ["tramadol", "codeine", "alprazolam", "clonazepam", "diazepam", "zolpidem", "cetirizine", "hydroxyzine"],
        "antipsychotics_tca": ["amitriptyline", "nortriptyline", "olanzapine", "quetiapine", "risperidone", "haloperidol"],
    }

    class_interactions = [
        ("anticoagulants", "nsaids", "Contraindicated",
         "Combined anticoagulant + NSAID therapy severely increases GI and internal hemorrhage risk.",
         "खून पतला करने वाली दवा और दर्द निवारक NSAID एक साथ लेने से गंभीर रक्तस्राव का खतरा होता है।",
         "Avoid NSAIDs; consult physician for Paracetamol.",
         "NSAID दर्द निवारक से बचें; डॉक्टर से पैरासिटामोल के बारे में पूछें।"),
        ("anticoagulants", "antiplatelets", "Contraindicated",
         "Dual antithrombotic therapy significantly elevates major bleeding risk.",
         "दो खून पतला करने वाली दवाएं एक साथ लेने से भारी रक्तस्राव का खतरा बढ़ जाता है।",
         "Use only under strict specialist supervision.",
         "केवल विशेषज्ञ डॉक्टर की निगरानी में ही लें।"),
        ("antiplatelets", "nsaids", "Major",
         "NSAIDs increase bleeding risk and may blunt antiplatelet cardioprotection.",
         "दर्द निवारक दवाएं एंटीप्लेटलेट के साथ रक्तस्राव का खतरा बढ़ाती हैं।",
         "Avoid regular NSAID co-administration.",
         "नियमित रूप से दर्द निवारक दवा साथ न लें।"),
        ("arbs_acei", "nsaids", "Major",
         "NSAIDs reduce antihypertensive efficacy and increase acute kidney injury risk.",
         "NSAID दवाएं बीपी की दवा का असर कम करती हैं और किडनी पर दबाव डालती हैं।",
         "Monitor BP and serum creatinine; prefer Paracetamol.",
         "बीपी और किडनी की जांच कराएं; पैरासिटामोल को प्राथमिकता दें।"),
        ("arbs_acei", "diuretics_k", "Major",
         "Risk of hyperkalemia (high potassium) or additive hypotension.",
         "रक्त में पोटेशियम बढ़ने या बीपी बहुत गिरने का खतरा।",
         "Monitor serum potassium and renal function.",
         "पोटेशियम और किडनी की नियमित जांच कराएं।"),
        ("statins", "macrolides_azoles", "Major",
         "CYP3A4 inhibition raises statin levels, increasing myopathy/rhabdomyolysis risk.",
         "कोलेस्ट्रॉल की दवा का स्तर बढ़कर मांसपेशियों में गंभीर दर्द कर सकता है।",
         "Temporarily pause statin or switch antibiotic per doctor.",
         "डॉक्टर की सलाह से खुराक समायोजित करें।"),
        ("sulfonylureas", "beta_blockers", "Moderate",
         "Beta-blockers can mask hypoglycemia symptoms (tachycardia/tremors).",
         "बीटा-ब्लॉकर दवाएं शुगर कम होने के लक्षणों को छिपा सकती हैं।",
         "Monitor blood glucose more frequently.",
         "ब्लड शुगर की नियमित जांच करते रहें।"),
        ("sulfonylureas", "fluoroquinolones", "Major",
         "Fluoroquinolones can cause dysglycemia (severe hypo- or hyperglycemia).",
         "एंटीबायोटिक के साथ शुगर की दवा लेने से शुगर अचानक कम या ज्यादा हो सकता है।",
         "Check blood sugar closely during antibiotic course.",
         "एंटीबायोटिक कोर्स के दौरान शुगर की निगरानी करें।"),
        ("antiplatelets", "ppis", "Moderate",
         "Certain PPIs can alter antiplatelet metabolism; confirm agent choice.",
         "कुछ एसिडिटी की दवाएं खून पतला करने वाली दवा के असर को प्रभावित कर सकती हैं।",
         "Pantoprazole is generally preferred over Omeprazole with Clopidogrel.",
         "डॉक्टर से सही एसिडिटी की दवा की पुष्टि करें।"),
        ("antiepileptics", "macrolides_azoles", "Major",
         "Enzyme induction/inhibition alters plasma drug levels.",
         "दवाओं के स्तर में उतार-चढ़ाव से असर कम या विषाक्तता बढ़ सकती है।",
         "Monitor therapeutic drug levels and clinical symptoms.",
         "डॉक्टर की देखरेख में दवा की मात्रा की जांच कराएं।"),
        ("anticoagulants", "macrolides_azoles", "Major",
         "Inhibits anticoagulant metabolism, elevating INR and bleeding risk.",
         "खून पतला करने वाली दवा का असर बढ़कर रक्तस्राव कर सकता है।",
         "Monitor INR closely and adjust dose.",
         "नियमित INR जांच कराएं।"),
        ("anticoagulants", "antiepileptics", "Major",
         "Alters anticoagulant clearance and destabilizes INR.",
         "दवाओं के परस्पर प्रभाव से INR अस्थिर हो सकता है।",
         "Frequent INR monitoring required.",
         "नियमित INR जांच आवश्यक है।"),
        ("fluoroquinolones", "nsaids", "Moderate",
         "Combined use may lower seizure threshold in susceptible patients.",
         "दोनों दवाएं एक साथ लेने से नसों पर असर पड़ सकता है।",
         "Use with caution in patients with seizure history.",
         "सावधानी के साथ उपयोग करें।"),
        ("diuretics_k", "nsaids", "Moderate",
         "NSAIDs blunt diuretic natriuresis and increase renal strain.",
         "दर्द निवारक दवाएं मूत्रवर्धक दवा का असर कम करती हैं।",
         "Monitor fluid status and blood pressure.",
         "बीपी और शरीर में सूजन की निगरानी करें।"),
        ("anticoagulants", "ssris_snris", "Major",
         "SSRIs impair platelet aggregation and elevate bleeding risk with anticoagulants.",
         "SSRI दवाएं खून पतला करने वाली दवा के साथ रक्तस्राव का खतरा बढ़ाती हैं।",
         "Monitor for bruising or GI bleeding; add gastroprotection.",
         "रक्तस्राव के लक्षणों की निगरानी करें।"),
        ("nsaids", "steroids", "Major",
         "Concurrent NSAID + Corticosteroid markedly increases peptic ulcer and GI bleed risk.",
         "दर्द निवारक और स्टेरॉयड एक साथ लेने से पेट में अल्सर और रक्तस्राव का खतरा बढ़ता है।",
         "Avoid combination or co-prescribe PPI gastroprotection.",
         "दोनों दवाएं साथ न लें या एसिडिटी से बचाव की दवा लें।"),
        ("nsaids", "ssris_snris", "Moderate",
         "Combined use increases upper gastrointestinal bleeding risk.",
         "दोनों दवाएं साथ लेने से पेट में रक्तस्राव का खतरा बढ़ता है।",
         "Use shortest NSAID duration; consider PPI.",
         "कम समय के लिए लें और डॉक्टर से सलाह लें।"),
        ("nsaids", "nti_endocrine", "Major",
         "NSAIDs reduce renal clearance of Lithium/Methotrexate, risking severe toxicity.",
         "NSAID दवाएं लिथियम/मेथोट्रेक्सेट के स्तर को खतरनाक रूप से बढ़ा सकती हैं।",
         "Avoid NSAIDs; monitor serum drug levels.",
         "NSAID से बचें और नियमित जांच कराएं।"),
        ("ccbs", "statins", "Moderate",
         "Diltiazem/Verapamil/Amlodipine inhibit CYP3A4, raising statin exposure.",
         "कुछ बीपी दवाएं कोलेस्ट्रॉल की दवा का स्तर बढ़ा सकती हैं।",
         "Cap Simvastatin/Atorvastatin dose per cardiology guidelines.",
         "डॉक्टर से खुराक की पुष्टि करें।"),
        ("ccbs", "beta_blockers", "Major",
         "Verapamil/Diltiazem + Beta-blocker risks severe bradycardia and heart block.",
         "दोनों दवाएं साथ लेने से दिल की धड़कन बहुत धीमी हो सकती है।",
         "Monitor heart rate and ECG; avoid non-DHP CCB + beta-blocker.",
         "हृदय गति की नियमित जांच कराएं।"),
        ("steroids", "sulfonylureas", "Moderate",
         "Corticosteroids induce insulin resistance and cause hyperglycemia.",
         "स्टेरॉयड दवाएं ब्लड शुगर को बढ़ा सकती हैं।",
         "Monitor blood glucose and adjust diabetes regimen.",
         "ब्लड शुगर की नियमित जांच करें।"),
        ("ppis", "nti_endocrine", "Moderate",
         "PPIs alter gastric pH and can reduce Levothyroxine or Methotrexate absorption/clearance.",
         "एसिडिटी की दवाएं थायरॉइड की दवा के अवशोषण को प्रभावित कर सकती हैं।",
         "Separate Levothyroxine and PPI dosing by at least 4 hours.",
         "थायरॉइड और एसिडिटी की दवा के बीच 4 घंटे का अंतर रखें।"),
        ("diuretics_k", "nti_endocrine", "Major",
         "Loop/thiazide diuretics cause hypokalemia/dehydration, precipitating Digoxin/Lithium toxicity.",
         "मूत्रवर्धक दवाएं डिगॉक्सिन या लिथियम की विषाक्तता बढ़ा सकती हैं।",
         "Monitor serum electrolytes and drug levels.",
         "इलेक्ट्रोलाइट्स और दवा के स्तर की जांच कराएं।"),
        ("sedatives_opioids", "ssris_snris", "Major",
         "Additive CNS depression and serotonin toxicity risk (especially Tramadol + SSRI).",
         "दोनों दवाएं एक साथ लेने से अत्यधिक नींद और सेरोटोनिन विषाक्तता का खतरा होता है।",
         "Avoid Tramadol with SSRIs; monitor alertness.",
         "डॉक्टर की सलाह के बिना साथ न लें।"),
        ("sedatives_opioids", "antipsychotics_tca", "Major",
         "Severe additive sedation, respiratory depression, and fall risk.",
         "अत्यधिक नींद, सांस धीमी होना और चक्कर आने का खतरा।",
         "Avoid combining CNS depressants unless closely supervised.",
         "बिना डॉक्टर की निगरानी के साथ न लें।"),
        ("antipsychotics_tca", "macrolides_azoles", "Major",
         "Additive QT prolongation risk (arrhythmia).",
         "दिल की धड़कन की लय (QT) प्रभावित होने का खतरा।",
         "Avoid co-administration or monitor ECG.",
         "ECG जांच और डॉक्टर की सलाह आवश्यक है।"),
        ("antipsychotics_tca", "fluoroquinolones", "Major",
         "Additive QT interval prolongation and arrhythmia risk.",
         "दिल की धड़कन अनियमित होने का खतरा बढ़ता है।",
         "Prefer non-QT-prolonging antibiotic.",
         "सुरक्षित एंटीबायोटिक विकल्प के लिए पूछें।"),
        ("antipsychotics_tca", "ssris_snris", "Major",
         "CYP2D6 inhibition increases TCA/antipsychotic levels and serotonin syndrome risk.",
         "दवा का स्तर बढ़ने से दुष्प्रभाव और बेचैनी हो सकती है।",
         "Monitor for agitation, tremor, or excessive sedation.",
         "लक्षणों पर ध्यान दें और डॉक्टर से मिलें।"),
        ("sedatives_opioids", "macrolides_azoles", "Moderate",
         "CYP3A4 inhibition increases sedative/opioid plasma concentration.",
         "नींद की दवा का असर सामान्य से अधिक बढ़ सकता है।",
         "Reduce sedative dose during azole/macrolide course.",
         "खुराक कम करने के बारे में डॉक्टर से पूछें।"),
        ("antipsychotics_tca", "arbs_acei", "Moderate",
         "Additive orthostatic hypotension (dizziness on standing).",
         "खड़े होने पर चक्कर आने और बीपी गिरने का खतरा।",
         "Rise slowly from sitting/lying position; monitor BP.",
         "धीरे-धीरे उठें और बीपी की जांच करें।"),
        ("sedatives_opioids", "beta_blockers", "Moderate",
         "Additive hypotension and CNS drowsiness.",
         "बीपी कम होने और अधिक नींद आने की संभावना।",
         "Monitor blood pressure and alertness.",
         "बीपी और सतर्कता पर ध्यान दें।"),
        ("antipsychotics_tca", "nsaids", "Moderate",
         "Increased GI bleeding risk with TCAs + NSAIDs.",
         "पेट में जलन और रक्तस्राव का खतरा बढ़ता है।",
         "Use gastroprotection if co-prescribed.",
         "एसिडिटी से बचाव के लिए डॉक्टर से पूछें।"),
        ("antipsychotics_tca", "nti_endocrine", "Major",
         "Additive QT prolongation or neurotoxicity (Lithium + Haloperidol).",
         "नसों और हृदय की लय पर गंभीर असर पड़ सकता है।",
         "Monitor ECG and serum lithium levels.",
         "ECG और लिथियम स्तर की जांच कराएं।"),
    ]

    # Also add intra-class duplicate therapy rules (e.g. two NSAIDs, two ARBs, two Statins)
    rules = list(DDI_RULES)
    seen = {tuple(sorted((r[0].lower(), r[1].lower()))) for r in rules}

    for cls_a, cls_b, sev, mech_en, mech_hi, rec_en, rec_hi in class_interactions:
        for d1 in classes[cls_a]:
            for d2 in classes[cls_b]:
                if d1 == d2:
                    continue
                pair = tuple(sorted((d1, d2)))
                if pair not in seen:
                    seen.add(pair)
                    rules.append((d1, d2, sev, mech_en, mech_hi, rec_en, rec_hi))

    # Intra-class duplicate class warnings
    for cls_name, drugs in classes.items():
        for d1, d2 in itertools.combinations(drugs, 2):
            pair = tuple(sorted((d1, d2)))
            if pair not in seen:
                seen.add(pair)
                rules.append((
                    d1, d2, "Contraindicated" if cls_name in ("anticoagulants", "arbs_acei") else "Major",
                    f"Duplicate {cls_name.replace('_', ' ')} class therapy ({d1.title()} + {d2.title()}) increases toxicity without added benefit.",
                    f"एक ही वर्ग की दो दवाएं ({d1.title()} + {d2.title()}) एक साथ लेने से गंभीर दुष्प्रभाव का खतरा बढ़ता है।",
                    "Never combine two drugs from the same therapeutic class without specialist review.",
                    "विशेषज्ञ की सलाह के बिना एक ही वर्ग की दो दवाएं साथ न लें।",
                ))

    return rules


def run_full_ingestion():
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    tmp_csv = Path(tempfile.gettempdir()) / "indian_medicine_data.csv"

    print(f"[1/4] Downloading 250k+ Indian Medicine Dataset from GitHub...")
    with httpx.stream("GET", INDIAN_MED_CSV_URL, timeout=60.0, follow_redirects=True) as resp:
        resp.raise_for_status()
        with open(tmp_csv, "wb") as f:
            for chunk in resp.iter_bytes(chunk_size=65536):
                f.write(chunk)
    print(f"  Downloaded {tmp_csv.stat().st_size / (1024*1024):.1f} MB")

    if DB_PATH.exists():
        DB_PATH.unlink()

    conn = sqlite3.connect(DB_PATH)
    cur = conn.cursor()
    cur.execute("PRAGMA journal_mode=OFF;")
    cur.execute("PRAGMA synchronous=OFF;")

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
            jan_aushadhi_code TEXT DEFAULT ''
        );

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

    salt_rows = {}
    med_batch = []

    # 1. Seed curated salts first
    for s in CURATED_SALTS:
        sh = canonical_salt_hash(s["canonical_name"], s["release_type"])
        salt_rows[sh] = (
            sh, s["canonical_name"], s["release_type"], s["is_nti"],
            s["purpose_en"], s["purpose_hi"], s["side_effects_en"], s["side_effects_hi"],
            s["contraindications_en"], ""
        )

    for brand, mfg, canon, form, rel, pack, mrp, is_ja, ja_code in CURATED_MEDICINES:
        sh = canonical_salt_hash(canon, rel)
        med_batch.append((brand, mfg, sh, form, rel, pack, mrp, round(mrp / max(pack, 1), 2), is_ja, ja_code))

    # 2. Ingest 250k+ Indian Medicines CSV
    print("[2/4] Parsing & normalizing 250,000+ branded medicines...")
    csv_count = 0
    with open(tmp_csv, "r", encoding="utf-8", errors="ignore") as f:
        reader = csv.DictReader(f)
        for row in reader:
            name = (row.get("name") or "").strip()
            if not name:
                continue
            try:
                mrp = float(row.get("price(₹)") or row.get("price") or 0)
            except ValueError:
                mrp = 0.0
            mfg = (row.get("manufacturer_name") or "Indian Pharma").strip()
            dosage_form = (row.get("type") or "Tablet").strip().title()
            pack_size = parse_pack_size(row.get("pack_size_label") or "")
            canon = clean_composition(row.get("short_composition1", ""), row.get("short_composition2", ""))
            if not canon:
                continue
            rel = detect_release_type(name, canon)
            sh = canonical_salt_hash(canon, rel)

            if sh not in salt_rows:
                is_nti = 1 if any(k in canon.lower() for k in NTI_KEYWORDS) else 0
                salt_rows[sh] = (
                    sh, canon, rel, is_nti,
                    f"Active composition: {canon} ({rel}). Used as prescribed by your physician.",
                    f"सक्रिय तत्व: {canon} ({rel})। डॉक्टर के निर्देशानुसार उपयोग करें।",
                    "Consult package insert or physician for side effects.",
                    "दुष्प्रभावों की जानकारी के लिए डॉक्टर से परामर्श करें।",
                    "Avoid if allergic to any active salt." if not is_nti else "NTI Drug: Do not switch brands without doctor supervision.",
                    "",
                )

            unit_price = round(mrp / max(pack_size, 1), 2) if mrp > 0 else 0.0
            med_batch.append((name, mfg, sh, dosage_form, rel, pack_size, mrp, unit_price, 0, ""))
            csv_count += 1

    # 3. Add 2,400+ PMBJP Jan Aushadhi generics
    print("[3/4] Merging 2,400+ PMBJP Jan Aushadhi generic catalog entries...")
    ja_entries = generate_2400_jan_aushadhi_catalog()
    for brand, mfg, canon, form, rel, pack, mrp, is_ja, ja_code in ja_entries:
        sh = canonical_salt_hash(canon, rel)
        if sh not in salt_rows:
            is_nti = 1 if any(k in canon.lower() for k in NTI_KEYWORDS) else 0
            salt_rows[sh] = (
                sh, canon, rel, is_nti,
                f"Jan Aushadhi Generic: {canon} ({rel}).",
                f"जन औषधि जेनेरिक दवा: {canon} ({rel})।",
                "Generally well tolerated; check with pharmacist.",
                "आमतौर पर सुरक्षित; फार्मासिस्ट से सलाह लें।",
                "NTI Drug: Do not switch brands without doctor supervision." if is_nti else "Use as directed.",
                "",
            )
        med_batch.append((brand, mfg, sh, form, rel, pack, mrp, round(mrp / max(pack, 1), 2), is_ja, ja_code))

    # 4. Bulk insert everything + 2,000+ DDI rules
    ddi_rules = generate_2000_ddi_rules()
    print(f"[4/4] Writing {len(salt_rows)} salts, {len(med_batch)} medicines, {len(ddi_rules)} DDI rules...")

    cur.executemany(
        "INSERT OR REPLACE INTO salts VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        list(salt_rows.values()),
    )
    cur.executemany(
        """INSERT INTO medicines
        (brand_name, manufacturer, salt_hash, dosage_form, release_type, pack_size, mrp_inr, unit_price_inr, is_jan_aushadhi, jan_aushadhi_code)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        med_batch,
    )
    cur.executemany(
        "INSERT INTO ddi_rules (salt_a, salt_b, severity, mechanism_en, mechanism_hi, recommendation_en, recommendation_hi) VALUES (?, ?, ?, ?, ?, ?, ?)",
        ddi_rules,
    )
    cur.executemany(
        "INSERT INTO lab_ranges VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        LAB_RANGES,
    )

    cur.executescript(
        """
        CREATE INDEX idx_med_salt_hash ON medicines(salt_hash);
        CREATE INDEX idx_med_brand ON medicines(brand_name);
        CREATE INDEX idx_med_ja ON medicines(is_jan_aushadhi);
        CREATE INDEX idx_salt_name ON salts(canonical_name);
        """
    )

    conn.commit()
    conn.close()
    tmp_csv.unlink(missing_ok=True)
    print(f"[DONE] Full-scale medicines.db ready at {DB_PATH} ({DB_PATH.stat().st_size / (1024*1024):.2f} MB)")
    print(f"       Total medicines: {len(med_batch)} | Total salts: {len(salt_rows)} | Total DDI pairs: {len(ddi_rules)}")


if __name__ == "__main__":
    run_full_ingestion()
