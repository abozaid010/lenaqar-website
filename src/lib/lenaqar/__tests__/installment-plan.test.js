/**
 * Instalment budget, layout B: the price follows from down payment, monthly and years.
 * node --test src/lib/lenaqar/__tests__/installment-plan.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";

import {
  INSTALLMENT_YEARS,
  applyPlanEdit,
  estimateInstallmentTotal,
} from "../installment-plan.js";
import { applyQuickCard, quickCardBySlug, QUICK_CARDS } from "../quick-cards.js";
import { buildPublicBuyRequirement } from "../buy-request-payload.js";

const installmentForm = () => ({
  paymentMode: "installment",
  places: [{ city: "new cairo", district: "fifth settlement" }],
  buildingType: "apartment",
  roomsCount: "",
  max_price: "",
  downPayment: "",
  monthlyInstallment: "",
  installmentYears: "",
  priceFromPlan: false,
  deliveryDate: "",
  notes: "",
  precise_location: false,
  floor_types: [],
});

test("total = down + monthly × 12 × years, to the nearest thousand", () => {
  assert.equal(estimateInstallmentTotal({ downPayment: 800000, monthlyInstallment: 100000, years: 6 }), 8000000);
  assert.equal(estimateInstallmentTotal({ downPayment: "1,000,500", monthlyInstallment: "25000", years: "4" }), 2201000);
  assert.equal(estimateInstallmentTotal({ downPayment: 800000, monthlyInstallment: "", years: 6 }), null);
  assert.equal(estimateInstallmentTotal({ downPayment: 800000, monthlyInstallment: 100000, years: "" }), null);
  assert.equal(estimateInstallmentTotal({ downPayment: 0, monthlyInstallment: 100000, years: 6 }), null);
  assert.equal(estimateInstallmentTotal(), null);
  assert.deepEqual(INSTALLMENT_YEARS, [4, 5, 6, 7, 8, 10]);
});

test("the price fills in once the plan is complete, and the request is valid", () => {
  let form = installmentForm();
  form = applyPlanEdit(form, "downPayment", 800000);
  assert.equal(form.max_price, "");
  form = applyPlanEdit(form, "monthlyInstallment", 100000);
  assert.equal(form.max_price, "");
  form = applyPlanEdit(form, "installmentYears", "6");
  assert.equal(form.max_price, "8000000");
  assert.equal(form.priceFromPlan, true);

  const built = buildPublicBuyRequirement(form);
  assert.equal(built.ok, true);
  assert.equal(built.requirement.max_price, 8000000);
  assert.equal(built.requirement.downPayment, 800000);
  assert.equal(built.requirement.monthlyInstallment, 100000);
  // Browser-only fields never reach the API.
  assert.equal("installmentYears" in built.requirement, false);
  assert.equal("priceFromPlan" in built.requirement, false);
});

test("the last thing the buyer wrote wins", () => {
  let form = installmentForm();
  for (const [name, value] of [["downPayment", 800000], ["monthlyInstallment", 100000], ["installmentYears", "6"]]) {
    form = applyPlanEdit(form, name, value);
  }
  // Typed price: kept as typed.
  form = applyPlanEdit(form, "max_price", 9500000);
  assert.equal(form.max_price, 9500000);
  assert.equal(form.priceFromPlan, false);
  // A plan edit afterwards works it out again.
  form = applyPlanEdit(form, "installmentYears", "8");
  assert.equal(form.max_price, "10400000");
  assert.equal(form.priceFromPlan, true);
  // An incomplete plan clears the price it worked out...
  form = applyPlanEdit(form, "monthlyInstallment", "");
  assert.equal(form.max_price, "");
  assert.equal(form.priceFromPlan, false);
  // ...but keeps a price the buyer typed.
  form = applyPlanEdit(form, "max_price", 9000000);
  form = applyPlanEdit(form, "downPayment", 900000);
  assert.equal(form.max_price, 9000000);
});

test("cash and no payment mode: the price is only what the buyer typed", () => {
  const cash = applyPlanEdit({ ...installmentForm(), paymentMode: "cash" }, "downPayment", 5);
  assert.equal(cash.max_price, "");
  const typed = applyPlanEdit({ ...installmentForm(), paymentMode: "" }, "max_price", 3000000);
  assert.equal(typed.max_price, 3000000);
});

test("a card's plan matches its price (AD-33 numbers) and keeps the developer's price", () => {
  for (const card of QUICK_CARDS.filter((c) => c.monthly != null)) {
    assert.ok(INSTALLMENT_YEARS.includes(card.years), card.slug);
    const estimate = estimateInstallmentTotal({
      downPayment: card.down_payment,
      monthlyInstallment: card.monthly,
      years: card.years,
    });
    // The ad's monthly is a rounded average: the plan lands within 1% of the price.
    assert.ok(Math.abs(estimate - card.max_price) / card.max_price < 0.01, card.slug);
  }
  const { form } = applyQuickCard(installmentForm(), quickCardBySlug("district-5"));
  assert.equal(form.max_price, "20607000");
  assert.equal(form.monthlyInstallment, "220800");
  assert.equal(form.installmentYears, "7");
  assert.equal(form.priceFromPlan, false);
  // The buyer changes the years: the price follows their plan.
  const edited = applyPlanEdit(form, "installmentYears", "8");
  assert.equal(edited.priceFromPlan, true);
  // 2,060,700 + 220,800 × 96 = 23,257,500 → 23,258,000.
  assert.equal(edited.max_price, "23258000");
});
