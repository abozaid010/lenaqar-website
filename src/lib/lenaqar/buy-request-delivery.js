/** Exact `deliveryDate` tokens verified against `/public/v1/buy-request/submit`. */
export const BUY_REQUEST_DELIVERY_VALUES = [
  "ready",
  "less_than_1_year",
  "less_than_2_years",
  "less_than_3_years",
  "less_than_4_years",
  "less_than_5_years",
];

/**
 * The five pills the form shows (owner 2026-12-18): ready, then within 1, 2, 3 and 4 years
 * (جاهزة · خلال سنة · خلال سنتين · خلال 3 سنين · خلال 4 سنين).
 */
export const BUY_REQUEST_DELIVERY_CHOICES = [
  "ready",
  "less_than_1_year",
  "less_than_2_years",
  "less_than_3_years",
  "less_than_4_years",
];

const DELIVERY_SET = new Set(BUY_REQUEST_DELIVERY_VALUES);
const CHOICE_SET = new Set(BUY_REQUEST_DELIVERY_CHOICES);
// Every shape the backend stores (LENAAI-Agent tool_collect_req._delivery_requirement and
// requirement_match_eligibility): a window of any length, or a YYYY-MM-DD deadline from chat.
const WINDOW = /^less_than_(\d+)_(year|month)s?$/;
const DEADLINE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * @param {unknown} value
 * @returns {string}
 */
export function normalizeBuyRequestDelivery(value) {
  const raw = String(value || "").trim().toLowerCase();
  if (!raw) return "";
  if (DELIVERY_SET.has(raw) || WINDOW.test(raw) || DEADLINE.test(raw)) return raw;
  // Legacy aliases seen in CRM / older forms.
  if (raw === "immediate" || raw === "delivered") return "ready";
  return "";
}

/**
 * Label for any stored delivery value, or "" when it is not one the backend writes.
 * @param {unknown} value
 * @param {(key: string, fallback?: string) => string} translate
 */
export function buyRequestDeliveryLabel(value, translate) {
  const token = normalizeBuyRequestDelivery(value);
  if (!token) return "";
  if (DELIVERY_SET.has(token)) return translate(`lenaqar.buyRequest.deliveryOptions.${token}`, token);
  const window = WINDOW.exec(token);
  if (window) {
    const key = window[2] === "year" ? "deliveryWithinYears" : "deliveryWithinMonths";
    return translate(`lenaqar.buyRequest.${key}`, token).replace("{n}", window[1]);
  }
  return translate("lenaqar.buyRequest.deliveryBy", token).replace("{date}", token.slice(0, 7));
}

/**
 * The form's five pills, plus the buyer's saved value when it is not one of them (an older form or chat) —
 * so opening the form never drops it.
 * @param {(key: string, fallback?: string) => string} translate
 * @param {unknown} [current]
 */
export function getBuyRequestDeliveryOptions(translate, current) {
  const options = BUY_REQUEST_DELIVERY_CHOICES.map((value) => ({
    value,
    label: buyRequestDeliveryLabel(value, translate),
  }));
  const saved = normalizeBuyRequestDelivery(current);
  if (saved && !CHOICE_SET.has(saved)) options.push({ value: saved, label: buyRequestDeliveryLabel(saved, translate) });
  return options;
}
