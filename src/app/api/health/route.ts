import { NextResponse } from "next/server";
import { getFirebaseAdminApp } from "@/lib/firebase-admin";

export const dynamic = "force-dynamic";

export async function GET() {
  const hasFirebase = Boolean(getFirebaseAdminApp());
  return NextResponse.json({
    status: "ok",
    storage: hasFirebase ? "firestore" : "memory",
    firebase_configured: hasFirebase,
  });
}
