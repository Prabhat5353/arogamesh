import React, { useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Camera,
  CheckCircle2,
  Clock,
  FileText,
  Languages,
  Lock,
  MapPin,
  Network,
  Pill,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
  Volume2,
  Wifi,
  WifiOff,
} from "lucide-react";
import {
  getCabinetMeds,
  getOfflineDeltas,
  queueOfflineDelta,
  removeCabinetMed,
  saveCabinetMed,
} from "./utils/offlineDb";

const ML_API = import.meta.env.VITE_ML_API || "http://localhost:8000";
const GW_API = import.meta.env.VITE_GW_API || "http://localhost:4000";

const STR_COPY = {
  en: {
    title: "ArogyaMesh",
    subtitle: "Offline-First Clinical Intelligence & Zero-Trust Health Mesh",
    patientTab: "Patient Scanner & Cabinet",
    rxTab: "Prescription & Lab De-Jargoner",
    erTab: "ER Break-Glass & District Mesh",
    scanStrip: "Scan Medicine Strip",
    uploadHint: "Upload shiny blister pack photo or test with a sample strip",
    cabinetTitle: "Active Family Medicine Cabinet (IndexedDB)",
    erTitle: "Zero-Trust ER Break-Glass Portal",
    meshTitle: "Rural P2P Clinic Sync Mesh (CRDT)",
  },
  hi: {
    title: "आरोग्यमेश (ArogyaMesh)",
    subtitle: "ऑफ़लाइन क्लिनिकल इंटेलिजेंस और ज़ीरो-ट्रस्ट हेल्थ नेटवर्क",
    patientTab: "दवा स्कैनर और कैबिनेट",
    rxTab: "पर्चा और लैब रिपोर्ट समझें",
    erTab: "ER ब्रेक-ग्लास और डिस्ट्रिक्ट मेश",
    scanStrip: "दवा का पत्ता स्कैन करें",
    uploadHint: "दवा के पत्ते की फोटो अपलोड करें या सैंपल से जांचें",
    cabinetTitle: "सक्रिय पारिवारिक दवा कैबिनेट (ऑफ़लाइन सुरक्षित)",
    erTitle: "ज़ीरो-ट्रस्ट ER आपातकालीन पोर्टल",
    meshTitle: "ग्रामीण P2P क्लिनिक सिंक मेश (CRDT)",
  },
};

export default function App() {
  const [lang, setLang] = useState("en");
  const [activeTab, setActiveTab] = useState("patient");
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const t = STR_COPY[lang];

  // Patient Strip Scanner state
  const [stripFile, setStripFile] = useState(null);
  const [ocrTextInput, setOcrTextInput] = useState("Telmisartan 40mg IP Tablets MRP Rs. 184.50 15 Tablets");
  const [brandHint, setBrandHint] = useState("Telma 40");
  const [scanResult, setScanResult] = useState(null);
  const [scanning, setScanning] = useState(false);

  // Family Cabinet (IndexedDB)
  const [cabinet, setCabinet] = useState([
    { id: "cab-1", name: "Warfarin 5mg", salt: "Warfarin 5mg", release: "IR" },
  ]);

  // Prescription & Lab De-Jargoner
  const [rxText, setRxText] = useState(
    "Tab Metformin 500mg SR 1-0-1 PC\nTab Atorvastatin 10mg 0-0-1 HS\nTab Ibuprofen 400mg SOS\nHbA1c: 8.2\nHemoglobin: 10.4"
  );
  const [rxResult, setRxResult] = useState(null);
  const [rxLoading, setRxLoading] = useState(false);

  // ER Break-Glass & Mesh state
  const [doctorId, setDoctorId] = useState("DOC-AIIMS-4092");
  const [qrToken, setQrToken] = useState("BG-QR-1001-SECURE");
  const [breakGlassRes, setBreakGlassRes] = useState(null);
  const [countdownSec, setCountdownSec] = useState(0);
  const [auditLogs, setAuditLogs] = useState([]);
  const [chainValid, setChainValid] = useState(true);
  const [meshRecords, setMeshRecords] = useState([]);
  const [offlineQueueCount, setOfflineQueueCount] = useState(0);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);

    (async () => {
      const saved = await getCabinetMeds();
      if (saved.length > 0) setCabinet(saved);
      else await saveCabinetMed({ id: "cab-1", name: "Warfarin 5mg", salt: "Warfarin 5mg", release: "IR" });
      const deltas = await getOfflineDeltas();
      setOfflineQueueCount(deltas.length);
    })();

    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  useEffect(() => {
    if (countdownSec <= 0) return;
    const timer = setInterval(() => setCountdownSec((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(timer);
  }, [countdownSec]);

  const handleScanStrip = async (preset) => {
    setScanning(true);
    try {
      const fd = new FormData();
      if (stripFile && !preset) {
        fd.append("file", stripFile);
      } else {
        fd.append("ocr_text", preset ? preset.ocr : ocrTextInput);
        fd.append("brand_hint", preset ? preset.brand : brandHint);
      }
      fd.append("active_cabinet_salts", JSON.stringify(cabinet.map((c) => c.salt)));
      fd.append("include_tts", "true");

      const res = await fetch(`${ML_API}/api/v1/scan-medicine`, { method: "POST", body: fd });
      const data = await res.json();
      setScanResult(data);
    } catch (e) {
      alert("ML Vision Service unreachable on port 8000. Start ml-vision-service first.");
    } finally {
      setScanning(false);
    }
  };

  const addToCabinet = async (name, salt, release = "IR") => {
    const item = { id: `cab-${Date.now()}`, name, salt, release };
    await saveCabinetMed(item);
    setCabinet((prev) => [...prev, item]);
  };

  const deleteFromCabinet = async (id) => {
    await removeCabinetMed(id);
    setCabinet((prev) => prev.filter((c) => c.id !== id));
  };

  const handleScanRx = async () => {
    setRxLoading(true);
    try {
      const fd = new FormData();
      fd.append("prescription_text", rxText);
      fd.append("active_cabinet_salts", JSON.stringify(cabinet.map((c) => c.salt)));
      fd.append("include_tts", "true");
      const res = await fetch(`${ML_API}/api/v1/scan-prescription`, { method: "POST", body: fd });
      setRxResult(await res.json());
    } catch {
      alert("ML Vision Service unreachable on port 8000.");
    } finally {
      setRxLoading(false);
    }
  };

  const loadErAndMesh = async () => {
    try {
      const [auditR, meshR] = await Promise.all([
        fetch(`${GW_API}/api/v1/emergency/audit-logs`),
        fetch(`${GW_API}/api/v1/sync/state`),
      ]);
      const auditData = await auditR.json();
      const meshData = await meshR.json();
      setAuditLogs(auditData.entries || []);
      setChainValid(auditData.chainVerification?.valid ?? true);
      setMeshRecords(meshData.records || []);
    } catch {
      // Gateway may not be running yet
    }
  };

  useEffect(() => {
    if (activeTab === "er") loadErAndMesh();
  }, [activeTab]);

  const triggerBreakGlass = async () => {
    try {
      const res = await fetch(`${GW_API}/api/v1/emergency/break-glass`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patientId: "PAT-ABHA-1001",
          qrToken,
          doctorId,
          doctorName: "Dr. Ananya Verma (ER Trauma)",
          gps: { lat: 28.5672, lon: 77.21 },
        }),
      });
      const data = await res.json();
      setBreakGlassRes(data);
      if (data.ttlSeconds) setCountdownSec(data.ttlSeconds);
      loadErAndMesh();
    } catch {
      alert("API Gateway unreachable on port 4000.");
    }
  };

  const simulateRuralP2PSync = async () => {
    const newDelta = {
      recordId: `TRIAGE-PHC-${Math.floor(100 + Math.random() * 900)}`,
      clinicNode: "PHC-Barabanki-P2P-Relay",
      patientId: "PAT-ABHA-2044",
      vitals: { bp: "136/86", spo2: 98, tempC: 37.8, rbs: 122 },
      triageLevel: "GREEN",
      notes: "Synced via Android Nearby Connections P2P Gateway",
      vectorClock: { "PHC-Barabanki-P2P-Relay": 3, "ASHA-Node-12": 2 },
      hlcTimestamp: Date.now(),
      viaP2PMesh: true,
    };
    await queueOfflineDelta(newDelta);
    setOfflineQueueCount((c) => c + 1);
    try {
      await fetch(`${GW_API}/api/v1/sync/deltas`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          deviceId: "ANDROID-GATEWAY-NODE-07",
          deltas: [newDelta],
          clientVectorClock: newDelta.vectorClock,
        }),
      });
      loadErAndMesh();
    } catch {
      alert("Saved to local IndexedDB queue; will auto-sync when API Gateway is online.");
    }
  };

  const formatCountdown = (sec) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900">
      {/* Top Clinical Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0D9488] text-white shadow-sm">
              <Activity className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-slate-900">{t.title}</h1>
              <p className="text-xs text-slate-500">{t.subtitle}</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ${
                isOnline ? "bg-teal-50 text-teal-700" : "bg-amber-50 text-amber-700"
              }`}
            >
              {isOnline ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
              {isOnline ? "Online Mesh" : "Offline IndexedDB Mode"}
            </span>

            <button
              onClick={() => setLang(lang === "en" ? "hi" : "en")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Languages className="h-4 w-4 text-[#0D9488]" />
              {lang === "en" ? "हिन्दी" : "English"}
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="mx-auto flex max-w-6xl gap-2 px-4 pb-2">
          {[
            { id: "patient", label: t.patientTab, icon: Pill },
            { id: "rx", label: t.rxTab, icon: FileText },
            { id: "er", label: t.erTab, icon: ShieldAlert },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition ${
                  active
                    ? "bg-[#0D9488] text-white shadow-sm"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                <Icon className="h-4 w-4" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6">
        {/* TAB 1: PATIENT STRIP SCANNER & FAMILY CABINET */}
        {activeTab === "patient" && (
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="space-y-6 lg:col-span-2">
              <div className="glass-card rounded-2xl p-6">
                <div className="flex items-center justify-between">
                  <h2 className="flex items-center gap-2 text-lg font-bold text-slate-800">
                    <Camera className="h-5 w-5 text-[#0D9488]" />
                    {t.scanStrip}
                  </h2>
                  <span className="rounded-md bg-teal-50 px-2.5 py-1 text-xs font-semibold text-teal-700">
                    OpenCV Glare Removal + PP-OCRv4 + Pharma NER
                  </span>
                </div>
                <p className="mt-1 text-sm text-slate-500">{t.uploadHint}</p>

                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-teal-300 bg-teal-50/40 p-5 text-center hover:bg-teal-50">
                    <Upload className="h-7 w-7 text-[#0D9488]" />
                    <span className="mt-2 text-sm font-semibold text-teal-800">
                      {stripFile ? stripFile.name : "Upload Blister Pack Photo"}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => setStripFile(e.target.files?.[0] || null)}
                    />
                  </label>

                  <div className="space-y-2">
                    <input
                      type="text"
                      value={brandHint}
                      onChange={(e) => setBrandHint(e.target.value)}
                      placeholder="Brand Name (e.g., Telma 40)"
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    />
                    <textarea
                      rows={2}
                      value={ocrTextInput}
                      onChange={(e) => setOcrTextInput(e.target.value)}
                      placeholder="Or paste strip text..."
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                    />
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => handleScanStrip(null)}
                    disabled={scanning}
                    className="rounded-xl bg-[#0D9488] px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#0F766E] disabled:opacity-60"
                  >
                    {scanning ? "Analyzing Strip..." : "Analyze & Find Generic"}
                  </button>
                  <button
                    onClick={() =>
                      handleScanStrip({
                        brand: "Glycomet-SR 500",
                        ocr: "Metformin 500mg SR Tablets MRP Rs. 48.00 20 Tablets",
                      })
                    }
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Demo: Glycomet-SR 500
                  </button>
                  <button
                    onClick={() =>
                      handleScanStrip({
                        brand: "Warf 5",
                        ocr: "Warfarin 5mg IP Tablets MRP Rs. 88.00 30 Tablets",
                      })
                    }
                    className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800 hover:bg-amber-100"
                  >
                    Demo: Warf 5 (NTI)
                  </button>
                  <button
                    onClick={() =>
                      handleScanStrip({
                        brand: "Brufen 400",
                        ocr: "Ibuprofen 400mg IP Tablets MRP Rs. 29.00 15 Tablets",
                      })
                    }
                    className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800 hover:bg-rose-100"
                  >
                    Demo: Brufen 400 (DDI Clash)
                  </button>
                </div>
              </div>

              {/* Scan Result */}
              {scanResult && (
                <div className="space-y-4">
                  {/* DDI Alert Banner */}
                  {scanResult.ddi_alerts?.length > 0 && (
                    <div className="rounded-2xl border-2 border-rose-500 bg-rose-50 p-4 text-rose-900 shadow-sm">
                      <div className="flex items-center gap-2 font-bold text-rose-700">
                        <AlertTriangle className="h-5 w-5" />
                        CRITICAL DRUG-DRUG INTERACTION DETECTED
                      </div>
                      {scanResult.ddi_alerts.map((a, idx) => (
                        <div key={idx} className="mt-2 rounded-lg bg-white/80 p-3 text-sm">
                          <span className="mr-2 rounded bg-rose-600 px-2 py-0.5 text-xs font-bold text-white">
                            {a.severity}
                          </span>
                          <strong>{a.salts.join(" + ")}</strong>: {lang === "hi" ? a.mechanism_hi : a.mechanism_en}
                          <p className="mt-1 text-xs font-semibold text-rose-700">
                            {lang === "hi" ? a.recommendation_hi : a.recommendation_en}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* NTI Guardrail Banner */}
                  {scanResult.clinical_match?.nti_warning && (
                    <div className="rounded-2xl border-2 border-amber-500 bg-amber-50 p-4 text-amber-900">
                      <div className="flex items-center gap-2 font-bold text-amber-800">
                        <ShieldAlert className="h-5 w-5" />
                        {lang === "hi"
                          ? scanResult.clinical_match.nti_warning.hi
                          : scanResult.clinical_match.nti_warning.en}
                      </div>
                    </div>
                  )}

                  {/* Clinical Match & Savings Card */}
                  {scanResult.clinical_match?.matched && (
                    <div className="glass-card rounded-2xl p-6">
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div>
                          <span className="rounded-full bg-teal-100 px-3 py-1 text-xs font-bold text-teal-800">
                            Release Lock: {scanResult.clinical_match.release_type_locked}
                          </span>
                          <h3 className="mt-2 text-xl font-bold text-slate-900">
                            {scanResult.clinical_match.salt_info.canonical_name}
                          </h3>
                          <p className="mt-1 text-sm text-slate-600">
                            {lang === "hi"
                              ? scanResult.clinical_match.salt_info.purpose_hi
                              : scanResult.clinical_match.salt_info.purpose_en}
                          </p>
                        </div>

                        {scanResult.clinical_match.savings_percent > 0 && (
                          <div className="rounded-2xl bg-emerald-50 px-4 py-3 text-right border border-emerald-200">
                            <div className="text-xs font-semibold uppercase text-emerald-700">
                              Jan Aushadhi Savings
                            </div>
                            <div className="text-2xl font-extrabold text-emerald-600">
                              {scanResult.clinical_match.savings_percent}% OFF
                            </div>
                            <div className="text-xs text-emerald-800">
                              Save ₹{scanResult.clinical_match.estimated_monthly_savings_inr}/month
                            </div>
                          </div>
                        )}
                      </div>

                      {scanResult.tts_audio_hi && (
                        <div className="mt-4 flex items-center gap-3 rounded-xl bg-slate-50 p-3">
                          <Volume2 className="h-5 w-5 text-[#0D9488]" />
                          <span className="text-xs font-semibold text-slate-700">
                            Hindi Audio Guidance:
                          </span>
                          <audio controls src={scanResult.tts_audio_hi} className="h-8 flex-1" />
                        </div>
                      )}

                      {/* Price Comparison Table */}
                      <div className="mt-5 overflow-x-auto">
                        <table className="w-full text-left text-sm">
                          <thead>
                            <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                              <th className="py-2">Brand / Generic</th>
                              <th className="py-2">Pack</th>
                              <th className="py-2">Strip MRP</th>
                              <th className="py-2">Unit Price</th>
                            </tr>
                          </thead>
                          <tbody>
                            {scanResult.clinical_match.alternatives.map((alt) => (
                              <tr key={alt.id} className="border-b border-slate-100">
                                <td className="py-2.5 font-medium">
                                  {alt.brand_name}
                                  {alt.is_jan_aushadhi === 1 && (
                                    <span className="ml-2 rounded bg-teal-600 px-2 py-0.5 text-[10px] font-bold text-white">
                                      JAN AUSHADHI
                                    </span>
                                  )}
                                </td>
                                <td className="py-2.5 text-slate-600">{alt.pack_size} tabs</td>
                                <td className="py-2.5">₹{alt.mrp_inr}</td>
                                <td className="py-2.5 font-bold text-teal-700">
                                  ₹{alt.unit_price_inr}/tab
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      {/* Nearby Jan Aushadhi Stores */}
                      {scanResult.nearby_jan_aushadhi_stores?.length > 0 && (
                        <div className="mt-5 border-t border-slate-100 pt-4">
                          <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase text-slate-500">
                            <MapPin className="h-4 w-4 text-[#0D9488]" />
                            Nearby Jan Aushadhi & Pharmacies (OpenStreetMap)
                          </h4>
                          <div className="mt-2 grid gap-2 sm:grid-cols-2">
                            {scanResult.nearby_jan_aushadhi_stores.slice(0, 4).map((st, idx) => (
                              <div key={idx} className="rounded-lg bg-slate-50 p-2.5 text-xs">
                                <div className="font-semibold text-slate-800">{st.name}</div>
                                <div className="text-slate-500">{st.address}</div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Right Sidebar: Family Medicine Cabinet */}
            <div className="glass-card h-fit rounded-2xl p-6">
              <h3 className="flex items-center gap-2 text-base font-bold text-slate-800">
                <Pill className="h-5 w-5 text-[#0D9488]" />
                {t.cabinetTitle}
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                Every scanned medicine is checked against this active list for DDI clashes.
              </p>

              <div className="mt-4 space-y-2.5">
                {cabinet.map((med) => (
                  <div
                    key={med.id}
                    className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-3"
                  >
                    <div>
                      <div className="text-sm font-semibold text-slate-800">{med.name}</div>
                      <div className="text-xs text-slate-500">Salt: {med.salt}</div>
                    </div>
                    <button
                      onClick={() => deleteFromCabinet(med.id)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  onClick={() => addToCabinet("Telma 40", "Telmisartan 40mg", "IR")}
                  className="rounded-lg bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-700 hover:bg-teal-100"
                >
                  + Add Telmisartan 40mg
                </button>
                <button
                  onClick={() => addToCabinet("Glycomet-SR 500", "Metformin 500mg", "SR")}
                  className="rounded-lg bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-700 hover:bg-teal-100"
                >
                  + Add Metformin SR
                </button>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: PRESCRIPTION & LAB DE-JARGONER */}
        {activeTab === "rx" && (
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="glass-card rounded-2xl p-6">
              <h2 className="text-lg font-bold text-slate-800">
                Vernacular Prescription & Lab De-Jargoner
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Converts 1-0-1, BD, HS, AC/PC & lab markers (HbA1c, CBC, TSH) into Hindi & English.
              </p>
              <textarea
                rows={6}
                value={rxText}
                onChange={(e) => setRxText(e.target.value)}
                className="mt-4 w-full rounded-xl border border-slate-200 p-3 font-mono text-sm"
              />
              <button
                onClick={handleScanRx}
                disabled={rxLoading}
                className="mt-4 rounded-xl bg-[#0D9488] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#0F766E]"
              >
                {rxLoading ? "Translating..." : "De-Jargon & Check Interactions"}
              </button>
            </div>

            <div className="space-y-4">
              {rxResult && (
                <>
                  {rxResult.ddi_alerts?.length > 0 && (
                    <div className="rounded-2xl border-2 border-rose-500 bg-rose-50 p-4 text-rose-900">
                      <div className="font-bold text-rose-700">Prescription DDI Warning</div>
                      {rxResult.ddi_alerts.map((a, i) => (
                        <p key={i} className="mt-1 text-sm">
                          <strong>{a.salts.join(" + ")}</strong>:{" "}
                          {lang === "hi" ? a.mechanism_hi : a.mechanism_en}
                        </p>
                      ))}
                    </div>
                  )}

                  {rxResult.tts_audio_hi && (
                    <div className="glass-card flex items-center gap-3 rounded-2xl p-4">
                      <Volume2 className="h-5 w-5 text-[#0D9488]" />
                      <audio controls src={rxResult.tts_audio_hi} className="h-8 flex-1" />
                    </div>
                  )}

                  <div className="glass-card rounded-2xl p-5">
                    <h3 className="font-bold text-slate-800">Visual Pill Schedule</h3>
                    <div className="mt-3 space-y-2.5">
                      {rxResult.medication_schedules?.map((m, i) => (
                        <div key={i} className="rounded-xl border border-slate-200 bg-white p-3">
                          <div className="text-xs font-mono text-slate-500">{m.raw_line}</div>
                          <div className="mt-1 text-sm font-semibold text-teal-800">
                            {lang === "hi" ? m.instruction_hi : m.instruction_en}
                          </div>
                          <div className="mt-2 flex gap-2 text-xs">
                            <span className="rounded bg-amber-50 px-2 py-0.5">
                              Morning: {m.schedule.morning}
                            </span>
                            <span className="rounded bg-sky-50 px-2 py-0.5">
                              Afternoon: {m.schedule.afternoon}
                            </span>
                            <span className="rounded bg-indigo-50 px-2 py-0.5">
                              Night: {m.schedule.night}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {rxResult.lab_findings?.length > 0 && (
                    <div className="glass-card rounded-2xl p-5">
                      <h3 className="font-bold text-slate-800">Lab Report Insights</h3>
                      <div className="mt-3 space-y-2.5">
                        {rxResult.lab_findings.map((lf, i) => (
                          <div key={i} className="rounded-xl border border-slate-200 bg-white p-3">
                            <div className="flex items-center justify-between">
                              <span className="font-semibold">{lf.display_name}</span>
                              <span
                                className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                                  lf.status === "NORMAL"
                                    ? "bg-emerald-100 text-emerald-700"
                                    : "bg-rose-100 text-rose-700"
                                }`}
                              >
                                {lf.value} {lf.unit} ({lf.status})
                              </span>
                            </div>
                            <p className="mt-1 text-xs text-slate-600">
                              {lang === "hi" ? lf.meaning_hi : lf.meaning_en}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: ER BREAK-GLASS & DISTRICT P2P MESH */}
        {activeTab === "er" && (
          <div className="grid gap-6 lg:grid-cols-2">
            {/* Break-Glass Portal */}
            <div className="glass-card rounded-2xl p-6">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-lg font-bold text-slate-800">
                  <Lock className="h-5 w-5 text-rose-600" />
                  {t.erTitle}
                </h2>
                {countdownSec > 0 && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-600 px-3 py-1 text-xs font-bold text-white">
                    <Clock className="h-3.5 w-3.5" />
                    {formatCountdown(countdownSec)}
                  </span>
                )}
              </div>

              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <input
                  value={doctorId}
                  onChange={(e) => setDoctorId(e.target.value)}
                  placeholder="Verified Doctor ID"
                  className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
                <input
                  value={qrToken}
                  onChange={(e) => setQrToken(e.target.value)}
                  placeholder="Lock-Screen QR Token"
                  className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </div>

              <button
                onClick={triggerBreakGlass}
                className="mt-4 w-full rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-rose-700"
              >
                Execute Break-Glass 30-Min Emergency Unlock
              </button>

              {breakGlassRes?.emergencyVitals && (
                <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50/70 p-4 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-rose-900">
                      {breakGlassRes.emergencyVitals.patientName} (
                      {breakGlassRes.emergencyVitals.age}y)
                    </span>
                    <span className="rounded-lg bg-rose-600 px-2.5 py-0.5 font-extrabold text-white">
                      Blood: {breakGlassRes.emergencyVitals.bloodGroup}
                    </span>
                  </div>
                  <div className="mt-2 text-xs text-rose-800">
                    <strong>Allergies:</strong>{" "}
                    {breakGlassRes.emergencyVitals.criticalAllergies.join(", ")}
                  </div>
                  <div className="mt-1 text-xs text-slate-700">
                    <strong>Active DDI Meds:</strong>{" "}
                    {breakGlassRes.emergencyVitals.activeDdiMeds.join(", ")}
                  </div>
                  <div className="mt-2 text-[11px] font-semibold text-teal-700">
                    Full Private History: SEALED (Zero-Trust Scope: EMERGENCY_VITALS_ONLY)
                  </div>
                </div>
              )}

              {/* SHA-256 Hash-Chained Audit Ledger */}
              <div className="mt-5 border-t border-slate-200 pt-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase text-slate-500">
                    SHA-256 Hash-Chained Audit Ledger
                  </h3>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                    <ShieldCheck className="h-4 w-4" />
                    {chainValid ? "Chain Verified" : "Chain Tampered!"}
                  </span>
                </div>
                <div className="mt-2 max-h-48 space-y-2 overflow-y-auto">
                  {auditLogs.map((log) => (
                    <div key={log.entryHash} className="rounded-lg bg-slate-50 p-2.5 text-xs">
                      <div className="flex justify-between font-semibold">
                        <span>{log.doctorId}</span>
                        <span className="text-slate-500">{log.timestamp}</span>
                      </div>
                      <div className="mt-1 truncate font-mono text-[10px] text-slate-500">
                        Hash: {log.entryHash}
                      </div>
                    </div>
                  ))}
                  {auditLogs.length === 0 && (
                    <p className="text-xs text-slate-400">No Break-Glass events recorded yet.</p>
                  )}
                </div>
              </div>
            </div>

            {/* District P2P Mesh Monitor */}
            <div className="glass-card rounded-2xl p-6">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-lg font-bold text-slate-800">
                  <Network className="h-5 w-5 text-[#0D9488]" />
                  {t.meshTitle}
                </h2>
                <span className="rounded-full bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-700">
                  Local Queue: {offlineQueueCount}
                </span>
              </div>

              <button
                onClick={simulateRuralP2PSync}
                className="mt-4 rounded-xl bg-[#0D9488] px-4 py-2 text-xs font-bold text-white hover:bg-[#0F766E]"
              >
                Simulate Rural P2P Village Triage Sync (CRDT)
              </button>

              <div className="mt-4 space-y-3">
                {meshRecords.map((rec) => (
                  <div
                    key={rec.recordId}
                    className="rounded-xl border border-slate-200 bg-white p-3.5 text-sm"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-800">{rec.clinicNode}</span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {rec.triageLevel}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600">{rec.notes}</p>
                    <div className="mt-2 font-mono text-[10px] text-slate-400">
                      VectorClock: {JSON.stringify(rec.vectorClock)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
