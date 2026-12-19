"use server";

import { cookies, headers } from "next/headers";
import { rateLimit } from "@/lib/rateLimit";
import { buildMetaLeadEvent, metaCapiConfig, sendMetaEvent } from "@/lib/meta-capi";

function clientIpFromHeaders(headerStore) {
  const xff = headerStore.get("x-forwarded-for");
  if (xff) return xff.split(",")[0].trim();
  return headerStore.get("x-real-ip") || "unknown";
}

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
  const ip = clientIpFromHeaders(headerStore);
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
