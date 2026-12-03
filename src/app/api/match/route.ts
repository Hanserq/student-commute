import { NextRequest, NextResponse } from "next/server";
import { commuteService } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const incremental = new URL(req.url).searchParams.get("incremental") === "true";
  const snapshot = await commuteService.runMatch(incremental);
  return NextResponse.json(snapshot);
}
