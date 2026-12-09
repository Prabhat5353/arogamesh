const isStandaloneVite = typeof window !== "undefined" && window.location.port === "5173";
export const ML_API = import.meta.env.VITE_ML_API || (isStandaloneVite ? "http://localhost:8000" : "");
export const GW_API = import.meta.env.VITE_GW_API || (isStandaloneVite ? "http://localhost:4000" : "");

export function getAuthSession() {
  try {
    const raw = localStorage.getItem("arogya_session");
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setAuthSession(session) {
  if (!session) localStorage.removeItem("arogya_session");
  else localStorage.setItem("arogya_session", JSON.stringify(session));
}

export async function gwFetch(path, options = {}) {
  const session = getAuthSession();
  const headers = {
    "Content-Type": "application/json",
    ...(options.headers || {}),
  };
  if (session?.accessToken) {
    headers.Authorization = `Bearer ${session.accessToken}`;
  }
  const res = await fetch(`${GW_API}${path}`, { ...options, headers });
  const rawText = await res.text();
  let data = {};
  try {
    data = rawText ? JSON.parse(rawText) : {};
  } catch {
    throw new Error(rawText || `Request failed (${res.status})`);
  }
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}
