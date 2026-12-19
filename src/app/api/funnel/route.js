import { parseFunnelHit } from "@/lib/funnel";
import { funnelStore } from "@/lib/funnel-store.server";
import { rateLimit } from "@/lib/rateLimit";

export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 1024;

function clientIp(headers) {
  const xff = headers.get("x-forwarded-for");
  if (xff) return xff.split(",")[0].trim();
  return headers.get("x-real-ip") || "unknown";
}

const done = () => new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });

/**
 * Anonymous ad funnel (src/lib/funnel.js): adds one to a daily total. The address is used
 * only in memory, to slow down abuse, and is never written anywhere. Always answers 204,
 * so the browser never retries and learns nothing.
 */
export async function POST(request) {
  const { allowed } = rateLimit(`lenaqar-funnel:${clientIp(request.headers)}`, 60, 60 * 60 * 1000);
  if (!allowed) return done();
  // Refuse a big body before reading it.
  if (Number(request.headers.get("content-length")) > MAX_BODY_BYTES) return done();
  try {
    const text = await request.text();
    if (text.length > MAX_BODY_BYTES) return done();
    const hit = parseFunnelHit(JSON.parse(text));
    if (hit) await funnelStore().add(hit);
  } catch {
    // bad body: nothing counted
  }
  return done();
}
