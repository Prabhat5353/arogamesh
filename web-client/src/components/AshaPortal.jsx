import React, { useEffect, useRef, useState } from "react";
import { Camera, CheckCircle2, Network, UserPlus } from "lucide-react";
import { gwFetch } from "../utils/api";

export default function AshaPortal({ user }) {
  const [villagePatients, setVillagePatients] = useState([]);
  const [meshRecords, setMeshRecords] = useState([]);

  // Multi-Patient Full Account Registration + Past Treatment + Selfie Enrollment
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [age, setAge] = useState("45");
  const [bloodGroup, setBloodGroup] = useState("O+");
  const [village, setVillage] = useState("Rampur Kalan");
  const [pastTreatment, setPastTreatment] = useState("");
  const [pastMedicines, setPastMedicines] = useState("");
  const [hospitalOrDoctor, setHospitalOrDoctor] = useState("PHC Sitapur");
  const [selfieBase64, setSelfieBase64] = useState("");
  const [camOpen, setCamOpen] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const videoRef = useRef(null);
  const streamRef = useRef(null);

  const loadData = async () => {
    try {
      const [vp, ms] = await Promise.all([
        gwFetch("/api/v1/asha/village-patients"),
        gwFetch("/api/v1/sync/state"),
      ]);
      setVillagePatients(vp.villagePatients || []);
      setMeshRecords(ms.records || []);
    } catch {}
  };

  useEffect(() => {
    loadData();
  }, []);

  const openSelfieCam = async () => {
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" } });
      streamRef.current = s;
      setCamOpen(true);
      setTimeout(() => {
        if (videoRef.current) videoRef.current.srcObject = s;
      }, 100);
    } catch {
      setStatusMsg("Camera unavailable.");
    }
  };

  const captureSelfie = () => {
    if (!videoRef.current) return;
    const canvas = document.createElement("canvas");
    canvas.width = 480;
    canvas.height = 360;
    canvas.getContext("2d").drawImage(videoRef.current, 0, 0, 480, 360);
    setSelfieBase64(canvas.toDataURL("image/jpeg", 0.85));
    streamRef.current?.getTracks().forEach((t) => t.stop());
    setCamOpen(false);
  };

  const registerFullPatient = async (e) => {
    e.preventDefault();
    setStatusMsg("");
    try {
      const res = await gwFetch("/api/v1/asha/register-patient", {
        method: "POST",
        body: JSON.stringify({
          name,
          email,
          phone,
          age,
          bloodGroup,
          village,
          pastTreatment,
          pastMedicines,
          hospitalOrDoctor,
          imageBase64: selfieBase64,
        }),
      });
      setStatusMsg(
        `Registered ${res.patient.name} (UID: ${res.patient.id}, QR: ${res.patient.qrToken}). ${
          res.patient.faceEnrolled ? "Selfie Face Login enabled!" : "Password login ready."
        }`
      );
      setName("");
      setEmail("");
      setPastTreatment("");
      setPastMedicines("");
      setSelfieBase64("");
      loadData();
    } catch (err) {
      setStatusMsg(err.message);
    }
  };

  const pushP2PSync = async () => {
    await gwFetch("/api/v1/sync/deltas", {
      method: "POST",
      body: JSON.stringify({
        deviceId: user.id,
        clientVectorClock: { [user.id]: Date.now() % 100 },
        deltas: [
          {
            recordId: `TRIAGE-PHC-${Math.floor(100 + Math.random() * 900)}`,
            clinicNode: user.phcCenter || "PHC-Sitapur-Node-A",
            patientId: "PAT-ABHA-2044",
            triageLevel: "GREEN",
            notes: `Synced by ${user.name} via Nearby Connections P2P Relay`,
            vectorClock: { [user.id]: 4 },
            hlcTimestamp: Date.now(),
          },
        ],
      }),
    });
    loadData();
  };

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="glass-card rounded-2xl p-6 space-y-4">
        <h2 className="flex items-center gap-2 text-base font-bold text-slate-800">
          <UserPlus className="h-5 w-5 text-[#1d868b]" /> Register Villager Patient + Past Treatment + Selfie Login
        </h2>
        {statusMsg && <div className="rounded-xl bg-teal-50 p-3 text-xs font-bold text-[#1d868b]">{statusMsg}</div>}
        <form onSubmit={registerFullPatient} className="grid gap-2.5 sm:grid-cols-2">
          <input required placeholder="Patient Full Name" value={name} onChange={(e) => setName(e.target.value)} className="rounded-xl border border-slate-200 px-3 py-2 text-xs" />
          <input required placeholder="Email or Phone ID" value={email} onChange={(e) => setEmail(e.target.value)} className="rounded-xl border border-slate-200 px-3 py-2 text-xs" />
          <input placeholder="Phone (+91...)" value={phone} onChange={(e) => setPhone(e.target.value)} className="rounded-xl border border-slate-200 px-3 py-2 text-xs" />
          <input placeholder="Age" value={age} onChange={(e) => setAge(e.target.value)} className="rounded-xl border border-slate-200 px-3 py-2 text-xs" />
          <select value={bloodGroup} onChange={(e) => setBloodGroup(e.target.value)} className="rounded-xl border border-slate-200 px-3 py-2 text-xs">
            {["O+", "O-", "A+", "A-", "B+", "B-", "AB+", "AB-"].map((bg) => <option key={bg}>{bg}</option>)}
          </select>
          <input placeholder="Village" value={village} onChange={(e) => setVillage(e.target.value)} className="rounded-xl border border-slate-200 px-3 py-2 text-xs" />
          <input placeholder="Past Treatment / Health Issue" value={pastTreatment} onChange={(e) => setPastTreatment(e.target.value)} className="sm:col-span-2 rounded-xl border border-slate-200 px-3 py-2 text-xs" />
          <input placeholder="Past Medicines (comma separated)" value={pastMedicines} onChange={(e) => setPastMedicines(e.target.value)} className="rounded-xl border border-slate-200 px-3 py-2 text-xs" />
          <input placeholder="Previous Doctor / Hospital" value={hospitalOrDoctor} onChange={(e) => setHospitalOrDoctor(e.target.value)} className="rounded-xl border border-slate-200 px-3 py-2 text-xs" />

          <div className="sm:col-span-2 space-y-2">
            {!camOpen ? (
              <button type="button" onClick={openSelfieCam} className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[#1d868b] bg-teal-50/40 py-2 text-xs font-bold text-[#1d868b]">
                <Camera className="h-4 w-4" /> {selfieBase64 ? "Selfie Captured (Ready for Face Login)" : "Capture Patient Selfie (For Passwordless Face Login)"}
              </button>
            ) : (
              <div className="space-y-2 text-center">
                <video ref={videoRef} autoPlay playsInline className="mx-auto max-h-40 rounded-xl" />
                <button type="button" onClick={captureSelfie} className="rounded-xl bg-emerald-600 px-4 py-1.5 text-xs font-bold text-white">Capture Selfie</button>
              </div>
            )}
          </div>

          <button className="sm:col-span-2 rounded-xl bg-[#1d868b] py-2.5 text-xs font-bold text-white">
            + Create Patient Account &amp; Save Record
          </button>
        </form>

        <div className="space-y-2">
          {villagePatients.map((vp) => (
            <div key={vp.id} className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-3 text-xs">
              <div>
                <strong>{vp.name}</strong> ({vp.village}) {vp.patientId ? `• UID: ${vp.patientId}` : ""}
              </div>
              <span className="rounded-full bg-teal-50 px-2.5 py-0.5 font-bold text-[#1d868b]">
                {vp.faceEnrolled ? "Selfie Login Ready" : vp.triage}
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="glass-card rounded-2xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-800">
            <Network className="h-5 w-5 text-indigo-600" /> P2P Mesh &amp; CRDT Sync Monitor
          </h2>
          <button onClick={pushP2PSync} className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white">
            Sync P2P Batch Now
          </button>
        </div>
        <div className="space-y-2">
          {meshRecords.map((rec) => (
            <div key={rec.recordId} className="rounded-xl border border-slate-200 bg-white p-3 text-xs">
              <div className="flex justify-between font-bold">
                <span>{rec.clinicNode}</span>
                <span className="inline-flex items-center gap-1 text-emerald-700"><CheckCircle2 className="h-3.5 w-3.5" /> {rec.triageLevel}</span>
              </div>
              <p className="mt-1 text-slate-600">{rec.notes}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
