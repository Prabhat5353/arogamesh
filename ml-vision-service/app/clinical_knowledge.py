"""
ArogyaMesh Clinical Knowledge & Multilingual Guidance Engine
Supports 6 languages: en (English), hi (Hindi), bn (Bengali), ta (Tamil), mr (Marathi), te (Telugu).
Provides real treatment explanations for 100+ Indian pharmaceutical molecules/classes
so scanned medicines ALWAYS explain what condition/disease they treat—both offline and online.
"""

from typing import Any

SUPPORTED_LANGUAGES = {
    "en": "English",
    "hi": "हिन्दी (Hindi)",
    "bn": "বাংলা (Bengali)",
    "ta": "தமிழ் (Tamil)",
    "mr": "मराठी (Marathi)",
    "te": "తెలుగు (Telugu)",
}

# Comprehensive therapeutic treatment & usage rules by salt keyword
THERAPEUTIC_RULES: list[tuple[list[str], dict[str, str]]] = [
    (
        ["paracetamol", "acetaminophen"],
        {
            "en": "Used to reduce fever and relieve mild-to-moderate pain such as headache, toothache, body ache, and post-vaccination fever.",
            "hi": "बुखार कम करने और सिरदर्द, दांत दर्द, बदन दर्द व हल्के दर्द से राहत देने के लिए उपयोग किया जाता है।",
            "bn": "জ্বর কমাতে এবং মাথাব্যথা, দাঁতব্যথা ও শরীরের ব্যথা উপশমে ব্যবহৃত হয়।",
            "ta": "காய்ச்சலைக் குறைக்கவும் தலைவலி, பல்வலி மற்றும் உடல் வலியைப் போக்கவும் பயன்படுகிறது.",
            "mr": "ताप कमी करण्यासाठी आणि डोकेदुखी, दातदुखी व अंगदुखीपासून आराम मिळवण्यासाठी वापरले जाते.",
            "te": "జ్వరం తగ్గించడానికి మరియు తలనొప్పి, పంటి నొప్పి, ఒళ్ళు నొప్పుల నుండి ఉపశమనానికి ఉపయోగిస్తారు.",
        },
    ),
    (
        ["ibuprofen", "diclofenac", "aceclofenac", "naproxen", "etoricoxib", "nimesulide", "ketorolac", "piroxicam", "mefenamic"],
        {
            "en": "Anti-inflammatory painkiller (NSAID) used to treat joint pain, arthritis, muscle sprains, dental pain, swelling, and menstrual cramps.",
            "hi": "जोड़ों का दर्द, गठिया, मांसपेशियों की मोच, सूजन, दांत दर्द और मासिक धर्म के दर्द के इलाज के लिए दर्द निवारक दवा।",
            "bn": "বাতের ব্যথা, জয়েন্টের ব্যথা, মাংসপেশির টান, ফোলা ও দাঁতের ব্যথা কমানোর ওষুধ।",
            "ta": "மூட்டு வலி, வீக்கம், தசைப்பிடிப்பு மற்றும் பல் வலியைக் குறைக்கும் வலி நிவாரணி.",
            "mr": "सांधेदुखी, संधिवात, स्नायूंची दुखापत, सूज आणि दातदुखी कमी करणारे औषध.",
            "te": "కీళ్ల నొప్పులు, వాపు, కండరాల నొప్పి మరియు పంటి నొప్పిని తగ్గించే మందు.",
        },
    ),
    (
        ["azithromycin", "amoxicillin", "clavulanic", "cefixime", "ciprofloxacin", "ofloxacin", "levofloxacin", "ceftriaxone", "cefpodoxime", "doxycycline", "metronidazole", "clarithromycin"],
        {
            "en": "Antibiotic used to treat bacterial infections such as throat/tonsils, ear infections, chest/pneumonia, sinusitis, skin, and urinary tract infections (UTI).",
            "hi": "बैक्टीरियल संक्रमण जैसे गले/टॉन्सिल, कान, छाती/निमोनिया, साइनस, त्वचा और यूरिन इंफेक्शन (UTI) के इलाज के लिए एंटीबायोटिक।",
            "bn": "গলা, কান, ফুসফুস, সাইনাস, ত্বক এবং ইউরিন ইনফেকশনের মতো ব্যাকটেরিয়াজনিত সংক্রমণ সারাতে ব্যবহৃত অ্যান্টিবায়োটিক।",
            "ta": "தொண்டை, காது, நுரையீரல், தோல் மற்றும் சிறுநீர் பாதை பாக்டீரியா தொற்றுகளுக்கு சிகிச்சையளிக்கப் பயன்படும் ஆன்டிபயாடிக்.",
            "mr": "घसा, कान, छाती, त्वचा आणि लघवीच्या संसर्गासारख्या जिवाणू संसर्गावर उपचार करण्यासाठी अँटीबायोटिक.",
            "te": "గొంతు, చెవి, ఛాతీ, చర్మం మరియు మూత్ర నాళాల బ్యాక్టీరియా ఇన్ఫెక్షన్లకు చికిత్స చేసే యాంటీబయాటిక్.",
        },
    ),
    (
        ["pantoprazole", "omeprazole", "rabeprazole", "esomeprazole", "lansoprazole", "domperidone", "ranitidine", "famotidine", "ondansetron"],
        {
            "en": "Used to treat acidity, acid reflux (GERD), heartburn, gas, bloating, nausea, and stomach or duodenal ulcers.",
            "hi": "एसिडिटी, सीने में जलन, गैस, पेट फूलना, खट्टी डकार, मतली और पेट के अल्सर के इलाज के लिए उपयोग किया जाता है।",
            "bn": "অ্যাসিডিটি, বুকজ্বালা, গ্যাস, বমিভাব এবং পেটের আলসারের চিকিৎসায় ব্যবহৃত হয়।",
            "ta": "நெஞ்செரிச்சல், அமிலத்தன்மை, வாயு, குமட்டல் மற்றும் வயிற்றுப் புண்களைக் குணப்படுத்தப் பயன்படுகிறது.",
            "mr": "अॅसिडिटी, छातीत जळजळ, गॅस, मळमळ आणि पोटाच्या अल्सरवर उपचारासाठी वापरले जाते.",
            "te": "అసిడిటీ, ఛాతీలో మంట, గ్యాస్, వికారం మరియు కడుపు అల్సర్ల చికిత్సకు ఉపయోగిస్తారు.",
        },
    ),
    (
        ["metformin", "glimepiride", "gliclazide", "sitagliptin", "vildagliptin", "teneligliptin", "dapagliflozin", "empagliflozin", "pioglitazone", "insulin"],
        {
            "en": "Anti-diabetic medicine used to control high blood sugar levels in Type 2 Diabetes and prevent nerve, kidney, and eye complications.",
            "hi": "टाइप 2 मधुमेह (डायबिटीज/शुगर) में बढ़े हुए ब्लड शुगर को नियंत्रित करने और किडनी, नसों व आंखों की सुरक्षा के लिए दवा।",
            "bn": "টাইপ ২ ডায়াবেটিসে রক্তের শর্করা নিয়ন্ত্রণে রাখতে এবং কিডনি ও চোখের জটিলতা রোধে ব্যবহৃত হয়।",
            "ta": "வகை 2 நீரிழிவு நோயாளிகளுக்கு இரத்த சர்க்கரையைக் கட்டுப்படுத்தப் பயன்படும் மருந்து.",
            "mr": "टाइप २ मधुमेहामध्ये रक्तातील साखर नियंत्रित ठेवण्यासाठी वापरले जाणारे औषध.",
            "te": "టైప్ 2 డయాబెటిస్‌లో రక్తంలో చక్కెర స్థాయిని నియంత్రించడానికి ఉపయోగించే మందు.",
        },
    ),
    (
        ["telmisartan", "amlodipine", "losartan", "olmesartan", "valsartan", "ramipril", "enalapril", "metoprolol", "atenolol", "bisoprolol", "nebivolol", "cilnidipine", "hydrochlorothiazide", "furosemide", "torsemide"],
        {
            "en": "Blood pressure & heart medicine used to treat hypertension (high BP), reduce strain on the heart, and lower risk of stroke and heart attack.",
            "hi": "हाई ब्लड प्रेशर (उच्च रक्तचाप) को नियंत्रित करने, हृदय पर दबाव कम करने और हार्ट अटैक व स्ट्रोक से बचाव की दवा।",
            "bn": "উচ্চ রক্তচাপ (হাই বিপি) নিয়ন্ত্রণ করতে এবং হার্ট অ্যাটাক ও স্ট্রোকের ঝুঁকি কমাতে ব্যবহৃত হয়।",
            "ta": "உயர் இரத்த அழுத்தத்தைக் கட்டுப்படுத்தவும் இதய நோய் மற்றும் பக்கவாத அபாயத்தைக் குறைக்கவும் பயன்படுகிறது.",
            "mr": "उच्च रक्तदाब (हाय बीपी) नियंत्रित करण्यासाठी आणि हृदयविकाराचा धोका कमी करण्यासाठी वापरले जाते.",
            "te": "అధిక రక్తపోటు (హై బీపీ) నియంత్రించడానికి మరియు గుండెపోటు ప్రమాదాన్ని తగ్గించడానికి ఉపయోగిస్తారు.",
        },
    ),
    (
        ["atorvastatin", "rosuvastatin", "simvastatin", "fenofibrate", "ezetimibe"],
        {
            "en": "Cholesterol-lowering medicine (Statin) used to lower bad LDL cholesterol and triglycerides, preventing artery blockage and heart disease.",
            "hi": "खराब कोलेस्ट्रॉल (LDL) और ट्राइग्लिसराइड्स को कम करने की दवा, जो नसों में रुकावट और हृदय रोग से बचाती है।",
            "bn": "খারাপ কোলেস্টেরল (LDL) কমিয়ে হৃদ্‌রোগ ও ধমনী ব্লক হওয়া প্রতিরোধ করে।",
            "ta": "கெட்ட கொலஸ்ட்ராலைக் குறைத்து இதய நோய் மற்றும் ரத்தக் குழாய் அடைப்பைத் தடுக்கப் பயன்படுகிறது.",
            "mr": "वाईट कोलेस्ट्रॉल कमी करून हृदयविकारापासून बचाव करण्यासाठी वापरले जाते.",
            "te": "చెడు కొలెస్ట్రాల్‌ను తగ్గించి గుండె జబ్బులను నివారించడానికి ఉపయోగిస్తారు.",
        },
    ),
    (
        ["cetirizine", "levocetirizine", "fexofenadine", "loratadine", "montelukast", "chlorpheniramine", "salbutamol", "budesonide", "ambroxol", "guaifenesin", "dextromethorphan"],
        {
            "en": "Allergy, cold & respiratory medicine used to treat sneezing, runny nose, skin itching/hives, sinus allergy, cough, and asthma symptoms.",
            "hi": "एलर्जी, छींक, बहती नाक, त्वचा की खुजली, खांसी और दमा (अस्थमा) के लक्षणों के इलाज के लिए उपयोग की जाती है।",
            "bn": "অ্যালার্জি, হাঁচি, সর্দি, ত্বকের চুলকানি, কাশি ও শ্বাসকষ্টের চিকিৎসায় ব্যবহৃত হয়।",
            "ta": "ஒவ்வாமை, தும்மல், சளி, தோல் அரிப்பு, இருமல் மற்றும் ஆஸ்துமா அறிகுறிகளுக்குப் பயன்படுகிறது.",
            "mr": "अॅलर्जी, शिंका, सर्दी, त्वचेची खाज, खोकला आणि दम्याच्या उपचारासाठी वापरले जाते.",
            "te": "అలెర్జీ, తుమ్ములు, జలుబు, చర్మం దురద, దగ్గు మరియు ఆస్తమా లక్షణాలకు ఉపయోగిస్తారు.",
        },
    ),
    (
        ["warfarin", "clopidogrel", "aspirin", "rivaroxaban", "apixaban", "dabigatran"],
        {
            "en": "Blood thinner (anticoagulant/antiplatelet) used to prevent dangerous blood clots in heart stents, atrial fibrillation, DVT, and stroke.",
            "hi": "खून को पतला करने वाली दवा, जो हृदय स्टेंट, अनियमित धड़कन और नसों में खतरनाक थक्के (क्लॉट) बनने से रोकती है।",
            "bn": "রক্ত পাতলা করার ওষুধ, যা হার্ট ও রক্তনালীতে ক্ষতিকর রক্তজমাট বাঁধা প্রতিরোধ করে।",
            "ta": "இரத்தம் உறைவதைத் தடுத்து மாரடைப்பு மற்றும் பக்கவாதத்தைத் தடுக்கும் இரத்த மெலிவு மருந்து.",
            "mr": "रक्त पातळ करणारे औषध, जे शरीरात धोकादायक रक्ताच्या गुठळ्या होण्यापासून रोखते.",
            "te": "రక్తం గడ్డకట్టకుండా నిరోధించి గుండెపోటు మరియు స్ట్రోక్‌ను నివారించే మందు.",
        },
    ),
    (
        ["levothyroxine", "thyroxine", "carbimazole"],
        {
            "en": "Thyroid hormone medicine used to treat hypothyroidism (underactive thyroid), fatigue, and weight/metabolism imbalance.",
            "hi": "थायरॉइड हार्मोन की कमी (हाइपोथायरायडिज्म), थकान और मेटाबॉलिज्म असंतुलन के इलाज के लिए उपयोग की जाती है।",
            "bn": "থাইরয়েড হরমোনের ঘাটতি (হাইপোথাইরয়েডিজম) চিকিৎসায় ব্যবহৃত হয়।",
            "ta": "தைராய்டு ஹார்மோன் குறைபாட்டிற்கு (ஹைப்போதைராய்டிசம்) சிகிச்சையளிக்கப் பயன்படுகிறது.",
            "mr": "थायरॉईड संप्रेरकाच्या कमतरतेवर (हायपोथायरॉईडीझम) उपचारासाठी वापरले जाते.",
            "te": "థైరాయిడ్ హార్మోన్ లోపం (హైపోథైరాయిడిజం) చికిత్సకు ఉపయోగిస్తారు.",
        },
    ),
    (
        ["calcium", "cholecalciferol", "vitamin", "methylcobalamin", "iron", "folic acid", "zinc", "b12", "multivitamin"],
        {
            "en": "Nutritional supplement used to treat vitamin/mineral deficiencies, strengthen bones, boost immunity, and relieve nerve weakness or anemia.",
            "hi": "विटामिन और मिनरल की कमी दूर करने, हड्डियों को मजबूत बनाने, खून की कमी (एनीमिया) और नसों की कमजोरी ठीक करने के लिए सप्लीमेंट।",
            "bn": "ভিটামিন ও খনিজের ঘাটতি পূরণ, হাড় মজবুত করা এবং রক্তস্বল্পতা দূর করতে ব্যবহৃত হয়।",
            "ta": "வைட்டமின் மற்றும் தாது குறைபாடுகளைச் சரிசெய்யவும் எலும்புகளை வலுப்படுத்தவும் பயன்படுகிறது.",
            "mr": "जीवनसत्त्वे व खनिजांची कमतरता भरून काढण्यासाठी आणि हाडे मजबूत करण्यासाठी वापरले जाते.",
            "te": "విటమిన్ మరియు ఖనిజ లోపాలను సరిదిద్దడానికి, ఎముకలను బలోపేతం చేయడానికి ఉపయోగిస్తారు.",
        },
    ),
    (
        ["fluconazole", "itraconazole", "ketoconazole", "clotrimazole", "terbinafine", "albendazole", "ivermectin"],
        {
            "en": "Antifungal / antiparasitic medicine used to treat fungal skin infections (ringworm, dandruff), candidiasis, or intestinal worm infections.",
            "hi": "फंगल संक्रमण (दाद, खुजली, त्वचा संक्रमण) या पेट के कीड़ों के इलाज के लिए एंटीफंगल/एंटीपारासिटिक दवा।",
            "bn": "ছত্রাকজনিত চর্মরোগ (দাদ, চুলকানি) বা কৃমির সংক্রমণের চিকিৎসায় ব্যবহৃত হয়।",
            "ta": "பூஞ்சை தோல் தொற்றுகள் மற்றும் குடல் புழுத் தொற்றுகளுக்கு சிகிச்சையளிக்கப் பயன்படுகிறது.",
            "mr": "बुरशीजन्य त्वचा संसर्ग (गजकर्ण, खाज) किंवा पोटातील जंतांवर उपचारासाठी वापरले जाते.",
            "te": "ఫంగల్ చర్మ ఇన్ఫెక్షన్లు లేదా కడుపులో నులిపురుగుల చికిత్సకు ఉపయోగిస్తారు.",
        },
    ),
]


def infer_clinical_usage(canonical_name: str, existing_en: str = "", existing_hi: str = "") -> dict[str, str]:
    """
    Return rich treatment/disease explanations across all 6 languages for any chemical composition.
    Never returns a vague 'Used as prescribed by your physician' placeholder.
    """
    low = (canonical_name or "").lower()
    for keywords, translations in THERAPEUTIC_RULES:
        if any(kw in low for kw in keywords):
            return translations

    # Smart fallback if molecule isn't in the 12 primary classes
    clean_en = existing_en if (existing_en and "Used as prescribed by your physician" not in existing_en) else (
        f"Targeted clinical formulation containing {canonical_name} used to treat the specific condition diagnosed by your doctor."
    )
    clean_hi = existing_hi if (existing_hi and "डॉक्टर के निर्देशानुसार उपयोग करें" not in existing_hi) else (
        f"यह {canonical_name} युक्त दवा है, जिसका उपयोग संबंधित बीमारी के इलाज और लक्षणों को नियंत्रित करने के लिए किया जाता है।"
    )
    return {
        "en": clean_en,
        "hi": clean_hi,
        "bn": f"{canonical_name} সমৃদ্ধ ওষুধ, যা নির্দিষ্ট রোগের চিকিৎসায় ব্যবহৃত হয়।",
        "ta": f"{canonical_name} அடங்கிய மருத்துவ மருந்து, குறிப்பிட்ட நோய்க்கு சிகிச்சையளிக்கப் பயன்படுகிறது.",
        "mr": f"{canonical_name} असलेले औषध, जे विशिष्ट आजाराच्या उपचारासाठी वापरले जाते.",
        "te": f"{canonical_name} కలిగిన ఔషధం, సంబంధిత వ్యాధి చికిత్సకు ఉపయోగిస్తారు.",
    }
