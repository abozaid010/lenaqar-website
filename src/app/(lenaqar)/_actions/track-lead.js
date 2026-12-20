"use server";

import { cookies, headers } from "next/headers";
import { rateLimit } from "@/lib/rateLimit";
import { buildMetaLeadEvent, metaCapiConfig, sendMetaEvent } from "@/lib/meta-capi";
import { clientIp } from "@/lib/egypt-ip";

/**
 * Server copy of the browser pixel's buyer Lead (Meta Conversions API).
 * The browser calls this only from inside the consent gate, so only for visitors who
 * accepted tracking or who are in Egypt (src/lib/analytics.js `trackBuyRequestSubmitted`).
 * Best effort: returns { ok } and never throws; the buyer never waits on it.
 */
export async function sendBuyRequestLead({ eventId, pageUrl } = {}) {
  const config = metaCapiConfig();
  if (!config.enabled) return { ok: false };

  const headerStore = await headers();
  // nginx's address (x-real-ip / last XFF entry): earlier XFF entries are client-written
  const ip = clientIp(headerStore) || "unknown";
  // A buyer sends one request; a few edits or repeats at most.
  const { allowed } = rateLimit(`lenaqar-capi-lead:${ip}`, 5, 60 * 60 * 1000);
  if (!allowed) return { ok: false };

  const cookieStore = await cookies();
  const event = buildMetaLeadEvent({
    eventId,
    pageUrl,
    ip,
    userAgent: headerStore.get("user-agent") || "",
    fbp: cookieStore.get("_fbp")?.value || "",
    fbc: cookieStore.get("_fbc")?.value || "",
  });
  return { ok: await sendMetaEvent(event, config) };
}
