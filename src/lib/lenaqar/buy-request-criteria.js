/**
 * Required / preferred criteria for the public buy request, the same contract the CRM
 * requirement editor uses (lenaAI-website `src/lib/requirements/requirement-modes.js`).
 *
 * The backend (LENAAI-Agent `src/utils/requirement_criteria.py`) keeps a default mode for
 * every criterion and stores only overrides: `required_fields` / `preferred_fields`. Each
 * list replaces the stored one, so both are sent together, and only when they change.
 *
 * The form asks one criterion whose default is "preferred": the bedrooms. Ticking
 * "Required" next to them sends `required_fields: ["rooms"]`; unticked leaves the default.
 *
 * The whole feature (this checkbox and `payment_method`) is behind SITE_CRITERIA_ENABLED,
 * a code constant reviewed in a PR. It is never read from an environment variable (a test
 * enforces this). `?criteria=1` turns it on for one visit, so production can be checked
 * before the constant is flipped. Off, the form and its payload are what they were.
 */

/** The site value. Change it here only; never from an environment variable. */
export const SITE_CRITERIA_ENABLED = false;

/** The query parameter that turns the feature on (`1`) or off (`0`) for one visit. */
export const CRITERIA_PARAM = "criteria";

/** Criterion names the backend knows (`requirement_criteria.py`). */
export const CRITERIA_NAMES = Object.freeze([
  "price",
  "down_payment",
  "property_type",
  "delivery",
  "unit_source",
  "rooms",
  "area",
  "bathrooms",
  "floor",
  "view",
  "finishing",
  "furnishing",
]);

/** Required unless overridden; every other criterion is preferred by default. */
export const CRITERIA_DEFAULT_REQUIRED = Object.freeze([
  "price",
  "down_payment",
  "property_type",
  "delivery",
  "unit_source",
]);

export const ROOMS_CRITERION = "rooms";

/** localStorage key and cap for the toast that explains the checkbox. */
export const REQUIRED_HINT_KEY = "lenaqar_required_hint_count";
export const REQUIRED_HINT_MAX = 3;

const KNOWN = new Set(CRITERIA_NAMES);

/**
 * The value for this visit: `?criteria=1|0` wins, else the site value.
 * @param {{ siteValue?: boolean, search?: string }} [args] `search` is `location.search`.
 */
export function resolveCriteriaEnabled({ siteValue = SITE_CRITERIA_ENABLED, search } = {}) {
  if (search) {
    try {
      const raw = new URLSearchParams(search).get(CRITERIA_PARAM);
      if (raw === "1") return true;
      if (raw === "0") return false;
    } catch {
      /* malformed query: the site value */
    }
  }
  return siteValue === true;
}

/** In the browser: the value for this visit. */
export function currentCriteriaEnabled() {
  return resolveCriteriaEnabled({
    search: typeof window === "undefined" ? "" : window.location.search,
  });
}

/** Known names only, lower-cased, de-duplicated, sorted. */
export function cleanCriteriaList(value) {
  if (!Array.isArray(value)) return [];
  const out = new Set();
  for (const item of value) {
    const name = String(item ?? "").trim().toLowerCase();
    if (KNOWN.has(name)) out.add(name);
  }
  return [...out].sort();
}

/**
 * The stored override lists, as read back, or null when the request carries none.
 * @param {Record<string, unknown> | null | undefined} raw
 */
export function loadedModesFrom(raw) {
  if (!raw || typeof raw !== "object") return null;
  const hasRequired = Array.isArray(raw.required_fields);
  const hasPreferred = Array.isArray(raw.preferred_fields);
  if (!hasRequired && !hasPreferred) return null;
  return {
    required: cleanCriteriaList(raw.required_fields),
    preferred: cleanCriteriaList(raw.preferred_fields),
  };
}

/** True when the stored lists make the bedrooms required. */
export function roomsRequiredFrom(raw) {
  const modes = loadedModesFrom(raw);
  return Boolean(modes && modes.required.includes(ROOMS_CRITERION));
}

const sameList = (a, b) => a.join(",") === b.join(",");

/**
 * The override lists to send: only a list that changes, or null when neither does.
 *
 * Starts from the stored lists (a returning buyer, or a criterion the agent set), then
 * sets the bedrooms: ticked with a value → required; otherwise back to the default
 * (removed from both lists). Bedrooms without a value are never made required. A list
 * that does not change is not sent, so a stored list the form did not read (an older
 * backend without readback) is never wiped; the backend lets "required" win a conflict.
 *
 * `resend`: the lists of an already-built requirement (server re-validation); each list
 * it carried is sent again, cleaned, and nothing else.
 *
 * @param {{ roomsRequired?: boolean, roomsCount?: unknown, loadedModes?: {required?: string[], preferred?: string[]} | null, resend?: {required?: string[], preferred?: string[]} | null }} args
 * @returns {{ required_fields?: string[], preferred_fields?: string[] } | null}
 */
export function criteriaModeLists({ roomsRequired, roomsCount, loadedModes, resend } = {}) {
  if (resend) {
    const out = {};
    if (Array.isArray(resend.required)) out.required_fields = cleanCriteriaList(resend.required);
    if (Array.isArray(resend.preferred)) out.preferred_fields = cleanCriteriaList(resend.preferred);
    return Object.keys(out).length ? out : null;
  }
  const base = {
    required: cleanCriteriaList(loadedModes?.required),
    preferred: cleanCriteriaList(loadedModes?.preferred),
  };
  const hasRooms = roomsCount !== "" && roomsCount != null;
  const required = base.required.filter((name) => name !== ROOMS_CRITERION);
  const preferred = base.preferred.filter((name) => name !== ROOMS_CRITERION);
  if (roomsRequired === true && hasRooms) required.push(ROOMS_CRITERION);
  required.sort();
  const out = {};
  if (!sameList(required, base.required)) out.required_fields = required;
  if (!sameList(preferred, base.preferred)) out.preferred_fields = preferred;
  return Object.keys(out).length ? out : null;
}

/**
 * Count one showing of the explanation toast. True while it should still be shown.
 * Blocked storage: show it (better to teach again than never).
 * @param {Storage | null | undefined} storage
 */
export function takeRequiredHint(storage) {
  if (!storage) return true;
  try {
    const shown = Number(storage.getItem(REQUIRED_HINT_KEY)) || 0;
    if (shown >= REQUIRED_HINT_MAX) return false;
    storage.setItem(REQUIRED_HINT_KEY, String(shown + 1));
    return true;
  } catch {
    return true;
  }
}
