import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  Camera,
  FileText,
  MapPin,
  Pill,
  Printer,
  QrCode,
  ShieldAlert,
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
  const [subTab, setSubTab] = useState("overview");
  const [activeProfile, setActiveProfile] = useState(user.familyProfiles?.[0]?.id || "fam-self");

  // Strip & Rx Scanner
  const [stripFile, setStripFile] = useState(null);
  const [brandHint, setBrandHint] = useState("Telma 40");
  const [ocrText, setOcrText] = useState("Telmisartan 40mg IP Tablets MRP Rs. 184.50 15 Tablets");
  const [scanResult, setScanResult] = useState(null);
  const [scanning, setScanning] = useState(false);

  const [rxText, setRxText] = useState(
    "Tab Metformin 500mg SR 1-0-1 PC\nTab Ibuprofen 400mg SOS\nHbA1c: 8.2\nHemoglobin: 10.4"
  );
  const [rxResult, setRxResult] = useState(null);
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

  const handleScanStrip = async (preset) => {
    setScanning(true);
    try {
      const fd = new FormData();
      if (stripFile && !preset) fd.append("file", stripFile);
      else {
        fd.append("ocr_text", preset ? preset.ocr : ocrText);
        fd.append("brand_hint", preset ? preset.brand : brandHint);
      }
      fd.append("active_cabinet_salts", JSON.stringify(cabinet.map((c) => c.salt)));
      fd.append("include_tts", "true");
      const res = await fetch(`${ML_API}/api/v1/scan-medicine`, { method: "POST", body: fd });
      const data = await res.json();
      setScanResult(data);
      if (data.nearby_jan_aushadhi_stores?.length) setStores(data.nearby_jan_aushadhi_stores);
    } finally {
      setScanning(false);
    }
  };

  const handleScanRx = async () => {
    const fd = new FormData();
    fd.append("prescription_text", rxText);
    fd.append("active_cabinet_salts", JSON.stringify(cabinet.map((c) => c.salt)));
    fd.append("include_tts", "true");
    const res = await fetch(`${ML_API}/api/v1/scan-prescription`, { method: "POST", body: fd });
    setRxResult(await res.json());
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
      {/* Sub-Navigation */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: "overview", label: lang === "hi" ? "बचत और ओवरव्यू" : "Overview & Savings" },
          { id: "scanner", label: lang === "hi" ? "दवा और पर्चा स्कैनर" : "Strip & Rx Scanner" },
          { id: "cabinet", label: lang === "hi" ? "पारिवारिक कैबिनेट" : "Family Cabinet" },
          { id: "map", label: lang === "hi" ? "जन औषधि मानचित्र" : "Jan Aushadhi Map" },
          { id: "vault", label: lang === "hi" ? "आपातकालीन QR वॉल्ट" : "Emergency QR Vault" },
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

      {/* 1. OVERVIEW & SAVINGS ANALYTICS */}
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

      {/* 2. STRIP & PRESCRIPTION SCANNER */}
      {subTab === "scanner" && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="glass-card rounded-2xl p-6 space-y-4">
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-800">
              <Camera className="h-5 w-5 text-[#0D9488]" />
              Medicine Strip Scanner (257k+ DB)
            </h2>
            <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-teal-300 bg-teal-50/40 p-4 text-center">
              <Upload className="h-6 w-6 text-[#0D9488]" />
              <span className="mt-1 text-xs font-semibold text-teal-800">
                {stripFile ? stripFile.name : "Upload Blister Pack Image"}
              </span>
              <input type="file" accept="image/*" className="hidden" onChange={(e) => setStripFile(e.target.files?.[0] || null)} />
            </label>
            <input value={brandHint} onChange={(e) => setBrandHint(e.target.value)} placeholder="Brand Hint" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            <textarea rows={2} value={ocrText} onChange={(e) => setOcrText(e.target.value)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            <div className="flex flex-wrap gap-2">
              <button onClick={() => handleScanStrip(null)} disabled={scanning} className="rounded-xl bg-[#0D9488] px-4 py-2 text-xs font-bold text-white">
                {scanning ? "Scanning..." : "Scan & Compare Generic"}
              </button>
              <button onClick={() => handleScanStrip({ brand: "Warf 5", ocr: "Warfarin 5mg IP" })} className="rounded-lg bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
                Test NTI (Warf 5)
              </button>
              <button onClick={() => handleScanStrip({ brand: "Brufen 400", ocr: "Ibuprofen 400mg IP" })} className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800">
                Test DDI (Brufen 400)
              </button>
            </div>

            {scanResult && (
              <div className="space-y-3 pt-2">
                {scanResult.ddi_alerts?.map((a, i) => (
                  <div key={i} className="rounded-xl border border-rose-400 bg-rose-50 p-3 text-xs text-rose-900">
                    <strong className="flex items-center gap-1 text-rose-700"><AlertTriangle className="h-4 w-4" /> {a.severity}: {a.salts.join(" + ")}</strong>
                    <p className="mt-1">{lang === "hi" ? a.mechanism_hi : a.mechanism_en}</p>
                  </div>
                ))}
                {scanResult.clinical_match?.nti_warning && (
                  <div className="rounded-xl border border-amber-400 bg-amber-50 p-3 text-xs font-bold text-amber-900">
                    <ShieldAlert className="inline h-4 w-4 mr-1" />
                    {lang === "hi" ? scanResult.clinical_match.nti_warning.hi : scanResult.clinical_match.nti_warning.en}
                  </div>
                )}
                {scanResult.clinical_match?.matched && (
                  <div className="rounded-xl border border-slate-200 bg-white p-4">
                    <div className="flex justify-between items-center">
                      <span className="font-bold text-slate-900">{scanResult.clinical_match.salt_info.canonical_name}</span>
                      <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
                        {scanResult.clinical_match.savings_percent}% OFF
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600">
                      {lang === "hi" ? scanResult.clinical_match.salt_info.purpose_hi : scanResult.clinical_match.salt_info.purpose_en}
                    </p>
                    {scanResult.tts_audio_hi && (
                      <div className="mt-3 flex items-center gap-2">
                        <Volume2 className="h-4 w-4 text-[#0D9488]" />
                        <audio controls src={scanResult.tts_audio_hi} className="h-8 flex-1" />
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Prescription De-Jargoner */}
          <div className="glass-card rounded-2xl p-6 space-y-4">
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-800">
              <FileText className="h-5 w-5 text-[#0D9488]" />
              Vernacular Prescription & Lab De-Jargoner
            </h2>
            <textarea rows={4} value={rxText} onChange={(e) => setRxText(e.target.value)} className="w-full rounded-xl border border-slate-200 p-3 font-mono text-xs" />
            <button onClick={handleScanRx} className="rounded-xl bg-[#0D9488] px-4 py-2 text-xs font-bold text-white">
              Translate Prescription & Labs
            </button>
            {rxResult && (
              <div className="space-y-2">
                {rxResult.tts_audio_hi && <audio controls src={rxResult.tts_audio_hi} className="h-8 w-full" />}
                {rxResult.medication_schedules?.map((m, i) => (
                  <div key={i} className="rounded-xl bg-white p-3 border border-slate-200 text-xs">
                    <div className="font-bold text-teal-800">{lang === "hi" ? m.instruction_hi : m.instruction_en}</div>
                  </div>
                ))}
                {rxResult.lab_findings?.map((lf, i) => (
                  <div key={i} className="rounded-xl bg-white p-3 border border-slate-200 text-xs flex justify-between">
                    <span>{lf.display_name}: <strong>{lf.value} {lf.unit}</strong></span>
                    <span className="font-bold text-rose-600">{lf.status}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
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

      {/* 4. JAN AUSHADHI MAP */}
      {subTab === "map" && (
        <div className="glass-card rounded-2xl p-6 space-y-4">
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-800">
            <MapPin className="h-5 w-5 text-[#0D9488]" />
            Nearest Jan Aushadhi Kendras & Pharmacies (Leaflet + OpenStreetMap)
          </h2>
          <StoreMap stores={stores} />
        </div>
      )}

      {/* 5. EMERGENCY QR VAULT */}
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
