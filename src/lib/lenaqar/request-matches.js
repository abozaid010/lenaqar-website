/**
 * Match page helpers: what a card says about how it relates to the buyer's
 * request, and the request summary shown above the cards.
 *
 * The backend (`GET /public/v1/buy-request/match/{ref}`) labels each near miss
 * with the hard rule it breaks (`miss`) and how far above the stated money
 * limits it is (`over_by`). A fallback unit (`match_kind: "fallback"`) tops the
 * list up to three: it says why it is shown (`role`) and every criterion it
 * misses (`misses: [{field, wanted, actual}]`).
 */
import { placesFromRequirement } from "./request-places.js";

const MISS_LABEL_KEYS = {
  over_price_cap: "overPrice",
  over_down_payment_cap: "overDownPayment",
  location_mismatch: "location",
  after_delivery_deadline: "delivery",
  below_area_floor: "area",
  below_rooms_floor: "rooms",
};

function positive(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** One badge for the miss an older response names (`miss` + `over_by`). */
function missBadge(raw) {
  const labelKey = MISS_LABEL_KEYS[raw.miss] || "other";
  const amount =
    labelKey === "overPrice"
      ? positive(raw.over_by?.total_price)
      : labelKey === "overDownPayment"
        ? positive(raw.over_by?.down_payment)
        : null;
  // An amount-based label with no amount would print a broken sentence.
  if ((labelKey === "overPrice" || labelKey === "overDownPayment") && amount == null) {
    return { labelKey: "other", amount: null };
  }
  return { labelKey, amount };
}

/** One badge per trade-off the backend lists; a unit may be both elsewhere and later. */
function tradeOffBadges(raw) {
  const badges = [];
  for (const tradeOff of Array.isArray(raw.trade_offs) ? raw.trade_offs : []) {
    if (tradeOff?.kind === "outside_location") {
      badges.push({ labelKey: "location", amount: null });
    } else if (tradeOff?.kind === "late_delivery" && positive(tradeOff.delay_days)) {
      badges.push({
        labelKey: "delivery",
        amount: null,
        months: Math.max(1, Math.round(tradeOff.delay_days / 30)),
      });
    }
  }
  return badges;
}

// Why a fallback unit is on the list (backend `role`) → its badge label key.
const FALLBACK_ROLE_KEYS = {
  closest_to_plan: "closestToPlan",
  cheapest_cash_resale: "cheapestCash",
  cheapest_developer: "cheapestDeveloper",
  more_in_place: "moreInPlace",
};

const MONEY_MISS_KEYS = { price: "overPrice", down_payment: "overDownPayment", monthly: "overMonthly" };

// Preferences a fallback may miss that the card can only say "differs" about.
const DIFFERS_FIELDS = new Set(["rooms", "area", "bathrooms", "floor", "view", "finishing", "furnishing"]);

/** The low end of a stated figure: a number, `{min, max}` or `[low, high]`. */
function wantedFloor(wanted) {
  if (Array.isArray(wanted)) return positive(wanted[0]);
  if (wanted && typeof wanted === "object") return positive(wanted.min);
  return positive(wanted);
}

/** Whole days from one YYYY-MM-DD date to a later one, or null. */
function daysBetween(from, to) {
  const start = Date.parse(String(from || ""));
  const end = Date.parse(String(to || ""));
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return null;
  return Math.ceil((end - start) / 86400000);
}

/** How far a money figure is above what the buyer entered, or null. */
function overAmount(miss) {
  const overBy = positive(miss.over_by);
  if (overBy) return overBy;
  const wanted = positive(miss.wanted);
  const actual = positive(miss.actual);
  return wanted && actual && actual > wanted ? actual - wanted : null;
}

/**
 * One badge for a criterion a fallback misses (`{field, wanted, actual}`), or null
 * when it is a criterion the page has no words for.
 */
function fallbackMissBadge(miss) {
  const field = miss?.field;
  if (MONEY_MISS_KEYS[field]) {
    const amount = overAmount(miss);
    const labelKey = MONEY_MISS_KEYS[field];
    return amount ? { labelKey, amount } : { labelKey: `${labelKey}Plain`, amount: null };
  }
  if (field === "delivery") {
    const days = positive(miss.delay_days) || daysBetween(miss.wanted, miss.actual);
    return days
      ? { labelKey: "delivery", amount: null, months: Math.max(1, Math.round(days / 30)) }
      : { labelKey: "delivery", amount: null };
  }
  if (DIFFERS_FIELDS.has(field)) {
    // "Fewer rooms / smaller" only when the unit is really below the buyer's floor.
    const floor = wantedFloor(miss.wanted);
    const actual = positive(miss.actual);
    const below = (field === "rooms" || field === "area") && floor != null && actual != null && actual < floor;
    return { labelKey: below ? field : `${field}Differs`, amount: null };
  }
  return null;
}

/**
 * A fallback unit's role and every miss it carries: the stated criteria it misses
 * plus being outside the buyer's place. One badge per label.
 */
function fallbackInfo(raw) {
  const badges = [];
  const seen = new Set();
  const add = (badge) => {
    if (!badge || seen.has(badge.labelKey)) return;
    seen.add(badge.labelKey);
    badges.push(badge);
  };
  for (const miss of Array.isArray(raw.misses) ? raw.misses : []) add(fallbackMissBadge(miss));
  for (const badge of tradeOffBadges(raw)) add(badge);
  return { kind: "fallback", role: FALLBACK_ROLE_KEYS[raw.role] || null, badges };
}

/**
 * How a unit relates to the request, for its badges: every trade-off it asks the
 * buyer to accept, so none is left undisclosed.
 * @param {object} raw unit as the backend sent it
 * @returns {{kind: "match"}
 *   | {kind: "closest", badges: {labelKey: string, amount: number | null, months?: number}[]}
 *   | {kind: "fallback", role: string | null, badges: {labelKey: string, amount: number | null, months?: number}[]}}
 */
export function matchInfo(raw) {
  if (raw?.match_kind === "fallback") return fallbackInfo(raw);
  if (raw?.match_kind !== "closest") return { kind: "match" };
  const badges = tradeOffBadges(raw);
  return { kind: "closest", badges: badges.length ? badges : [missBadge(raw)] };
}

/**
 * The fallback cards minus any unit the page already shows above them.
 * @param {object[]} fallback fallback cards
 * @param {object[]} shown match and closest cards
 */
export function withoutShown(fallback, shown) {
  const codes = new Set((Array.isArray(shown) ? shown : []).map((unit) => unit?.code));
  return (Array.isArray(fallback) ? fallback : []).filter((unit) => !codes.has(unit?.code));
}

const UNKNOWN_FIELDS = ["delivery", "down_payment", "rooms", "project"];

/**
 * What the buyer asked about that this unit does not record (label keys), so the
 * card says so instead of implying it fits.
 * @param {object} raw unit as the backend sent it
 * @returns {string[]}
 */
export function unknownFields(raw) {
  const unknown = Array.isArray(raw?.unknown) ? raw.unknown : [];
  return UNKNOWN_FIELDS.filter((field) => unknown.includes(field));
}

const SUGGESTION_KEYS = {
  max_price: "maxPrice",
  downPayment: "downPayment",
  roomsCount: "rooms",
  land_area: "area",
  precise_location: "preciseLocation",
};
const MONEY_SUGGESTIONS = new Set(["maxPrice", "downPayment"]);

/**
 * The one change to the request that would show the most units, when nothing fits.
 * @param {unknown} suggestion backend `suggestion` ({field, value, unlocks})
 * @returns {{labelKey: string, value: number | null, isMoney: boolean, count: number} | null}
 */
export function requestSuggestion(suggestion) {
  if (!suggestion || typeof suggestion !== "object") return null;
  const labelKey = SUGGESTION_KEYS[suggestion.field];
  const count = positive(suggestion.unlocks);
  if (!labelKey || !count) return null;
  const value = labelKey === "preciseLocation" ? null : positive(suggestion.value);
  if (labelKey !== "preciseLocation" && value == null) return null;
  return { labelKey, value, isMoney: MONEY_SUGGESTIONS.has(labelKey), count: Math.floor(count) };
}

/**
 * The buyer's own request, reduced to what the summary row shows.
 * @param {object | null | undefined} requirement public snapshot from the backend
 */
export function requestSummary(requirement) {
  const req = requirement && typeof requirement === "object" ? requirement : {};
  const types = Array.isArray(req.preferred_property_types)
    ? req.preferred_property_types.map((type) => String(type || "").trim()).filter(Boolean)
    : [];
  return {
    places: placesFromRequirement(req),
    propertyTypes: types,
    maxPrice: positive(req.max_price),
    downPayment: positive(req.downPayment),
    rooms: positive(req.roomsCount),
  };
}

// The backend's own "no such request" answer. Any other 404 means the route is
// not there (an older backend): the request exists, the units just cannot be shown.
const REQUEST_NOT_FOUND = "Request not found";

/**
 * True when a 404 body says the request itself does not exist. Production wraps
 * errors as `{ status, code, error_message }`; a bare FastAPI app sends `{ detail }`.
 * @param {unknown} body parsed JSON of the 404 response
 */
export function isRequestNotFound(body) {
  if (!body || typeof body !== "object") return false;
  return body.error_message === REQUEST_NOT_FOUND || body.detail === REQUEST_NOT_FOUND;
}
