import { cert, getApps, initializeApp, type App, type ServiceAccount } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import fs from "node:fs";
import path from "node:path";
import type { AuthenticatedUser } from "./types.ts";

function parseServiceAccount(): ServiceAccount | null {
  const rawJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (rawJson) {
    const parsed = JSON.parse(rawJson) as Record<string, unknown>;
    if (typeof parsed.private_key === "string") {
      parsed.private_key = parsed.private_key.replace(/\\n/g, "\n");
    }
    return parsed as unknown as ServiceAccount;
  }

  const keyPath =
    process.env.FIREBASE_SERVICE_ACCOUNT_PATH?.trim() ||
    process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim();
  if (keyPath) {
    const resolved = path.isAbsolute(keyPath) ? keyPath : path.resolve(process.cwd(), keyPath);
    if (fs.existsSync(resolved)) {
      const content = fs.readFileSync(resolved, "utf-8");
      return JSON.parse(content) as ServiceAccount;
    }
  }
  return null;
}

export function getFirebaseAdminApp(): App | null {
  const existing = getApps();
  if (existing.length > 0) {
    return existing[0];
  }
  try {
    const sa = parseServiceAccount();
    if (!sa) return null;
    return initializeApp({
      credential: cert(sa),
      projectId:
        process.env.FIREBASE_PROJECT_ID ||
        (sa as unknown as { project_id?: string }).project_id ||
        "student-commute-09",
    });
  } catch (err) {
    console.error("Failed to initialize Firebase Admin SDK:", err);
    return null;
  }
}

export function getFirestoreDb(): Firestore | null {
  const app = getFirebaseAdminApp();
  if (!app) return null;
  return getFirestore(app);
}

export async function verifyOptionalBearerToken(
  authHeader: string | null
): Promise<AuthenticatedUser | null> {
  if (!authHeader) return null;
  const [scheme, token] = authHeader.split(" ");
  if (scheme?.toLowerCase() !== "bearer" || !token?.trim()) {
    throw new Error("Authorization header must use 'Bearer <firebase_id_token>'.");
  }
  const app = getFirebaseAdminApp();
  if (!app) {
    // Allow frontend Google Sign-In to still work in demo mode if service account isn't set yet
    return null;
  }
  const decoded = await getAuth(app).verifyIdToken(token.trim());
  return {
    uid: decoded.uid,
    email: decoded.email ?? null,
    name: decoded.name ?? null,
    picture: decoded.picture ?? null,
    provider: decoded.firebase?.sign_in_provider ?? "google.com",
  };
}
