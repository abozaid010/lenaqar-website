/**
 * Meta Conversions API (server side): one `Lead` per new buyer request, sent from our
 * server next to the browser pixel's Lead. Both carry the same event_id, so Meta counts
 * one lead and keeps the server copy when an ad blocker or the WhatsApp redirect drops
 * the browser one.
 *
 * Called only from inside the consent gate (src/lib/consent.js `whenTrackingAllowed`):
 * a visitor who declined, or has not answered yet, never reaches this file.
 * No name, phone or request detail is sent: only what the browser pixel itself sends
 * (address, browser, Meta's own _fbp/_fbc cookies, the page).
 *
 * Secrets: META_CAPI_ACCESS_TOKEN lives only in the server's environment (.env on the
 * VPS), never in code or logs. Without it, nothing is sent.
 */

import { META_PIXEL } from "../constants/analytics.js";

export const DEFAULT_GRAPH_API_VERSION = "v21.0";
const SEND_TIMEOUT_MS = 4000;

const EVENT_ID = /^[A-Za-z0-9-]{8,64}$/;
const FBP = /^fb\.\d\.\d{10,13}\.\d{1,20}$/;
const FBC = /^fb\.\d\.\d{10,13}\.[A-Za-z0-9_-]{1,500}$/;
const FBCLID = /^[A-Za-z0-9_-]{1,500}$/;
const OWN_HOST = /(^|\.)lenaqar\.com$/;

/** Server env → config. `enabled` is false without a token. */
export function metaCapiConfig(env = process.env) {
  const token = String(env.META_CAPI_ACCESS_TOKEN || "").trim();
  const version = String(env.META_GRAPH_API_VERSION || "").trim();
  return {
    enabled: Boolean(token),
    token,
    pixelId: META_PIXEL.PIXEL_ID,
    testEventCode: String(env.META_CAPI_TEST_EVENT_CODE || "").trim(),
    apiVersion: /^v\d{1,3}\.\d$/.test(version) ? version : DEFAULT_GRAPH_API_VERSION,
  };
}

/** Our own page address, or "" (another site, a bad value, too long). */
export function ownPageUrl(value) {
  try {
    const url = new URL(String(value || ""));
    if (url.protocol !== "https:" || !OWN_HOST.test(url.hostname)) return "";
    url.hash = "";
    const href = url.toString();
    return href.length <= 2000 ? href : "";
  } catch {
    return "";
  }
}

/** Meta's click id from the landing address, in _fbc cookie form, or "". */
export function fbcFromUrl(pageUrl, now = Date.now()) {
  try {
    const fbclid = new URL(pageUrl).searchParams.get("fbclid") || "";
    return FBCLID.test(fbclid) ? `fb.1.${now}.${fbclid}` : "";
  } catch {
    return "";
  }
}

/** One CAPI `Lead` event, or null when the event id is missing or malformed. */
export function buildMetaLeadEvent({ eventId, pageUrl, ip, userAgent, fbp, fbc, now = Date.now() }) {
  if (!EVENT_ID.test(String(eventId || ""))) return null;
  const page = ownPageUrl(pageUrl);
  const userData = {};
  if (ip && ip !== "unknown") userData.client_ip_address = String(ip).slice(0, 64);
  if (userAgent) userData.client_user_agent = String(userAgent).slice(0, 512);
  if (FBP.test(String(fbp || ""))) userData.fbp = fbp;
  const clickId = FBC.test(String(fbc || "")) ? fbc : fbcFromUrl(page, now);
  if (clickId) userData.fbc = clickId;

  const event = {
    event_name: META_PIXEL.EVENTS.LEAD,
    event_time: Math.floor(now / 1000),
    event_id: String(eventId),
    action_source: "website",
    user_data: userData,
    // Same custom data as the browser pixel's Lead (src/lib/analytics.js).
    custom_data: { content_name: "buyer_request", content_category: "buy" },
  };
  if (page) event.event_source_url = page;
  return event;
}

/**
 * POST the event to Meta. The token goes in the body, never in the address, so it does
 * not end up in any access log. Returns true when Meta accepted it; never throws.
 */
export async function sendMetaEvent(event, config = metaCapiConfig(), fetchImpl = globalThis.fetch) {
  if (!event || !config.enabled || !config.pixelId) return false;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SEND_TIMEOUT_MS);
  try {
    const body = { data: [event], access_token: config.token };
    if (config.testEventCode) body.test_event_code = config.testEventCode;
    const response = await fetchImpl(
      `https://graph.facebook.com/${config.apiVersion}/${config.pixelId}/events`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: controller.signal,
      }
    );
    if (!response.ok) console.error("[meta-capi] lead not accepted", response.status);
    return response.ok;
  } catch (error) {
    console.error("[meta-capi] lead not sent", error?.name || "error");
    return false;
  } finally {
    clearTimeout(timer);
  }
}
