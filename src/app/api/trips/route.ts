import { NextRequest, NextResponse } from "next/server";
import { verifyOptionalBearerToken } from "@/lib/firebase-admin";
import { commuteService } from "@/lib/store";
import type { TripCreate, TripStatus } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const status = new URL(req.url).searchParams.get("status") as TripStatus | null;
  const trips = await commuteService.listTrips(status);
  return NextResponse.json(trips);
}

export async function POST(req: NextRequest) {
  try {
    let user = null;
    try {
      user = await verifyOptionalBearerToken(req.headers.get("authorization"));
    } catch (authErr) {
      return NextResponse.json(
        { detail: authErr instanceof Error ? authErr.message : "Invalid token" },
        { status: 401 }
      );
    }

    const url = new URL(req.url);
    const autoMatch = url.searchParams.get("auto_match") === "true";
    const body = (await req.json()) as TripCreate;
    const result = await commuteService.addTrip(body, autoMatch, user);
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Invalid trip payload" },
      { status: 422 }
    );
  }
}
