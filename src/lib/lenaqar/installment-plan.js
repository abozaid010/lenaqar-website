/**
 * Instalment budget asked the way buyers think (owner, 18 Dec 2026): the down payment and
 * what they can pay a month over some years; the unit price follows from them.
 *
 *   total ≈ down payment + monthly × 12 × years   (developer plans in Egypt carry no interest)
 *
 * The form still sends `max_price`, `downPayment` and `monthlyInstallment`; `installmentYears`
 * and `priceFromPlan` stay in the browser. The last thing the buyer wrote wins: an edit to the
 * down payment, the monthly amount or the years recomputes the price; typing the price itself
 * keeps it as typed.
 *
 * Pure (no React): `node --test` covers it.
 */

export const INSTALLMENT_YEARS = [4, 5, 6, 7, 8, 10];

/** The plan fields whose edit recomputes the price. */
export const PLAN_FIELDS = new Set(["downPayment", "monthlyInstallment", "installmentYears"]);

function amount(value) {
  if (value === "" || value == null) return null;
  const n = Number(String(value).replace(/[,\s]/g, ""));
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** The unit price a plan pays for, rounded to the nearest thousand; null until all three are set. */
export function estimateInstallmentTotal({ downPayment, monthlyInstallment, years } = {}) {
  const down = amount(downPayment);
  const monthly = amount(monthlyInstallment);
  const span = amount(years);
  if (down == null || monthly == null || span == null) return null;
  return Math.round((down + monthly * 12 * span) / 1000) * 1000;
}

/**
 * The form after the buyer sets `name` to `value`. A plan field recomputes the price once the
 * plan is complete; an incomplete plan clears a price it worked out but keeps a typed or card
 * price. The price itself is kept as typed.
 */
export function applyPlanEdit(form, name, value) {
  const next = { ...form, [name]: value };
  if (name === "max_price") {
    next.priceFromPlan = false;
    return next;
  }
  if (!PLAN_FIELDS.has(name) || next.paymentMode !== "installment") return next;
  const total = estimateInstallmentTotal({
    downPayment: next.downPayment,
    monthlyInstallment: next.monthlyInstallment,
    years: next.installmentYears,
  });
  if (total != null) {
    // A string, like every other form field (and like a typed price).
    next.max_price = String(total);
    next.priceFromPlan = true;
  } else if (next.priceFromPlan) {
    // A price worked out from a plan that is no longer complete would be stale.
    next.max_price = "";
    next.priceFromPlan = false;
  }
  return next;
}
