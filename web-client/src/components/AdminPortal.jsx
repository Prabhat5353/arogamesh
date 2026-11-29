import React, { useEffect, useState } from "react";
import { Bell, Database, Megaphone, Send, Users } from "lucide-react";
import { gwFetch } from "../utils/api";

export default function AdminPortal({ user }) {
  const [overview, setOverview] = useState(null);
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [target, setTarget] = useState("ALL");
  const [severity, setSeverity] = useState("INFO");
  const [statusMsg, setStatusMsg] = useState("");

  const loadOverview = async () => {
    try {
      const data = await gwFetch("/api/v1/admin/overview");
      setOverview(data);
    } catch {}
  };

  useEffect(() => {
    loadOverview();
  }, []);

  const sendBroadcast = async (e) => {
    e.preventDefault();
    setStatusMsg("");
    try {
      await gwFetch("/api/v1/admin/broadcast", {
        method: "POST",
        body: JSON.stringify({ title, message, target, severity }),
      });
      setTitle("");
      setMessage("");
      setStatusMsg(`Push notification broadcast sent to ${target}!`);
      loadOverview();
    } catch (err) {
      setStatusMsg(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-4">
        <div className="glass-card rounded-2xl p-4">
          <div className="flex items-center gap-2 text-xs font-bold text-[#5c697b]">
            <Database className="h-4 w-4 text-[#1d868b]" /> MongoDB Atlas
          </div>
          <div className="mt-1 text-sm font-extrabold text-[#122b41]">
            {overview?.mongo?.connected ? "Connected (Cloud)" : "Local Fallback"}
          </div>
        </div>
        <div className="glass-card rounded-2xl p-4">
          <div className="flex items-center gap-2 text-xs font-bold text-[#5c697b]">
            <Users className="h-4 w-4 text-[#1d868b]" /> Registered Users
          </div>
          <div className="mt-1 text-2xl font-extrabold text-[#122b41]">{overview?.totalUsers ?? 0}</div>
        </div>
        <div className="glass-card rounded-2xl p-4">
          <div className="flex items-center gap-2 text-xs font-bold text-[#5c697b]">
            <Bell className="h-4 w-4 text-[#1d868b]" /> Broadcasts Sent
          </div>
          <div className="mt-1 text-2xl font-extrabold text-[#122b41]">{overview?.totalBroadcasts ?? 0}</div>
        </div>
        <div className="glass-card rounded-2xl p-4">
          <div className="text-xs font-bold text-[#5c697b]">Admin</div>
          <div className="mt-1 text-sm font-bold text-[#1d868b]">{user.name}</div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Push Notification & Broadcast Form */}
        <form onSubmit={sendBroadcast} className="glass-card rounded-3xl p-6 space-y-4">
          <h2 className="flex items-center gap-2 text-base font-extrabold text-[#122b41]">
            <Megaphone className="h-5 w-5 text-[#1d868b]" />
            Push Notification & Broadcast Center (Web + Android)
          </h2>
          {statusMsg && (
            <div className="rounded-xl bg-teal-50 p-3 text-xs font-bold text-[#1d868b]">{statusMsg}</div>
          )}
          <input
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Notification Title (e.g. Jan Aushadhi Stock Alert)"
            className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
          />
          <textarea
            required
            rows={3}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Broadcast message to push to Web & Android users..."
            className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
          />
          <div className="grid grid-cols-2 gap-3">
            <select value={target} onChange={(e) => setTarget(e.target.value)} className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold">
              <option value="ALL">Target: ALL (Web + Android)</option>
              <option value="WEB">Target: Web PWA Only</option>
              <option value="ANDROID">Target: Android App Only</option>
            </select>
            <select value={severity} onChange={(e) => setSeverity(e.target.value)} className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold">
              <option value="INFO">Severity: INFO</option>
              <option value="ALERT">Severity: ALERT</option>
              <option value="EMERGENCY">Severity: EMERGENCY</option>
            </select>
          </div>
          <button className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#1d868b] py-3 text-xs font-bold text-white hover:bg-[#176f73]">
            <Send className="h-4 w-4" /> Push Broadcast Now
          </button>
        </form>

        {/* Broadcast History & Users */}
        <div className="glass-card rounded-3xl p-6 space-y-4">
          <h3 className="text-sm font-extrabold text-[#122b41]">Recent Broadcasts</h3>
          <div className="max-h-56 space-y-2 overflow-y-auto">
            {(overview?.broadcasts || []).map((b) => (
              <div key={b.id} className="rounded-xl border border-slate-200 bg-white p-3 text-xs">
                <div className="flex justify-between font-bold text-[#122b41]">
                  <span>{b.title}</span>
                  <span className="rounded bg-teal-50 px-2 py-0.5 text-[10px] text-[#1d868b]">{b.target} • {b.severity}</span>
                </div>
                <p className="mt-1 text-[#5c697b]">{b.message}</p>
              </div>
            ))}
          </div>

          <h3 className="text-sm font-extrabold text-[#122b41] pt-2">Registered Users & Face Auth Status</h3>
          <div className="max-h-40 space-y-1.5 overflow-y-auto">
            {(overview?.usersList || []).map((u) => (
              <div key={u.id} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs">
                <span><strong>{u.name}</strong> ({u.role})</span>
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${u.faceEnrolled ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-600"}`}>
                  {u.faceEnrolled ? "Face Enrolled" : "Password Only"}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
