/**
 * `redirect_to`: where a buyer goes after the buy request is saved.
 *
 * - "whatsapp" (default): WhatsApp opens with the request written out, after a short
 *   countdown on a "request received" screen.
 * - "matching": the match page `/requests/match/<ref>` (the experience before this flag).
 *
 * Set for the whole site with NEXT_PUBLIC_REDIRECT_TO (read at build time). One visit
 * can override it with `?redirect_to=matching` or `?redirect_to=whatsapp`, so both paths
 * can be checked on production. Phase 2 (A/B) assigns the value per visitor instead.
 */

export const REDIRECT_TO = Object.freeze({
  WHATSAPP: "whatsapp",
  MATCHING: "matching",
});

export const REDIRECT_TO_VALUES = Object.freeze(Object.values(REDIRECT_TO));

export const DEFAULT_REDIRECT_TO = REDIRECT_TO.WHATSAPP;

/** The query parameter that overrides the site value for one visit. */
export const REDIRECT_TO_PARAM = "redirect_to";

/** A known value, or "" for anything else (empty, typo, other case is accepted). */
export function normalizeRedirectTo(value) {
  const text = String(value ?? "").trim().toLowerCase();
  return REDIRECT_TO_VALUES.includes(text) ? text : "";
}

/**
 * The value for this submit: the URL override, else the site value, else the default.
 * @param {{ envValue?: string, search?: string }} [args] `search` is `location.search`.
 */
export function resolveRedirectTo({ envValue, search } = {}) {
  let override = "";
  if (search) {
    try {
      override = normalizeRedirectTo(new URLSearchParams(search).get(REDIRECT_TO_PARAM));
    } catch {
      override = "";
    }
  }
  return override || normalizeRedirectTo(envValue) || DEFAULT_REDIRECT_TO;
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
    // Written out in full so Next.js inlines it into the client bundle.
    envValue: process.env.NEXT_PUBLIC_REDIRECT_TO,
    search: typeof window === "undefined" ? "" : window.location.search,
  });
}
