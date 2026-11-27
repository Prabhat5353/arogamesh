import crypto from "crypto";

const SERVER_SECRET = process.env.AROGYA_SECRET || "arogyamesh-zero-trust-dev-secret-2026";

/**
 * AES-256-GCM encryption helper (mirrors client-side WebCrypto / Android Keystore)
 */
export function encryptAesGcm(plaintextObj, keyHex) {
  const key = Buffer.from(keyHex, "hex");
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const json = JSON.stringify(plaintextObj);
  const encrypted = Buffer.concat([cipher.update(json, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return {
    iv: iv.toString("base64"),
    authTag: authTag.toString("base64"),
    ciphertext: encrypted.toString("base64"),
  };
}

export function decryptAesGcm(bundle, keyHex) {
  const key = Buffer.from(keyHex, "hex");
  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    key,
    Buffer.from(bundle.iv, "base64")
  );
  decipher.setAuthTag(Buffer.from(bundle.authTag, "base64"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(bundle.ciphertext, "base64")),
    decipher.final(),
  ]);
  return JSON.parse(decrypted.toString("utf8"));
}

/**
 * Issue a 30-minute ephemeral Break-Glass token signed with HMAC-SHA256
 */
export function issueBreakGlassToken({ patientId, doctorId, scope = "EMERGENCY_VITALS_ONLY" }) {
  const issuedAt = Date.now();
  const expiresAt = issuedAt + 30 * 60 * 1000; // 30 minutes
  const payload = {
    jti: crypto.randomUUID(),
    patientId,
    doctorId,
    scope,
    issuedAt,
    expiresAt,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = crypto.createHmac("sha256", SERVER_SECRET).update(encoded).digest("base64url");
  return {
    token: `${encoded}.${sig}`,
    issuedAt,
    expiresAt,
    ttlSeconds: 1800,
  };
}

export function verifyBreakGlassToken(token) {
  const parts = String(token || "").split(".");
  if (parts.length !== 2) return { valid: false, reason: "Malformed token" };
  const [encoded, sig] = parts;
  const expected = crypto.createHmac("sha256", SERVER_SECRET).update(encoded).digest("base64url");
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
    return { valid: false, reason: "Invalid signature" };
  }
  const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
  if (Date.now() > payload.expiresAt) {
    return { valid: false, reason: "Break-Glass 30-minute token expired" };
  }
  return { valid: true, payload };
}

/**
 * Tamper-evident SHA-256 Hash-Chained Audit Ledger
 */
export function createAuditEntry(ledger, { patientId, doctorId, doctorName, gps, action, alertDispatched }) {
  const prevHash = ledger.length > 0 ? ledger[ledger.length - 1].entryHash : "GENESIS_0000000000000000";
  const timestamp = new Date().toISOString();
  const resolvedGps = gps || { lat: 28.6139, lon: 77.209 };
  const body = JSON.stringify({ prevHash, timestamp, patientId, doctorId, gps: resolvedGps, action });
  const entryHash = crypto.createHash("sha256").update(body).digest("hex");

  const entry = {
    index: ledger.length,
    timestamp,
    patientId,
    doctorId,
    doctorName: doctorName || "ER Attending Physician",
    gps: resolvedGps,
    action,
    alertDispatched: Boolean(alertDispatched),
    prevHash,
    entryHash,
  };
  ledger.push(entry);
  return entry;
}

export function verifyAuditChain(ledger) {
  for (let i = 0; i < ledger.length; i++) {
    const e = ledger[i];
    const expectedPrev = i === 0 ? "GENESIS_0000000000000000" : ledger[i - 1].entryHash;
    if (e.prevHash !== expectedPrev) {
      return { valid: false, brokenAtIndex: i, reason: "prevHash mismatch" };
    }
    const body = JSON.stringify({
      prevHash: e.prevHash,
      timestamp: e.timestamp,
      patientId: e.patientId,
      doctorId: e.doctorId,
      gps: e.gps,
      action: e.action,
    });
    const recomputed = crypto.createHash("sha256").update(body).digest("hex");
    if (recomputed !== e.entryHash) {
      return { valid: false, brokenAtIndex: i, reason: "entryHash tampered" };
    }
  }
  return { valid: true, length: ledger.length };
}
