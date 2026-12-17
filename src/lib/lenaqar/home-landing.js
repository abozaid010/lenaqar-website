/**
 * What the homepage does with a visit, from its hash, query and whether this browser
 * has already seen the onboarding. Pure so `node --test` can cover it.
 *
 * - "dialog":  `/#buy-request`, ad clicks included: the buy-request dialog opens straight
 *   away. Ad clicks used to watch the ~30 s onboarding first ("journey", 28 Nov to
 *   18 Dec 2026); most left before the form appeared, so they no longer do.
 * - "compose": `/#request`: straight to the inline composer.
 * - "seen":    a returning visitor: the composer, no intro.
 * - "intro":   a first visit: the onboarding plays and ends on the composer.
 */

export const BUY_REQUEST_HASH = "#buy-request";
export const COMPOSE_HASH = "#request";

// Campaign landings (UTM tags we add, or the click ids ad platforms append): the home
// page labels the form opened by an ad click "home_ad" in analytics.
const CAMPAIGN_PARAM = /^(utm_[a-z]+|fbclid|gclid|ttclid)$/i;

export function isCampaignLanding(search) {
  let params;
  try {
    params = new URLSearchParams(String(search || ""));
  } catch {
    return false;
  }
  for (const [key, value] of params) {
    if (CAMPAIGN_PARAM.test(key) && value) return true;
  }
  return false;
}

export function homeLandingMode({ hash = "", search = "", seen = false } = {}) {
  if (hash === BUY_REQUEST_HASH) {
    return "dialog";
  }
  if (hash === COMPOSE_HASH) return "compose";
  return seen ? "seen" : "intro";
}
