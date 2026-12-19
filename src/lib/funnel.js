/**
 * Anonymous ad funnel (approved by the owner, 19 Dec 2026, option B1).
 *
 * Counts four steps of an ad visit for EVERY visitor, whatever their tracking answer:
 * landed → form viewed → request submitted → WhatsApp opened. Each count carries only the
 * step and the ad's own labels (utm_source / utm_campaign / utm_content). No cookie, no
 * id, no IP, no page address, nothing written to the device: our server adds one to a
 * daily total and that is all it keeps. Only visits that came from a tagged ad link count.
 *
 * Shared by the browser (src/lib/analytics.js) and the server (/api/funnel).
 */

export const FUNNEL_STEPS = Object.freeze(["landed", "form_viewed", "submitted", "whatsapp"]);

/** GA event name → funnel step. Every other event is not part of the funnel. */
export const FUNNEL_STEP_FOR_EVENT = Object.freeze({
  buy_request_form_viewed: "form_viewed",
  buy_request_opened: "form_viewed",
  buy_request_submitted: "submitted",
  whatsapp_click: "whatsapp",
});

const LABEL = /^[A-Za-z0-9_.:-]{1,100}$/;
const NONE = "(none)";
const OTHER = "(other)";

/** An ad label as counted: safe characters only, else "(other)"; missing → "(none)". */
export function funnelLabel(value) {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) return NONE;
  return LABEL.test(text) ? text : OTHER;
}

/**
 * A visit's attribution + step → the one count to send, or null when this is not an ad
 * visit (no utm_campaign) or the step is unknown.
 */
export function funnelHit(step, attribution = {}) {
  if (!FUNNEL_STEPS.includes(step)) return null;
  const campaign = funnelLabel(attribution?.utm_campaign);
  if (campaign === NONE) return null;
  return {
    step,
    source: funnelLabel(attribution?.utm_source),
    campaign,
    content: funnelLabel(attribution?.utm_content),
  };
}

/** Server side: a request body → a clean hit, or null. Never trusts the browser. */
export function parseFunnelHit(body) {
  if (!body || typeof body !== "object") return null;
  return funnelHit(body.step, {
    utm_source: body.source,
    utm_campaign: body.campaign,
    utm_content: body.content,
  });
}

/** The day a hit is counted on, in Cairo time (the owner's day). */
export function funnelDay(now = Date.now()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format(new Date(now));
}

export const funnelKey = (hit) => [hit.step, hit.source, hit.campaign, hit.content].join("|");
