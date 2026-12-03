import { NextRequest, NextResponse } from "next/server";
import { commuteService } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const url = new URL(req.url);
  const autoMatch = url.searchParams.get("auto_match") !== "false";
  const seedParam = Number(url.searchParams.get("seed") ?? 42);
  const seed = Number.isFinite(seedParam) ? seedParam : 42;
  const snapshot = await commuteService.seedDemo(autoMatch, seed);
  return NextResponse.json(snapshot);
}
