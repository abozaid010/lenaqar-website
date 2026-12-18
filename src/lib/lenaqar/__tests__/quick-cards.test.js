/**
 * Quick-pick home cards: data rules, ?card= parsing, prefill and the CRM line.
 * node --test src/lib/lenaqar/__tests__/quick-cards.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";

import {
  QUICK_CARDS,
  QUICK_CARD_GROUPS,
  applyQuickCard,
  quickCardBySlug,
  quickCardFromSearch,
  quickCardProjectAr,
  quickCardRows,
  quickCardValues,
  removeQuickCard,
  sourceCardLine,
  splitSourceCard,
} from "../quick-cards.js";
import {
  buildPublicBuyRequirement,
  buyerNoteFromLoaded,
  formFromBuiltRequirement,
} from "../buy-request-payload.js";
import {
  DEFAULT_REQUEST_PLACES,
  hasDistrictInCity,
  isChipSelected,
} from "../request-places.js";
import { homeLandingMode, isCampaignLanding } from "../home-landing.js";
import { BUILDING_TYPE_VALUES } from "../../../data/constants.js";
import { BUY_REQUEST_DELIVERY_VALUES } from "../buy-request-delivery.js";

const emptyForm = () => ({
  paymentMode: "",
  places: [],
  buildingType: "",
  roomsCount: "",
  max_price: "",
  downPayment: "",
  monthlyInstallment: "",
  deliveryDate: "",
  notes: "",
  precise_location: false,
  floor_types: [],
});

test("six cards in two groups, unique slugs, every field the config promises", () => {
  assert.equal(QUICK_CARDS.length, 6);
  assert.deepEqual(
    QUICK_CARD_GROUPS.map((group) => QUICK_CARDS.filter((card) => card.group === group.id).length),
    [5, 1],
  );
  assert.equal(new Set(QUICK_CARDS.map((card) => card.slug)).size, 6);
  for (const card of QUICK_CARDS) {
    assert.match(card.slug, /^[a-z0-9-]+$/);
    assert.ok(card.name_ar && card.area && card.source, card.slug);
    assert.ok(BUILDING_TYPE_VALUES.includes(card.unit_type), card.slug);
    assert.ok(card.places.length && card.places.every((place) => place.city), card.slug);
    // The district comes first, so its chip lights up.
    assert.ok(card.places[0].district && !card.places[0].project, card.slug);
    assert.ok(Number.isInteger(card.bedrooms) && card.bedrooms > 0, card.slug);
    assert.ok(card.image?.startsWith("/images/quick-cards/"), card.slug);
    // A number is a positive whole number with a source date, or null — never a guess.
    for (const key of ["max_price", "down_payment"]) {
      const value = card[key];
      assert.ok(value === null || (Number.isInteger(value) && value > 0), `${card.slug}.${key}`);
    }
    if (card.max_price != null) {
      assert.match(card.date, /^\d{4}-\d{2}-\d{2}$/);
      assert.ok(card.down_payment == null || card.down_payment < card.max_price, card.slug);
    }
  }
  for (const group of QUICK_CARD_GROUPS) {
    assert.ok(BUY_REQUEST_DELIVERY_VALUES.includes(group.deliveryDate), group.id);
  }
});

test("?card= picks a known card; anything else is ignored", () => {
  assert.equal(quickCardFromSearch("?card=sodic-east"), "sodic-east");
  assert.equal(
    quickCardFromSearch("?utm_source=facebook&utm_content=ad33&card=district-5&fbclid=x"),
    "district-5",
  );
  assert.equal(quickCardFromSearch("?card=%20SODIC-East%20"), "sodic-east");
  assert.equal(quickCardFromSearch("?card=unknown"), "");
  assert.equal(quickCardFromSearch("?card="), "");
  assert.equal(quickCardFromSearch(""), "");
  assert.equal(quickCardFromSearch(undefined), "");
  assert.equal(quickCardBySlug("nope"), null);
});

test("?card= keeps the ad landing as it was: the dialog opens, utm still counts", () => {
  const search = "?utm_source=facebook&utm_content=ad33&card=sodic-east";
  assert.equal(homeLandingMode({ hash: "#buy-request", search, seen: false }), "dialog");
  assert.equal(isCampaignLanding(search), true);
  assert.equal(isCampaignLanding("?card=sodic-east"), false);
});

test("rows: the default order, and a linked card first", () => {
  const plain = quickCardRows();
  assert.deepEqual(plain.map((group) => group.id), ["ready", "four_years"]);
  assert.equal(plain[0].cards[0].slug, "sodic-east");

  const linked = quickCardRows("el-patio-oro");
  assert.equal(linked[0].cards[0].slug, "el-patio-oro");
  assert.equal(linked[0].cards.length, 5);

  const later = quickCardRows("sodic-east-vale");
  assert.deepEqual(later.map((group) => group.id), ["four_years", "ready"]);
  assert.equal(later[0].cards[0].slug, "sodic-east-vale");
  assert.equal(quickCardRows("unknown")[0].id, "ready");
});

test("a card fills district, compound, type, bedrooms, payment, delivery, price and down payment", () => {
  const card = quickCardBySlug("sodic-east");
  const { form, filled } = applyQuickCard(emptyForm(), card);
  assert.deepEqual(form.places, [
    { city: "cairo", district: "new heliopolis" },
    { city: "cairo", district: "new heliopolis", project: "sodic east" },
  ]);
  assert.equal(form.buildingType, "apartment");
  assert.equal(form.roomsCount, "2");
  assert.equal(form.paymentMode, "installment");
  assert.equal(form.deliveryDate, "ready");
  assert.equal(form.max_price, "15782000");
  assert.equal(form.downPayment, "789100");
  assert.equal(form.source_card, "sodic-east");
  assert.equal(filled.slug, "sodic-east");
  // The filled form is a valid request as it stands.
  const built = buildPublicBuyRequirement({ ...form, criteria: false });
  assert.equal(built.ok, true);
  assert.equal(built.requirement.max_price, 15782000);
  assert.equal(built.requirement.downPayment, 789100);
  assert.equal(built.requirement.roomsCount, 2);
});

test("a card without a down payment leaves that field to the buyer", () => {
  const card = quickCardBySlug("bloomfields");
  assert.equal(quickCardValues(card).downPayment, undefined);
  const { form } = applyQuickCard(emptyForm(), card);
  assert.equal(form.max_price, "11760000");
  assert.equal(form.downPayment, "");
  assert.equal(form.deliveryDate, "ready");
  assert.deepEqual(form.places, [
    { city: "new cairo", district: "mostaqbal city" },
    { city: "cairo", project: "bloomfields" },
  ]);
});

test("the 4-year card: the form's within-5-years pill, its district only", () => {
  const { form } = applyQuickCard(emptyForm(), quickCardBySlug("sodic-east-vale"));
  assert.equal(form.deliveryDate, "less_than_5_years");
  assert.equal(form.roomsCount, "1");
  assert.equal(form.max_price, "9736000");
  assert.equal(form.downPayment, "486800");
  assert.deepEqual(form.places, [{ city: "new cairo", district: "mostaqbal city" }]);
  assert.equal(buildPublicBuyRequirement(form).ok, true);
});

test("tapping the card again takes back only what it filled", () => {
  const start = { ...emptyForm(), notes: "قريب من المدارس", places: [{ city: "new cairo", district: "madinaty" }] };
  const { form, filled } = applyQuickCard(start, quickCardBySlug("district-5"));
  // The visitor changed the budget after the tap: their number stays.
  const edited = { ...form, max_price: 18000000 };
  const back = removeQuickCard(edited, filled);
  assert.equal(back.max_price, 18000000);
  assert.equal(back.buildingType, "");
  assert.equal(back.roomsCount, "");
  assert.equal(back.paymentMode, "");
  assert.equal(back.downPayment, "");
  assert.equal(back.deliveryDate, "");
  assert.equal(back.source_card, "");
  assert.equal(back.notes, "قريب من المدارس");
  assert.deepEqual(back.places, [{ city: "new cairo", district: "madinaty" }]);

  // Untouched: everything returns to the form before the tap.
  const clean = removeQuickCard(form, filled);
  assert.deepEqual(clean.places, start.places);
  assert.equal(clean.max_price, "");
});

test("a place already covered by a picked city is not added, and not removed later", () => {
  const start = { ...emptyForm(), places: [{ city: "new cairo" }] };
  const { form, filled } = applyQuickCard(start, quickCardBySlug("district-5"));
  assert.deepEqual(form.places, [{ city: "new cairo" }]);
  assert.deepEqual(filled.places, []);
  assert.deepEqual(removeQuickCard(form, filled).places, [{ city: "new cairo" }]);
});

test("a district the buyer already picked stays when the card goes", () => {
  const start = { ...emptyForm(), places: [{ city: "new cairo", district: "fifth settlement" }] };
  const { form, filled } = applyQuickCard(start, quickCardBySlug("district-5"));
  assert.equal(form.places.length, 2);
  assert.deepEqual(removeQuickCard(form, filled).places, start.places);
});

test("the city chip shows a district of its city is picked", () => {
  const { form } = applyQuickCard(emptyForm(), quickCardBySlug("district-5"));
  const chip = (key) => DEFAULT_REQUEST_PLACES.find((place) => place.labelKey === key);
  assert.equal(hasDistrictInCity(form.places, chip("newCairo")), true);
  assert.equal(isChipSelected(form.places, chip("fifthSettlement")), true);
  assert.equal(hasDistrictInCity(form.places, chip("cairo")), false);
  assert.equal(hasDistrictInCity(form.places, chip("fifthSettlement")), false);
  // A compound alone does not light its city.
  assert.equal(hasDistrictInCity([{ city: "cairo", project: "bloomfields" }], chip("cairo")), false);
});

test("switching cards: the first card's values go, the second card's come", () => {
  const first = applyQuickCard(emptyForm(), quickCardBySlug("district-5"));
  const second = applyQuickCard(removeQuickCard(first.form, first.filled), quickCardBySlug("new-garden-city"));
  assert.equal(second.form.places.length, 2);
  assert.equal(second.form.places[1].project, "new garden city");
  assert.equal(second.form.max_price, "10278000");
  assert.equal(second.form.source_card, "new-garden-city");
});

test("no card: the request is exactly what it was", () => {
  const form = {
    ...emptyForm(),
    places: [{ city: "new cairo", district: "fifth settlement" }],
    buildingType: "apartment",
    paymentMode: "cash",
    max_price: "5000000",
    notes: "دور أرضي",
  };
  const built = buildPublicBuyRequirement(form);
  assert.equal(built.ok, true);
  assert.deepEqual(built.requirement.additionalFeatures, ["دور أرضي"]);
});

test("the card travels as a private note line, never as the buyer's words", () => {
  assert.equal(sourceCardLine("sodic-east"), "source_card=sodic-east");
  assert.equal(sourceCardLine("evil<script>"), "");

  const { form } = applyQuickCard({ ...emptyForm(), notes: "عايز فيو" }, quickCardBySlug("sodic-east"));
  const built = buildPublicBuyRequirement(form);
  assert.equal(built.ok, true);
  assert.deepEqual(built.requirement.additionalFeatures, ["عايز فيو", "source_card=sodic-east"]);

  // The server re-validates the built requirement: the line survives, the note stays clean.
  const again = formFromBuiltRequirement(built.requirement);
  assert.equal(again.notes, "عايز فيو");
  assert.equal(again.source_card, "sodic-east");
  assert.deepEqual(buildPublicBuyRequirement(again).requirement.additionalFeatures, [
    "عايز فيو",
    "source_card=sodic-east",
  ]);

  // Card only, no note.
  const bare = buildPublicBuyRequirement(applyQuickCard(emptyForm(), quickCardBySlug("district-5")).form);
  assert.deepEqual(bare.requirement.additionalFeatures, ["source_card=district-5"]);

  // An unknown slug is dropped, not forwarded.
  const forged = buildPublicBuyRequirement({ ...form, source_card: "x=1" });
  assert.deepEqual(forged.requirement.additionalFeatures, ["عايز فيو"]);

  // Read back for an edit: the buyer sees only their own words.
  assert.equal(buyerNoteFromLoaded({ additionalFeatures: ["عايز فيو", "source_card=sodic-east"] }), "عايز فيو");
  assert.deepEqual(splitSourceCard(["source_card=sodic-east"]), { own: [], slug: "sodic-east" });
  assert.deepEqual(splitSourceCard(null), { own: [], slug: "" });
});

test("a card's project has an Arabic label before the project list loads", () => {
  assert.equal(quickCardProjectAr("district 5"), "ديستركت 5");
  assert.equal(quickCardProjectAr("Al Patio Oro"), "الباتيو أورو");
  assert.equal(quickCardProjectAr("madinaty"), "");
  assert.equal(quickCardProjectAr(undefined), "");
});
