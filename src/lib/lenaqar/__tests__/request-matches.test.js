/**
 * Match page helpers. Run with:
 * node --test src/lib/lenaqar/__tests__/request-matches.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";

import {
  isRequestNotFound,
  matchInfo,
  requestSuggestion,
  requestSummary,
  unknownFields,
  withoutShown,
} from "../request-matches.js";
import { toPublicOpportunity } from "../to-public-opportunity.js";

test("a unit without a near-miss label is a match", () => {
  assert.deepEqual(matchInfo({ code: "A" }), { kind: "match" });
  assert.deepEqual(matchInfo(null), { kind: "match" });
});

test("a near miss says which rule it breaks and by how much", () => {
  assert.deepEqual(
    matchInfo({ match_kind: "closest", miss: "over_price_cap", over_by: { total_price: 150000 } }),
    { kind: "closest", badges: [{ labelKey: "overPrice", amount: 150000 }] },
  );
  assert.deepEqual(
    matchInfo({ match_kind: "closest", miss: "over_down_payment_cap", over_by: { down_payment: 50000 } }),
    { kind: "closest", badges: [{ labelKey: "overDownPayment", amount: 50000 }] },
  );
  assert.deepEqual(matchInfo({ match_kind: "closest", miss: "location_mismatch", over_by: {} }), {
    kind: "closest",
    badges: [{ labelKey: "location", amount: null }],
  });
  assert.equal(matchInfo({ match_kind: "closest", miss: "after_delivery_deadline" }).badges[0].labelKey, "delivery");
});

test("a money label without an amount, or an unknown rule, falls back to the plain label", () => {
  const plain = { kind: "closest", badges: [{ labelKey: "other", amount: null }] };
  assert.deepEqual(matchInfo({ match_kind: "closest", miss: "over_price_cap", over_by: {} }), plain);
  assert.deepEqual(matchInfo({ match_kind: "closest", miss: "over_price_cap" }), plain);
  assert.deepEqual(matchInfo({ match_kind: "closest", miss: "something_new" }), plain);
});

test("request summary keeps what the buyer stated and nothing else", () => {
  const summary = requestSummary({
    purpose: "buy",
    max_price: 4500000,
    min_price: 3375000,
    roomsCount: 3,
    preferred_property_types: ["apartment", ""],
    preferred_locations: [
      { city: "new cairo", district: null, sub_district: null, project: null },
      { city: "cairo", district: "el shorouk city", sub_district: null, project: null },
    ],
  });
  assert.deepEqual(summary, {
    places: [{ city: "new cairo" }, { city: "cairo", district: "el shorouk city" }],
    propertyTypes: ["apartment"],
    maxPrice: 4500000,
    downPayment: null,
    rooms: 3,
  });
  assert.deepEqual(requestSummary(null), {
    places: [],
    propertyTypes: [],
    maxPrice: null,
    downPayment: null,
    rooms: null,
  });
});

test("a 404 is 'request not found' only when the backend says so", () => {
  // Production error shape (seen live 2026-11-19) and the bare FastAPI shape.
  assert.equal(
    isRequestNotFound({ status: false, code: 404, error_message: "Request not found" }),
    true,
  );
  assert.equal(isRequestNotFound({ detail: "Request not found" }), true);
  // A backend without the route answers a generic 404: the request may well exist.
  assert.equal(isRequestNotFound({ detail: "Not Found" }), false);
  assert.equal(isRequestNotFound({ error_message: "Unit not found" }), false);
  assert.equal(isRequestNotFound(null), false);
});

test("a later handover says by how many months", () => {
  assert.deepEqual(
    matchInfo({
      match_kind: "closest",
      miss: "after_delivery_deadline",
      trade_offs: [{ kind: "late_delivery", delay_days: 245 }],
    }),
    { kind: "closest", badges: [{ labelKey: "delivery", amount: null, months: 8 }] },
  );
  assert.equal(
    matchInfo({
      match_kind: "closest",
      miss: "after_delivery_deadline",
      trade_offs: [{ kind: "late_delivery", delay_days: 3 }],
    }).badges[0].months,
    1,
  );
});

test("a unit both elsewhere and later discloses both trade-offs", () => {
  assert.deepEqual(
    matchInfo({
      match_kind: "closest",
      miss: "location_mismatch",
      trade_offs: [
        { kind: "outside_location", city: "new cairo", district: "fifth settlement", project: null },
        { kind: "late_delivery", delay_days: 365 },
      ],
    }),
    {
      kind: "closest",
      badges: [
        { labelKey: "location", amount: null },
        { labelKey: "delivery", amount: null, months: 12 },
      ],
    },
  );
});

test("fields the listing does not state are named, in a fixed order", () => {
  assert.deepEqual(unknownFields({ unknown: ["rooms", "delivery", "sub_district"] }), ["delivery", "rooms"]);
  assert.deepEqual(unknownFields({}), []);
});

test("the suggestion keeps only a change the page can say", () => {
  assert.deepEqual(requestSuggestion({ field: "max_price", value: 4800000, unlocks: 2 }), {
    labelKey: "maxPrice",
    value: 4800000,
    isMoney: true,
    count: 2,
  });
  assert.deepEqual(requestSuggestion({ field: "precise_location", value: false, unlocks: 3 }), {
    labelKey: "preciseLocation",
    value: null,
    isMoney: false,
    count: 3,
  });
  assert.equal(requestSuggestion({ field: "max_price", value: 1, unlocks: 0 }), null);
  assert.equal(requestSuggestion({ field: "unknown_field", value: 1, unlocks: 1 }), null);
  assert.equal(requestSuggestion(null), null);
});

// Backend PR LENAAI-Agent #356 (2026-12-03): `fallback` units top the list up to three.
const fallbackUnit = (fields) => ({ code: "F1", match_kind: "fallback", ...fields });

test("a fallback says why it is shown, one role per backend label", () => {
  const roles = {
    closest_to_plan: "closestToPlan",
    cheapest_cash_resale: "cheapestCash",
    cheapest_developer: "cheapestDeveloper",
    more_in_place: "moreInPlace",
  };
  for (const [role, key] of Object.entries(roles)) {
    assert.deepEqual(matchInfo(fallbackUnit({ role, misses: [] })), { kind: "fallback", role: key, badges: [] });
  }
  // A role this page has no words for gets no role badge, never a wrong one.
  assert.equal(matchInfo(fallbackUnit({ role: "brand_new_role" })).role, null);
  assert.equal(matchInfo(fallbackUnit({})).role, null);
});

test("a fallback's money misses say how far above the buyer's figure", () => {
  const info = matchInfo(
    fallbackUnit({
      role: "closest_to_plan",
      misses: [
        { field: "price", status: "fail", wanted: 3000000, actual: 3315000, over_by: 315000 },
        { field: "down_payment", status: "fail", wanted: 1000000, actual: 1657000 },
        { field: "monthly", status: "fail", wanted: 15000, actual: 22000 },
      ],
    }),
  );
  assert.deepEqual(info.badges, [
    { labelKey: "overPrice", amount: 315000 },
    { labelKey: "overDownPayment", amount: 657000 },
    { labelKey: "overMonthly", amount: 7000 },
  ]);
});

test("a money miss without a usable figure keeps a plain label, never a broken sentence", () => {
  const info = matchInfo(
    fallbackUnit({ misses: [{ field: "price", wanted: 3000000 }, { field: "monthly", wanted: 0, actual: 9000 }] }),
  );
  assert.deepEqual(info.badges, [
    { labelKey: "overPricePlain", amount: null },
    { labelKey: "overMonthlyPlain", amount: null },
  ]);
});

test("a fallback's late handover says by how many months, from delay_days or the two dates", () => {
  assert.deepEqual(
    matchInfo(fallbackUnit({ misses: [{ field: "delivery", delay_days: 245, wanted: "2027-12-03", actual: "2028-08-04" }] }))
      .badges,
    [{ labelKey: "delivery", amount: null, months: 8 }],
  );
  assert.deepEqual(
    matchInfo(fallbackUnit({ misses: [{ field: "delivery", wanted: "2027-12-03", actual: "2029-12-03" }] })).badges,
    [{ labelKey: "delivery", amount: null, months: 24 }],
  );
  assert.deepEqual(matchInfo(fallbackUnit({ misses: [{ field: "delivery" }] })).badges, [
    { labelKey: "delivery", amount: null },
  ]);
});

test("fewer rooms or a smaller area is said only when the unit is below the buyer's floor", () => {
  assert.deepEqual(
    matchInfo(
      fallbackUnit({
        misses: [
          { field: "rooms", wanted: { min: 3, max: 3 }, actual: 2 },
          { field: "area", wanted: 150, actual: 120 },
        ],
      }),
    ).badges,
    [
      { labelKey: "rooms", amount: null },
      { labelKey: "area", amount: null },
    ],
  );
  assert.deepEqual(
    matchInfo(fallbackUnit({ misses: [{ field: "rooms", wanted: { min: 2, max: 2 }, actual: 4 }] })).badges,
    [{ labelKey: "roomsDiffers", amount: null }],
  );
  assert.deepEqual(
    matchInfo(fallbackUnit({ misses: [{ field: "finishing", wanted: "fully finished", actual: "core" }] })).badges,
    [{ labelKey: "finishingDiffers", amount: null }],
  );
});

test("a fallback outside the buyer's place says so, and no label shows twice", () => {
  const info = matchInfo(
    fallbackUnit({
      role: "more_in_place",
      misses: [
        { field: "delivery", delay_days: 365 },
        { field: "something_new", wanted: 1, actual: 2 },
      ],
      trade_offs: [
        { kind: "late_delivery", delay_days: 365 },
        { kind: "outside_location", city: "cairo", district: "badr city", project: null },
      ],
    }),
  );
  assert.deepEqual(info, {
    kind: "fallback",
    role: "moreInPlace",
    badges: [
      { labelKey: "delivery", amount: null, months: 12 },
      { labelKey: "location", amount: null },
    ],
  });
});

test("a unit already shown as a match or closest is not repeated as a fallback", () => {
  const shown = [{ code: "A" }, { code: "B" }];
  assert.deepEqual(withoutShown([{ code: "A" }, { code: "C" }], shown), [{ code: "C" }]);
  assert.deepEqual(withoutShown(undefined, shown), []);
  assert.deepEqual(withoutShown([{ code: "C" }], undefined), [{ code: "C" }]);
});

test("a fallback card never carries the owner's contact details", () => {
  const raw = fallbackUnit({
    code: "ZUDmUXkr",
    project: "Rock Vera",
    city: "cairo",
    district: "el shorouk city",
    totalPrice: 3315000,
    role: "closest_to_plan",
    misses: [{ field: "price", wanted: 3000000, actual: 3315000 }],
    owner_name: "Owner Name",
    owner_phone: "+201000000000",
    ownerPhone: "+201000000000",
    owner_whatsapp: "+201000000000",
    author: "agent@example.com",
    notes: "call the owner after 6pm",
  });
  const card = { ...toPublicOpportunity(raw), match: matchInfo(raw) };
  const payload = JSON.stringify(card);
  assert.equal(card.code, "ZUDmUXkr");
  for (const leaked of ["owner", "+201000000000", "agent@example.com", "call the owner"]) {
    assert.equal(payload.toLowerCase().includes(leaked.toLowerCase()), false, `card leaks ${leaked}`);
  }
});
