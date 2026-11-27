import crypto from "crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";

const JWT_SECRET = process.env.AROGYA_JWT_SECRET || "arogyamesh-jwt-access-secret-2026";
const REFRESH_SECRET = process.env.AROGYA_REFRESH_SECRET || "arogyamesh-jwt-refresh-secret-2026";

export function hashPassword(password) {
  return bcrypt.hashSync(password, 10);
}

export function verifyPassword(password, hash) {
  return bcrypt.compareSync(password, hash);
}

export function hashPin(pin) {
  return bcrypt.hashSync(String(pin), 8);
}

export function verifyPin(pin, hash) {
  if (!hash) return false;
  return bcrypt.compareSync(String(pin), hash);
}

export function generateDoctorSigningKeypair() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519", {
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
  });
  return { publicKey, privateKey };
}

export function signClinicalPayload(payloadObj, privateKeyPem) {
  const sign = crypto.sign(
    null,
    Buffer.from(JSON.stringify(payloadObj)),
    privateKeyPem
  );
  return sign.toString("base64");
}

export function issueTokens(user) {
  const claims = {
    sub: user.id,
    role: user.role,
    name: user.name,
    email: user.email,
  };
  const accessToken = jwt.sign(claims, JWT_SECRET, { expiresIn: "2h" });
  const refreshToken = jwt.sign({ sub: user.id, type: "refresh" }, REFRESH_SECRET, {
    expiresIn: "7d",
  });
  return { accessToken, refreshToken };
}

export function verifyAccessToken(token) {
  return jwt.verify(token, JWT_SECRET);
}

export function verifyRefreshToken(token) {
  return jwt.verify(token, REFRESH_SECRET);
}

export function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : null;
  if (!token) {
    return res.status(401).json({ error: "Authentication required (Bearer JWT missing)." });
  }
  try {
    req.user = verifyAccessToken(token);
    next();
  } catch (err) {
    return res.status(401).json({ error: "Invalid or expired JWT token." });
  }
}

export function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        error: `Forbidden: requires role [${allowedRoles.join(", ")}], got ${req.user?.role || "NONE"}`,
      });
    }
    next();
  };
}
