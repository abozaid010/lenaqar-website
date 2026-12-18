/**
 * `redirect_to`: where a buyer goes after the buy request is saved.
 *
 * - "whatsapp" (default): WhatsApp opens with the request written out, after a short
 *   countdown on a "request received" screen.
 * - "matching": the match page `/requests/match/<ref>` (the experience before this flag).
 *
 * The site value is the constant SITE_REDIRECT_TO below: a code change, reviewed in a
 * PR. It is never read from an environment variable (a test enforces this), so no
 * server setting can switch it silently.
 *
 * The `?redirect_to=` URL override is off (URL_OVERRIDE_ENABLED below, owner
 * 2026-12-18): every buyer goes to WhatsApp to get the matched units, the channel
 * the team talks to them on, even from ad links that still carry
 * `redirect_to=matching`. Turn it on to let one visit pick a path again (QA of the
 * match-page path). Phase 2 (A/B) assigns the value per visitor instead.
 */

export const REDIRECT_TO = Object.freeze({
  WHATSAPP: "whatsapp",
  MATCHING: "matching",
});

export const REDIRECT_TO_VALUES = Object.freeze(Object.values(REDIRECT_TO));

export const DEFAULT_REDIRECT_TO = REDIRECT_TO.WHATSAPP;

/** The site value. Change it here only; never from an environment variable. */
export const SITE_REDIRECT_TO = REDIRECT_TO.WHATSAPP;

/**
 * Whether `?redirect_to=` may override the site value for one visit. Off: the ad
 * links' `redirect_to=matching` is ignored and the buyer goes to WhatsApp.
 */
export const URL_OVERRIDE_ENABLED = false;

/** The query parameter that overrides the site value for one visit (when enabled). */
export const REDIRECT_TO_PARAM = "redirect_to";

/** A known value, or "" for anything else (empty, typo, other case is accepted). */
export function normalizeRedirectTo(value) {
  const text = String(value ?? "").trim().toLowerCase();
  return REDIRECT_TO_VALUES.includes(text) ? text : "";
}

/**
 * The value for this submit: the URL override (only when allowed), else the site
 * value, else the default.
 * @param {{ siteValue?: string, search?: string, allowUrlOverride?: boolean }} [args]
 *   `search` is `location.search`.
 */
export function resolveRedirectTo({
  siteValue = SITE_REDIRECT_TO,
  search,
  allowUrlOverride = URL_OVERRIDE_ENABLED,
} = {}) {
  let override = "";
  if (allowUrlOverride && search) {
    try {
      override = normalizeRedirectTo(new URLSearchParams(search).get(REDIRECT_TO_PARAM));
    } catch {
      override = "";
    }
  }
  return override || normalizeRedirectTo(siteValue) || DEFAULT_REDIRECT_TO;
}

/**
 * Where this submit goes. An edit of the request the current match page shows stays on
 * that page (it is re-read); a new request sent from a match page ("اكتب طلب جديد")
 * follows the flag like any other submit.
 * @param {{ flag: string, pathname?: string, saveResult?: { isEdit?: boolean, matchRef?: string } }} args
 */
export function postSubmitRedirect({ flag, pathname, saveResult } = {}) {
  const ref = String(saveResult?.matchRef || "");
  const editsThisMatchPage =
    Boolean(saveResult?.isEdit) && Boolean(ref) && pathname === `/requests/match/${ref}`;
  if (editsThisMatchPage) return REDIRECT_TO.MATCHING;
  return normalizeRedirectTo(flag) || DEFAULT_REDIRECT_TO;
}

/** In the browser: the value for a submit made now. */
export function currentRedirectTo() {
  return resolveRedirectTo({
    siteValue: SITE_REDIRECT_TO,
    search: typeof window === "undefined" ? "" : window.location.search,
  });
}
