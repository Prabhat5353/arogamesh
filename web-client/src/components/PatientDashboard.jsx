import React, { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Camera,
  ExternalLink,
  FileText,
  MapPin,
  Pill,
  Plus,
  Printer,
  QrCode,
  Search,
  ShieldAlert,
  ShoppingCart,
  TrendingDown,
  Trash2,
  Upload,
  UserPlus,
  Volume2,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import StoreMap from "./StoreMap";
import { ML_API, gwFetch } from "../utils/api";

export default function PatientDashboard({ user, onUserUpdate, lang }) {
  const [subTab, setSubTab] = useState("scanner");
  const [activeProfile, setActiveProfile] = useState(user.familyProfiles?.[0]?.id || "fam-self");

  // Strip & Rx Scanner
  const [stripFile, setStripFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState([]);
  const [scanResult, setScanResult] = useState(null);
  const [scanError, setScanError] = useState("");
  const [scanning, setScanning] = useState(false);

  // Webcam modal state
  const [cameraOpen, setCameraOpen] = useState(false);
  const videoRef = useRef(null);
  const streamRef = useRef(null);

  // Prescription De-Jargoner
  const [rxFile, setRxFile] = useState(null);
  const [rxText, setRxText] = useState(
    "Tab Metformin 500mg SR 1-0-1 PC\nTab Ibuprofen 400mg SOS\nHbA1c: 8.2\nHemoglobin: 10.4"
  );
  const [rxResult, setRxResult] = useState(null);
  const [rxScanning, setRxScanning] = useState(false);
  const [stores, setStores] = useState([]);

  // Family & Vault forms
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
  }, []);

  const cabinet = user.cabinet || [];
  const totalBrand = cabinet.reduce((s, c) => s + (c.monthlySpendBrand || 0), 0);
  const totalGeneric = cabinet.reduce((s, c) => s + (c.monthlySpendGeneric || 0), 0);
  const monthlySaved = Math.max(0, totalBrand - totalGeneric);

  // Live autocomplete search across 257k+ medicines.db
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
    try {
      const fd = new FormData();
      if (file) fd.append("file", file);
      if (brand) fd.append("brand_hint", brand);
      if (ocr) fd.append("ocr_text", ocr);
      fd.append("active_cabinet_salts", JSON.stringify(cabinet.map((c) => c.salt)));
      fd.append("include_tts", "true");

      const res = await fetch(`${ML_API}/api/v1/scan-medicine`, { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Scan failed");
      setScanResult(data);
      if (data.nearby_jan_aushadhi_stores?.length) setStores(data.nearby_jan_aushadhi_stores);
    } catch (e) {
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
      fd.append("include_tts", "true");
      const res = await fetch(`${ML_API}/api/v1/scan-prescription`, { method: "POST", body: fd });
      setRxResult(await res.json());
    } finally {
      setRxScanning(false);
    }
  };

  const addMedToCabinet = async (name, salt, release = "IR", brandSpend = 150, genSpend = 25) => {
    const data = await gwFetch("/api/v1/patient/cabinet", {
      method: "POST",
      body: JSON.stringify({
        profileId: activeProfile,
        name,
        salt,
        release,
        monthlySpendBrand: brandSpend,
        monthlySpendGeneric: genSpend,
      }),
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

  const savingsHistory = user.savingsHistory || [
    { month: "Jul", savedInr: 420 },
    { month: "Aug", savedInr: 510 },
    { month: "Sep", savedInr: 585 },
    { month: "Oct", savedInr: 620 },
    { month: "Nov", savedInr: monthlySaved || 682 },
  ];
  const maxSav = Math.max(...savingsHistory.map((s) => s.savedInr), 100);

  return (
    <div className="space-y-6">
      {/* Clean Top Sub-Navigation */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: "scanner", label: lang === "hi" ? "दवा स्कैनर और कीमत तुलना" : "OCR Strip Scanner & Price Compare" },
          { id: "rx", label: lang === "hi" ? "पर्चा और लैब समझें" : "Prescription & Lab Reader" },
          { id: "cabinet", label: lang === "hi" ? "पारिवारिक कैबिनेट" : "Family Cabinet" },
          { id: "overview", label: lang === "hi" ? "मासिक बचत" : "Savings Analytics" },
          { id: "map", label: lang === "hi" ? "जन औषधि मानचित्र" : "Jan Aushadhi Map" },
          { id: "vault", label: lang === "hi" ? "आपातकालीन QR" : "Emergency QR Vault" },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setSubTab(t.id)}
            className={`rounded-xl px-4 py-2 text-xs font-bold transition ${
              subTab === t.id
                ? "bg-[#0D9488] text-white shadow-sm"
                : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-50"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* 1. CORE OCR STRIP SCANNER + PRICE COMPARISON + ONLINE BUY */}
      {subTab === "scanner" && (
        <div className="space-y-6">
          {/* Canva Hero Banner */}
          <div className="rounded-3xl bg-gradient-to-r from-[#f0fdfa] via-white to-[#ecfeff] border border-teal-100 px-6 py-6 shadow-sm">
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#122b41]">
              {lang === "hi" ? "स्कैन करें। तुलना करें। सुरक्षित रहें।" : "Scan. Compare. Stay Safe."}
            </h1>
            <p className="mt-1 text-sm font-medium text-[#5c697b]">
              {lang === "hi"
                ? "एक सुरक्षित स्थान पर दवा की कीमतें और टकराव जांचें।"
                : "Check medicine prices and interactions in one secure place."}
            </p>
          </div>

          {/* Upload / Camera / Quick Search Bar */}
          <div className="glass-card rounded-3xl p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="flex items-center gap-2 text-lg font-extrabold text-[#1d868b]">
                  <Camera className="h-5 w-5 text-[#1d868b]" />
                  {lang === "hi" ? "OCR दवा स्कैनर" : "OCR Medicine Strip Scanner"}
                </h2>
                <p className="text-xs text-[#4d4d4d]">
                  Upload a clear image of your medicine strip and we&apos;ll read the chemical salts, uses, and prices automatically.
                </p>
              </div>
              <button
                onClick={openWebcam}
                className="inline-flex items-center gap-2 rounded-xl bg-[#122b41] px-4 py-2 text-xs font-bold text-white hover:opacity-90"
              >
                <Camera className="h-4 w-4" /> Use Live Camera
              </button>
            </div>

            {cameraOpen && (
              <div className="rounded-2xl border border-teal-300 bg-slate-950 p-4 text-center space-y-3">
                <video ref={videoRef} autoPlay playsInline className="mx-auto max-h-64 rounded-xl" />
                <div className="flex justify-center gap-3">
                  <button onClick={captureWebcam} className="rounded-xl bg-[#0D9488] px-5 py-2 text-xs font-bold text-white">
                    Capture & Scan Now
                  </button>
                  <button onClick={closeWebcam} className="rounded-xl bg-slate-700 px-4 py-2 text-xs font-bold text-white">
                    Cancel
                  </button>
                </div>
              </div>
            )}

            <div className="grid gap-4 md:grid-cols-2">
              {/* Drag & Drop Image Upload */}
              <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-teal-300 bg-teal-50/40 p-5 text-center hover:bg-teal-50">
                {previewUrl ? (
                  <img src={previewUrl} alt="Uploaded strip" className="max-h-28 rounded-lg object-contain mb-2" />
                ) : (
                  <Upload className="h-7 w-7 text-[#0D9488] mb-2" />
                )}
                <span className="text-sm font-bold text-teal-900">
                  {stripFile ? stripFile.name : "Click or Drop Medicine Strip Photo"}
                </span>
                <span className="text-[11px] text-slate-500 mt-0.5">Auto-scans immediately with OpenCV Glare Removal + PP-OCRv4</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => handleFileChange(e.target.files?.[0])}
                />
              </label>

              {/* Direct Search / Manual Fallback */}
              <div className="flex flex-col justify-between space-y-3">
                <div className="relative">
                  <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Or search any brand / salt (e.g. Dolo 650, Telma 40, Azithromycin)..."
                    className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 py-2 text-sm"
                  />
                  {searchResults.length > 0 && (
                    <div className="absolute z-20 mt-1 max-h-56 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg">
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
                          <div>
                            <div className="font-bold text-slate-800">{item.brand_name}</div>
                            <div className="text-[11px] text-slate-500">{item.canonical_name}</div>
                          </div>
                          <span className="font-bold text-teal-700">₹{item.unit_price_inr}/tab</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() => searchQuery && runScan({ brand: searchQuery, ocr: searchQuery })}
                    disabled={scanning || !searchQuery}
                    className="rounded-xl bg-[#0D9488] px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
                  >
                    {scanning ? "Scanning..." : "Compare Prices"}
                  </button>
                  <button
                    onClick={() => runScan({ brand: "Dolo 650", ocr: "Paracetamol 650mg IP Tablets MRP Rs. 33.75 15 Tablets" })}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Try: Dolo 650
                  </button>
                  <button
                    onClick={() => runScan({ brand: "Telma 40", ocr: "Telmisartan 40mg IP Tablets MRP Rs. 184.50 15 Tablets" })}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Try: Telma 40
                  </button>
                  <button
                    onClick={() => runScan({ brand: "Brufen 400", ocr: "Ibuprofen 400mg IP Tablets MRP Rs. 29.00 15 Tablets" })}
                    className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700"
                  >
                    Try: Brufen 400 (DDI)
                  </button>
                </div>
              </div>
            </div>

            {scanning && (
              <div className="rounded-xl bg-teal-50 p-3 text-xs font-bold text-teal-800">
                Running OpenCV Glare Removal + PP-OCRv4 + 12,829-Salt NER Matcher...
              </div>
            )}
            {scanError && (
              <div className="rounded-xl bg-rose-50 p-3 text-xs font-bold text-rose-700">{scanError}</div>
            )}
          </div>

          {/* Scan Results */}
          {scanResult && (
            <div className="space-y-5">
              {/* OCR Extracted Details Banner (Always visible so user sees what OCR read!) */}
              <div className="glass-card rounded-2xl p-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-bold uppercase text-slate-500">OCR Extracted Text: </span>
                    <span className="font-mono text-slate-800">
                      {scanResult.extracted?.raw_text || "No text detected in image — try clearer lighting or search above"}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {scanResult.extracted?.salts?.map((s, i) => (
                      <span key={i} className="rounded-full bg-teal-100 px-2.5 py-0.5 font-bold text-teal-800">
                        Salt: {s}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              {/* DDI & NTI Warnings */}
              {scanResult.ddi_alerts?.map((a, i) => (
                <div key={i} className="rounded-2xl border-2 border-rose-500 bg-rose-50 p-4 text-sm text-rose-900">
                  <div className="flex items-center gap-2 font-bold text-rose-700">
                    <AlertTriangle className="h-5 w-5" /> {a.severity} DRUG INTERACTION: {a.salts.join(" + ")}
                  </div>
                  <p className="mt-1 text-xs">{lang === "hi" ? a.mechanism_hi : a.mechanism_en}</p>
                </div>
              ))}

              {scanResult.clinical_match?.nti_warning && (
                <div className="rounded-2xl border-2 border-amber-500 bg-amber-50 p-4 text-xs font-bold text-amber-900">
                  <ShieldAlert className="inline h-4 w-4 mr-1.5" />
                  {lang === "hi" ? scanResult.clinical_match.nti_warning.hi : scanResult.clinical_match.nti_warning.en}
                </div>
              )}

              {/* Unmatched fallback message */}
              {!scanResult.clinical_match?.matched && (
                <div className="glass-card rounded-2xl p-5 text-sm text-slate-700">
                  <strong>Exact strip not matched automatically.</strong> Type the brand name or chemical salt in the search bar above to compare prices across 257,153+ medicines.
                </div>
              )}

              {/* Matched Clinical Details + Savings */}
              {scanResult.clinical_match?.matched && (
                <div className="glass-card rounded-2xl p-6 space-y-5">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="space-y-1 max-w-xl">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-teal-100 px-3 py-0.5 text-xs font-bold text-teal-800">
                          {scanResult.clinical_match.reference_medicine?.brand_name}
                        </span>
                        <span className="rounded-full bg-slate-100 px-3 py-0.5 text-xs font-semibold text-slate-700">
                          Release: {scanResult.clinical_match.release_type_locked}
                        </span>
                      </div>
                      <h3 className="text-xl font-extrabold text-slate-900">
                        {scanResult.clinical_match.salt_info.canonical_name}
                      </h3>
                      <p className="text-sm text-slate-600">
                        <strong>Use: </strong>
                        {lang === "hi"
                          ? scanResult.clinical_match.salt_info.purpose_hi
                          : scanResult.clinical_match.salt_info.purpose_en}
                      </p>
                      <p className="text-xs text-slate-500">
                        <strong>Side Effects: </strong>
                        {lang === "hi"
                          ? scanResult.clinical_match.salt_info.side_effects_hi
                          : scanResult.clinical_match.salt_info.side_effects_en}
                      </p>
                    </div>

                    <div className="flex flex-col items-end gap-2">
                      {scanResult.clinical_match.savings_percent > 0 && (
                        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-5 py-3 text-right">
                          <div className="text-[11px] font-bold uppercase text-emerald-700">Generic Savings</div>
                          <div className="text-2xl font-extrabold text-emerald-600">
                            {scanResult.clinical_match.savings_percent}% OFF
                          </div>
                          <div className="text-xs font-semibold text-emerald-800">
                            Save ₹{scanResult.clinical_match.estimated_monthly_savings_inr}/month
                          </div>
                        </div>
                      )}
                      <button
                        onClick={() =>
                          addMedToCabinet(
                            scanResult.clinical_match.reference_medicine?.brand_name,
                            scanResult.clinical_match.salt_info.canonical_name,
                            scanResult.clinical_match.release_type_locked
                          )
                        }
                        className="inline-flex items-center gap-1.5 rounded-xl bg-teal-50 px-3 py-2 text-xs font-bold text-teal-800 hover:bg-teal-100"
                      >
                        <Plus className="h-4 w-4" /> Add to My Cabinet
                      </button>
                    </div>
                  </div>

                  {scanResult.tts_audio_hi && (
                    <div className="flex items-center gap-3 rounded-xl bg-slate-50 p-3">
                      <Volume2 className="h-5 w-5 text-[#0D9488]" />
                      <span className="text-xs font-bold text-slate-700">Hindi Voice Explanation:</span>
                      <audio controls src={scanResult.tts_audio_hi} className="h-8 flex-1" />
                    </div>
                  )}

                  {/* Online Pharmacy Price Comparison & Direct Buy Links */}
                  {scanResult.clinical_match.online_price_comparison?.length > 0 && (
                    <div>
                      <div className="mb-3">
                        <h4 className="flex items-center gap-2 text-sm font-extrabold text-[#122b41]">
                          <ShoppingCart className="h-4 w-4 text-[#1d868b]" />
                          Compare generic prices
                        </h4>
                        <p className="text-xs text-[#5c697b]">
                          Find the best available option without compromising trust.
                        </p>
                      </div>
                      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        {scanResult.clinical_match.online_price_comparison.map((vendor, idx) => (
                          <div
                            key={idx}
                            className={`flex flex-col justify-between rounded-2xl border p-4 ${
                              vendor.is_generic
                                ? "border-teal-400 bg-teal-50/50"
                                : "border-slate-200 bg-white"
                            }`}
                          >
                            <div>
                              <div className="flex items-center justify-between">
                                <span className="text-sm font-bold text-slate-900">{vendor.platform}</span>
                                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                                  {vendor.badge}
                                </span>
                              </div>
                              <div className="mt-2 text-lg font-extrabold text-teal-700">
                                ₹{vendor.estimated_price_inr}{" "}
                                <span className="text-xs font-normal text-slate-500">
                                  (₹{vendor.unit_price_inr}/tab)
                                </span>
                              </div>
                            </div>
                            <a
                              href={vendor.buy_url}
                              target="_blank"
                              rel="noreferrer"
                              className="mt-3 inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-bold text-white hover:bg-slate-800"
                            >
                              Buy Online <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Same-Use / Same-Salt Medicine Comparison Table */}
                  {scanResult.clinical_match.alternatives?.length > 0 && (
                    <div>
                      <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">
                        Other Brands with Same Chemical Composition & Price Comparison ({scanResult.clinical_match.alternatives.length} options)
                      </h4>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="border-b border-slate-200 text-slate-500 uppercase">
                              <th className="py-2">Medicine Brand</th>
                              <th className="py-2">Manufacturer</th>
                              <th className="py-2">Pack</th>
                              <th className="py-2">MRP</th>
                              <th className="py-2">Per Tablet</th>
                              <th className="py-2">Price Diff</th>
                            </tr>
                          </thead>
                          <tbody>
                            {scanResult.clinical_match.alternatives.map((alt) => (
                              <tr key={alt.id} className="border-b border-slate-100">
                                <td className="py-2.5 font-bold text-slate-800">
                                  {alt.brand_name}
                                  {alt.is_jan_aushadhi === 1 && (
                                    <span className="ml-2 rounded bg-[#0D9488] px-2 py-0.5 text-[10px] text-white">
                                      JAN AUSHADHI
                                    </span>
                                  )}
                                </td>
                                <td className="py-2.5 text-slate-500">{alt.manufacturer}</td>
                                <td className="py-2.5">{alt.pack_size}</td>
                                <td className="py-2.5">₹{alt.mrp_inr}</td>
                                <td className="py-2.5 font-extrabold text-teal-700">₹{alt.unit_price_inr}</td>
                                <td className="py-2.5">
                                  {alt.savings_vs_ref_pct > 0 ? (
                                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-bold text-emerald-700">
                                      {alt.savings_vs_ref_pct}% cheaper
                                    </span>
                                  ) : alt.savings_vs_ref_pct < 0 ? (
                                    <span className="text-slate-400">
                                      {Math.abs(alt.savings_vs_ref_pct)}% higher
                                    </span>
                                  ) : (
                                    <span className="text-slate-400">Same</span>
                                  )}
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
        </div>
      )}

      {/* 2. PRESCRIPTION & LAB DE-JARGONER (IMAGE UPLOAD + OFFLINE VS ONLINE COMPARISON + DOCTOR EXPLANATION) */}
      {subTab === "rx" && (
        <div className="space-y-6">
          <div className="glass-card rounded-3xl p-6 space-y-4">
            <h2 className="flex items-center gap-2 text-lg font-extrabold text-slate-900">
              <FileText className="h-5 w-5 text-[#0D9488]" />
              Doctor Prescription & Lab Report Reader (OCR + Online Cross-Verification)
            </h2>
            <p className="text-xs text-slate-500">
              Upload a photo of a handwritten/printed doctor prescription or lab report, or paste text below. Both Offline OCR/NER and Online RxNorm/OpenFDA models analyze and explain it like a doctor.
            </p>

            <div className="grid gap-4 md:grid-cols-2">
              <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-teal-300 bg-teal-50/40 p-5 text-center hover:bg-teal-50">
                <Upload className="h-7 w-7 text-[#0D9488] mb-2" />
                <span className="text-sm font-bold text-teal-900">
                  {rxFile ? rxFile.name : "Upload Doctor Prescription / Lab Report Photo"}
                </span>
                <span className="text-[11px] text-slate-500 mt-0.5">Auto-extracts via PP-OCRv4 & verifies online</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      setRxFile(f);
                      handleScanRx(f);
                    }
                  }}
                />
              </label>

              <div className="space-y-2">
                <textarea rows={4} value={rxText} onChange={(e) => setRxText(e.target.value)} className="w-full rounded-xl border border-slate-200 p-3 font-mono text-xs" />
                <button
                  onClick={() => handleScanRx(null)}
                  disabled={rxScanning}
                  className="rounded-xl bg-[#0D9488] px-5 py-2.5 text-xs font-bold text-white disabled:opacity-50"
                >
                  {rxScanning ? "Analyzing Prescription..." : "Analyze & Explain Like a Doctor"}
                </button>
              </div>
            </div>
          </div>

          {rxResult && (
            <div className="space-y-4">
              {/* Doctor-Like Clinical Summary + Hindi TTS */}
              {rxResult.doctor_summary && (
                <div className="glass-card rounded-2xl border-l-4 border-l-[#0D9488] p-5 space-y-3">
                  <div className="text-xs font-bold uppercase tracking-wider text-teal-700">
                    Doctor-Like Clinical Explanation
                  </div>
                  <p className="text-sm font-medium text-slate-800">
                    {lang === "hi" ? rxResult.doctor_summary.hi : rxResult.doctor_summary.en}
                  </p>
                  {rxResult.tts_audio_hi && (
                    <div className="flex items-center gap-3 rounded-xl bg-slate-50 p-2.5">
                      <Volume2 className="h-5 w-5 text-[#0D9488]" />
                      <span className="text-xs font-bold text-slate-700">Hindi Voice Explanation:</span>
                      <audio controls src={rxResult.tts_audio_hi} className="h-8 flex-1" />
                    </div>
                  )}
                </div>
              )}

              {/* Offline OCR vs Online Verification Comparison */}
              {rxResult.offline_vs_online_comparison && (
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="glass-card rounded-2xl p-4 space-y-2">
                    <div className="text-xs font-bold uppercase text-slate-500">
                      Offline Model ({rxResult.offline_vs_online_comparison.offline_ocr_engine})
                    </div>
                    <div className="font-mono text-xs text-slate-700 bg-slate-50 p-2.5 rounded-lg max-h-28 overflow-y-auto">
                      {rxResult.raw_text}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {rxResult.offline_vs_online_comparison.offline_extracted_salts?.map((s, i) => (
                        <span key={i} className="rounded-full bg-teal-100 px-2.5 py-0.5 text-xs font-bold text-teal-800">{s}</span>
                      ))}
                    </div>
                  </div>

                  <div className="glass-card rounded-2xl p-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase text-slate-500">
                        Online Model ({rxResult.offline_vs_online_comparison.online_engine})
                      </span>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${rxResult.offline_vs_online_comparison.online_reachable ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"}`}>
                        {rxResult.offline_vs_online_comparison.online_reachable ? "Online Verified" : "Local Fallback"}
                      </span>
                    </div>
                    <div className="space-y-1.5 text-xs">
                      {rxResult.offline_vs_online_comparison.online_verified_salts?.map((v, i) => (
                        <div key={i} className="rounded-lg bg-slate-50 p-2">
                          <strong>{v.salt}</strong> (RxCUI: {v.rxnorm_cui})
                          <div className="text-[11px] text-slate-600">{v.online_indication}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* DDI Alerts */}
              {rxResult.ddi_alerts?.map((a, i) => (
                <div key={i} className="rounded-2xl border-2 border-rose-500 bg-rose-50 p-4 text-xs text-rose-900">
                  <strong className="text-rose-700">{a.severity} DDI: {a.salts.join(" + ")}</strong> — {lang === "hi" ? a.mechanism_hi : a.mechanism_en}
                </div>
              ))}

              {/* Schedules & Lab Findings */}
              <div className="grid gap-4 md:grid-cols-2">
                <div className="glass-card rounded-2xl p-4 space-y-2">
                  <h3 className="text-xs font-bold uppercase text-slate-500">Daily Pill Schedule</h3>
                  {rxResult.medication_schedules?.map((m, i) => (
                    <div key={i} className="rounded-xl bg-white p-3 border border-slate-200 text-xs">
                      <div className="font-mono text-[11px] text-slate-400">{m.raw_line}</div>
                      <div className="font-bold text-teal-800 mt-1">{lang === "hi" ? m.instruction_hi : m.instruction_en}</div>
                    </div>
                  ))}
                </div>
                <div className="glass-card rounded-2xl p-4 space-y-2">
                  <h3 className="text-xs font-bold uppercase text-slate-500">Lab Report Analysis</h3>
                  {rxResult.lab_findings?.map((lf, i) => (
                    <div key={i} className="rounded-xl bg-white p-3 border border-slate-200 text-xs space-y-1">
                      <div className="flex justify-between">
                        <span>{lf.display_name}: <strong>{lf.value} {lf.unit}</strong></span>
                        <span className="font-bold text-rose-600">{lf.status}</span>
                      </div>
                      <div className="text-[11px] text-slate-600">{lang === "hi" ? lf.meaning_hi : lf.meaning_en}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 3. FAMILY CABINET */}
      {subTab === "cabinet" && (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="glass-card rounded-2xl p-6 space-y-4">
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-800">
              <UserPlus className="h-4 w-4 text-[#0D9488]" /> Family Sub-Profiles
            </h3>
            <div className="space-y-2">
              {(user.familyProfiles || []).map((fp) => (
                <button
                  key={fp.id}
                  onClick={() => setActiveProfile(fp.id)}
                  className={`w-full rounded-xl border p-3 text-left text-xs ${
                    activeProfile === fp.id ? "border-[#0D9488] bg-teal-50 font-bold" : "border-slate-200 bg-white"
                  }`}
                >
                  {fp.name} ({fp.relation}) • {fp.bloodGroup}
                </button>
              ))}
            </div>
            <form onSubmit={addFamilyMember} className="space-y-2 pt-2 border-t border-slate-200">
              <input placeholder="Member Name" value={famName} onChange={(e) => setFamName(e.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs" />
              <input placeholder="Relation (Mother, Child)" value={famRel} onChange={(e) => setFamRel(e.target.value)} className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs" />
              <button className="w-full rounded-lg bg-[#0D9488] py-2 text-xs font-bold text-white">+ Add Family Member</button>
            </form>
          </div>

          <div className="glass-card rounded-2xl p-6 lg:col-span-2 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-800">
                <Pill className="h-4 w-4 text-[#0D9488]" /> Active Medicine Cabinet
              </h3>
              <button onClick={() => addMedToCabinet("Atorva 10", "Atorvastatin 10mg", "IR")} className="rounded-lg bg-teal-50 px-3 py-1.5 text-xs font-bold text-teal-800">
                + Add Atorvastatin 10mg
              </button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {cabinet.filter((c) => !c.profileId || c.profileId === activeProfile).map((med) => (
                <div key={med.id} className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-3.5">
                  <div>
                    <div className="text-sm font-bold text-slate-800">{med.name}</div>
                    <div className="text-xs text-slate-500">{med.salt} ({med.release})</div>
                  </div>
                  <button onClick={() => removeMed(med.id)} className="text-slate-400 hover:text-rose-600">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 4. SAVINGS ANALYTICS */}
      {subTab === "overview" && (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="glass-card rounded-2xl p-6 lg:col-span-2">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-base font-bold text-slate-800">
                <TrendingDown className="h-5 w-5 text-[#0D9488]" />
                Chronic Monthly Generic Savings Analytics
              </h2>
              <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">
                Saving ₹{monthlySaved}/mo
              </span>
            </div>
            <div className="mt-6 flex h-44 items-end gap-4 border-b border-slate-200 pb-2">
              {savingsHistory.map((item) => (
                <div key={item.month} className="flex flex-1 flex-col items-center gap-2">
                  <span className="text-xs font-bold text-teal-700">₹{item.savedInr}</span>
                  <div
                    style={{ height: `${Math.round((item.savedInr / maxSav) * 120)}px` }}
                    className="w-full max-w-[48px] rounded-t-xl bg-gradient-to-t from-[#0D9488] to-teal-400 transition-all"
                  />
                  <span className="text-xs font-semibold text-slate-500">{item.month}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="glass-card rounded-2xl p-6 space-y-4">
            <h3 className="text-sm font-bold text-slate-800">Patient Health Identity</h3>
            <div className="rounded-xl bg-teal-50 p-4 text-sm">
              <div className="font-bold text-teal-900">{user.name}</div>
              <div className="text-xs text-teal-700">ID: {user.id} • Blood: {user.bloodGroup}</div>
              <div className="mt-2 text-xs text-slate-600">
                Family Profiles: {(user.familyProfiles || []).length} • Active Meds: {cabinet.length}
              </div>
            </div>
            <button
              onClick={() => setSubTab("vault")}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-rose-600 py-2.5 text-xs font-bold text-white hover:bg-rose-700"
            >
              <QrCode className="h-4 w-4" /> View Lock-Screen Emergency QR
            </button>
          </div>
        </div>
      )}

      {/* 5. JAN AUSHADHI MAP */}
      {subTab === "map" && (
        <div className="glass-card rounded-2xl p-6 space-y-4">
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-800">
            <MapPin className="h-5 w-5 text-[#0D9488]" />
            Nearest Jan Aushadhi Kendras & Pharmacies (Leaflet + OpenStreetMap)
          </h2>
          <StoreMap stores={stores} />
        </div>
      )}

      {/* 6. EMERGENCY QR VAULT */}
      {subTab === "vault" && (
        <div className="grid gap-6 lg:grid-cols-2">
          <form onSubmit={saveVault} className="glass-card rounded-2xl p-6 space-y-4">
            <h2 className="text-base font-bold text-slate-800">AES-256-GCM Emergency Vault Manager</h2>
            {vaultSavedMsg && <div className="rounded-lg bg-emerald-50 p-2.5 text-xs font-bold text-emerald-700">{vaultSavedMsg}</div>}
            <div>
              <label className="text-xs font-semibold text-slate-600">Blood Group</label>
              <select value={bloodGroup} onChange={(e) => setBloodGroup(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm">
                {["O+", "O-", "A+", "A-", "B+", "B-", "AB+", "AB-"].map((bg) => <option key={bg}>{bg}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600">Critical Allergies</label>
              <input value={allergiesText} onChange={(e) => setAllergiesText(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600">Emergency Contact</label>
              <input value={emergencyContact} onChange={(e) => setEmergencyContact(e.target.value)} className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            </div>
            <button className="rounded-xl bg-[#0D9488] px-5 py-2.5 text-xs font-bold text-white">
              Re-Encrypt & Save Vault
            </button>
          </form>

          <div className="glass-card flex flex-col items-center justify-center rounded-2xl p-6 text-center space-y-3">
            <span className="rounded-full bg-rose-100 px-3 py-1 text-xs font-bold text-rose-700">
              PRINTABLE LOCK-SCREEN BREAK-GLASS CARD
            </span>
            <QRCodeSVG value={user.qrToken || `BG-QR-${user.id}`} size={160} />
            <div className="text-sm font-bold text-slate-900">{user.name} • Blood: {bloodGroup}</div>
            <div className="text-xs text-rose-700 font-semibold">Allergies: {allergiesText}</div>
            <div className="font-mono text-xs text-slate-500">Token: {user.qrToken || `BG-QR-${user.id}`}</div>
            <button onClick={() => window.print()} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50">
              <Printer className="h-4 w-4" /> Print Emergency Card
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
