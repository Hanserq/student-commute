import { NextResponse } from "next/server";
import { CAMPUS_LOCATIONS } from "@/lib/synthetic";

export async function GET() {
  return NextResponse.json(CAMPUS_LOCATIONS);
}
