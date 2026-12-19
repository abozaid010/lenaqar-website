/**
 * Google Consent Mode v2 signals ("basic" mode: gtag.js still loads only after consent,
 * see components/analytics/GoogleAnalytics.jsx). Google reads these to know what each
 * visitor allowed, instead of guessing from whether the tag is on the page.
 *
 * - Egypt (no question asked): everything granted, as before.
 * - Accepted in the banner: analytics only. The banner asks about Google Analytics and the
 *   Meta Pixel, never about Google ads cookies, so the ad_* signals stay denied.
 * - Anything else (declined, not answered, checking): everything denied.
 */
import { CONSENT_STATE } from "./consent.js";

const ALL_DENIED = Object.freeze({
  ad_storage: "denied",
  ad_user_data: "denied",
  ad_personalization: "denied",
  analytics_storage: "denied",
});

export function consentModeFor(state) {
  if (state === CONSENT_STATE.NOT_REQUIRED) {
    return {
      ad_storage: "granted",
      ad_user_data: "granted",
      ad_personalization: "granted",
      analytics_storage: "granted",
    };
  }
  if (state === CONSENT_STATE.GRANTED) return { ...ALL_DENIED, analytics_storage: "granted" };
  return { ...ALL_DENIED };
}

export const CONSENT_MODE_DEFAULT = ALL_DENIED;
