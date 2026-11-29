import React, { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ExternalLink,
  FileText,
  Info,
  Lock,
  MapPin,
  MessageSquare,
  Mic,
  Pill,
  Plus,
  Printer,
  QrCode,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Tag,
  Trash2,
  Upload,
  UserPlus,
  Volume2,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import StoreMap from "./StoreMap";
import { ML_API, gwFetch } from "../utils/api";

const DEFAULT_VENDORS = [
  {
    platform: "Jan Aushadhi",
    badge: "82% OFF",
    subtitle: "Generic equivalent",
    priceLabel: "Best price",
    savingsLabel: "Highest savings",
    is_generic: true,
    buy_url: "https://janaushadhi.gov.in/ProductList.aspx",
  },
  {
    platform: "Tata 1mg",
    subtitle: "Generic equivalent",
    priceLabel: "Price",
    savingsLabel: "Good savings",
    is_generic: false,
    buy_url: "https://www.1mg.com",
  },
  {
    platform: "PharmEasy",
    subtitle: "Generic equivalent",
    priceLabel: "Price",
    savingsLabel: "Good savings",
    is_generic: false,
    buy_url: "https://pharmeasy.in",
  },
  {
    platform: "Flipkart Health+",
    subtitle: "Generic equivalent",
    priceLabel: "Price",
    savingsLabel: "Savings available",
    is_generic: false,
    buy_url: "https://www.flipkart.com",
  },
  {
    platform: "Amazon Pharmacy",
    subtitle: "Generic equivalent",
    priceLabel: "Price",
    savingsLabel: "Savings available",
    is_generic: false,
    buy_url: "https://www.amazon.in",
  },
];

function MiniSparkline({ color = "#1d868b" }) {
  return (
    <svg viewBox="0 0 120 32" className="h-7 w-full">
      <polyline
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        points="2,24 22,18 42,22 64,12 86,20 106,8 118,14"
      />
    </svg>
  );
}

export default function PatientDashboard({ user, onUserUpdate, lang, activeNav = "dashboard", onNavChange }) {
  const [activeProfile, setActiveProfile] = useState(user.familyProfiles?.[0]?.id || "fam-self");
  const fileInputRef = useRef(null);

  // Strip Scanner
  const [stripFile, setStripFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState([]);
  const [scanResult, setScanResult] = useState(null);
  const [scanError, setScanError] = useState("");
  const [scanning, setScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState(0);
  const [scanStage, setScanStage] = useState("");
  const [showTranscript, setShowTranscript] = useState(false);

  // Webcam
  const [cameraOpen, setCameraOpen] = useState(false);
  const videoRef = useRef(null);
  const streamRef = useRef(null);

  // Prescription & Lab Reader
  const [rxFile, setRxFile] = useState(null);
  const [rxText, setRxText] = useState(
    "Tab Metformin 500mg SR 1-0-1 PC\nTab Ibuprofen 400mg SOS\nHbA1c: 8.2\nHemoglobin: 10.4"
  );
  const [rxResult, setRxResult] = useState(null);
  const [rxScanning, setRxScanning] = useState(false);
  const [stores, setStores] = useState([]);
  const [schemes, setSchemes] = useState([]);

  // Bill Overcharge Auditor
  const [billFile, setBillFile] = useState(null);
  const [billText, setBillText] = useState("Telma 40 1x15 184.50\nDolo 650 1x15 33.75\nAzithral 500 1x5 119.00");
  const [billResult, setBillResult] = useState(null);
  const [billLoading, setBillLoading] = useState(false);

  // Selfie Face Enrollment
  const faceVideoRef = useRef(null);
  const faceStreamRef = useRef(null);
  const [faceCamOpen, setFaceCamOpen] = useState(false);
  const [faceMsg, setFaceMsg] = useState("");

  // Clinical Guidance Assistant (Talk & Chat)
  const [chatQuestion, setChatQuestion] = useState("");
  const [chatHistory, setChatHistory] = useState([
    {
      sender: "bot",
      text: "Ask me about any medicine's treatment use, generic price, or drug interactions (works online & offline).",
      mode: "READY",
    },
  ]);
  const [chatLoading, setChatLoading] = useState(false);

  // Family & Vault
  const [famName, setFamName] = useState("");
  const [famRel, setFamRel] = useState("Parent");
  const [bloodGroup, setBloodGroup] = useState(user.bloodGroup || "O+");
  const [allergiesText, setAllergiesText] = useState((user.allergies || []).join(", "));
  const [emergencyContact, setEmergencyContact] = useState((user.emergencyContacts || [])[0] || "");
  const [vaultSavedMsg, setVaultSavedMsg] = useState("");

  useEffect(() => {
    fetch(`${ML_API}/api/v1/nearby-stores?lat=28.6139&lon=77.2090`)
      .then((r) => r.json())
      .then((d) => setStores(d.stores || []))
      .catch(() => {});
    gwFetch("/api/v1/schemes")
      .then((d) => setSchemes(d.schemes || []))
      .catch(() => {});
  }, []);

  const cabinet = user.cabinet || [];

  useEffect(() => {
    if (searchQuery.trim().length < 2) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`${ML_API}/api/v1/medicines/search?q=${encodeURIComponent(searchQuery.trim())}`);
        const data = await res.json();
        setSearchResults(data.results || []);
      } catch {
        setSearchResults([]);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const runScan = async ({ file = null, brand = "", ocr = "" }) => {
    setScanning(true);
    setScanError("");
    setScanProgress(10);
    setScanStage(file ? "Uploading medicine strip photo..." : "Querying 257k+ clinical database...");

    let stageTimer = null;
    try {
      const fd = new FormData();
      if (file) fd.append("file", file);
      if (brand) fd.append("brand_hint", brand);
      if (ocr) fd.append("ocr_text", ocr);
      fd.append("active_cabinet_salts", JSON.stringify(cabinet.map((c) => c.salt)));
      fd.append("lang", lang);
      fd.append("include_tts", "true");

      const data = await new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("POST", `${ML_API}/api/v1/scan-medicine`);

        xhr.upload.onprogress = (ev) => {
          if (ev.lengthComputable) {
            const pct = Math.min(35, Math.round((ev.loaded / ev.total) * 35));
            setScanProgress(pct);
          }
        };

        xhr.upload.onload = () => {
          setScanProgress(45);
          setScanStage("OpenCV glare removal & PP-OCRv4 text extraction...");
          stageTimer = setInterval(() => {
            setScanProgress((p) => {
              if (p < 70) {
                setScanStage("Extracting chemical salts & matching 257k+ generics...");
                return p + 8;
              }
              if (p < 92) {
                setScanStage("Generating neural voice explanation & online prices...");
                return p + 4;
              }
              return p;
            });
          }, 500);
        };

        xhr.onload = () => {
          if (stageTimer) clearInterval(stageTimer);
          try {
            const parsed = JSON.parse(xhr.responseText);
            if (xhr.status >= 200 && xhr.status < 300) resolve(parsed);
            else reject(new Error(parsed.detail || `Scan failed (${xhr.status})`));
          } catch {
            reject(new Error("Invalid response from OCR server."));
          }
        };
        xhr.onerror = () => {
          if (stageTimer) clearInterval(stageTimer);
          reject(new Error("Network error: Could not reach ML Vision Service on port 8000."));
        };
        xhr.send(fd);
      });

      setScanProgress(100);
      setScanStage("Scan complete!");
      setScanResult(data);
      if (data.nearby_jan_aushadhi_stores?.length) setStores(data.nearby_jan_aushadhi_stores);
    } catch (e) {
      if (stageTimer) clearInterval(stageTimer);
      setScanError(e.message || "Could not reach OCR service.");
    } finally {
      setScanning(false);
    }
  };

  const handleFileChange = (file) => {
    if (!file) return;
    setStripFile(file);
    setPreviewUrl(URL.createObjectURL(file));
    runScan({ file });
  };

  const openWebcam = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      streamRef.current = stream;
      setCameraOpen(true);
      setTimeout(() => {
        if (videoRef.current) videoRef.current.srcObject = stream;
      }, 100);
    } catch {
      setScanError("Camera access denied or unavailable. Please upload a strip image instead.");
    }
  };

  const captureWebcam = () => {
    if (!videoRef.current) return;
    const canvas = document.createElement("canvas");
    canvas.width = videoRef.current.videoWidth || 1280;
    canvas.height = videoRef.current.videoHeight || 720;
    canvas.getContext("2d").drawImage(videoRef.current, 0, 0);
    canvas.toBlob((blob) => {
      if (blob) {
        const file = new File([blob], "webcam-strip.jpg", { type: "image/jpeg" });
        handleFileChange(file);
      }
      closeWebcam();
    }, "image/jpeg", 0.92);
  };

  const closeWebcam = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    setCameraOpen(false);
  };

  const handleScanRx = async (uploadedFile = null) => {
    setRxScanning(true);
    try {
      const fd = new FormData();
      if (uploadedFile) fd.append("file", uploadedFile);
      else if (rxFile) fd.append("file", rxFile);
      if (rxText.trim() && !uploadedFile) fd.append("prescription_text", rxText);
      fd.append("active_cabinet_salts", JSON.stringify(cabinet.map((c) => c.salt)));
      fd.append("lang", lang);
      fd.append("include_tts", "true");
      const res = await fetch(`${ML_API}/api/v1/scan-prescription`, { method: "POST", body: fd });
      const data = await res.json();
      setRxResult(data);
      // Auto-save uploaded prescription / lab report to Patient's longitudinal vault
      try {
        const saved = await gwFetch("/api/v1/patient/records", {
          method: "POST",
          body: JSON.stringify({
            title: uploadedFile ? uploadedFile.name : "Prescription & Lab Analysis",
            type: "PRESCRIPTION_LAB",
            rawText: data.raw_text || "",
            detectedSalts: data.detected_salts || [],
            labFindings: data.lab_findings || [],
            doctorSummary: data.doctor_summary?.en || "",
          }),
        });
        onUserUpdate({ ...user, medicalRecords: saved.medicalRecords });
      } catch {}
    } finally {
      setRxScanning(false);
    }
  };

  const addMedToCabinet = async (name, salt, release = "IR") => {
    const data = await gwFetch("/api/v1/patient/cabinet", {
      method: "POST",
      body: JSON.stringify({ profileId: activeProfile, name, salt, release }),
    });
    onUserUpdate({ ...user, cabinet: data.cabinet });
  };

  const removeMed = async (id) => {
    const data = await gwFetch(`/api/v1/patient/cabinet/${id}`, { method: "DELETE" });
    onUserUpdate({ ...user, cabinet: data.cabinet });
  };

  const addFamilyMember = async (e) => {
    e.preventDefault();
    if (!famName) return;
    const data = await gwFetch("/api/v1/patient/family", {
      method: "POST",
      body: JSON.stringify({ name: famName, relation: famRel, bloodGroup: "O+" }),
    });
    onUserUpdate({ ...user, familyProfiles: data.familyProfiles });
    setFamName("");
  };

  const saveVault = async (e) => {
    e.preventDefault();
    const data = await gwFetch("/api/v1/patient/vault", {
      method: "PUT",
      body: JSON.stringify({
        bloodGroup,
        allergies: allergiesText.split(",").map((s) => s.trim()).filter(Boolean),
        emergencyContacts: [emergencyContact],
      }),
    });
    onUserUpdate(data.user);
    setVaultSavedMsg("AES-256-GCM Emergency Vault re-encrypted & synced!");
    setTimeout(() => setVaultSavedMsg(""), 3000);
  };

  const speakOffline = (text, speechLang = "en-IN") => {
    if (!("speechSynthesis" in window) || !text) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = speechLang;
    window.speechSynthesis.speak(u);
  };

  const askAssistant = async (qOverride = null) => {
    const q = (qOverride ?? chatQuestion).trim();
    if (!q) return;
    setChatHistory((prev) => [...prev, { sender: "user", text: q }]);
    if (!qOverride) setChatQuestion("");
    setChatLoading(true);
    try {
      const res = await fetch(`${ML_API}/api/v1/assistant/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: q,
          lang,
          active_salts: cabinet.map((c) => c.salt),
        }),
      });
      const data = await res.json();
      setChatHistory((prev) => [
        ...prev,
        {
          sender: "bot",
          text: lang === "en" ? data.answer_en : `${data.answer_localized}\n\n(EN: ${data.answer_en})`,
          mode: data.mode,
          audio: data.audio_data_uri,
        },
      ]);
    } catch {
      setChatHistory((prev) => [
        ...prev,
        { sender: "bot", text: "Offline fallback: Check your saved Family Cabinet or scan a medicine strip.", mode: "OFFLINE" },
      ]);
    } finally {
      setChatLoading(false);
    }
  };

  const startVoiceInput = () => {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      alert("Voice input requires Chrome/Edge speech recognition.");
      return;
    }
    const rec = new SpeechRec();
    rec.lang = lang === "hi" ? "hi-IN" : "en-IN";
    rec.onresult = (e) => {
      const spoken = e.results[0][0].transcript;
      setChatQuestion(spoken);
      askAssistant(spoken);
    };
    rec.start();
  };

  const handleAuditBill = async (uploaded = null) => {
    setBillLoading(true);
    try {
      const fd = new FormData();
      if (uploaded) fd.append("file", uploaded);
      else if (billFile) fd.append("file", billFile);
      if (billText.trim() && !uploaded) fd.append("bill_text", billText);
      const res = await fetch(`${ML_API}/api/v1/scan-bill`, { method: "POST", body: fd });
      setBillResult(await res.json());
    } finally {
      setBillLoading(false);
    }
  };

  const startFaceEnrollCam = async () => {
    setFaceMsg("");
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" } });
      faceStreamRef.current = s;
      setFaceCamOpen(true);
      setTimeout(() => {
        if (faceVideoRef.current) faceVideoRef.current.srcObject = s;
      }, 100);
    } catch {
      setFaceMsg("Camera unavailable.");
    }
  };

  const captureAndEnrollFace = async () => {
    if (!faceVideoRef.current) return;
    try {
      const canvas = document.createElement("canvas");
      canvas.width = 480;
      canvas.height = 360;
      canvas.getContext("2d").drawImage(faceVideoRef.current, 0, 0, 480, 360);
      const imageBase64 = canvas.toDataURL("image/jpeg", 0.85);
      faceStreamRef.current?.getTracks().forEach((t) => t.stop());
      setFaceCamOpen(false);
      const data = await gwFetch("/api/v1/auth/face-enroll", {
        method: "POST",
        body: JSON.stringify({ imageBase64 }),
      });
      onUserUpdate(data.user);
      setFaceMsg("Selfie Face Verification enrolled! You can now sign in without a password.");
    } catch (e) {
      setFaceMsg(e.message);
    }
  };

  const vendorCards = scanResult?.clinical_match?.online_price_comparison?.length
    ? scanResult.clinical_match.online_price_comparison.slice(0, 5)
    : DEFAULT_VENDORS;

  return (
    <div className="space-y-6">
      {/* Mobile Sub-Nav */}
      <div className="flex md:hidden flex-wrap gap-2">
        {["dashboard", "medicines", "interactions", "emergency"].map((tab) => (
          <button
            key={tab}
            onClick={() => onNavChange?.(tab)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-bold capitalize ${
              activeNav === tab ? "bg-[#1d868b] text-white" : "bg-white border border-slate-200 text-[#5c697b]"
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {/* ==================== DASHBOARD VIEW (EXACT CANVA LAYOUT) ==================== */}
      {activeNav === "dashboard" && (
        <div className="space-y-6">
          {/* HERO SECTION */}
          <div className="relative overflow-hidden rounded-3xl border border-slate-200/80 bg-gradient-to-r from-[#f4fbfb] via-white to-[#edf7f7] p-6 sm:p-8 shadow-sm">
            <div className="grid gap-6 lg:grid-cols-12 lg:items-center">
              <div className="lg:col-span-8 space-y-4">
                <div>
                  <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-[#122b41]">
                    {lang === "hi" ? "स्कैन करें। तुलना करें। सुरक्षित रहें।" : "Scan. Compare. Stay Safe."}
                  </h1>
                  <p className="mt-1 text-sm font-medium text-[#5c697b]">
                    {lang === "hi"
                      ? "एक सुरक्षित स्थान पर दवा की कीमतें और टकराव जांचें।"
                      : "Check medicine prices and interactions in one secure place."}
                  </p>
                </div>

                {/* Inner Dashed OCR Scanner Card (Matches Canva Screenshot + Drag & Drop) */}
                <div
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const f = e.dataTransfer?.files?.[0];
                    if (f) handleFileChange(f);
                  }}
                  className="rounded-2xl border-2 border-dashed border-slate-200 hover:border-[#1d868b]/60 bg-white p-5 shadow-sm transition"
                >
                  <div className="flex flex-col sm:flex-row items-center gap-5">
                    {/* Uploaded Preview or Blister Pack SVG Illustration */}
                    <div className="relative flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-teal-100 bg-teal-50/40">
                      {previewUrl ? (
                        <img src={previewUrl} alt="Uploaded strip" className="h-full w-full object-cover" />
                      ) : (
                        <Pill className="h-10 w-10 text-[#1d868b]" />
                      )}
                      <span className="absolute top-1.5 left-1.5 h-3 w-3 border-t-2 border-l-2 border-[#1d868b]" />
                      <span className="absolute bottom-1.5 right-1.5 h-3 w-3 border-b-2 border-r-2 border-[#1d868b]" />
                    </div>

                    <div className="flex-1 space-y-2 text-center sm:text-left">
                      <h2 className="text-base font-extrabold text-[#1d868b]">
                        OCR Medicine Strip Scanner
                      </h2>
                      <p className="text-xs text-[#4d4d4d]">
                        Upload or drag-and-drop a clear image of your medicine strip and we&apos;ll read the details automatically.
                      </p>
                      <div className="flex flex-wrap justify-center sm:justify-start gap-2.5 pt-1">
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            e.target.value = "";
                            if (f) handleFileChange(f);
                          }}
                        />
                        <button
                          onClick={() => fileInputRef.current?.click()}
                          className="inline-flex items-center gap-2 rounded-xl bg-[#1d868b] px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-[#176f73]"
                        >
                          <Upload className="h-4 w-4" />
                          {stripFile ? stripFile.name.slice(0, 18) : "Upload medicine strip"}
                        </button>
                        <button
                          onClick={openWebcam}
                          className="inline-flex items-center gap-2 rounded-xl border border-[#1d868b]/40 bg-white px-4 py-2.5 text-xs font-bold text-[#1d868b] hover:bg-teal-50"
                        >
                          <Camera className="h-4 w-4" /> Use camera
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Quick Search Bar + Secure Badge */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1d868b]">
                    <ShieldCheck className="h-4 w-4" /> Your scan is processed securely
                  </div>
                  <div className="relative flex-1 max-w-sm">
                    <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                    <input
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Quick search 257k+ brands/salts..."
                      className="w-full rounded-xl border border-slate-200 bg-white pl-8 pr-3 py-1.5 text-xs"
                    />
                    {searchResults.length > 0 && (
                      <div className="absolute z-20 mt-1 max-h-52 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg">
                        {searchResults.slice(0, 8).map((item) => (
                          <button
                            key={item.id}
                            onClick={() => {
                              setSearchQuery(item.brand_name);
                              setSearchResults([]);
                              runScan({ brand: item.brand_name, ocr: item.canonical_name });
                            }}
                            className="flex w-full items-center justify-between border-b border-slate-100 px-3 py-2 text-left text-xs hover:bg-teal-50"
                          >
                            <span className="font-bold text-[#122b41]">{item.brand_name}</span>
                            <span className="font-bold text-[#1d868b]">₹{item.unit_price_inr}/tab</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Right Hero Blister Pack Graphic */}
              <div className="hidden lg:flex lg:col-span-4 justify-center">
                <div className="relative rounded-2xl bg-white/80 border border-teal-100 p-6 text-center shadow-sm">
                  <div className="mx-auto flex h-28 w-44 items-center justify-center rounded-xl bg-gradient-to-br from-teal-50 to-slate-100 border border-slate-200">
                    <div className="grid grid-cols-4 gap-2">
                      {[...Array(8)].map((_, i) => (
                        <div key={i} className="h-5 w-5 rounded-full bg-white border-2 border-[#1d868b]/50 shadow-inner" />
                      ))}
                    </div>
                  </div>
                  <div className="mt-3 text-xs font-bold text-[#122b41]">Scan to know more about your medicine</div>
                  <div className="mt-2 flex justify-center gap-2">
                    <button onClick={() => runScan({ brand: "Telma 40", ocr: "Telmisartan 40mg IP 15 Tablets" })} className="rounded-lg bg-teal-50 px-2.5 py-1 text-[11px] font-bold text-[#1d868b]">Demo: Telma 40</button>
                    <button onClick={() => runScan({ brand: "Dolo 650", ocr: "Paracetamol 650mg IP 15 Tablets" })} className="rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-700">Demo: Dolo 650</button>
                  </div>
                </div>
              </div>
            </div>

            {cameraOpen && (
              <div className="mt-4 rounded-2xl bg-slate-950 p-4 text-center space-y-3">
                <video ref={videoRef} autoPlay playsInline className="mx-auto max-h-60 rounded-xl" />
                <div className="flex justify-center gap-3">
                  <button onClick={captureWebcam} className="rounded-xl bg-[#1d868b] px-5 py-2 text-xs font-bold text-white">Capture & Scan</button>
                  <button onClick={closeWebcam} className="rounded-xl bg-slate-700 px-4 py-2 text-xs font-bold text-white">Cancel</button>
                </div>
              </div>
            )}
            {scanning && (
              <div className="mt-4 rounded-2xl border border-teal-200 bg-white p-4 space-y-2 shadow-sm">
                <div className="flex items-center justify-between text-xs font-bold text-[#1d868b]">
                  <span>{scanStage || "Processing medicine strip..."}</span>
                  <span>{scanProgress}%</span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-teal-100">
                  <div
                    className="h-full rounded-full bg-[#1d868b] transition-all duration-300"
                    style={{ width: `${scanProgress}%` }}
                  />
                </div>
              </div>
            )}
            {scanError && <div className="mt-3 rounded-xl bg-rose-50 p-3 text-xs font-bold text-rose-700">{scanError}</div>}
          </div>

          {/* LIVE SCAN DETAILS (Shown when user scans/searches a medicine) */}
          {scanResult && (
            <div className="rounded-2xl border border-teal-200 bg-white p-5 shadow-sm space-y-4">
              {scanResult.extracted?.salts?.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-100 pb-3 text-xs">
                  <span className="font-bold text-[#5c697b]">Detected Active Salts:</span>
                  {scanResult.extracted.salts.map((s, i) => (
                    <span key={i} className="rounded-full bg-teal-100 px-2.5 py-0.5 font-bold text-[#1d868b]">{s}</span>
                  ))}
                </div>
              )}

              {!scanResult.clinical_match?.matched && scanResult.online_fallback_info && (
                <div className="rounded-2xl border border-teal-200 bg-teal-50/50 p-4 text-xs text-[#122b41] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-extrabold text-sm text-[#1d868b]">
                      {scanResult.online_fallback_info.name} (RxCUI: {scanResult.online_fallback_info.rxnorm_cui})
                    </span>
                    <span className="rounded-full bg-[#1d868b] px-2.5 py-0.5 text-[10px] font-bold text-white">
                      {scanResult.online_fallback_info.source}
                    </span>
                  </div>
                  <p><strong>Indications / Use: </strong>{scanResult.online_fallback_info.indications}</p>
                  {scanResult.online_fallback_info.warnings && (
                    <p className="text-amber-800"><strong>Warnings: </strong>{scanResult.online_fallback_info.warnings}</p>
                  )}
                  <div className="flex flex-wrap gap-2 pt-1">
                    <a href={scanResult.online_fallback_info.search_url_1mg} target="_blank" rel="noreferrer" className="rounded-lg bg-[#1d868b] px-3 py-1.5 font-bold text-white">
                      View on Tata 1mg
                    </a>
                    <a href={scanResult.online_fallback_info.search_url_pharmeasy} target="_blank" rel="noreferrer" className="rounded-lg border border-[#1d868b] bg-white px-3 py-1.5 font-bold text-[#1d868b]">
                      View on PharmEasy
                    </a>
                  </div>
                </div>
              )}

              {!scanResult.clinical_match?.matched && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-xs text-[#122b41] space-y-2">
                  <div className="font-bold">Could not auto-match this strip in the 257k+ database.</div>
                  <p className="text-[#5c697b]">
                    Type the brand name or chemical salt below (e.g., <em>Dolo 650</em>, <em>Azithral</em>, <em>Pan-D</em>) to get full generic price comparison &amp; voice explanation:
                  </p>
                  <div className="flex gap-2">
                    <input
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Enter brand or salt name..."
                      className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs"
                    />
                    <button
                      onClick={() => searchQuery && runScan({ brand: searchQuery, ocr: searchQuery })}
                      className="rounded-lg bg-[#1d868b] px-4 py-1.5 font-bold text-white"
                    >
                      Match Now
                    </button>
                  </div>
                </div>
              )}

              {scanResult.clinical_match?.matched && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="max-w-2xl space-y-1">
                      <h3 className="text-lg font-extrabold text-[#122b41]">
                        {scanResult.clinical_match.salt_info.canonical_name}
                        <span className="ml-2 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-[#5c697b]">
                          {scanResult.clinical_match.release_type_locked}
                        </span>
                      </h3>
                      <p className="text-sm text-[#4d4d4d]">
                        <strong>Use: </strong>
                        {lang === "hi" ? scanResult.clinical_match.salt_info.purpose_hi : scanResult.clinical_match.salt_info.purpose_en}
                      </p>
                      <p className="text-xs text-[#5c697b]">
                        <strong>Side Effects: </strong>
                        {lang === "hi" ? scanResult.clinical_match.salt_info.side_effects_hi : scanResult.clinical_match.salt_info.side_effects_en}
                      </p>
                    </div>
                    <button
                      onClick={() => addMedToCabinet(scanResult.clinical_match.reference_medicine?.brand_name, scanResult.clinical_match.salt_info.canonical_name, scanResult.clinical_match.release_type_locked)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-teal-50 px-3 py-2 text-xs font-bold text-[#1d868b]"
                    >
                      <Plus className="h-4 w-4" /> Add to Cabinet
                    </button>
                  </div>

                  {(scanResult.tts_audio_selected || scanResult.tts_audio_hi || scanResult.voice_transcript) && (
                    <div className="rounded-2xl border border-teal-100 bg-slate-50 p-4 space-y-3">
                      <div className="flex flex-wrap items-center gap-3">
                        <div className="flex items-center gap-2 shrink-0">
                          <Volume2 className="h-5 w-5 text-[#1d868b]" />
                          <span className="text-xs font-extrabold text-[#122b41]">
                            Voice Explanation ({lang.toUpperCase()}):
                          </span>
                        </div>

                        {(scanResult.tts_audio_selected || scanResult.tts_audio_hi) ? (
                          <audio controls src={scanResult.tts_audio_selected || scanResult.tts_audio_hi} className="h-8 flex-1 min-w-[200px]" />
                        ) : (
                          <button
                            onClick={() => speakOffline(scanResult.voice_transcript?.selected_text || scanResult.voice_transcript?.en, lang === "en" ? "en-IN" : `${lang}-IN`)}
                            className="rounded-lg bg-[#1d868b] px-3 py-1.5 text-xs font-bold text-white"
                          >
                            Play Voice ({lang.toUpperCase()})
                          </button>
                        )}

                        <button
                          onClick={() => setShowTranscript((v) => !v)}
                          className="ml-auto rounded-lg border border-[#1d868b]/40 bg-white px-3 py-1.5 text-xs font-bold text-[#1d868b] hover:bg-teal-50"
                        >
                          {showTranscript ? "Hide Transcript" : "Show Transcript"}
                        </button>
                      </div>

                      {showTranscript && scanResult.voice_transcript && (
                        <div className="grid gap-2 md:grid-cols-2 text-xs pt-1 border-t border-slate-200/70">
                          <div className="rounded-xl bg-white p-3 border border-slate-200">
                            <div className="font-bold text-[#1d868b] mb-1">English Transcript</div>
                            <p className="text-[#4d4d4d]">{scanResult.voice_transcript.en}</p>
                          </div>
                          <div className="rounded-xl bg-white p-3 border border-slate-200">
                            <div className="font-bold text-[#1d868b] mb-1">
                              {lang === "hi" ? "हिन्दी विवरण (Hindi Transcript)" : `Regional Transcript (${lang.toUpperCase()})`}
                            </div>
                            <p className="text-[#4d4d4d]">
                              {lang === "en" ? scanResult.voice_transcript.hi : scanResult.voice_transcript.selected_text}
                            </p>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Same-Salt Other Brands Price Comparison */}
                  {scanResult.clinical_match.alternatives?.length > 0 && (
                    <div>
                      <h4 className="mb-2 text-xs font-bold uppercase text-[#5c697b]">
                        Other Brands with Same Chemical Composition ({scanResult.clinical_match.alternatives.length} options)
                      </h4>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="border-b border-slate-200 text-[#5c697b]">
                              <th className="py-2">Brand</th><th className="py-2">Manufacturer</th><th className="py-2">Pack</th><th className="py-2">MRP</th><th className="py-2">Per Tab</th><th className="py-2">Diff</th>
                            </tr>
                          </thead>
                          <tbody>
                            {scanResult.clinical_match.alternatives.slice(0, 8).map((alt) => (
                              <tr key={alt.id} className="border-b border-slate-100">
                                <td className="py-2 font-bold text-[#122b41]">
                                  {alt.brand_name}
                                  {alt.is_jan_aushadhi === 1 && <span className="ml-1.5 rounded bg-[#1d868b] px-1.5 py-0.5 text-[10px] text-white">JAN AUSHADHI</span>}
                                </td>
                                <td className="py-2 text-[#5c697b]">{alt.manufacturer}</td>
                                <td className="py-2">{alt.pack_size}</td>
                                <td className="py-2">₹{alt.mrp_inr}</td>
                                <td className="py-2 font-extrabold text-[#1d868b]">₹{alt.unit_price_inr}</td>
                                <td className="py-2">
                                  {alt.savings_vs_ref_pct > 0 ? <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-bold text-emerald-700">{alt.savings_vs_ref_pct}% cheaper</span> : "—"}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* BOTTOM TWO-COLUMN GRID (EXACT CANVA SCREENSHOT) */}
          <div className="grid gap-6 lg:grid-cols-12">
            {/* LEFT 8 COLS: Compare generic prices */}
            <div className="lg:col-span-8 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-[#1d868b]">
                    <Tag className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-extrabold text-[#122b41]">Compare generic prices</h3>
                    <p className="text-xs text-[#5c697b]">Find the best available option without compromising trust.</p>
                  </div>
                </div>
                <button
                  onClick={() => onNavChange?.("medicines")}
                  className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 px-3 py-1.5 text-xs font-semibold text-[#5c697b] hover:bg-slate-50"
                >
                  <Info className="h-3.5 w-3.5" /> How it works
                </button>
              </div>

              {/* 5 Vendor Cards */}
              <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
                {vendorCards.map((v, idx) => (
                  <div
                    key={idx}
                    className={`relative flex flex-col justify-between rounded-2xl p-3.5 ${
                      v.is_generic
                        ? "border-2 border-[#1d868b] bg-teal-50/20"
                        : "border border-slate-200 bg-white"
                    }`}
                  >
                    {v.is_generic && (
                      <span className="absolute -top-2.5 right-2 rounded-full bg-[#1d868b] px-2 py-0.5 text-[10px] font-bold text-white">
                        {v.badge || "82% OFF"}
                      </span>
                    )}
                    <div className="space-y-2">
                      <div className="text-xs font-extrabold text-[#122b41] leading-tight">
                        {v.platform.replace(" (Govt PMBJP)", "")}
                      </div>
                      <div className="text-[11px] text-[#5c697b]">Generic equivalent</div>
                      <div className="text-sm font-extrabold text-[#1d868b]">
                        {v.estimated_price_inr ? `₹${v.estimated_price_inr}` : v.priceLabel}
                      </div>
                      <MiniSparkline color={v.is_generic ? "#1d868b" : "#94a3b8"} />
                      <div className="flex items-center gap-1 text-[10px] font-semibold text-[#1d868b]">
                        <CheckCircle2 className="h-3 w-3 shrink-0" />
                        {v.is_generic ? "Highest savings" : "Good savings"}
                      </div>
                    </div>
                    <a
                      href={v.buy_url}
                      target="_blank"
                      rel="noreferrer"
                      className={`mt-3 inline-flex items-center justify-center gap-1 rounded-xl py-2 text-xs font-bold transition ${
                        v.is_generic
                          ? "bg-[#1d868b] text-white hover:bg-[#176f73]"
                          : "border border-slate-200 bg-white text-[#122b41] hover:bg-slate-50"
                      }`}
                    >
                      View offer <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                ))}
              </div>
            </div>

            {/* RIGHT 4 COLS: Drug-Drug Interaction + ER Break-Glass Cards */}
            <div className="lg:col-span-4 flex flex-col gap-4">
              {/* Amber DDI Card */}
              <div className="rounded-3xl border border-amber-200 bg-[#fffbeb] p-5 shadow-sm space-y-3">
                <div className="flex items-start gap-3">
                  <AlertTriangle className="h-8 w-8 shrink-0 text-[#f8a441]" />
                  <div>
                    <h4 className="text-sm font-extrabold text-[#122b41]">Drug-Drug Interaction</h4>
                    <p className="mt-0.5 text-xs text-[#5c697b]">
                      {scanResult?.ddi_alerts?.length
                        ? `${scanResult.ddi_alerts.length} interaction(s) detected with your cabinet!`
                        : "Potential interaction detected — review before taking together"}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => onNavChange?.("interactions")}
                  className="w-full rounded-xl border border-[#f8a441] bg-white py-2 text-xs font-bold text-[#d97706] hover:bg-amber-50"
                >
                  Review Interactions
                </button>
              </div>

              {/* Crimson ER Break-Glass Card */}
              <div className="rounded-3xl border border-rose-200 bg-[#fef2f2] p-5 shadow-sm space-y-2.5">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#d41616] text-white">
                    <ShieldAlert className="h-5 w-5" />
                  </div>
                  <div>
                    <h4 className="text-sm font-extrabold text-[#d41616]">ER Break-Glass</h4>
                    <p className="text-xs font-semibold text-[#122b41]">Emergency access session</p>
                  </div>
                </div>
                <div className="text-3xl font-extrabold tracking-tight text-[#d41616]">30:00</div>
                <button
                  onClick={() => onNavChange?.("emergency")}
                  className="w-full rounded-xl bg-[#d41616] py-2.5 text-xs font-bold text-white hover:bg-rose-700"
                >
                  Start emergency access
                </button>
                <div className="flex items-center justify-center gap-1 text-[10px] font-medium text-[#5c697b]">
                  <Lock className="h-3 w-3" /> Emergency access is logged for audit.
                </div>
              </div>
            </div>
          </div>

          {/* BUILT-IN TALK & GUIDANCE CLINICAL ASSISTANT (ONLINE AI + OFFLINE DB) */}
          <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MessageSquare className="h-5 w-5 text-[#1d868b]" />
                <h3 className="text-sm font-extrabold text-[#122b41]">
                  ArogyaMesh Voice & Clinical Guidance Assistant (Online AI + Offline 257k DB)
                </h3>
              </div>
              <span className="rounded-full bg-teal-50 px-3 py-1 text-[10px] font-bold text-[#1d868b]">
                6 Languages • Voice & Text
              </span>
            </div>

            <div className="max-h-48 space-y-2 overflow-y-auto rounded-2xl bg-slate-50 p-3">
              {chatHistory.map((msg, idx) => (
                <div
                  key={idx}
                  className={`rounded-xl p-3 text-xs ${
                    msg.sender === "user"
                      ? "ml-auto max-w-md bg-[#1d868b] text-white"
                      : "mr-auto max-w-2xl border border-slate-200 bg-white text-[#122b41]"
                  }`}
                >
                  <div className="whitespace-pre-line">{msg.text}</div>
                  {msg.mode && msg.sender === "bot" && (
                    <div className="mt-1 text-[10px] font-bold text-[#5c697b]">Source: {msg.mode}</div>
                  )}
                  {msg.audio && <audio controls src={msg.audio} className="mt-2 h-7 w-full" />}
                </div>
              ))}
            </div>

            <div className="flex gap-2">
              <button
                onClick={startVoiceInput}
                title="Speak your question"
                className="inline-flex items-center justify-center rounded-xl border border-[#1d868b]/40 bg-teal-50 px-3 text-[#1d868b] hover:bg-teal-100"
              >
                <Mic className="h-4 w-4" />
              </button>
              <input
                value={chatQuestion}
                onChange={(e) => setChatQuestion(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && askAssistant()}
                placeholder="Ask anything: e.g. 'What is Azithral 500 used for?' or 'Is Brufen safe with Warfarin?'"
                className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
              <button
                onClick={() => askAssistant()}
                disabled={chatLoading}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#1d868b] px-4 py-2 text-xs font-bold text-white hover:bg-[#176f73]"
              >
                <Send className="h-3.5 w-3.5" /> {chatLoading ? "..." : "Ask"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== MEDICINES & PRESCRIPTION READER ==================== */}
      {activeNav === "medicines" && (
        <div className="space-y-6">
          <div className="glass-card rounded-3xl p-6 space-y-4">
            <h2 className="flex items-center gap-2 text-lg font-extrabold text-[#122b41]">
              <FileText className="h-5 w-5 text-[#1d868b]" />
              Doctor Prescription & Lab Report Reader (Offline OCR + Online RxNorm/OpenFDA)
            </h2>
            <div className="grid gap-4 md:grid-cols-2">
              <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#1d868b]/40 bg-teal-50/40 p-5 text-center">
                <Upload className="h-7 w-7 text-[#1d868b] mb-2" />
                <span className="text-sm font-bold text-[#122b41]">{rxFile ? rxFile.name : "Upload Doctor Prescription / Lab Photo"}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) { setRxFile(f); handleScanRx(f); }
                  }}
                />
              </label>
              <div className="space-y-2">
                <textarea rows={4} value={rxText} onChange={(e) => setRxText(e.target.value)} className="w-full rounded-xl border border-slate-200 p-3 font-mono text-xs" />
                <button onClick={() => handleScanRx(null)} disabled={rxScanning} className="rounded-xl bg-[#1d868b] px-5 py-2.5 text-xs font-bold text-white">
                  {rxScanning ? "Analyzing..." : "Analyze & Explain Like a Doctor"}
                </button>
              </div>
            </div>
          </div>

          {rxResult && (
            <div className="space-y-4">
              {rxResult.doctor_summary && (
                <div className="glass-card rounded-2xl border-l-4 border-l-[#1d868b] p-5 space-y-3">
                  <div className="text-xs font-bold uppercase text-[#1d868b]">Doctor-Like Clinical Explanation</div>
                  <p className="text-sm font-medium text-[#122b41]">{lang === "hi" ? rxResult.doctor_summary.hi : rxResult.doctor_summary.en}</p>
                  {rxResult.tts_audio_hi && <audio controls src={rxResult.tts_audio_hi} className="h-8 w-full" />}
                </div>
              )}
              {rxResult.offline_vs_online_comparison && (
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="glass-card rounded-2xl p-4 space-y-2">
                    <div className="text-xs font-bold uppercase text-[#5c697b]">Offline Model ({rxResult.offline_vs_online_comparison.offline_ocr_engine})</div>
                    <div className="font-mono text-xs bg-slate-50 p-2 rounded-lg">{rxResult.raw_text}</div>
                  </div>
                  <div className="glass-card rounded-2xl p-4 space-y-2">
                    <div className="text-xs font-bold uppercase text-[#5c697b]">Online Model ({rxResult.offline_vs_online_comparison.online_engine})</div>
                    {rxResult.offline_vs_online_comparison.online_verified_salts?.map((v, i) => (
                      <div key={i} className="text-xs bg-slate-50 p-2 rounded-lg"><strong>{v.salt}</strong> (RxCUI: {v.rxnorm_cui}) — {v.online_indication}</div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* MEDICINE BILL / INVOICE OVERCHARGE AUDITOR */}
          <div className="glass-card rounded-3xl p-6 space-y-4">
            <h2 className="text-lg font-extrabold text-[#122b41]">
              Medicine Bill &amp; Pharmacy Invoice Overcharge Auditor
            </h2>
            <p className="text-xs text-[#5c697b]">
              Upload any pharmacy bill photo or paste bill lines to see the chemical salt, treatment use, billed price vs actual Jan Aushadhi generic cost, and exact overcharge.
            </p>
            <div className="grid gap-4 md:grid-cols-2">
              <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#1d868b]/40 bg-teal-50/40 p-5 text-center">
                <Upload className="h-7 w-7 text-[#1d868b] mb-2" />
                <span className="text-sm font-bold text-[#122b41]">{billFile ? billFile.name : "Upload Pharmacy Bill Photo"}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (f) { setBillFile(f); handleAuditBill(f); }
                  }}
                />
              </label>
              <div className="space-y-2">
                <textarea rows={3} value={billText} onChange={(e) => setBillText(e.target.value)} className="w-full rounded-xl border border-slate-200 p-3 font-mono text-xs" />
                <button onClick={() => handleAuditBill(null)} disabled={billLoading} className="rounded-xl bg-[#1d868b] px-5 py-2 text-xs font-bold text-white">
                  {billLoading ? "Auditing Bill..." : "Audit Bill & Compare Actual Cost"}
                </button>
              </div>
            </div>

            {billResult && (
              <div className="space-y-3 pt-2">
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="rounded-2xl bg-slate-50 p-3 text-xs"><span className="text-[#5c697b]">Total Billed</span><div className="text-lg font-extrabold text-[#122b41]">₹{billResult.total_billed_inr}</div></div>
                  <div className="rounded-2xl bg-teal-50 p-3 text-xs"><span className="text-[#1d868b]">Actual Generic Cost</span><div className="text-lg font-extrabold text-[#1d868b]">₹{billResult.total_actual_generic_inr}</div></div>
                  <div className="rounded-2xl bg-emerald-50 p-3 text-xs"><span className="text-emerald-700">Total Overpaid / Potential Savings</span><div className="text-lg font-extrabold text-emerald-700">₹{billResult.total_overpaid_inr} ({billResult.overall_savings_percent}%)</div></div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-[#5c697b]">
                        <th className="py-2">Billed Medicine</th><th className="py-2">Chemical &amp; Treatment</th><th className="py-2">Paid</th><th className="py-2">Actual Cost</th><th className="py-2">Diff</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(billResult.items || []).map((it, i) => (
                        <tr key={i} className="border-b border-slate-100">
                          <td className="py-2 font-bold text-[#122b41]">{it.billed_name}</td>
                          <td className="py-2 text-[#5c697b]"><strong>{it.canonical_salt}</strong><br />{it.treatment_use_en}</td>
                          <td className="py-2">₹{it.billed_price_inr}</td>
                          <td className="py-2 font-bold text-[#1d868b]">₹{it.actual_generic_price_inr}</td>
                          <td className="py-2 font-bold text-emerald-700">Save ₹{it.overpaid_inr} ({it.savings_percent}%)</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>

          {/* Saved Longitudinal Prescriptions & Lab Reports */}
          <div className="glass-card rounded-3xl p-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#122b41]">Saved Prescriptions & Lab History ({(user.medicalRecords || []).length})</h3>
              <span className="rounded-full bg-teal-50 px-3 py-1 text-xs font-bold text-[#1d868b]">Share UID: {user.id}</span>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {(user.medicalRecords || []).map((rec) => (
                <div key={rec.id} className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs space-y-1">
                  <div className="flex justify-between font-bold text-[#122b41]">
                    <span>{rec.title}</span>
                    <span className="text-[10px] text-[#5c697b]">{new Date(rec.createdAt).toLocaleDateString()}</span>
                  </div>
                  <p className="text-[#5c697b]">{rec.doctorSummary}</p>
                  <div className="flex flex-wrap gap-1 pt-1">
                    {(rec.detectedSalts || []).map((s, idx) => (
                      <span key={idx} className="rounded bg-teal-50 px-2 py-0.5 text-[10px] font-bold text-[#1d868b]">{s}</span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Government Health Schemes & Facilities */}
          {schemes.length > 0 && (
            <div className="glass-card rounded-3xl p-6 space-y-3">
              <h3 className="text-sm font-bold text-[#122b41]">Government Healthcare Facilities & Schemes Available for You</h3>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {schemes.map((sc) => (
                  <div key={sc.id} className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 text-xs space-y-2">
                    <div>
                      <div className="font-extrabold text-[#1d868b]">{sc.name}</div>
                      <div className="mt-1 font-semibold text-[#122b41]">{sc.benefit}</div>
                      <div className="mt-1 text-[#5c697b]">{sc.facilities}</div>
                    </div>
                    <a href={sc.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-bold text-[#1d868b] hover:underline">
                      Official Govt Portal <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Jan Aushadhi Map */}
          <div className="glass-card rounded-3xl p-6 space-y-3">
            <h3 className="flex items-center gap-2 text-sm font-bold text-[#122b41]"><MapPin className="h-4 w-4 text-[#1d868b]" /> Nearby Jan Aushadhi Stores</h3>
            <StoreMap stores={stores} />
          </div>
        </div>
      )}

      {/* ==================== INTERACTIONS & FAMILY CABINET ==================== */}
      {activeNav === "interactions" && (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="glass-card rounded-2xl p-6 space-y-4">
            <h3 className="flex items-center gap-2 text-sm font-bold text-[#122b41]"><UserPlus className="h-4 w-4 text-[#1d868b]" /> Family Profiles</h3>
            {(user.familyProfiles || []).map((fp) => (
              <button key={fp.id} onClick={() => setActiveProfile(fp.id)} className={`w-full rounded-xl border p-3 text-left text-xs ${activeProfile === fp.id ? "border-[#1d868b] bg-teal-50 font-bold" : "border-slate-200 bg-white"}`}>
                {fp.name} ({fp.relation}) • {fp.bloodGroup}
              </button>
            ))}
            <form onSubmit={addFamilyMember} className="space-y-2 pt-2 border-t border-slate-200">
              <input placeholder="Member Name" value={famName} onChange={(e) => setFamName(e.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs" />
              <input placeholder="Relation" value={famRel} onChange={(e) => setFamRel(e.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs" />
              <button className="w-full rounded-lg bg-[#1d868b] py-2 text-xs font-bold text-white">+ Add Family Member</button>
            </form>
          </div>
          <div className="glass-card rounded-2xl p-6 lg:col-span-2 space-y-4">
            <h3 className="flex items-center gap-2 text-sm font-bold text-[#122b41]"><Pill className="h-4 w-4 text-[#1d868b]" /> Active Medicine Cabinet (DDI Guarded)</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              {cabinet.filter((c) => !c.profileId || c.profileId === activeProfile).map((med) => (
                <div key={med.id} className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-3.5">
                  <div>
                    <div className="text-sm font-bold text-[#122b41]">{med.name}</div>
                    <div className="text-xs text-[#5c697b]">{med.salt} ({med.release})</div>
                  </div>
                  <button onClick={() => removeMed(med.id)} className="text-slate-400 hover:text-rose-600"><Trash2 className="h-4 w-4" /></button>
                </div>
              ))}
            </div>
          </div>

          {/* BUILT-IN TALK & GUIDANCE CLINICAL ASSISTANT (ONLINE AI + OFFLINE DB) */}
          <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MessageSquare className="h-5 w-5 text-[#1d868b]" />
                <h3 className="text-sm font-extrabold text-[#122b41]">
                  ArogyaMesh Voice & Clinical Guidance Assistant (Online AI + Offline 257k DB)
                </h3>
              </div>
              <span className="rounded-full bg-teal-50 px-3 py-1 text-[10px] font-bold text-[#1d868b]">
                6 Languages • Voice & Text
              </span>
            </div>

            <div className="max-h-48 space-y-2 overflow-y-auto rounded-2xl bg-slate-50 p-3">
              {chatHistory.map((msg, idx) => (
                <div
                  key={idx}
                  className={`rounded-xl p-3 text-xs ${
                    msg.sender === "user"
                      ? "ml-auto max-w-md bg-[#1d868b] text-white"
                      : "mr-auto max-w-2xl border border-slate-200 bg-white text-[#122b41]"
                  }`}
                >
                  <div className="whitespace-pre-line">{msg.text}</div>
                  {msg.mode && msg.sender === "bot" && (
                    <div className="mt-1 text-[10px] font-bold text-[#5c697b]">Source: {msg.mode}</div>
                  )}
                  {msg.audio && <audio controls src={msg.audio} className="mt-2 h-7 w-full" />}
                </div>
              ))}
            </div>

            <div className="flex gap-2">
              <button
                onClick={startVoiceInput}
                title="Speak your question"
                className="inline-flex items-center justify-center rounded-xl border border-[#1d868b]/40 bg-teal-50 px-3 text-[#1d868b] hover:bg-teal-100"
              >
                <Mic className="h-4 w-4" />
              </button>
              <input
                value={chatQuestion}
                onChange={(e) => setChatQuestion(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && askAssistant()}
                placeholder="Ask anything: e.g. 'What is Azithral 500 used for?' or 'Is Brufen safe with Warfarin?'"
                className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
              <button
                onClick={() => askAssistant()}
                disabled={chatLoading}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#1d868b] px-4 py-2 text-xs font-bold text-white hover:bg-[#176f73]"
              >
                <Send className="h-3.5 w-3.5" /> {chatLoading ? "..." : "Ask"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== EMERGENCY QR VAULT ==================== */}
      {activeNav === "emergency" && (
        <div className="grid gap-6 lg:grid-cols-2">
          <form onSubmit={saveVault} className="glass-card rounded-2xl p-6 space-y-4">
            <h2 className="text-base font-bold text-[#122b41]">AES-256-GCM Emergency Vault Manager</h2>
            {vaultSavedMsg && <div className="rounded-lg bg-emerald-50 p-2.5 text-xs font-bold text-emerald-700">{vaultSavedMsg}</div>}
            <select value={bloodGroup} onChange={(e) => setBloodGroup(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm">
              {["O+", "O-", "A+", "A-", "B+", "B-", "AB+", "AB-"].map((bg) => <option key={bg}>{bg}</option>)}
            </select>
            <input value={allergiesText} onChange={(e) => setAllergiesText(e.target.value)} placeholder="Allergies" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            <input value={emergencyContact} onChange={(e) => setEmergencyContact(e.target.value)} placeholder="Emergency Contact" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            <button className="rounded-xl bg-[#1d868b] px-5 py-2.5 text-xs font-bold text-white">Re-Encrypt & Save Vault</button>
          </form>
          <div className="glass-card flex flex-col items-center justify-center rounded-2xl p-6 text-center space-y-3">
            <span className="rounded-full bg-rose-100 px-3 py-1 text-xs font-bold text-[#d41616]">SHAREABLE TREATMENT UID & BREAK-GLASS QR</span>
            <QRCodeSVG value={user.qrToken || `BG-QR-${user.id}`} size={160} />
            <div className="text-sm font-bold text-[#122b41]">{user.name} • Blood: {bloodGroup}</div>
            <div className="rounded-lg bg-teal-50 px-3 py-1 font-mono text-xs font-bold text-[#1d868b]">
              Treatment UID: {user.id} | QR: {user.qrToken || `BG-QR-${user.id}`}
            </div>
            <div className="text-xs font-semibold text-[#d41616]">Allergies: {allergiesText}</div>
            <button onClick={() => window.print()} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-[#122b41]">
              <Printer className="h-4 w-4" /> Print Emergency & Treatment Card
            </button>
          </div>

          {/* Zomato-Style Selfie Face Verification Setup */}
          <div className="glass-card rounded-2xl p-6 lg:col-span-2 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold text-[#122b41]">Selfie Face Verification Setup (Passwordless Login)</h3>
                <p className="text-xs text-[#5c697b]">Enroll a live selfie so you can sign in instantly with Face Verification.</p>
              </div>
              <span className={`rounded-full px-3 py-1 text-xs font-bold ${user.faceEnrolled ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
                {user.faceEnrolled ? "Face Enrolled" : "Not Enrolled"}
              </span>
            </div>
            {faceMsg && <div className="rounded-xl bg-teal-50 p-3 text-xs font-bold text-[#1d868b]">{faceMsg}</div>}
            {!faceCamOpen ? (
              <button onClick={startFaceEnrollCam} className="rounded-xl bg-[#1d868b] px-4 py-2 text-xs font-bold text-white">
                {user.faceEnrolled ? "Re-Enroll Selfie" : "Set Up Selfie Verification"}
              </button>
            ) : (
              <div className="space-y-2 text-center">
                <video ref={faceVideoRef} autoPlay playsInline className="mx-auto max-h-48 rounded-2xl border-2 border-[#1d868b]" />
                <button onClick={captureAndEnrollFace} className="rounded-xl bg-emerald-600 px-5 py-2 text-xs font-bold text-white">
                  Capture &amp; Save Selfie
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
