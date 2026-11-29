import mongoose from "mongoose";

let isConnected = false;

const UserSchema = new mongoose.Schema(
  {
    id: { type: String, unique: true, required: true },
    role: { type: String, required: true },
    name: String,
    email: String,
    phone: String,
    age: Number,
    bloodGroup: String,
    allergies: [String],
    emergencyContacts: [String],
    preferredLang: String,
    passwordHash: String,
    pinHash: String,
    qrToken: String,
    faceEmbedding: [Number],
    faceEnrolled: { type: Boolean, default: false },
    nmcRegId: String,
    hospital: String,
    phcCenter: String,
    villageCluster: String,
    familyProfiles: [mongoose.Schema.Types.Mixed],
    medicalRecords: [mongoose.Schema.Types.Mixed],
    cabinet: [mongoose.Schema.Types.Mixed],
    savingsHistory: [mongoose.Schema.Types.Mixed],
  },
  { timestamps: true, strict: false }
);

const BroadcastSchema = new mongoose.Schema(
  {
    id: { type: String, unique: true, required: true },
    title: { type: String, required: true },
    message: { type: String, required: true },
    target: { type: String, enum: ["ALL", "WEB", "ANDROID"], default: "ALL" },
    severity: { type: String, enum: ["INFO", "ALERT", "EMERGENCY"], default: "INFO" },
    createdBy: String,
    createdAt: { type: String, default: () => new Date().toISOString() },
  },
  { strict: false }
);

export const UserModel = mongoose.models.User || mongoose.model("User", UserSchema);
export const BroadcastModel = mongoose.models.Broadcast || mongoose.model("Broadcast", BroadcastSchema);

export async function connectMongo() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.warn("[MongoDB] MONGODB_URI not set; running in local JSON store mode.");
    return false;
  }
  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 6000 });
    isConnected = true;
    console.log("[MongoDB Atlas] Connected to medicap_db cluster!");
    return true;
  } catch (err) {
    console.warn("[MongoDB Atlas] Connection failed (using local fallback):", err.message);
    isConnected = false;
    return false;
  }
}

export function getMongoStatus() {
  return {
    connected: isConnected && mongoose.connection.readyState === 1,
    host: mongoose.connection?.host || "local-fallback",
    dbName: mongoose.connection?.name || "medicap_db",
  };
}
