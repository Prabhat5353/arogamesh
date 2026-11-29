import React, { useEffect, useState } from "react";
import { Activity, AlertTriangle, Bell, LogOut, Pill, ShieldAlert, LayoutGrid } from "lucide-react";
import AuthPortal from "./components/AuthPortal";
import PatientDashboard from "./components/PatientDashboard";
import DoctorPortal from "./components/DoctorPortal";
import AshaPortal from "./components/AshaPortal";
import AdminPortal from "./components/AdminPortal";
import { GW_API, getAuthSession, setAuthSession } from "./utils/api";

export default function App() {
  const [session, setSession] = useState(() => getAuthSession());
  const [lang, setLang] = useState("en");
  const [patientNav, setPatientNav] = useState("dashboard");
  const [notifications, setNotifications] = useState([]);
  const [showNotifs, setShowNotifs] = useState(false);

  useEffect(() => {
    fetch(`${GW_API}/api/v1/notifications?target=WEB`)
      .then((r) => r.json())
      .then((d) => setNotifications(d.notifications || []))
      .catch(() => {});

    const es = new EventSource(`${GW_API}/api/v1/notifications/stream`);
    es.onmessage = (ev) => {
      try {
        const item = JSON.parse(ev.data);
        if (item.target === "ALL" || item.target === "WEB") {
          setNotifications((prev) => [item, ...prev]);
          if ("Notification" in window && Notification.permission === "granted") {
            new Notification(item.title, { body: item.message });
          }
        }
      } catch {}
    };
    return () => es.close();
  }, []);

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
            <span className="text-xl font-extrabold tracking-tight text-[#1d868b]">Medicap</span>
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
            <select
              value={lang}
              onChange={(e) => setLang(e.target.value)}
              aria-label="Select Language"
              className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-[#122b41] shadow-sm"
            >
              <option value="en">English (EN)</option>
              <option value="hi">हिन्दी (Hindi)</option>
              <option value="bn">বাংলা (Bengali)</option>
              <option value="ta">தமிழ் (Tamil)</option>
              <option value="mr">मराठी (Marathi)</option>
              <option value="te">తెలుగు (Telugu)</option>
            </select>

            <button
              onClick={() => {
                if ("Notification" in window && Notification.permission === "default") {
                  Notification.requestPermission();
                }
                setShowNotifs((v) => !v);
              }}
              className="relative rounded-full border border-slate-200 bg-white p-2 text-[#122b41] hover:bg-slate-50"
              title="Broadcast Notifications"
            >
              <Bell className="h-4 w-4 text-[#1d868b]" />
              {notifications.length > 0 && (
                <span className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-[#d41616] text-[10px] font-bold text-white">
                  {notifications.length}
                </span>
              )}
            </button>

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
        {showNotifs && notifications.length > 0 && (
          <div className="mb-5 rounded-2xl border border-teal-200 bg-white p-4 shadow-sm space-y-2">
            <div className="flex items-center justify-between text-xs font-extrabold text-[#122b41]">
              <span>Live Admin Broadcasts & Alerts</span>
              <button onClick={() => setShowNotifs(false)} className="text-[#1d868b]">Close</button>
            </div>
            {notifications.slice(0, 4).map((n) => (
              <div key={n.id} className="rounded-xl bg-teal-50/50 p-2.5 text-xs">
                <strong className="text-[#1d868b]">{n.title}</strong> — {n.message}
              </div>
            ))}
          </div>
        )}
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
        {user.role === "ADMIN" && <AdminPortal user={user} />}
      </main>
    </div>
  );
}
