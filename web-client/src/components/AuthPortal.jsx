import React, { useRef, useState } from "react";
import { Camera, ShieldCheck, Stethoscope, User, Users, Sparkles, Lock } from "lucide-react";
import { gwFetch } from "../utils/api";

export default function AuthPortal({ onAuthenticated }) {
  const [mode, setMode] = useState("login"); // login | face | register
  const [role, setRole] = useState("PATIENT");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  // Face Login Camera
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const [camActive, setCamActive] = useState(false);

  // Login fields
  const [identifier, setIdentifier] = useState("patient@arogyamesh.in");
  const [password, setPassword] = useState("Arogya@123");

  // Registration fields
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [regPassword, setRegPassword] = useState("");
  const [pin, setPin] = useState("1234");
  const [age, setAge] = useState("34");
  const [bloodGroup, setBloodGroup] = useState("O+");
  const [allergies, setAllergies] = useState("Penicillin");
  const [emergencyContact, setEmergencyContact] = useState("+91-98100-99887");
  const [nmcRegId, setNmcRegId] = useState("");
  const [hospital, setHospital] = useState("");
  const [phcCenter, setPhcCenter] = useState("");
  const [villageCluster, setVillageCluster] = useState("");

  const handleLogin = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const data = await gwFetch("/api/v1/auth/login", {
        method: "POST",
        body: JSON.stringify({ identifier, password }),
      });
      onAuthenticated(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const data = await gwFetch("/api/v1/auth/register", {
        method: "POST",
        body: JSON.stringify({
          role,
          name,
          email,
          phone,
          password: regPassword,
          pin,
          age: Number(age),
          bloodGroup,
          allergies: allergies.split(",").map((s) => s.trim()).filter(Boolean),
          emergencyContacts: [emergencyContact],
          nmcRegId,
          hospital,
          phcCenter,
          villageCluster,
        }),
      });
      onAuthenticated(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleDemoSwitch = async (demoRole) => {
    setError("");
    setLoading(true);
    try {
      const data = await gwFetch("/api/v1/auth/demo-switch", {
        method: "POST",
        body: JSON.stringify({ role: demoRole }),
      });
      onAuthenticated(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const startFaceCam = async () => {
    setError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" } });
      streamRef.current = stream;
      setCamActive(true);
      setTimeout(() => {
        if (videoRef.current) videoRef.current.srcObject = stream;
      }, 100);
    } catch {
      setError("Camera unavailable for Face Verification.");
    }
  };

  const captureAndFaceLogin = async () => {
    if (!videoRef.current) return;
    setError("");
    setLoading(true);
    try {
      const canvas = document.createElement("canvas");
      canvas.width = 480;
      canvas.height = 360;
      canvas.getContext("2d").drawImage(videoRef.current, 0, 0, 480, 360);
      const imageBase64 = canvas.toDataURL("image/jpeg", 0.85);
      streamRef.current?.getTracks().forEach((t) => t.stop());
      setCamActive(false);

      const data = await gwFetch("/api/v1/auth/face-login", {
        method: "POST",
        body: JSON.stringify({ identifier, imageBase64 }),
      });
      onAuthenticated(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-teal-50 via-[#F8FAFC] to-slate-100 px-4 py-10">
      <div className="mx-auto grid max-w-6xl gap-8 lg:grid-cols-2 lg:items-center">
        {/* Left Hero */}
        <div className="space-y-6">
          <div className="inline-flex items-center gap-2 rounded-full bg-teal-100 px-4 py-1.5 text-xs font-bold text-teal-800">
            <ShieldCheck className="h-4 w-4" />
            Zero-Trust Clinical Intelligence • 257,000+ Medicines • Offline CRDT Mesh
          </div>
          <h1 className="text-4xl font-extrabold tracking-tight text-slate-900 sm:text-5xl">
            Medicap
          </h1>
          <p className="text-base text-slate-600 leading-relaxed">
            India&apos;s offline-first generic medicine optimizer, vernacular prescription de-jargoner,
            and AES-256-GCM Break-Glass emergency health mesh.
          </p>

          {/* 1-Click Demo Role Switcher */}
          <div className="glass-card rounded-2xl p-5">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-teal-700">
              <Sparkles className="h-4 w-4" />
              Instant 1-Click Demo Role Switcher
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Jump directly into any role with pre-seeded clinical data, or create a new account on the right.
            </p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <button
                onClick={() => handleDemoSwitch("PATIENT")}
                className="flex items-center justify-center gap-2 rounded-xl bg-[#0D9488] px-3 py-2.5 text-xs font-bold text-white hover:bg-[#0F766E]"
              >
                <User className="h-4 w-4" /> Patient Demo
              </button>
              <button
                onClick={() => handleDemoSwitch("DOCTOR")}
                className="flex items-center justify-center gap-2 rounded-xl bg-rose-600 px-3 py-2.5 text-xs font-bold text-white hover:bg-rose-700"
              >
                <Stethoscope className="h-4 w-4" /> ER Doctor Demo
              </button>
              <button
                onClick={() => handleDemoSwitch("ASHA")}
                className="flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-3 py-2.5 text-xs font-bold text-white hover:bg-indigo-700"
              >
                <Users className="h-4 w-4" /> ASHA Worker
              </button>
              <button
                onClick={() => handleDemoSwitch("ADMIN")}
                className="flex items-center justify-center gap-2 rounded-xl bg-[#122b41] px-3 py-2.5 text-xs font-bold text-white hover:opacity-90"
              >
                <Lock className="h-4 w-4" /> Admin Broadcast Console
              </button>
            </div>
          </div>
        </div>

        {/* Right Auth Card */}
        <div className="glass-card rounded-3xl p-6 sm:p-8">
          <div className="flex gap-1.5 rounded-xl bg-slate-100 p-1">
            <button
              onClick={() => setMode("login")}
              className={`flex-1 rounded-lg py-2 text-xs font-bold ${
                mode === "login" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"
              }`}
            >
              Password Login
            </button>
            <button
              onClick={() => setMode("face")}
              className={`flex-1 rounded-lg py-2 text-xs font-bold ${
                mode === "face" ? "bg-white text-[#1d868b] shadow-sm" : "text-slate-500"
              }`}
            >
              Face Login (Selfie)
            </button>
            <button
              onClick={() => setMode("register")}
              className={`flex-1 rounded-lg py-2 text-xs font-bold ${
                mode === "register" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"
              }`}
            >
              Create Account
            </button>
          </div>

          {error && (
            <div className="mt-4 rounded-xl bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-700">
              {error}
            </div>
          )}

          {mode === "face" && (
            <div className="mt-5 space-y-4">
              <div>
                <label className="text-xs font-semibold text-slate-600">Email or User ID</label>
                <input
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                />
              </div>
              {!camActive ? (
                <button
                  type="button"
                  onClick={startFaceCam}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#1d868b] py-3 text-sm font-bold text-white"
                >
                  <Camera className="h-4 w-4" /> Open Selfie Camera for Face Login
                </button>
              ) : (
                <div className="space-y-3 text-center">
                  <video ref={videoRef} autoPlay playsInline className="mx-auto max-h-52 rounded-2xl border-2 border-[#1d868b]" />
                  <button
                    type="button"
                    onClick={captureAndFaceLogin}
                    disabled={loading}
                    className="w-full rounded-xl bg-emerald-600 py-3 text-sm font-bold text-white"
                  >
                    {loading ? "Verifying Face..." : "Verify Selfie & Sign In"}
                  </button>
                </div>
              )}
            </div>
          )}

          {mode === "login" ? (
            <form onSubmit={handleLogin} className="mt-5 space-y-4">
              <div>
                <label className="text-xs font-semibold text-slate-600">Email or User ID</label>
                <input
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600">Password</label>
                <input
                  required
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                />
              </div>
              <button
                disabled={loading}
                className="w-full rounded-xl bg-[#0D9488] py-3 text-sm font-bold text-white hover:bg-[#0F766E]"
              >
                {loading ? "Authenticating..." : "Sign In to Medicap"}
              </button>
            </form>
          ) : mode === "register" ? (
            <form onSubmit={handleRegister} className="mt-5 space-y-3">
              <div className="grid grid-cols-3 gap-2">
                {["PATIENT", "DOCTOR", "ASHA"].map((r) => (
                  <button
                    type="button"
                    key={r}
                    onClick={() => setRole(r)}
                    className={`rounded-xl border py-2 text-xs font-bold ${
                      role === r
                        ? "border-[#0D9488] bg-teal-50 text-teal-800"
                        : "border-slate-200 text-slate-600"
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <input required placeholder="Full Name" value={name} onChange={(e) => setName(e.target.value)} className="rounded-xl border border-slate-200 px-3 py-2 text-sm" />
                <input required type="email" placeholder="Email Address" value={email} onChange={(e) => setEmail(e.target.value)} className="rounded-xl border border-slate-200 px-3 py-2 text-sm" />
                <input placeholder="Phone (+91...)" value={phone} onChange={(e) => setPhone(e.target.value)} className="rounded-xl border border-slate-200 px-3 py-2 text-sm" />
                <input required type="password" placeholder="Password" value={regPassword} onChange={(e) => setRegPassword(e.target.value)} className="rounded-xl border border-slate-200 px-3 py-2 text-sm" />
              </div>

              {role === "PATIENT" && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <input placeholder="Age" value={age} onChange={(e) => setAge(e.target.value)} className="rounded-xl border border-slate-200 px-3 py-2 text-sm" />
                  <select value={bloodGroup} onChange={(e) => setBloodGroup(e.target.value)} className="rounded-xl border border-slate-200 px-3 py-2 text-sm">
                    {["O+", "O-", "A+", "A-", "B+", "B-", "AB+", "AB-"].map((bg) => (
                      <option key={bg}>{bg}</option>
                    ))}
                  </select>
                  <input placeholder="Allergies (comma separated)" value={allergies} onChange={(e) => setAllergies(e.target.value)} className="rounded-xl border border-slate-200 px-3 py-2 text-sm sm:col-span-2" />
                  <input placeholder="Emergency Contact" value={emergencyContact} onChange={(e) => setEmergencyContact(e.target.value)} className="rounded-xl border border-slate-200 px-3 py-2 text-sm" />
                  <input placeholder="4-Digit Offline PIN" maxLength={4} value={pin} onChange={(e) => setPin(e.target.value)} className="rounded-xl border border-slate-200 px-3 py-2 text-sm" />
                </div>
              )}

              {role === "DOCTOR" && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <input required placeholder="NMC / Medical Council Reg ID" value={nmcRegId} onChange={(e) => setNmcRegId(e.target.value)} className="rounded-xl border border-slate-200 px-3 py-2 text-sm" />
                  <input required placeholder="Hospital / Clinic Affiliation" value={hospital} onChange={(e) => setHospital(e.target.value)} className="rounded-xl border border-slate-200 px-3 py-2 text-sm" />
                </div>
              )}

              {role === "ASHA" && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <input required placeholder="PHC / Sub-Center Name" value={phcCenter} onChange={(e) => setPhcCenter(e.target.value)} className="rounded-xl border border-slate-200 px-3 py-2 text-sm" />
                  <input required placeholder="Village Cluster" value={villageCluster} onChange={(e) => setVillageCluster(e.target.value)} className="rounded-xl border border-slate-200 px-3 py-2 text-sm" />
                </div>
              )}

              <button
                disabled={loading}
                className="w-full rounded-xl bg-[#0D9488] py-3 text-sm font-bold text-white hover:bg-[#0F766E]"
              >
                {loading ? "Provisioning Zero-Trust Account..." : `Register as ${role}`}
              </button>
            </form>
          ) : null}
        </div>
      </div>
    </div>
  );
}
