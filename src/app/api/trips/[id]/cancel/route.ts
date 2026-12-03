import { NextRequest, NextResponse } from "next/server";
import { ConflictError, NotFoundError } from "@/lib/rebalancer";
import { commuteService } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const result = await commuteService.cancelTrip(id);
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof NotFoundError) {
      return NextResponse.json({ detail: err.message }, { status: 404 });
    }
    if (err instanceof ConflictError) {
      return NextResponse.json({ detail: err.message }, { status: 400 });
    }
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Failed to cancel trip" },
      { status: 500 }
    );
  }
}
