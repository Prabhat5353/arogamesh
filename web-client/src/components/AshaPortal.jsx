import React, { useEffect, useState } from "react";
import { CheckCircle2, Network, UserPlus } from "lucide-react";
import { gwFetch } from "../utils/api";

export default function AshaPortal({ user }) {
  const [villagePatients, setVillagePatients] = useState([]);
  const [meshRecords, setMeshRecords] = useState([]);
  const [name, setName] = useState("");
  const [age, setAge] = useState("45");
  const [village, setVillage] = useState("Rampur Kalan");
  const [bp, setBp] = useState("142/90");
  const [rbs, setRbs] = useState("156");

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

  const registerPatient = async (e) => {
    e.preventDefault();
    await gwFetch("/api/v1/asha/village-patients", {
      method: "POST",
      body: JSON.stringify({ name, age, village, bp, rbs, triage: Number(rbs) > 150 ? "YELLOW" : "GREEN" }),
    });
    setName("");
    loadData();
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
          <UserPlus className="h-5 w-5 text-[#0D9488]" /> Multi-Patient Village Triage Queue ({user.phcCenter})
        </h2>
        <form onSubmit={registerPatient} className="grid gap-2 sm:grid-cols-2">
          <input required placeholder="Villager Name" value={name} onChange={(e) => setName(e.target.value)} className="rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          <input placeholder="Village" value={village} onChange={(e) => setVillage(e.target.value)} className="rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          <input placeholder="BP (e.g. 142/90)" value={bp} onChange={(e) => setBp(e.target.value)} className="rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          <input placeholder="RBS Sugar" value={rbs} onChange={(e) => setRbs(e.target.value)} className="rounded-xl border border-slate-200 px-3 py-2 text-sm" />
          <button className="sm:col-span-2 rounded-xl bg-[#0D9488] py-2.5 text-xs font-bold text-white">
            + Log Offline Village Triage
          </button>
        </form>
        <div className="space-y-2">
          {villagePatients.map((vp) => (
            <div key={vp.id} className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-3 text-xs">
              <div><strong>{vp.name}</strong> ({vp.village}) • BP {vp.bp} • RBS {vp.rbs}</div>
              <span className="rounded-full bg-teal-50 px-2.5 py-0.5 font-bold text-teal-800">{vp.triage}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="glass-card rounded-2xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-800">
            <Network className="h-5 w-5 text-indigo-600" /> P2P Mesh & CRDT Sync Monitor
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
