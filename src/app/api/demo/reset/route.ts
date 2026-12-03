import { NextResponse } from "next/server";
import { commuteService } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function POST() {
  const snapshot = await commuteService.reset();
  return NextResponse.json(snapshot);
}
