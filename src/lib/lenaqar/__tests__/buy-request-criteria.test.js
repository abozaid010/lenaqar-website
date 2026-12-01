/**
 * Buy request criteria (Required box + payment_method), Level 1 contract: the form sends
 * exactly what the buyer entered, in the shape the backend accepts. Run with:
 * node --test src/lib/lenaqar/__tests__/buy-request-criteria.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  buildPublicBuyRequirement,
  buyerNoteFromLoaded,
  formFromBuiltRequirement,
} from "../buy-request-payload.js";
import {
  CRITERIA_DEFAULT_REQUIRED,
  CRITERIA_NAMES,
  REQUIRED_HINT_KEY,
  REQUIRED_HINT_MAX,
  SITE_CRITERIA_ENABLED,
  cleanCriteriaList,
  criteriaModeLists,
  loadedModesFrom,
  resolveCriteriaEnabled,
  roomsRequiredFrom,
  takeRequiredHint,
} from "../buy-request-criteria.js";
import { BUY_REQUEST_DELIVERY_VALUES } from "../buy-request-delivery.js";
import { cleanDraft } from "../request-draft.js";

const PLACES = [
  { city: "new cairo", district: "madinaty" },
  { city: "cairo", district: "el shorouk city" },
];

/** What a buyer typed: every field the form asks, installment. */
const INSTALLMENT = {
  places: PLACES,
  precise_location: true,
  buildingType: "apartment",
  roomsCount: "3",
  paymentMode: "installment",
  max_price: "4,250,000",
  downPayment: "850000",
  monthlyInstallment: "37,500",
  deliveryDate: "less_than_5_years",
  notes: "قريبة من المدارس",
};

const CASH = {
  places: PLACES,
  buildingType: "villa",
  roomsCount: "4",
  paymentMode: "cash",
  max_price: "12000000",
};

const EXPECTED_INSTALLMENT = {
  purpose: "buy",
  buildingType: "apartment",
  city: "new cairo",
  district: "madinaty",
  preferred_locations: [
    { city: "new cairo", district: "madinaty", sub_district: null, project: null },
    { city: "cairo", district: "el shorouk city", sub_district: null, project: null },
  ],
  precise_location: true,
  roomsCount: 3,
  max_price: 4250000,
  downPayment: 850000,
  monthlyInstallment: 37500,
  deliveryDate: "less_than_5_years",
  additionalFeatures: ["قريبة من المدارس"],
};

const built = (form) => {
  const result = buildPublicBuyRequirement(form);
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  return result.requirement;
};

/** The server action re-validates what the dialog built (`buy-request.server.js:74`). */
const revalidated = (requirement) => built(formFromBuiltRequirement(requirement));

test("feature off: payload is exactly what it was (no new keys, even with a tick)", () => {
  const req = built({ ...INSTALLMENT, roomsRequired: true });
  assert.deepEqual(req, EXPECTED_INSTALLMENT);
  for (const key of ["payment_method", "required_fields", "preferred_fields"]) {
    assert.equal(key in req, false, key);
  }
  assert.deepEqual(revalidated(req), EXPECTED_INSTALLMENT);
});

test("feature on, nothing ticked: only payment_method is added", () => {
  const req = built({ ...INSTALLMENT, criteria: true });
  assert.deepEqual(req, { ...EXPECTED_INSTALLMENT, payment_method: "installment" });
});

test("feature on, no payment mode and no tick: byte-identical to feature off", () => {
  const form = { ...INSTALLMENT, paymentMode: "", downPayment: "", monthlyInstallment: "", deliveryDate: "" };
  assert.equal(
    JSON.stringify(built({ ...form, criteria: true })),
    JSON.stringify(built(form)),
  );
});

test("feature on, bedrooms ticked: required_fields is rooms, nothing else is sent", () => {
  const req = built({ ...INSTALLMENT, criteria: true, roomsRequired: true });
  assert.deepEqual(req, {
    ...EXPECTED_INSTALLMENT,
    payment_method: "installment",
    required_fields: ["rooms"],
  });
  // Defaults (price, down payment, type, delivery) are never sent.
  assert.equal("preferred_fields" in req, false);
});

test("entered values are sent as entered: '3+' is 3, the budget is the typed figure", () => {
  const req = built({ ...INSTALLMENT, criteria: true, roomsRequired: true });
  assert.equal(req.roomsCount, 3);
  assert.equal(req.max_price, 4250000);
  assert.equal("min_price" in req, false, "no client-side budget range");
  assert.equal(req.downPayment, 850000);
  assert.equal(req.monthlyInstallment, 37500);
  assert.equal(req.deliveryDate, "less_than_5_years");
});

test("cash: payment_method cash and delivery stays ready", () => {
  const req = built({ ...CASH, criteria: true, roomsRequired: true });
  assert.equal(req.payment_method, "cash");
  assert.equal(req.deliveryDate, "ready");
  assert.deepEqual(req.required_fields, ["rooms"]);
  assert.equal("downPayment" in req, false);
});

test("a tick without bedrooms is never sent", () => {
  const req = built({ ...INSTALLMENT, roomsCount: "", criteria: true, roomsRequired: true });
  assert.equal("required_fields" in req, false);
  assert.equal("roomsCount" in req, false);
});

test("whitelist: unknown keys are still dropped with the feature on", () => {
  const req = built({
    ...INSTALLMENT,
    criteria: true,
    roomsRequired: true,
    client_id: "x",
    user_id: "y",
    score: { a: 1 },
    finishingType: "finished",
  });
  for (const key of ["client_id", "user_id", "score", "finishingType", "criteria", "roomsRequired", "loadedModes", "resendModes"]) {
    assert.equal(key in req, false, key);
  }
});

test("server re-validation keeps payment_method and required_fields (dropped-notes class)", () => {
  const first = built({ ...INSTALLMENT, criteria: true, roomsRequired: true });
  assert.deepEqual(revalidated(first), first);
  const cash = built({ ...CASH, criteria: true });
  assert.deepEqual(revalidated(cash), cash);
  // Re-validating twice changes nothing.
  assert.deepEqual(revalidated(revalidated(first)), first);
});

test("server re-validation cannot add criteria a client never sent", () => {
  const plain = built(INSTALLMENT);
  const again = formFromBuiltRequirement(plain);
  assert.equal(again.criteria, undefined);
  assert.deepEqual(built(again), plain);
});

test("re-validation drops unknown criterion names", () => {
  const req = revalidated({ ...EXPECTED_INSTALLMENT, required_fields: ["rooms", "Rooms", "hack", "PRICE"] });
  assert.deepEqual(req.required_fields, ["price", "rooms"]);
});

test("returning buyer: the stored tick comes back; unticking sends an empty list", () => {
  const stored = { ...EXPECTED_INSTALLMENT, payment_method: "installment", required_fields: ["rooms"] };
  assert.equal(roomsRequiredFrom(stored), true);
  const loadedModes = loadedModesFrom(stored);
  // Unchanged: nothing about modes is sent.
  const same = built({ ...INSTALLMENT, criteria: true, roomsRequired: true, loadedModes });
  assert.equal("required_fields" in same, false);
  // Unticked: the stored list is replaced by an empty one.
  const untick = built({ ...INSTALLMENT, criteria: true, roomsRequired: false, loadedModes });
  assert.deepEqual(untick.required_fields, []);
  assert.equal("preferred_fields" in untick, false);
  assert.deepEqual(revalidated(untick).required_fields, []);
});

test("a criterion set elsewhere (agent, CRM) is kept when the buyer ticks rooms", () => {
  const loadedModes = { required: ["finishing"], preferred: ["delivery"] };
  const req = built({ ...INSTALLMENT, criteria: true, roomsRequired: true, loadedModes });
  assert.deepEqual(req.required_fields, ["finishing", "rooms"]);
  assert.equal("preferred_fields" in req, false, "unchanged list is not resent");
});

test("ticking rooms takes it out of a stored preferred list", () => {
  const lists = criteriaModeLists({
    roomsRequired: true,
    roomsCount: 2,
    loadedModes: { required: [], preferred: ["rooms", "view"] },
  });
  assert.deepEqual(lists, { required_fields: ["rooms"], preferred_fields: ["view"] });
});

test("criteria names and defaults match the backend (requirement_criteria.py)", () => {
  assert.deepEqual([...CRITERIA_NAMES], [
    "price", "down_payment", "property_type", "delivery", "unit_source",
    "rooms", "area", "bathrooms", "floor", "view", "finishing", "furnishing",
  ]);
  assert.deepEqual([...CRITERIA_DEFAULT_REQUIRED], [
    "price", "down_payment", "property_type", "delivery", "unit_source",
  ]);
  assert.equal(CRITERIA_DEFAULT_REQUIRED.includes("rooms"), false);
  assert.deepEqual(cleanCriteriaList(["Rooms", "rooms", " price ", 3, null]), ["price", "rooms"]);
});

test("delivery tokens are the canonical list shared with the backend and the CRM", () => {
  assert.deepEqual([...BUY_REQUEST_DELIVERY_VALUES], [
    "ready",
    "less_than_1_year",
    "less_than_2_years",
    "less_than_3_years",
    "less_than_4_years",
    "less_than_5_years",
  ]);
  for (const token of BUY_REQUEST_DELIVERY_VALUES) {
    const req = built({ ...INSTALLMENT, deliveryDate: token, criteria: true });
    assert.equal(req.deliveryDate, token);
    assert.equal(revalidated(req).deliveryDate, token);
  }
  // A legacy alias is written as the canonical token, never as itself.
  assert.equal(built({ ...INSTALLMENT, deliveryDate: "delivered" }).deliveryDate, "ready");
});

test("the flag is a code constant, off; ?criteria=1 turns it on for one visit", () => {
  assert.equal(SITE_CRITERIA_ENABLED, false);
  assert.equal(resolveCriteriaEnabled(), false);
  assert.equal(resolveCriteriaEnabled({ search: "?criteria=1" }), true);
  assert.equal(resolveCriteriaEnabled({ search: "?x=1&criteria=1" }), true);
  assert.equal(resolveCriteriaEnabled({ siteValue: true, search: "?criteria=0" }), false);
  assert.equal(resolveCriteriaEnabled({ search: "?criteria=yes" }), false);
});

test("the flag is never read from an environment variable", () => {
  const source = readFileSync(new URL("../buy-request-criteria.js", import.meta.url), "utf8");
  assert.equal(/process\.env/.test(source), false);
  const example = readFileSync(new URL("../../../../.env.example", import.meta.url), "utf8");
  assert.equal(/CRITERIA/.test(example), false);
});

test("the explanation toast is shown the first 3 ticks only", () => {
  const store = new Map();
  const storage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
  };
  const shown = Array.from({ length: 5 }, () => takeRequiredHint(storage));
  assert.deepEqual(shown, [true, true, true, false, false]);
  assert.equal(store.get(REQUIRED_HINT_KEY), String(REQUIRED_HINT_MAX));
  assert.equal(takeRequiredHint(null), true);
  const blocked = { getItem: () => { throw new Error("blocked"); } };
  assert.equal(takeRequiredHint(blocked), true);
});

test("the draft keeps the tick only with a bedroom count", () => {
  assert.equal(cleanDraft({ form: { roomsCount: "3", roomsRequired: true } }).form.roomsRequired, true);
  assert.equal(cleanDraft({ form: { roomsRequired: true, notes: "x" } }).form.roomsRequired, false);
  // A tick alone is not a draft.
  assert.equal(cleanDraft({ form: { roomsRequired: true } }), null);
  assert.equal(cleanDraft({ form: { roomsRequired: false } }), null);
});

test("PR #86 review: a restored draft keeps an untick over a saved tick", () => {
  const saved = { roomsCount: "3", roomsRequired: true, loadedModes: { required: ["rooms"], preferred: [] } };
  const draft = cleanDraft({ form: { roomsCount: "3", roomsRequired: false } });
  assert.equal(draft.form.roomsRequired, false);
  // The dialog restores with `{ ...saved, ...draft.form }`.
  const restored = { ...INSTALLMENT, ...saved, ...draft.form, criteria: true };
  assert.equal(restored.roomsRequired, false);
  assert.deepEqual(built(restored).required_fields, []);
});

test("PR #86 review: un-picking a saved payment method sends an explicit clear", () => {
  const unpicked = {
    ...INSTALLMENT,
    paymentMode: "",
    downPayment: "",
    monthlyInstallment: "",
    deliveryDate: "",
    criteria: true,
    loadedPaymentMethod: "cash",
  };
  const req = built(unpicked);
  assert.equal("payment_method" in req, true);
  assert.equal(req.payment_method, null);
  assert.equal("loadedPaymentMethod" in req, false);
  // The server re-validation keeps the clear (JSON keeps null).
  const again = revalidated(JSON.parse(JSON.stringify(req)));
  assert.equal(again.payment_method, null);
  assert.deepEqual(again, req);
});

test("no clear is sent when nothing was saved, or with the feature off", () => {
  const none = { ...INSTALLMENT, paymentMode: "", downPayment: "", monthlyInstallment: "", deliveryDate: "" };
  assert.equal("payment_method" in built({ ...none, criteria: true }), false);
  assert.equal("payment_method" in built({ ...none, loadedPaymentMethod: "cash" }), false);
  // Keeping the saved choice sends it, never a clear.
  assert.equal(built({ ...CASH, criteria: true, loadedPaymentMethod: "cash" }).payment_method, "cash");
});

test("returning buyer: the note comes back exactly as typed, from additionalFeatures", () => {
  const typed = "قريبة من المدارس\nدور أول أو تاني";
  const stored = built({ ...INSTALLMENT, notes: typed });
  assert.deepEqual(stored.additionalFeatures, [typed]);
  // Readback carries the buyer's own note and the public (filtered) text.
  const loaded = { ...stored, notes: "قريبة من المدارس" };
  assert.equal(buyerNoteFromLoaded(loaded), typed);
  // Re-submitting the prefilled note stores the same words.
  assert.deepEqual(built({ ...INSTALLMENT, notes: buyerNoteFromLoaded(loaded) }).additionalFeatures, [typed]);
});

test("returning buyer: without their own note the public notes text is the fallback", () => {
  assert.equal(buyerNoteFromLoaded({ notes: " ملاحظة " }), "ملاحظة");
  assert.equal(buyerNoteFromLoaded({ additionalFeatures: ["", "  "], notes: "x" }), "x");
  assert.equal(buyerNoteFromLoaded({ additional_features: "y" }), "y");
  assert.equal(buyerNoteFromLoaded(null), "");
});
