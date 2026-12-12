import { NextResponse } from "next/server";
import { clientIp, isEgyptianIp } from "@/lib/egypt-ip";

export const dynamic = "force-dynamic";

/** Is this visitor's internet address Egyptian? Read by src/lib/consent.js; nothing is stored. */
export function GET(request) {
  return NextResponse.json(
    { egypt: isEgyptianIp(clientIp(request.headers)) },
    { headers: { "Cache-Control": "private, no-store" } }
  );
}
