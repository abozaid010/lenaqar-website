"use client";

import { ANALYTICS, getGAConfig } from "@/constants/analytics";
import { LENAQAR_CONTACT } from "@/config/lenaqar-contact";
import {
  trackMetaCompleteRegistration,
  trackMetaContact,
  trackMetaCustom,
  trackMetaLead,
} from "@/lib/meta-pixel";
import { getPageType, sanitizeParams } from "@/lib/analytics-utils";
import { getConsentState, whenTrackingAllowed } from "@/lib/consent";
import { CONSENT_MODE_DEFAULT, consentModeFor } from "@/lib/consent-mode";
import { sendBuyRequestLead } from "@/app/(lenaqar)/_actions/track-lead";
import { FUNNEL_STEP_FOR_EVENT, funnelHit } from "@/lib/funnel";
import { parseAttribution, readAttribution } from "@/lib/lenaqar/attribution";

const digits = (value) => String(value || "").replace(/\D/g, "");

/** Digits-only numbers we own; used to tell a conversion from a share link. */
export const OWN_WHATSAPP = {
  buyer: digits(LENAQAR_CONTACT.whatsappE164),
  network: digits(LENAQAR_CONTACT.networkActivationWhatsappE164),
};

const DEBUG = process.env.NEXT_PUBLIC_ANALYTICS_DEBUG === "1";

/**
 * Define window.gtag and configure the property, once. It runs before the first event, so
 * no event can enter the queue ahead of its configuration. gtag.js itself is loaded by
 * components/analytics/GoogleAnalytics.jsx.
 */
export function initGoogleAnalytics() {
  if (typeof window.gtag === "function") return;
  window.dataLayer = window.dataLayer || [];
  // gtag.js needs the real `arguments` object, not an array.
  window.gtag = function gtag() {
    window.dataLayer.push(arguments);
  };
  // Consent Mode v2: say "denied" first, then what this visitor allowed, before config.
  window.gtag("consent", "default", CONSENT_MODE_DEFAULT);
  window.gtag("consent", "update", consentModeFor(getConsentState()));
  window.gtag("js", new Date());
  window.gtag("config", getGAConfig(), { page_location: window.location.href });
}

/** Google's own off switch, for a gtag.js that is already on the page. */
export function setGoogleAnalyticsConsent(allowed) {
  window[`ga-disable-${getGAConfig()}`] = !allowed;
  if (typeof window.gtag === "function") {
    window.gtag("consent", "update", consentModeFor(allowed ? getConsentState() : ""));
  }
}

/** One id for the browser Lead and its server copy, so Meta counts the lead once. */
function newEventId() {
  try {
    return window.crypto.randomUUID();
  } catch {
    return `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
  }
}

const sentFunnelSteps = new Set();

/**
 * Anonymous ad funnel (src/lib/funnel.js): NOT behind the consent gate, by design and with
 * the owner's approval. It sends only the step and the ad's utm labels to our own server:
 * no cookie, no id, nothing stored on the device. Once per step per page load.
 */
export function sendFunnelStep(step, attribution = readAttribution()) {
  if (typeof window === "undefined" || sentFunnelSteps.has(step)) return;
  const hit = funnelHit(step, attribution);
  if (!hit) return;
  sentFunnelSteps.add(step);
  const body = JSON.stringify(hit);
  try {
    if (navigator.sendBeacon?.("/api/funnel", new Blob([body], { type: "text/plain" }))) return;
  } catch {
    // fall through to fetch
  }
  fetch("/api/funnel", { method: "POST", body, keepalive: true }).catch(() => {});
}

/** The landing page of an ad click (its address carries utm_campaign). */
export function trackAdLanding() {
  if (typeof window === "undefined") return;
  // Read from the address itself, so private mode (no sessionStorage) still counts.
  const attribution = parseAttribution(window.location.search);
  if (attribution.utm_campaign) sendFunnelStep("landed", attribution);
}

/** Send one GA4 event. Adds page_type + page_location, strips PII keys. */
export function trackGa(name, params = {}) {
  if (typeof window === "undefined" || !name) return;
  // Broker-network WhatsApp (sign-up) is not a buyer step.
  if (FUNNEL_STEP_FOR_EVENT[name] && params.cta_intent !== "network") {
    sendFunnelStep(FUNNEL_STEP_FOR_EVENT[name]);
  }
  const payload = {
    ...sanitizeParams(params),
    page_type: getPageType(window.location.pathname),
    page_location: window.location.href,
  };
  if (DEBUG) console.info("[analytics:ga]", name, payload);
  whenTrackingAllowed(() => {
    initGoogleAnalytics();
    window.gtag("event", name, payload);
  });
}

export function trackWhatsAppClick({
  intent = "general",
  location = "unknown",
  unitCode,
  leadCode,
  requirementRef,
  source,
} = {}) {
  trackGa(ANALYTICS.EVENTS.WHATSAPP_CLICK, {
    cta_intent: intent,
    cta_location: location,
    unit_code: unitCode,
    lead_code: leadCode,
    requirement_ref: requirementRef,
    source,
  });
  trackMetaContact({ content_name: intent, content_category: location });
}

/** The inline buy-request form scrolled into view. Not a dialog open: use `location` to tell pages apart. */
export function trackBuyRequestFormViewed({ location = "unknown" } = {}) {
  trackGa(ANALYTICS.EVENTS.BUY_REQUEST_FORM_VIEWED, { cta_location: location });
}

/** `redirectTo`: the `redirect_to` flag value this submit followed (whatsapp | matching). */
export function trackBuyRequestSubmitted({ location = "unknown", city, redirectTo } = {}) {
  trackGa(ANALYTICS.EVENTS.BUY_REQUEST_SUBMITTED, {
    cta_location: location,
    city,
    redirect_to: redirectTo,
  });
  const eventId = newEventId();
  trackMetaLead({ content_name: "buyer_request", content_category: "buy" }, { eventID: eventId });
  // Server copy (Meta Conversions API), inside the same consent gate as the pixel.
  whenTrackingAllowed(() => {
    sendBuyRequestLead({ eventId, pageUrl: window.location.href }).catch(() => {});
  });
}

export function trackSellRequestSubmitted({ location = "unknown", city } = {}) {
  trackGa(ANALYTICS.EVENTS.SELL_REQUEST_SUBMITTED, { cta_location: location, city });
  trackMetaCustom("SellerRequest", { content_name: "seller_request", content_category: "sell" });
}

export function trackNetworkSignup() {
  trackGa(ANALYTICS.EVENTS.NETWORK_SIGNUP_SUBMITTED);
  trackMetaCompleteRegistration({ content_name: "network_signup" });
}

/** kind: "phone" | "email". Only phone is a Meta Contact. */
export function trackContactLink(kind) {
  if (kind === "phone") {
    trackGa(ANALYTICS.EVENTS.PHONE_CLICK);
    trackMetaContact({ content_name: "phone" });
    return;
  }
  trackGa(ANALYTICS.EVENTS.EMAIL_CLICK);
}

export function trackShare({ method, itemId } = {}) {
  trackGa(ANALYTICS.EVENTS.SHARE, { method, content_type: "guide", item_id: itemId });
}
