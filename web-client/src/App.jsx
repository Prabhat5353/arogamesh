import React, { useState } from "react";
import { Activity, Languages, LogOut } from "lucide-react";
import AuthPortal from "./components/AuthPortal";
import PatientDashboard from "./components/PatientDashboard";
import DoctorPortal from "./components/DoctorPortal";
import AshaPortal from "./components/AshaPortal";
import { getAuthSession, setAuthSession } from "./utils/api";

export default function App() {
  const [session, setSession] = useState(() => getAuthSession());
  const [lang, setLang] = useState("en");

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
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1d868b] text-white shadow-sm">
              <Activity className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-lg font-extrabold tracking-tight text-[#122b41]">ArogyaMesh</h1>
              <p className="text-xs font-medium text-[#5c697b]">
                {user.name} • <span className="font-bold text-[#1d868b]">{user.role}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setLang(lang === "en" ? "hi" : "en")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
            >
              <Languages className="h-4 w-4 text-[#0D9488]" />
              {lang === "en" ? "हिन्दी" : "English"}
            </button>
            <button
              onClick={logout}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-rose-50 hover:text-rose-700"
            >
              <LogOut className="h-4 w-4" /> Sign Out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6">
        {user.role === "PATIENT" && (
          <PatientDashboard user={user} onUserUpdate={handleUserUpdate} lang={lang} />
        )}
        {user.role === "DOCTOR" && <DoctorPortal user={user} />}
        {user.role === "ASHA" && <AshaPortal user={user} />}
      </main>
    </div>
  );
}
