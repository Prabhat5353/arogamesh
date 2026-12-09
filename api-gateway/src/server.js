import "dotenv/config";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import cors from "cors";
import express from "express";
import { v4 as uuidv4 } from "uuid";
import { BroadcastModel, UserModel, connectMongo, getMongoStatus } from "./db.js";
import {
  generateDoctorSigningKeypair,
  hashPassword,
  hashPin,
  issueTokens,
  requireAuth,
  requireRole,
  signClinicalPayload,
  verifyPassword,
  verifyPin,
  verifyRefreshToken,
} from "./auth.js";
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
const DATA_DIR = process.env.VERCEL
  ? "/tmp/medicap-data"
  : path.join(__dirname, "..", "data");
const STORE_PATH = path.join(DATA_DIR, "store.json");
try {
  fs.mkdirSync(DATA_DIR, { recursive: true });
} catch {}

const app = express();
app.use(cors());
app.use(express.json({ limit: "6mb" }));

// Multi-tenant persistent state
const users = new Map();
const vaults = new Map();
const crdtRecords = new Map();
const prescriptions = [];
const villagePatients = [];
const auditLedger = [];
const broadcasts = [];
const sseClients = new Set();
let globalVectorClock = { server: 1 };
function mlUrl(path) {
  const base = process.env.ML_SERVICE_URL || "http://127.0.0.1:8000";
  return new URL(path, base).toString();
}

function sanitizeUser(u) {
  const { passwordHash, pinHash, signingPrivateKey, ...safe } = u;
  return safe;
}

function saveStore() {
  try {
    const payload = {
      users: Array.from(users.entries()),
      vaults: Array.from(vaults.entries()),
      crdtRecords: Array.from(crdtRecords.entries()),
      prescriptions,
      villagePatients,
      auditLedger,
      globalVectorClock,
    };
    fs.writeFileSync(STORE_PATH, JSON.stringify(payload, null, 2));
  } catch (e) {
    console.error("Failed to persist store:", e.message);
  }
}

function loadOrSeedStore() {
  if (fs.existsSync(STORE_PATH)) {
    try {
      const raw = JSON.parse(fs.readFileSync(STORE_PATH, "utf8"));
      (raw.users || []).forEach(([k, v]) => users.set(k, v));
      (raw.vaults || []).forEach(([k, v]) => vaults.set(k, v));
      (raw.crdtRecords || []).forEach(([k, v]) => crdtRecords.set(k, v));
      prescriptions.push(...(raw.prescriptions || []));
      villagePatients.push(...(raw.villagePatients || []));
      auditLedger.push(...(raw.auditLedger || []));
      if (raw.globalVectorClock) globalVectorClock = raw.globalVectorClock;
      if (users.size > 0) return;
    } catch (e) {
      console.warn("Re-seeding store due to parse error:", e.message);
    }
  }

  // Seed 3 Demo Users (Patient, Doctor, ASHA)
  const demoKeyHex = crypto.createHash("sha256").update("arogya-demo-patient-key").digest("hex");
  const patientId = "PAT-ABHA-1001";
  const patientUser = {
    id: patientId,
    role: "PATIENT",
    name: "Ramesh Kumar Sharma",
    email: "patient@arogyamesh.in",
    phone: "+91-9810011223",
    age: 58,
    bloodGroup: "O+",
    allergies: ["Penicillin (Anaphylaxis)", "Sulfa Drugs"],
    emergencyContacts: ["+91-9810099887 (Sunita Sharma)"],
    preferredLang: "en",
    passwordHash: hashPassword("Arogya@123"),
    pinHash: hashPin("1234"),
    qrToken: "BG-QR-1001-SECURE",
    familyProfiles: [
      { id: "fam-self", relation: "Self", name: "Ramesh Kumar Sharma", age: 58, bloodGroup: "O+" },
      { id: "fam-mother", relation: "Mother", name: "Kamla Devi", age: 79, bloodGroup: "B+" },
    ],
    medicalRecords: [
      {
        id: "REC-INIT-01",
        type: "LAB_AND_RX",
        title: "Diabetes & BP Follow-up",
        rawText: "Tab Metformin 500mg SR 1-0-1 PC\nHbA1c: 8.2%",
        detectedSalts: ["Metformin 500mg"],
        labFindings: [{ marker: "HbA1c", value: 8.2, unit: "%", status: "HIGH" }],
        doctorSummary: "HbA1c (8.2%) is elevated. Continue Metformin SR 500mg and consult doctor for diet/dose review.",
        createdAt: new Date(Date.now() - 86400000 * 5).toISOString(),
      },
    ],
    cabinet: [
      { id: "cab-1", profileId: "fam-self", name: "Warf 5", salt: "Warfarin 5mg", release: "IR", monthlySpendBrand: 88, monthlySpendGeneric: 12 },
      { id: "cab-2", profileId: "fam-self", name: "Telma 40", salt: "Telmisartan 40mg", release: "IR", monthlySpendBrand: 369, monthlySpendGeneric: 42 },
      { id: "cab-3", profileId: "fam-mother", name: "Glycomet-SR 500", salt: "Metformin 500mg", release: "SR", monthlySpendBrand: 144, monthlySpendGeneric: 27 },
    ],
    savingsHistory: [
      { month: "Jul", savedInr: 420 },
      { month: "Aug", savedInr: 510 },
      { month: "Sep", savedInr: 585 },
      { month: "Oct", savedInr: 620 },
      { month: "Nov", savedInr: 682 },
    ],
    createdAt: new Date().toISOString(),
  };
  users.set(patientUser.id, patientUser);

  const emergencySlice = {
    patientName: patientUser.name,
    age: patientUser.age,
    bloodGroup: patientUser.bloodGroup,
    criticalAllergies: patientUser.allergies,
    chronicConditions: ["Hypertension", "Type 2 Diabetes", "Atrial Fibrillation"],
    activeDdiMeds: ["Warfarin 5mg", "Telmisartan 40mg", "Metformin 500mg SR"],
    emergencyContact: patientUser.emergencyContacts[0],
  };
  vaults.set(patientId, {
    patientId,
    qrToken: patientUser.qrToken,
    emergencyCiphertext: encryptAesGcm(emergencySlice, demoKeyHex),
    fullHistoryCiphertext: encryptAesGcm({ notes: "Private history sealed under AES-256-GCM" }, demoKeyHex),
    demoEphemeralKeyHex: demoKeyHex,
    updatedAt: new Date().toISOString(),
  });

  const docKeys = generateDoctorSigningKeypair();
  const doctorUser = {
    id: "DOC-AIIMS-4092",
    role: "DOCTOR",
    name: "Dr. Ananya Verma",
    email: "doctor@arogyamesh.in",
    phone: "+91-9811122334",
    nmcRegId: "NMC-DL-2018-4092",
    hospital: "AIIMS Trauma & Emergency Center, New Delhi",
    preferredLang: "en",
    passwordHash: hashPassword("Doctor@123"),
    pinHash: hashPin("5678"),
    signingPublicKey: docKeys.publicKey,
    signingPrivateKey: docKeys.privateKey,
    createdAt: new Date().toISOString(),
  };
  users.set(doctorUser.id, doctorUser);

  const ashaUser = {
    id: "ASHA-SITAPUR-04",
    role: "ASHA",
    name: "Meena Kumari (ASHA)",
    email: "asha@arogyamesh.in",
    phone: "+91-9450011223",
    phcCenter: "PHC Sitapur Block-A",
    villageCluster: "Sitapur Rural Cluster (14 Villages)",
    preferredLang: "hi",
    passwordHash: hashPassword("Asha@123"),
    pinHash: hashPin("9012"),
    createdAt: new Date().toISOString(),
  };
  users.set(ashaUser.id, ashaUser);

  const adminUser = {
    id: "ADMIN-MEDICAP-01",
    role: "ADMIN",
    name: "Medicap Central Admin",
    email: "admin@medicap.in",
    phone: "+91-9900011223",
    preferredLang: "en",
    passwordHash: hashPassword("Admin@123"),
    pinHash: hashPin("0000"),
    createdAt: new Date().toISOString(),
  };
  users.set(adminUser.id, adminUser);

  broadcasts.push({
    id: "BC-INIT-01",
    title: "Jan Aushadhi Price Update",
    message: "257,153+ medicines & 3,152 Jan Aushadhi generics synced. Upload any pharmacy bill to check overcharges!",
    target: "ALL",
    severity: "INFO",
    createdBy: adminUser.name,
    createdAt: new Date().toISOString(),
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

  villagePatients.push({
    id: "VP-101",
    name: "Suresh Yadav",
    age: 62,
    village: "Rampur Kalan",
    bp: "152/94",
    rbs: 188,
    triage: "YELLOW",
    registeredBy: ashaUser.id,
    synced: true,
    createdAt: new Date().toISOString(),
  });

  saveStore();
}
loadOrSeedStore();

function findUserByIdentifier(identifier) {
  const norm = String(identifier || "").trim().toLowerCase();
  for (const u of users.values()) {
    if (u.email?.toLowerCase() === norm || u.phone?.toLowerCase() === norm || u.id.toLowerCase() === norm) {
      return u;
    }
  }
  return null;
}

app.get("/health", (_req, res) => {
  res.json({
    status: "ok",
    service: "api-gateway",
    usersCount: users.size,
    vaultCount: vaults.size,
    crdtRecordsCount: crdtRecords.size,
    auditLedgerLength: auditLedger.length,
  });
});

// ==================== AUTH & ONBOARDING ====================

app.post("/api/v1/auth/register", (req, res) => {
  const {
    role = "PATIENT",
    name,
    email,
    phone,
    password,
    pin = "0000",
    age,
    bloodGroup = "O+",
    allergies = [],
    emergencyContacts = [],
    preferredLang = "en",
    nmcRegId,
    hospital,
    phcCenter,
    villageCluster,
  } = req.body || {};

  if (!name || !email || !password) {
    return res.status(400).json({ error: "name, email, and password are required." });
  }
  if (!["PATIENT", "DOCTOR", "ASHA", "ADMIN"].includes(role)) {
    return res.status(400).json({ error: "Invalid role. Must be PATIENT, DOCTOR, ASHA, or ADMIN." });
  }
  if (findUserByIdentifier(email)) {
    return res.status(409).json({ error: "An account with this email already exists." });
  }
  if (role === "DOCTOR" && !nmcRegId) {
    return res.status(400).json({ error: "NMC / Medical Council Registration ID is required for Doctors." });
  }

  const prefix = role === "PATIENT" ? "PAT" : role === "DOCTOR" ? "DOC" : "ASHA";
  const id = `${prefix}-${uuidv4().slice(0, 8).toUpperCase()}`;
  const baseUser = {
    id,
    role,
    name,
    email: email.toLowerCase(),
    phone: phone || "",
    preferredLang,
    passwordHash: hashPassword(password),
    pinHash: hashPin(pin),
    createdAt: new Date().toISOString(),
  };

  if (role === "PATIENT") {
    const qrToken = `BG-QR-${id}`;
    const keyHex = crypto.randomBytes(32).toString("hex");
    Object.assign(baseUser, {
      age: Number(age) || 30,
      bloodGroup,
      allergies: Array.isArray(allergies) ? allergies : String(allergies).split(",").map((s) => s.trim()).filter(Boolean),
      emergencyContacts: Array.isArray(emergencyContacts) ? emergencyContacts : [String(emergencyContacts)].filter(Boolean),
      qrToken,
      familyProfiles: [{ id: "fam-self", relation: "Self", name, age: Number(age) || 30, bloodGroup }],
      medicalRecords: [],
      cabinet: [],
      savingsHistory: [{ month: "Nov", savedInr: 0 }],
    });
    vaults.set(id, {
      patientId: id,
      qrToken,
      emergencyCiphertext: encryptAesGcm(
        {
          patientName: name,
          age: baseUser.age,
          bloodGroup,
          criticalAllergies: baseUser.allergies,
          chronicConditions: [],
          activeDdiMeds: [],
          emergencyContact: baseUser.emergencyContacts[0] || "Not specified",
        },
        keyHex
      ),
      fullHistoryCiphertext: encryptAesGcm({ notes: "AES-256-GCM Sealed Patient Vault" }, keyHex),
      demoEphemeralKeyHex: keyHex,
      updatedAt: new Date().toISOString(),
    });
  } else if (role === "DOCTOR") {
    const kp = generateDoctorSigningKeypair();
    Object.assign(baseUser, {
      nmcRegId,
      hospital: hospital || "District General Hospital",
      signingPublicKey: kp.publicKey,
      signingPrivateKey: kp.privateKey,
    });
  } else if (role === "ASHA") {
    Object.assign(baseUser, {
      phcCenter: phcCenter || "Rural PHC Node",
      villageCluster: villageCluster || "Block-A Cluster",
    });
  }

  users.set(id, baseUser);
  saveStore();
  UserModel.updateOne({ id: baseUser.id }, { $set: baseUser }, { upsert: true }).catch(() => {});
  const tokens = issueTokens(baseUser);
  res.status(201).json({ user: sanitizeUser(baseUser), ...tokens });
});

app.post("/api/v1/auth/login", (req, res) => {
  const { identifier, email, password, pin } = req.body || {};
  const user = findUserByIdentifier(identifier || email);
  if (!user) {
    return res.status(401).json({ error: "Account not found." });
  }
  const ok = pin ? verifyPin(pin, user.pinHash) : verifyPassword(password || "", user.passwordHash);
  if (!ok) {
    return res.status(401).json({ error: "Invalid credentials or PIN." });
  }
  const tokens = issueTokens(user);
  res.json({ user: sanitizeUser(user), ...tokens });
});

// Zomato-style Selfie Face Enrollment & Passwordless Face Login
app.post("/api/v1/auth/face-enroll", requireAuth, async (req, res) => {
  const user = users.get(req.user.sub);
  if (!user) return res.status(404).json({ error: "User not found" });
  const { embedding, imageBase64 } = req.body || {};
  let finalEmbedding = Array.isArray(embedding) ? embedding : null;

  if (!finalEmbedding && imageBase64) {
    try {
      const mlRes = await fetch(mlUrl("/api/v1/face/extract"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image_base64: imageBase64 }),
      });
      const mlData = await mlRes.json();
      if (!mlRes.ok || !mlData.face_detected) {
        return res.status(400).json({ error: mlData.detail || "No clear single face detected in selfie." });
      }
      finalEmbedding = mlData.embedding;
    } catch (e) {
      return res.status(502).json({ error: "Face extraction service unreachable." });
    }
  }

  if (!finalEmbedding || finalEmbedding.length < 16) {
    return res.status(400).json({ error: "Valid selfie image or face embedding required." });
  }

  user.faceEmbedding = finalEmbedding;
  user.faceEnrolled = true;
  saveStore();
  UserModel.updateOne({ id: user.id }, { $set: { faceEmbedding: finalEmbedding, faceEnrolled: true } }).catch(() => {});
  res.json({ status: "face_enrolled", user: sanitizeUser(user) });
});

app.post("/api/v1/auth/face-login", async (req, res) => {
  const { identifier, email, imageBase64, embedding } = req.body || {};
  const user = findUserByIdentifier(identifier || email);
  if (!user) return res.status(404).json({ error: "Account not found." });
  if (!user.faceEnrolled || !user.faceEmbedding) {
    return res.status(400).json({ error: "Face verification not set up for this account yet. Sign in with password and enroll your selfie first." });
  }

  try {
    const mlRes = await fetch(mlUrl("/api/v1/face/verify"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        stored_embedding: user.faceEmbedding,
        live_image_base64: imageBase64 || null,
        live_embedding: Array.isArray(embedding) ? embedding : null,
      }),
    });
    const mlData = await mlRes.json();
    if (!mlRes.ok || !mlData.verified) {
      return res.status(401).json({
        error: mlData.detail || `Face verification failed (similarity: ${mlData.similarity ?? 0}). Please try again in good lighting.`,
      });
    }
    const tokens = issueTokens(user);
    res.json({ user: sanitizeUser(user), similarity: mlData.similarity, ...tokens });
  } catch (e) {
    return res.status(502).json({ error: "Face verification service unreachable." });
  }
});

app.post("/api/v1/auth/demo-switch", (req, res) => {
  const { role = "PATIENT" } = req.body || {};
  const emailMap = {
    PATIENT: "patient@arogyamesh.in",
    DOCTOR: "doctor@arogyamesh.in",
    ASHA: "asha@arogyamesh.in",
    ADMIN: "admin@medicap.in",
  };
  const user = findUserByIdentifier(emailMap[role]);
  if (!user) return res.status(404).json({ error: "Demo user not found" });
  const tokens = issueTokens(user);
  res.json({ user: sanitizeUser(user), ...tokens });
});

app.post("/api/v1/auth/refresh", (req, res) => {
  const { refreshToken } = req.body || {};
  try {
    const decoded = verifyRefreshToken(refreshToken);
    const user = users.get(decoded.sub);
    if (!user) return res.status(401).json({ error: "User not found" });
    return res.json(issueTokens(user));
  } catch {
    return res.status(401).json({ error: "Invalid refresh token" });
  }
});

app.get("/api/v1/auth/me", requireAuth, (req, res) => {
  const user = users.get(req.user.sub);
  if (!user) return res.status(404).json({ error: "User not found" });
  res.json({ user: sanitizeUser(user) });
});

// ==================== PATIENT PROFILE, CABINET & VAULT ====================

app.put("/api/v1/patient/vault", requireAuth, requireRole("PATIENT"), (req, res) => {
  const user = users.get(req.user.sub);
  if (!user) return res.status(404).json({ error: "Patient not found" });

  const { bloodGroup, allergies, emergencyContacts, age } = req.body || {};
  if (bloodGroup) user.bloodGroup = bloodGroup;
  if (age) user.age = Number(age);
  if (allergies) user.allergies = Array.isArray(allergies) ? allergies : String(allergies).split(",").map((s) => s.trim()).filter(Boolean);
  if (emergencyContacts) user.emergencyContacts = Array.isArray(emergencyContacts) ? emergencyContacts : [String(emergencyContacts)];

  const vault = vaults.get(user.id);
  if (vault && vault.demoEphemeralKeyHex) {
    vault.emergencyCiphertext = encryptAesGcm(
      {
        patientName: user.name,
        age: user.age,
        bloodGroup: user.bloodGroup,
        criticalAllergies: user.allergies,
        chronicConditions: ["Tracked in ArogyaMesh"],
        activeDdiMeds: (user.cabinet || []).map((c) => c.salt),
        emergencyContact: user.emergencyContacts?.[0] || "Not set",
      },
      vault.demoEphemeralKeyHex
    );
    vault.updatedAt = new Date().toISOString();
  }
  saveStore();
  res.json({ status: "vault_reencrypted_aes256_gcm", user: sanitizeUser(user) });
});

app.post("/api/v1/patient/family", requireAuth, requireRole("PATIENT"), (req, res) => {
  const user = users.get(req.user.sub);
  const { relation, name, age, bloodGroup = "O+" } = req.body || {};
  if (!name || !relation) return res.status(400).json({ error: "name and relation required" });
  const profile = { id: `fam-${Date.now()}`, relation, name, age: Number(age) || 30, bloodGroup };
  user.familyProfiles = [...(user.familyProfiles || []), profile];
  saveStore();
  res.status(201).json({ familyProfiles: user.familyProfiles });
});

app.post("/api/v1/patient/cabinet", requireAuth, requireRole("PATIENT"), (req, res) => {
  const user = users.get(req.user.sub);
  const { profileId = "fam-self", name, salt, release = "IR", monthlySpendBrand = 150, monthlySpendGeneric = 25 } = req.body || {};
  if (!name || !salt) return res.status(400).json({ error: "name and salt required" });
  const item = { id: `cab-${Date.now()}`, profileId, name, salt, release, monthlySpendBrand, monthlySpendGeneric };
  user.cabinet = [...(user.cabinet || []), item];
  saveStore();
  res.status(201).json({ cabinet: user.cabinet });
});

app.delete("/api/v1/patient/cabinet/:itemId", requireAuth, requireRole("PATIENT"), (req, res) => {
  const user = users.get(req.user.sub);
  user.cabinet = (user.cabinet || []).filter((c) => c.id !== req.params.itemId);
  saveStore();
  res.json({ cabinet: user.cabinet });
});

// Save uploaded Prescription / Lab Report to Patient's longitudinal record
app.post("/api/v1/patient/records", requireAuth, requireRole("PATIENT"), (req, res) => {
  const user = users.get(req.user.sub);
  const { title = "Prescription / Lab Upload", type = "PRESCRIPTION_LAB", rawText = "", detectedSalts = [], labFindings = [], doctorSummary = "" } = req.body || {};
  const record = {
    id: `REC-${uuidv4().slice(0, 8).toUpperCase()}`,
    type,
    title,
    rawText,
    detectedSalts,
    labFindings,
    doctorSummary,
    createdAt: new Date().toISOString(),
  };
  user.medicalRecords = [record, ...(user.medicalRecords || [])];
  saveStore();
  res.status(201).json({ record, medicalRecords: user.medicalRecords });
});

app.get("/api/v1/patient/records", requireAuth, requireRole("PATIENT"), (req, res) => {
  const user = users.get(req.user.sub);
  res.json({ medicalRecords: user?.medicalRecords || [] });
});

// Doctor Lookup of Patient Past Treatment & Health Issues via Shared UID or QR Token (across any doctor/hospital/ASHA)
app.get("/api/v1/doctor/patient-history/:uidOrQr", requireAuth, requireRole("DOCTOR"), (req, res) => {
  const key = decodeURIComponent(req.params.uidOrQr || "").trim();
  let patient = users.get(key);
  if (!patient) {
    for (const u of users.values()) {
      if (u.role === "PATIENT" && (u.qrToken === key || u.id.toLowerCase() === key.toLowerCase())) {
        patient = u;
        break;
      }
    }
  }
  if (!patient || patient.role !== "PATIENT") {
    return res.status(404).json({ error: "Patient UID / QR not found." });
  }
  const patientRx = prescriptions.filter((p) => p.patientId === patient.id);
  const ashaRecords = villagePatients.filter((vp) => vp.patientId === patient.id);
  res.json({
    patient: {
      id: patient.id,
      name: patient.name,
      age: patient.age,
      bloodGroup: patient.bloodGroup,
      qrToken: patient.qrToken,
      faceEnrolled: Boolean(patient.faceEnrolled),
      allergies: patient.allergies || [],
      emergencyContacts: patient.emergencyContacts || [],
      cabinet: patient.cabinet || [],
      medicalRecords: patient.medicalRecords || [],
      doctorPrescriptions: patientRx,
      ashaTriageRecords: ashaRecords,
    },
  });
});

// Government Health Schemes & Facilities
app.get("/api/v1/schemes", (_req, res) => {
  res.json({
    schemes: [
      {
        id: "pmjay",
        name: "Ayushman Bharat PM-JAY",
        benefit: "₹5,00,000 / family / year cashless hospitalization",
        eligibility: "SECC-listed & eligible low-income families across empanelled govt/private hospitals",
        facilities: "Surgery, ICU, Oncology, Cardiology, Nephrology & 1,949+ procedures",
        url: "https://pmjay.gov.in/",
      },
      {
        id: "pmbjp",
        name: "PMBJP Jan Aushadhi Kendras",
        benefit: "50%–85% cheaper quality generic medicines",
        eligibility: "All Indian citizens (no income limit)",
        facilities: "2,400+ generic drugs & 300+ surgical items at govt-regulated prices",
        url: "https://janaushadhi.gov.in/",
      },
      {
        id: "npcdcs",
        name: "NPCDCS Free Diabetes, BP & Cancer Care",
        benefit: "Free NCD screening, glucometer strips & free chronic medicines",
        eligibility: "All citizens aged 30+ at Govt PHCs, CHCs & District Hospitals",
        facilities: "Free Metformin, Amlodipine, Telmisartan, Insulin & HbA1c/BP checkups",
        url: "https://mohfw.gov.in/",
      },
      {
        id: "abha",
        name: "ABHA Digital Health ID",
        benefit: "Unified longitudinal health records & QR sharing across hospitals",
        eligibility: "All Indian citizens",
        facilities: "Paperless OPD registration, lab & prescription portability",
        url: "https://abha.abdm.gov.in/",
      },
      {
        id: "amb",
        name: "Anaemia Mukt Bharat & Free Diagnostics",
        benefit: "Free Hemoglobin testing, Iron-Folic Acid & B12 supplementation",
        eligibility: "Women, children, adolescents & anemic patients at Govt clinics",
        facilities: "Free CBC, HbA1c, Thyroid & Lipid tests under Free Diagnostics Initiative",
        url: "https://anemiamuktbharat.info/",
      },
    ],
  });
});

// ==================== DOCTOR PRESCRIPTION & BREAK-GLASS ====================

app.post("/api/v1/doctor/prescriptions", requireAuth, requireRole("DOCTOR"), (req, res) => {
  const doc = users.get(req.user.sub);
  const { patientId = "PAT-ABHA-1001", patientName = "Ramesh Kumar Sharma", items = [], notes = "" } = req.body || {};
  const payload = {
    id: `RX-${uuidv4().slice(0, 8).toUpperCase()}`,
    patientId,
    patientName,
    doctorId: doc.id,
    doctorName: doc.name,
    nmcRegId: doc.nmcRegId,
    hospital: doc.hospital,
    items,
    notes,
    issuedAt: new Date().toISOString(),
  };
  const signature = signClinicalPayload(payload, doc.signingPrivateKey);
  const record = { ...payload, ed25519Signature: signature };
  prescriptions.unshift(record);
  saveStore();
  res.status(201).json({ prescription: record });
});

app.get("/api/v1/doctor/prescriptions", requireAuth, requireRole("DOCTOR", "PATIENT"), (_req, res) => {
  res.json({ prescriptions });
});

app.post("/api/v1/emergency/break-glass", requireAuth, requireRole("DOCTOR"), (req, res) => {
  const doc = users.get(req.user.sub);
  const { patientId = "PAT-ABHA-1001", qrToken, gps } = req.body || {};

  let vault = vaults.get(patientId);
  if (!vault && qrToken) {
    for (const v of vaults.values()) {
      if (v.qrToken === qrToken) {
        vault = v;
        break;
      }
    }
  }
  if (!vault) return res.status(404).json({ error: "Patient emergency vault not found." });
  if (qrToken && vault.qrToken !== qrToken) {
    return res.status(403).json({ error: "Invalid emergency QR/NFC token." });
  }

  const tokenBundle = issueBreakGlassToken({ patientId: vault.patientId, doctorId: doc.id });
  const auditEntry = createAuditEntry(auditLedger, {
    patientId: vault.patientId,
    doctorId: doc.id,
    doctorName: `${doc.name} (${doc.nmcRegId})`,
    gps,
    action: "BREAK_GLASS_30M_UNLOCK",
    alertDispatched: true,
  });

  let unlockedEmergencyVitals = null;
  if (vault.demoEphemeralKeyHex) {
    unlockedEmergencyVitals = decryptAesGcm(vault.emergencyCiphertext, vault.demoEphemeralKeyHex);
  }
  saveStore();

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
  res.json(verifyBreakGlassToken(req.body?.token));
});

app.get("/api/v1/emergency/audit-logs", requireAuth, requireRole("DOCTOR"), (_req, res) => {
  res.json({
    chainVerification: verifyAuditChain(auditLedger),
    entries: auditLedger,
  });
});

// ==================== ASHA VILLAGE QUEUE & CRDT MESH ====================

app.get("/api/v1/asha/village-patients", requireAuth, requireRole("ASHA", "DOCTOR"), (_req, res) => {
  res.json({ villagePatients });
});

app.post("/api/v1/asha/village-patients", requireAuth, requireRole("ASHA"), (req, res) => {
  const { name, age, village, bp, rbs, triage = "GREEN" } = req.body || {};
  if (!name || !village) return res.status(400).json({ error: "name and village required" });
  const rec = {
    id: `VP-${Math.floor(100 + Math.random() * 900)}`,
    name,
    age: Number(age) || 40,
    village,
    bp: bp || "120/80",
    rbs: Number(rbs) || 105,
    triage,
    registeredBy: req.user.sub,
    synced: true,
    createdAt: new Date().toISOString(),
  };
  villagePatients.unshift(rec);
  saveStore();
  res.status(201).json({ patient: rec, villagePatients });
});

// ASHA Worker: Create full Patient Account + Past Treatment/Meds + Selfie Face Enrollment (for passwordless selfie login)
app.post("/api/v1/asha/register-patient", requireAuth, requireRole("ASHA"), async (req, res) => {
  const {
    name,
    email,
    phone = "",
    password = "Patient@123",
    pin = "1234",
    age = 35,
    bloodGroup = "O+",
    allergies = [],
    village = "Rampur Kalan",
    pastTreatment = "",
    pastMedicines = "",
    hospitalOrDoctor = "PHC / Community Clinic",
    imageBase64 = "",
  } = req.body || {};

  if (!name || !email) {
    return res.status(400).json({ error: "Patient name and email/phone identifier are required." });
  }
  if (findUserByIdentifier(email)) {
    return res.status(409).json({ error: "A patient account with this email already exists." });
  }

  let faceEmbedding = null;
  let faceEnrolled = false;
  if (imageBase64) {
    try {
      const mlRes = await fetch(mlUrl("/api/v1/face/extract"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image_base64: imageBase64 }),
      });
      const mlData = await mlRes.json();
      if (mlRes.ok && mlData.face_detected) {
        faceEmbedding = mlData.embedding;
        faceEnrolled = true;
      }
    } catch {}
  }

  const id = `PAT-${uuidv4().slice(0, 8).toUpperCase()}`;
  const qrToken = `BG-QR-${id}`;
  const keyHex = crypto.randomBytes(32).toString("hex");
  const medList = String(pastMedicines || "").split(",").map((s) => s.trim()).filter(Boolean);

  const patientUser = {
    id,
    role: "PATIENT",
    name,
    email: email.toLowerCase(),
    phone,
    age: Number(age) || 35,
    bloodGroup,
    allergies: Array.isArray(allergies) ? allergies : String(allergies).split(",").map((s) => s.trim()).filter(Boolean),
    emergencyContacts: [phone || "ASHA PHC Contact"],
    preferredLang: "hi",
    passwordHash: hashPassword(password),
    pinHash: hashPin(pin),
    qrToken,
    faceEmbedding,
    faceEnrolled,
    registeredByAsha: req.user.sub,
    village,
    familyProfiles: [{ id: "fam-self", relation: "Self", name, age: Number(age) || 35, bloodGroup }],
    medicalRecords: pastTreatment || medList.length
      ? [{
          id: `REC-${uuidv4().slice(0, 8).toUpperCase()}`,
          type: "PAST_TREATMENT",
          title: `Past Treatment (${hospitalOrDoctor})`,
          rawText: `Treatment: ${pastTreatment}\nMedicines: ${pastMedicines}`,
          detectedSalts: medList,
          labFindings: [],
          doctorSummary: `${pastTreatment} — Recorded by ASHA Worker (${req.user.name})`,
          hospital: hospitalOrDoctor,
          createdAt: new Date().toISOString(),
        }]
      : [],
    cabinet: medList.map((m, idx) => ({ id: `cab-${idx}-${Date.now()}`, profileId: "fam-self", name: m, salt: m, release: "IR" })),
    savingsHistory: [{ month: "Nov", savedInr: 0 }],
    createdAt: new Date().toISOString(),
  };

  users.set(id, patientUser);
  vaults.set(id, {
    patientId: id,
    qrToken,
    emergencyCiphertext: encryptAesGcm(
      {
        patientName: name,
        age: patientUser.age,
        bloodGroup,
        criticalAllergies: patientUser.allergies,
        chronicConditions: [pastTreatment || "General"],
        activeDdiMeds: medList,
        emergencyContact: phone || "PHC",
      },
      keyHex
    ),
    fullHistoryCiphertext: encryptAesGcm({ notes: "AES-256-GCM Sealed Patient Vault" }, keyHex),
    demoEphemeralKeyHex: keyHex,
    updatedAt: new Date().toISOString(),
  });

  villagePatients.unshift({
    id: `VP-${Math.floor(100 + Math.random() * 900)}`,
    patientId: id,
    name,
    age: patientUser.age,
    village,
    bp: "120/80",
    rbs: 110,
    triage: "GREEN",
    faceEnrolled,
    qrToken,
    registeredBy: req.user.sub,
    synced: true,
    createdAt: new Date().toISOString(),
  });

  saveStore();
  UserModel.updateOne({ id: patientUser.id }, { $set: patientUser }, { upsert: true }).catch(() => {});
  res.status(201).json({ patient: sanitizeUser(patientUser), villagePatients });
});

app.post("/api/v1/sync/deltas", requireAuth, requireRole("ASHA", "DOCTOR", "PATIENT"), (req, res) => {
  const { deviceId = "unknown-node", deltas = [], clientVectorClock = {} } = req.body || {};
  if (!Array.isArray(deltas)) {
    return res.status(400).json({ error: "deltas must be an array" });
  }
  const { results, conflictsResolved } = applyCrdtDeltas(crdtRecords, deltas);
  globalVectorClock = mergeVectorClocks(globalVectorClock, clientVectorClock);
  globalVectorClock.server = (globalVectorClock.server || 0) + 1;
  saveStore();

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

app.get("/api/v1/sync/state", requireAuth, (_req, res) => {
  res.json({
    serverVectorClock: globalVectorClock,
    totalRecords: crdtRecords.size,
    records: Array.from(crdtRecords.values()),
  });
});

// ==================== ADMIN BROADCAST & PUSH NOTIFICATIONS ====================

app.post("/api/v1/admin/broadcast", requireAuth, requireRole("ADMIN"), (req, res) => {
  const { title, message, target = "ALL", severity = "INFO" } = req.body || {};
  if (!title || !message) {
    return res.status(400).json({ error: "title and message are required." });
  }
  const item = {
    id: `BC-${uuidv4().slice(0, 8).toUpperCase()}`,
    title,
    message,
    target,
    severity,
    createdBy: req.user.name,
    createdAt: new Date().toISOString(),
  };
  broadcasts.unshift(item);
  saveStore();
  BroadcastModel.create(item).catch(() => {});

  // Push immediately to all connected SSE clients (Web & Android)
  const payload = `data: ${JSON.stringify(item)}\n\n`;
  for (const clientRes of sseClients) {
    try {
      clientRes.write(payload);
    } catch {}
  }

  res.status(201).json({ status: "broadcast_pushed", broadcast: item });
});

app.get("/api/v1/admin/overview", requireAuth, requireRole("ADMIN"), (_req, res) => {
  res.json({
    mongo: getMongoStatus(),
    totalUsers: users.size,
    totalVaults: vaults.size,
    totalBroadcasts: broadcasts.length,
    totalAuditLogs: auditLedger.length,
    totalCrdtRecords: crdtRecords.size,
    usersList: Array.from(users.values()).map((u) => ({
      id: u.id,
      name: u.name,
      role: u.role,
      email: u.email,
      faceEnrolled: Boolean(u.faceEnrolled),
    })),
    broadcasts,
  });
});

app.get("/api/v1/notifications", (req, res) => {
  const target = String(req.query.target || "ALL").toUpperCase();
  const filtered = broadcasts.filter((b) => b.target === "ALL" || b.target === target);
  res.json({ notifications: filtered });
});

app.get("/api/v1/notifications/stream", (req, res) => {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();
  sseClients.add(res);
  req.on("close", () => sseClients.delete(res));
});

const PORT = process.env.PORT || 4000;
connectMongo().then(async (connected) => {
  if (connected) {
    // Sync seeded users & broadcasts to MongoDB Atlas on boot
    for (const u of users.values()) {
      await UserModel.updateOne({ id: u.id }, { $set: u }, { upsert: true }).catch(() => {});
    }
    for (const b of broadcasts) {
      await BroadcastModel.updateOne({ id: b.id }, { $set: b }, { upsert: true }).catch(() => {});
    }
  }
});
if (!process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`[Medicap API Gateway] RBAC + Atlas + FaceAuth + Broadcasts listening on http://localhost:${PORT}`);
  });
}

export default app;
