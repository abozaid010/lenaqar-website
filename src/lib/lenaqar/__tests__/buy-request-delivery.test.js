import test from "node:test";
import assert from "node:assert/strict";
import {
  buyRequestDeliveryLabel,
  getBuyRequestDeliveryOptions,
  normalizeBuyRequestDelivery,
} from "../buy-request-delivery.js";

const LABELS = {
  "lenaqar.buyRequest.deliveryOptions.ready": "مسلّمة / جاهزة",
  "lenaqar.buyRequest.deliveryOptions.less_than_2_years": "خلال سنتين",
  "lenaqar.buyRequest.deliveryWithinYears": "خلال {n} سنين",
  "lenaqar.buyRequest.deliveryWithinMonths": "خلال {n} شهور",
  "lenaqar.buyRequest.deliveryBy": "قبل {date}",
};
const tr = (key, fallback) => LABELS[key] ?? fallback;

test("every delivery shape the backend stores survives the form", () => {
  for (const value of ["ready", "less_than_2_years", "less_than_6_years", "less_than_6_months", "2027-12-31"]) {
    assert.equal(normalizeBuyRequestDelivery(value), value);
  }
  assert.equal(normalizeBuyRequestDelivery("delivered"), "ready");
  assert.equal(normalizeBuyRequestDelivery("soon"), "");
});

test("chat-saved windows and deadlines get a label instead of a hidden row", () => {
  assert.equal(buyRequestDeliveryLabel("less_than_2_years", tr), "خلال سنتين");
  assert.equal(buyRequestDeliveryLabel("less_than_6_years", tr), "خلال 6 سنين");
  assert.equal(buyRequestDeliveryLabel("less_than_6_months", tr), "خلال 6 شهور");
  assert.equal(buyRequestDeliveryLabel("2027-12-31", tr), "قبل 2027-12");
  assert.equal(buyRequestDeliveryLabel("junk", tr), "");
});

test("a saved value outside the list is offered so opening the form keeps it", () => {
  const values = getBuyRequestDeliveryOptions(tr, "2027-12-31").map((option) => option.value);
  assert.equal(values.at(-1), "2027-12-31");
  assert.deepEqual(
    getBuyRequestDeliveryOptions(tr, "ready").map((option) => option.value),
    ["ready", "less_than_1_year", "less_than_2_years", "less_than_3_years", "less_than_4_years"],
  );
});

test("the form offers five delivery choices: ready, then within 1 to 4 years", () => {
  assert.deepEqual(getBuyRequestDeliveryOptions(tr, "").map((option) => option.value), ["ready", "less_than_1_year", "less_than_2_years", "less_than_3_years", "less_than_4_years"]);
});

test("an older saved 5-year window stays as a sixth choice", () => {
  const values = getBuyRequestDeliveryOptions(tr, "less_than_5_years").map((option) => option.value);
  assert.deepEqual(values, [...["ready", "less_than_1_year", "less_than_2_years", "less_than_3_years", "less_than_4_years"], "less_than_5_years"]);
});
