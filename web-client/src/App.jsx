import React, { useState } from "react";
import { Activity, AlertTriangle, LogOut, Pill, ShieldAlert, LayoutGrid } from "lucide-react";
import AuthPortal from "./components/AuthPortal";
import PatientDashboard from "./components/PatientDashboard";
import DoctorPortal from "./components/DoctorPortal";
import AshaPortal from "./components/AshaPortal";
import { getAuthSession, setAuthSession } from "./utils/api";

export default function App() {
  const [session, setSession] = useState(() => getAuthSession());
  const [lang, setLang] = useState("en");
  const [patientNav, setPatientNav] = useState("dashboard"); // dashboard | medicines | interactions | emergency

  const handleAuth = (data) => {
    setAuthSession(data);
    setSession(data);
  };

  const handleUserUpdate = (updatedUser) => {
    const next = { ...session, user: updatedUser };
    setAuthSession(next);
    setSession(next);
  };

  const logout = () => {
    setAuthSession(null);
    setSession(null);
  };

  if (!session?.user) {
    return <AuthPortal onAuthenticated={handleAuth} />;
  }

  const { user } = session;

  return (
    <div className="min-h-screen bg-[#f8fafc] text-[#122b41]">
      {/* Exact Canva-style Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
          {/* Brand */}
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#1d868b] text-white shadow-sm">
              <Activity className="h-5 w-5" />
            </div>
            <span className="text-xl font-extrabold tracking-tight text-[#1d868b]">ArogyaMesh</span>
          </div>

          {/* Center Nav (for Patient role) */}
          {user.role === "PATIENT" && (
            <nav className="hidden md:flex items-center gap-7">
              {[
                { id: "dashboard", label: lang === "hi" ? "डैशबोर्ड" : "Dashboard", icon: LayoutGrid },
                { id: "medicines", label: lang === "hi" ? "दवाइयां" : "Medicines", icon: Pill },
                { id: "interactions", label: lang === "hi" ? "टकराव" : "Interactions", icon: AlertTriangle },
                { id: "emergency", label: lang === "hi" ? "आपातकाल" : "Emergency", icon: ShieldAlert },
              ].map((item) => {
                const Icon = item.icon;
                const active = patientNav === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => setPatientNav(item.id)}
                    className={`relative flex items-center gap-1.5 py-2 text-sm font-semibold transition ${
                      active ? "text-[#1d868b]" : "text-[#5c697b] hover:text-[#122b41]"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    {item.label}
                    {active && (
                      <span className="absolute bottom-0 left-0 right-0 h-0.5 rounded-full bg-[#1d868b]" />
                    )}
                  </button>
                );
              })}
            </nav>
          )}

          {/* Right Controls */}
          <div className="flex items-center gap-3">
            <div className="flex items-center rounded-full border border-slate-200 bg-white p-0.5 text-xs font-bold">
              <button
                onClick={() => setLang("en")}
                className={`rounded-full px-2.5 py-1 transition ${
                  lang === "en" ? "bg-[#1d868b] text-white" : "text-[#5c697b]"
                }`}
              >
                EN
              </button>
              <button
                onClick={() => setLang("hi")}
                className={`rounded-full px-2.5 py-1 transition ${
                  lang === "hi" ? "bg-[#1d868b] text-white" : "text-[#5c697b]"
                }`}
              >
                हिंदी
              </button>
            </div>

            <div className="flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 pl-1.5 pr-3 py-1">
              <div className="flex h-7 w-7 items-center justify-center rounded-full bg-teal-100 text-xs font-bold text-[#1d868b]">
                {user.name?.[0] || "U"}
              </div>
              <span className="hidden sm:inline text-xs font-semibold text-[#122b41]">
                Hello, {user.name?.split(" ")[0]}
              </span>
              <button
                onClick={logout}
                title="Sign Out"
                className="ml-1 text-slate-400 hover:text-rose-600"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {user.role === "PATIENT" && (
          <PatientDashboard
            user={user}
            onUserUpdate={handleUserUpdate}
            lang={lang}
            activeNav={patientNav}
            onNavChange={setPatientNav}
          />
        )}
        {user.role === "DOCTOR" && <DoctorPortal user={user} />}
        {user.role === "ASHA" && <AshaPortal user={user} />}
      </main>
    </div>
  );
}
