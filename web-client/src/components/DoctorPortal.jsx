import React, { useEffect, useRef, useState } from "react";
import { AlertTriangle, Camera, Clock, FilePlus2, Lock, QrCode, ShieldCheck } from "lucide-react";
import { ML_API, gwFetch } from "../utils/api";

export default function DoctorPortal({ user }) {
  const [subTab, setSubTab] = useState("breakglass");
  const [qrToken, setQrToken] = useState("BG-QR-1001-SECURE");
  const [breakGlassRes, setBreakGlassRes] = useState(null);
  const [countdownSec, setCountdownSec] = useState(0);
  const [auditLogs, setAuditLogs] = useState([]);
  const [chainValid, setChainValid] = useState(true);

  // Patient Treatment History Lookup by UID / QR
  const [lookupUid, setLookupUid] = useState("PAT-ABHA-1001");
  const [patientHistory, setPatientHistory] = useState(null);
  const [lookupError, setLookupError] = useState("");
  const [qrCamOpen, setQrCamOpen] = useState(false);
  const qrVideoRef = useRef(null);
  const qrStreamRef = useRef(null);

  // Digital Prescription Builder with Live DDI Warnings
  const [rxPatientId, setRxPatientId] = useState("PAT-ABHA-1001");
  const [activePatientSalts] = useState(["Warfarin 5mg", "Telmisartan 40mg"]);
  const [drugInput, setDrugInput] = useState("Ibuprofen 400mg");
  const [dosageCode, setDosageCode] = useState("1-0-1 PC");
  const [rxItems, setRxItems] = useState([]);
  const [liveDdi, setLiveDdi] = useState([]);
  const [signedRxList, setSignedRxList] = useState([]);

  useEffect(() => {
    if (countdownSec <= 0) return;
    const t = setInterval(() => setCountdownSec((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(t);
  }, [countdownSec]);

  const loadAuditAndRx = async () => {
    try {
      const [a, p] = await Promise.all([
        gwFetch("/api/v1/emergency/audit-logs"),
        gwFetch("/api/v1/doctor/prescriptions"),
      ]);
      setAuditLogs(a.entries || []);
      setChainValid(a.chainVerification?.valid ?? true);
      setSignedRxList(p.prescriptions || []);
    } catch {}
  };

  useEffect(() => {
    loadAuditAndRx();
  }, []);

  // Live DDI check while typing drug name
  useEffect(() => {
    if (!drugInput.trim()) return;
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`${ML_API}/api/v1/ddi-check`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            active_salts: [...activePatientSalts, ...rxItems.map((i) => i.drug)],
            candidate_salts: [drugInput],
          }),
        });
        const data = await res.json();
        setLiveDdi(data.ddi_alerts || []);
      } catch {}
    }, 300);
    return () => clearTimeout(timer);
  }, [drugInput, rxItems]);

  const triggerBreakGlass = async () => {
    const data = await gwFetch("/api/v1/emergency/break-glass", {
      method: "POST",
      body: JSON.stringify({
        patientId: "PAT-ABHA-1001",
        qrToken,
        gps: { lat: 28.5672, lon: 77.21 },
      }),
    });
    setBreakGlassRes(data);
    if (data.ttlSeconds) setCountdownSec(data.ttlSeconds);
    loadAuditAndRx();
  };

  const issueSignedRx = async () => {
    const items = rxItems.length > 0 ? rxItems : [{ drug: drugInput, dosage: dosageCode }];
    await gwFetch("/api/v1/doctor/prescriptions", {
      method: "POST",
      body: JSON.stringify({ patientId: rxPatientId, items }),
    });
    setRxItems([]);
    loadAuditAndRx();
  };

  const fetchPatientHistory = async (uidOverride = null) => {
    const target = (uidOverride || lookupUid).trim();
    setLookupError("");
    try {
      const data = await gwFetch(`/api/v1/doctor/patient-history/${encodeURIComponent(target)}`);
      setPatientHistory(data.patient);
    } catch (e) {
      setPatientHistory(null);
      setLookupError(e.message);
    }
  };

  const startQrScanner = async () => {
    setLookupError("");
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      qrStreamRef.current = s;
      setQrCamOpen(true);
      setTimeout(async () => {
        if (qrVideoRef.current) qrVideoRef.current.srcObject = s;
        if ("BarcodeDetector" in window) {
          const detector = new window.BarcodeDetector({ formats: ["qr_code"] });
          const scanLoop = setInterval(async () => {
            if (!qrVideoRef.current) { clearInterval(scanLoop); return; }
            try {
              const codes = await detector.detect(qrVideoRef.current);
              if (codes.length > 0) {
                const raw = codes[0].rawValue;
                clearInterval(scanLoop);
                qrStreamRef.current?.getTracks().forEach((t) => t.stop());
                setQrCamOpen(false);
                setLookupUid(raw);
                fetchPatientHistory(raw);
              }
            } catch {}
          }, 500);
        }
      }, 150);
    } catch {
      setLookupError("Camera unavailable. Please enter Patient UID or QR token manually.");
    }
  };

  return (
    <div className="space-y-6">
      <div className="glass-card flex flex-wrap items-center justify-between gap-4 rounded-2xl p-4">
        <div>
          <div className="text-sm font-bold text-slate-900">{user.name}</div>
          <div className="text-xs text-slate-500">NMC Reg: {user.nmcRegId} • {user.hospital}</div>
        </div>
        <div className="flex flex-wrap gap-2">
          {[
            { id: "breakglass", label: "ER Break-Glass Scanner" },
            { id: "history", label: "Patient UID / QR History" },
            { id: "rxbuilder", label: "Digital Prescription Builder" },
            { id: "audit", label: "SHA-256 Audit Ledger" },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setSubTab(t.id)}
              className={`rounded-xl px-4 py-2 text-xs font-bold ${
                subTab === t.id ? "bg-rose-600 text-white" : "bg-white border border-slate-200 text-slate-600"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {subTab === "breakglass" && (
        <div className="glass-card rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-800">
              <Lock className="h-5 w-5 text-rose-600" /> 30-Minute Ephemeral ER Break-Glass Unlock
            </h2>
            {countdownSec > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-3 py-1 text-xs font-bold text-white">
                <Clock className="h-3.5 w-3.5" /> {Math.floor(countdownSec / 60)}m {countdownSec % 60}s
              </span>
            )}
          </div>
          <div className="flex gap-3">
            <input value={qrToken} onChange={(e) => setQrToken(e.target.value)} className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-sm" placeholder="Scan or enter Patient QR Token" />
            <button onClick={triggerBreakGlass} className="rounded-xl bg-rose-600 px-5 py-2 text-xs font-bold text-white hover:bg-rose-700">
              Unlock Emergency Vitals
            </button>
          </div>
          {breakGlassRes?.emergencyVitals && (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm space-y-2">
              <div className="flex justify-between font-bold text-rose-900">
                <span>{breakGlassRes.emergencyVitals.patientName} ({breakGlassRes.emergencyVitals.age}y)</span>
                <span className="rounded bg-rose-600 px-2.5 py-0.5 text-white">Blood: {breakGlassRes.emergencyVitals.bloodGroup}</span>
              </div>
              <div className="text-xs text-rose-800"><strong>Allergies:</strong> {breakGlassRes.emergencyVitals.criticalAllergies.join(", ")}</div>
              <div className="text-xs text-slate-700"><strong>Active DDI Meds:</strong> {breakGlassRes.emergencyVitals.activeDdiMeds.join(", ")}</div>
              <div className="text-[11px] font-bold text-teal-700">Scope: EMERGENCY_VITALS_ONLY • Full Private History Sealed</div>
            </div>
          )}
        </div>
      )}

      {subTab === "history" && (
        <div className="glass-card rounded-2xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-slate-800">Patient Past Treatment, Lab Reports &amp; Cross-Hospital History (QR / UID)</h2>
            <button onClick={startQrScanner} className="inline-flex items-center gap-1.5 rounded-xl bg-[#122b41] px-4 py-2 text-xs font-bold text-white">
              <QrCode className="h-4 w-4" /> Scan Patient QR (Camera)
            </button>
          </div>
          {qrCamOpen && (
            <div className="rounded-2xl bg-slate-950 p-4 text-center space-y-2">
              <video ref={qrVideoRef} autoPlay playsInline className="mx-auto max-h-56 rounded-xl" />
              <div className="text-xs text-teal-300">Point camera at Patient&apos;s Break-Glass / Treatment QR code...</div>
              <button onClick={() => { qrStreamRef.current?.getTracks().forEach((t) => t.stop()); setQrCamOpen(false); }} className="rounded-lg bg-slate-700 px-3 py-1 text-xs text-white">Close Camera</button>
            </div>
          )}
          <div className="flex gap-3">
            <input value={lookupUid} onChange={(e) => setLookupUid(e.target.value)} placeholder="Enter Patient UID (e.g. PAT-ABHA-1001) or QR Token" className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            <button onClick={() => fetchPatientHistory(null)} className="rounded-xl bg-[#1d868b] px-5 py-2 text-xs font-bold text-white">
              Fetch Past Treatment
            </button>
          </div>
          {lookupError && <div className="rounded-xl bg-rose-50 p-3 text-xs font-bold text-rose-700">{lookupError}</div>}
          {patientHistory && (
            <div className="space-y-4">
              <div className="rounded-xl bg-teal-50 p-4 text-xs space-y-1">
                <div className="text-sm font-bold text-[#122b41]">{patientHistory.name} ({patientHistory.age}y) • Blood: {patientHistory.bloodGroup} • UID: {patientHistory.id}</div>
                <div className="text-rose-700 font-semibold">Allergies: {(patientHistory.allergies || []).join(", ") || "None"}</div>
                <div className="text-slate-700">Active Cabinet Meds: {(patientHistory.cabinet || []).map((c) => c.name).join(", ") || "None"}</div>
              </div>
              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase text-slate-500">Uploaded Prescriptions &amp; Lab Reports ({(patientHistory.medicalRecords || []).length})</h3>
                {(patientHistory.medicalRecords || []).map((rec) => (
                  <div key={rec.id} className="rounded-xl border border-slate-200 bg-white p-3 text-xs space-y-1">
                    <div className="flex justify-between font-bold text-[#122b41]">
                      <span>{rec.title}</span>
                      <span className="text-[10px] text-slate-400">{rec.hospital || "Patient Upload"}</span>
                    </div>
                    <p className="text-slate-600">{rec.doctorSummary}</p>
                    <div className="font-mono text-[11px] text-slate-500">{rec.rawText}</div>
                  </div>
                ))}
              </div>
              {(patientHistory.doctorPrescriptions || []).length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-xs font-bold uppercase text-slate-500">Past Treatments by Any Doctor / Hospital</h3>
                  {patientHistory.doctorPrescriptions.map((rx) => (
                    <div key={rx.id} className="rounded-xl border border-teal-100 bg-teal-50/40 p-3 text-xs">
                      <div className="font-bold text-[#1d868b]">{rx.doctorName} • {rx.hospital}</div>
                      <div className="text-slate-700 mt-1">{rx.items.map((i) => `${i.drug} (${i.dosage})`).join(", ")}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {subTab === "rxbuilder" && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="glass-card rounded-2xl p-6 space-y-4">
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-800">
              <FilePlus2 className="h-5 w-5 text-[#0D9488]" /> Cryptographically Signed Prescription Builder
            </h2>
            <p className="text-xs text-slate-500">Patient Active Meds: {activePatientSalts.join(", ")}</p>
            <div className="grid gap-2 sm:grid-cols-2">
              <input value={drugInput} onChange={(e) => setDrugInput(e.target.value)} placeholder="Type drug (e.g. Ibuprofen 400mg)" className="rounded-xl border border-slate-200 px-3 py-2 text-sm" />
              <input value={dosageCode} onChange={(e) => setDosageCode(e.target.value)} placeholder="1-0-1 PC" className="rounded-xl border border-slate-200 px-3 py-2 text-sm" />
            </div>
            {liveDdi.length > 0 && (
              <div className="rounded-xl border-2 border-rose-500 bg-rose-50 p-3 text-xs text-rose-900">
                <strong className="flex items-center gap-1 text-rose-700"><AlertTriangle className="h-4 w-4" /> LIVE DDI WARNING WHILE TYPING</strong>
                {liveDdi.map((a, i) => <p key={i} className="mt-1"><strong>{a.severity}:</strong> {a.mechanism_en}</p>)}
              </div>
            )}
            <div className="flex gap-2">
              <button onClick={() => setRxItems([...rxItems, { drug: drugInput, dosage: dosageCode }])} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold">
                + Add Line
              </button>
              <button onClick={issueSignedRx} className="rounded-xl bg-[#0D9488] px-4 py-2 text-xs font-bold text-white">
                Sign (Ed25519) & Issue Prescription
              </button>
            </div>
          </div>
          <div className="glass-card rounded-2xl p-6 space-y-3">
            <h3 className="text-sm font-bold text-slate-800">Issued Cryptographic Prescriptions</h3>
            {signedRxList.map((rx) => (
              <div key={rx.id} className="rounded-xl border border-slate-200 bg-white p-3 text-xs">
                <div className="font-bold text-teal-800">{rx.id} • {rx.patientName}</div>
                <div className="text-slate-600">{rx.items.map((i) => `${i.drug} (${i.dosage})`).join(", ")}</div>
                <div className="mt-1 truncate font-mono text-[10px] text-slate-400">Ed25519 Sig: {rx.ed25519Signature}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === "audit" && (
        <div className="glass-card rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-800">SHA-256 Hash-Chained Audit Ledger</h2>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">
              <ShieldCheck className="h-4 w-4" /> {chainValid ? "Chain Integrity Verified" : "Tamper Detected!"}
            </span>
          </div>
          <div className="space-y-2">
            {auditLogs.map((log) => (
              <div key={log.entryHash} className="rounded-xl border border-slate-200 bg-white p-3 text-xs">
                <div className="flex justify-between font-bold"><span>{log.doctorName}</span><span>{log.timestamp}</span></div>
                <div className="mt-1 font-mono text-[10px] text-slate-500">Hash: {log.entryHash}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
