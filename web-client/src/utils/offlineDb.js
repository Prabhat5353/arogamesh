/**
 * IndexedDB Offline Persistence for ArogyaMesh PWA
 * Stores Family Medicine Cabinet & Offline CRDT Triage Queue
 */

const DB_NAME = "arogyamesh_offline_db";
const DB_VERSION = 1;

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains("cabinet")) {
        db.createObjectStore("cabinet", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("offline_deltas")) {
        db.createObjectStore("offline_deltas", { keyPath: "recordId" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function getCabinetMeds() {
  const db = await openDb();
  return new Promise((resolve) => {
    const tx = db.transaction("cabinet", "readonly");
    const req = tx.objectStore("cabinet").getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => resolve([]);
  });
}

export async function saveCabinetMed(med) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("cabinet", "readwrite");
    tx.objectStore("cabinet").put(med);
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
  });
}

export async function removeCabinetMed(id) {
  const db = await openDb();
  return new Promise((resolve) => {
    const tx = db.transaction("cabinet", "readwrite");
    tx.objectStore("cabinet").delete(id);
    tx.oncomplete = () => resolve(true);
  });
}

export async function queueOfflineDelta(delta) {
  const db = await openDb();
  return new Promise((resolve) => {
    const tx = db.transaction("offline_deltas", "readwrite");
    tx.objectStore("offline_deltas").put(delta);
    tx.oncomplete = () => resolve(true);
  });
}

export async function getOfflineDeltas() {
  const db = await openDb();
  return new Promise((resolve) => {
    const tx = db.transaction("offline_deltas", "readonly");
    const req = tx.objectStore("offline_deltas").getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => resolve([]);
  });
}
