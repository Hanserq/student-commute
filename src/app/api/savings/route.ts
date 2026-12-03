import { NextResponse } from "next/server";
import { commuteService } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  const snapshot = await commuteService.getSnapshot();
  return NextResponse.json(snapshot.savings);
}
