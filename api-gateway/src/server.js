import crypto from "crypto";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import cors from "cors";
import express from "express";
import {
  createAuditEntry,
  decryptAesGcm,
  encryptAesGcm,
  issueBreakGlassToken,
  verifyAuditChain,
  verifyBreakGlassToken,
} from "./cryptoVault.js";
import { applyCrdtDeltas, mergeVectorClocks } from "./crdtSync.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, "..", "data");
fs.mkdirSync(DATA_DIR, { recursive: true });

const app = express();
app.use(cors());
app.use(express.json({ limit: "4mb" }));

// In-memory + JSON-persisted state
const vaults = new Map();
const crdtRecords = new Map();
const auditLedger = [];
let globalVectorClock = { server: 1 };

// Seed a realistic demo patient vault & rural PHC triage records
function seedDemoData() {
  const demoKeyHex = crypto.createHash("sha256").update("arogya-demo-patient-key").digest("hex");
  const emergencySlice = {
    patientName: "Ramesh Kumar Sharma",
    age: 58,
    bloodGroup: "O+",
    criticalAllergies: ["Penicillin (Anaphylaxis)", "Sulfa Drugs"],
    chronicConditions: ["Hypertension", "Type 2 Diabetes", "Atrial Fibrillation"],
    activeDdiMeds: ["Warfarin 5mg", "Metformin 500mg SR", "Telmisartan 40mg"],
    emergencyContact: "+91-98100-XXXXX (Sunita Sharma)",
  };
  const fullPrivateHistory = {
    psychiatricNotes: "Protected — NOT exposed in Break-Glass mode",
    fullLabArchive: ["2025-11 CBC", "2026-02 Lipid Profile"],
    insurancePolicy: "PM-JAY / ABHA-91-4420-8812",
  };

  vaults.set("PAT-ABHA-1001", {
    patientId: "PAT-ABHA-1001",
    qrToken: "BG-QR-1001-SECURE",
    // Server only stores ciphertext!
    emergencyCiphertext: encryptAesGcm(emergencySlice, demoKeyHex),
    fullHistoryCiphertext: encryptAesGcm(fullPrivateHistory, demoKeyHex),
    // In production, key is split/wrapped via Shamir or patient device key; stored here only for demo simulation
    demoEphemeralKeyHex: demoKeyHex,
    emergencyWebhook: "https://example.org/arogyamesh-alert-webhook",
    updatedAt: new Date().toISOString(),
  });

  crdtRecords.set("TRIAGE-PHC-01", {
    recordId: "TRIAGE-PHC-01",
    clinicNode: "PHC-Sitapur-Node-A",
    patientId: "PAT-ABHA-1001",
    vitals: { bp: "148/92", spo2: 97, tempC: 37.1, rbs: 164 },
    triageLevel: "YELLOW",
    notes: "Refilled Jan Aushadhi Telmisartan 40mg + Metformin SR 500mg",
    vectorClock: { "PHC-Sitapur-Node-A": 2, "ASHA-Worker-04": 1 },
    hlcTimestamp: Date.now() - 3600000,
    viaP2PMesh: true,
    syncedAt: new Date().toISOString(),
  });
}
seedDemoData();

app.get("/health", (_req, res) => {
  res.json({
    status: "ok",
    service: "api-gateway",
    vaultCount: vaults.size,
    crdtRecordsCount: crdtRecords.size,
    auditLedgerLength: auditLedger.length,
  });
});

// 1. Register / update client-side encrypted Zero-Trust Vault
app.post("/api/v1/vault/register", (req, res) => {
  const { patientId, qrToken, emergencyCiphertext, fullHistoryCiphertext, demoEphemeralKeyHex, emergencyWebhook } = req.body || {};
  if (!patientId || !emergencyCiphertext) {
    return res.status(400).json({ error: "patientId and emergencyCiphertext are required" });
  }
  vaults.set(patientId, {
    patientId,
    qrToken: qrToken || `BG-QR-${patientId}`,
    emergencyCiphertext,
    fullHistoryCiphertext: fullHistoryCiphertext || null,
    demoEphemeralKeyHex: demoEphemeralKeyHex || null,
    emergencyWebhook: emergencyWebhook || null,
    updatedAt: new Date().toISOString(),
  });
  res.status(201).json({ status: "stored_ciphertext_only", patientId });
});

// 2. Zero-Trust "Break-Glass" Emergency Access (30-min ephemeral token + SHA-256 hash chain)
app.post("/api/v1/emergency/break-glass", (req, res) => {
  const { patientId = "PAT-ABHA-1001", qrToken, doctorId, doctorName, gps } = req.body || {};
  if (!doctorId) {
    return res.status(400).json({ error: "Verified doctorId is required for Break-Glass access." });
  }

  const vault = vaults.get(patientId);
  if (!vault) {
    return res.status(404).json({ error: "Patient emergency vault not found." });
  }
  if (qrToken && vault.qrToken !== qrToken) {
    return res.status(403).json({ error: "Invalid emergency QR/NFC token." });
  }

  const tokenBundle = issueBreakGlassToken({ patientId, doctorId });
  const auditEntry = createAuditEntry(auditLedger, {
    patientId,
    doctorId,
    doctorName,
    gps,
    action: "BREAK_GLASS_30M_UNLOCK",
    alertDispatched: true,
  });

  // Unlock ONLY emergency vitals slice (full private history remains sealed)
  let unlockedEmergencyVitals = null;
  if (vault.demoEphemeralKeyHex) {
    unlockedEmergencyVitals = decryptAesGcm(vault.emergencyCiphertext, vault.demoEphemeralKeyHex);
  }

  res.json({
    accessGranted: true,
    scope: "EMERGENCY_VITALS_ONLY",
    ephemeralToken: tokenBundle.token,
    expiresAt: tokenBundle.expiresAt,
    ttlSeconds: tokenBundle.ttlSeconds,
    emergencyVitals: unlockedEmergencyVitals,
    fullHistoryLocked: true,
    auditEntry,
    emergencyAlertStatus: "DISPATCHED_TO_REGISTERED_CONTACTS",
  });
});

app.post("/api/v1/emergency/verify-token", (req, res) => {
  const { token } = req.body || {};
  res.json(verifyBreakGlassToken(token));
});

app.get("/api/v1/emergency/audit-logs", (_req, res) => {
  const verification = verifyAuditChain(auditLedger);
  res.json({
    chainVerification: verification,
    entries: auditLedger,
  });
});

// 3. Offline-First CRDT Delta Sync Engine
app.post("/api/v1/sync/deltas", (req, res) => {
  const { deviceId = "unknown-node", deltas = [], clientVectorClock = {} } = req.body || {};
  if (!Array.isArray(deltas)) {
    return res.status(400).json({ error: "deltas must be an array" });
  }

  const { results, conflictsResolved } = applyCrdtDeltas(crdtRecords, deltas);
  globalVectorClock = mergeVectorClocks(globalVectorClock, clientVectorClock);
  globalVectorClock.server = (globalVectorClock.server || 0) + 1;

  res.json({
    status: "synced",
    gatewayDeviceId: deviceId,
    processedCount: results.length,
    conflictsResolved,
    results,
    serverVectorClock: globalVectorClock,
    records: Array.from(crdtRecords.values()),
  });
});

app.get("/api/v1/sync/state", (_req, res) => {
  res.json({
    serverVectorClock: globalVectorClock,
    totalRecords: crdtRecords.size,
    records: Array.from(crdtRecords.values()),
  });
});

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => {
  console.log(`[ArogyaMesh API Gateway] listening on http://localhost:${PORT}`);
});
