/**
 * Quick-pick home cards at the top of the buy-request dialog (owner, 18 Dec 2026).
 * A tap fills the form for the visitor; a second tap takes back only what the card filled.
 * `?card=<slug>` preselects a card (the AD-33 carousel links to these slugs).
 *
 * Numbers come only from the developers' availability sheets the owner received, his research
 * (broker-market-research) and the live AD-33 cards; `source` and `date` say where. A number
 * we do not have stays `null` and the card leaves that field alone. Places are the live catalogue's tokens
 * (/api/lenaqar/catalog-projects, read 18 Dec 2026).
 *
 * Pure (no React, no browser): `node --test` covers it.
 */

import { addPlace, placeKey, removePlace } from "./request-places.js";

export const QUICK_CARD_GROUPS = [
  // Ready to move (جاهز للاستلام).
  { id: "ready", labelKey: "lenaqar.quickCards.groups.ready", deliveryDate: "ready" },
  // Delivery in about 4 years (استلام خلال ~4 سنين): the form's "within 4 years" pill
  // (its card's unit is delivered 30 Jun 2030, inside that window).
  { id: "four_years", labelKey: "lenaqar.quickCards.groups.fourYears", deliveryDate: "less_than_4_years" },
];

/**
 * `places`: the district first (its chip lights up in the place picker), then the compound
 * when the catalogue has it.
 * @typedef {{slug: string, name_ar: string, area: string, group: string, image: string | null, unit_type: string, bedrooms: number | null, max_price: number | null, down_payment: number | null, monthly: number | null, years: number | null, places: object[], source: string, date: string | null}} QuickCard
 */

/** @type {QuickCard[]} */
export const QUICK_CARDS = [
  {
    slug: "sodic-east",
    name_ar: "سوديك إيست",
    area: "هليوبوليس الجديدة",
    group: "ready",
    // AD-33 card 3. A developer render, not a photo.
    image: "/images/quick-cards/sodic-east.webp",
    unit_type: "apartment",
    bedrooms: 2,
    max_price: 15782000,
    down_payment: 789100,
    // AD-33 card 3: average monthly over 8 years.
    monthly: 156200,
    years: 8,
    places: [
      { city: "cairo", district: "new heliopolis" },
      { city: "cairo", district: "new heliopolis", project: "sodic east" },
    ],
    source: "SODIC sheet SODIC EAST-08M-B19-31 + AD-33 card 3 (125 m², 2 rooms, finished, delivery 30 Dec 2026)",
    date: "2026-11-12",
  },
  {
    slug: "district-5",
    name_ar: "ديستركت 5",
    area: "التجمع الخامس",
    group: "ready",
    image: "/images/quick-cards/district-5.webp",
    unit_type: "apartment",
    bedrooms: 2,
    max_price: 20607000,
    down_payment: 2060700,
    // AD-33 card 1: average monthly over 7 years.
    monthly: 220800,
    years: 7,
    places: [
      { city: "new cairo", district: "fifth settlement" },
      { city: "new cairo", district: "fifth settlement", project: "district 5" },
    ],
    source: "Marakez sheet NHF-15B-33 + AD-33 card 1 (154 m², 2 rooms, semi-finished)",
    date: "2026-12-13",
  },
  {
    slug: "el-patio-oro",
    name_ar: "الباتيو أورو",
    area: "التجمع الخامس",
    group: "ready",
    image: "/images/quick-cards/el-patio-oro.webp",
    unit_type: "apartment",
    bedrooms: 3,
    max_price: 14580000,
    down_payment: 2916000,
    // AD-33 card 2: 20% down, the rest over 4 years.
    monthly: 243000,
    years: 4,
    places: [
      { city: "new cairo", district: "fifth settlement" },
      { city: "new cairo", district: "fifth settlement", project: "al patio oro" },
    ],
    source: "La Vista availability PDF + AD-33 card 2 (164 m², 3 bedrooms, semi-finished, 20% over 4 years)",
    date: "2026-09-01",
  },
  {
    slug: "new-garden-city",
    name_ar: "نيو جاردن سيتي",
    area: "العاصمة الإدارية",
    group: "ready",
    image: "/images/quick-cards/new-garden-city.webp",
    unit_type: "apartment",
    bedrooms: 2,
    max_price: 10278000,
    // Both 5% parts together, as AD-33 card 4 shows it.
    down_payment: 1027800,
    // AD-33 card 4: the 7-year price.
    monthly: 110100,
    years: 7,
    places: [
      { city: "new administrative capital", district: "downtown" },
      { city: "new administrative capital", district: "downtown", project: "new garden city" },
    ],
    source: "City Edge sheet G92A4510 + AD-33 card 4 (131 m², 2 bedrooms, 7-year price)",
    date: "2026-11-10",
  },
  {
    slug: "bloomfields",
    name_ar: "بلوم فيلدز",
    area: "مدينة المستقبل",
    group: "ready",
    // Tatweer Misr render, from the owner's picked photos (Downloads/bloomfields-best).
    image: "/images/quick-cards/bloomfields.webp",
    unit_type: "apartment",
    bedrooms: 2,
    // Lowest handed-over apartment: CR5-B-102, 153 m², core & shell.
    max_price: 11760000,
    // The sheet has payment plans for off-plan units only: needs the owner's number.
    down_payment: null,
    monthly: null,
    years: null,
    places: [
      { city: "new cairo", district: "mostaqbal city" },
      // The catalogue files Bloomfields under Cairo with no district.
      { city: "cairo", project: "bloomfields" },
    ],
    source: "Tatweer Misr 'Bloomfields Availability' sheet (Bloom Inv, Handed-Over rows)",
    date: "2026-12-12",
  },
  {
    slug: "sodic-east-vale",
    name_ar: "سوديك إيست فيل",
    area: "مدينة المستقبل",
    group: "four_years",
    // SODIC render, from the owner's picked photos (Downloads/eastvale-best).
    image: "/images/quick-cards/sodic-east-vale.webp",
    unit_type: "apartment",
    bedrooms: 1,
    // Lowest apartment: ESV-1D-025-44, 1 bed, 70 m², finished, delivery 30 Jun 2030.
    max_price: 9736000,
    // 5% down (research: SODIC East Vale 5% over 8 to 9 years).
    down_payment: 486800,
    // SODIC quotes 8 to 9 years; no monthly amount in the sheet.
    monthly: null,
    years: null,
    // Not in the catalogue yet: the district only.
    places: [{ city: "new cairo", district: "mostaqbal city" }],
    source: "SODIC availability sheet (EASTVALE) + research 02-new-cairo-AUDITED row 143 (5% down)",
    date: "2026-11-12",
  },
];

const BY_SLUG = new Map(QUICK_CARDS.map((card) => [card.slug, card]));

/** The card with this slug, or null. Case and spaces ignored. */
export function quickCardBySlug(slug) {
  const key = String(slug ?? "").trim().toLowerCase();
  return BY_SLUG.get(key) || null;
}

/** Arabic name of a card's catalogue project ("" when no card names it). */
export function quickCardProjectAr(project) {
  const key = String(project ?? "").trim().toLowerCase();
  if (!key) return "";
  return (
    QUICK_CARDS.find((card) => card.places.some((place) => place.project === key))?.name_ar || ""
  );
}

/** `?card=<slug>` of a query string → a known slug, or "". */
export function quickCardFromSearch(search) {
  let params;
  try {
    params = new URLSearchParams(String(search || ""));
  } catch {
    return "";
  }
  return quickCardBySlug(params.get("card"))?.slug || "";
}

/**
 * The groups in display order, each with its cards. A `first` card (the deep link) and its
 * group come first, so the linked home is the first card the visitor sees.
 */
export function quickCardRows(first = "") {
  const lead = quickCardBySlug(first);
  const groups = QUICK_CARD_GROUPS.map((group) => {
    const cards = QUICK_CARDS.filter((card) => card.group === group.id);
    if (lead?.group === group.id) {
      cards.sort((a, b) => (a.slug === lead.slug ? -1 : b.slug === lead.slug ? 1 : 0));
    }
    return { ...group, cards };
  });
  if (lead) groups.sort((a, b) => (a.id === lead.group ? -1 : b.id === lead.group ? 1 : 0));
  return groups;
}

function deliveryFor(card) {
  return QUICK_CARD_GROUPS.find((group) => group.id === card.group)?.deliveryDate || "";
}

/** The form values a card sets (money as the form's digit strings; missing numbers left out). */
export function quickCardValues(card) {
  if (!card) return {};
  const values = {
    buildingType: card.unit_type,
    // Every card is a developer home paid over time: the down payment field belongs to it.
    paymentMode: "installment",
    deliveryDate: deliveryFor(card),
  };
  if (card.bedrooms != null) values.roomsCount = String(card.bedrooms);
  if (card.max_price != null) values.max_price = String(card.max_price);
  if (card.down_payment != null) values.downPayment = String(card.down_payment);
  if (card.monthly != null) values.monthlyInstallment = String(card.monthly);
  if (card.years != null) values.installmentYears = String(card.years);
  return values;
}

/**
 * Fill a form from a card. Returns the new form and `filled`: what the card set, so
 * `removeQuickCard` can take back exactly that. `source_card` names the card for the CRM.
 */
export function applyQuickCard(form, card) {
  if (!card) return { form, filled: null };
  const values = quickCardValues(card);
  let places = Array.isArray(form?.places) ? form.places : [];
  // A place is not added when already there, inside a whole city already picked, or the list is full.
  const addedPlaces = [];
  for (const place of card.places) {
    const key = placeKey(place);
    if (places.some((other) => placeKey(other) === key)) continue;
    const next = addPlace(places, place).places;
    if (next.some((other) => placeKey(other) === key)) {
      places = next;
      addedPlaces.push(place);
    }
  }
  // The card's price is the developer's, not an estimate from the plan.
  const price = card.max_price != null ? { priceFromPlan: false } : {};
  return {
    form: { ...form, ...values, ...price, places, source_card: card.slug },
    filled: { slug: card.slug, values, places: addedPlaces },
  };
}

/**
 * Take back what a card filled. A field the visitor changed since keeps their value; the
 * card's places are removed only when the card added them.
 */
export function removeQuickCard(form, filled) {
  if (!filled) return form;
  const next = { ...form };
  for (const [key, value] of Object.entries(filled.values || {})) {
    // Typed money is a number in the form, card money a digit string: compare as text.
    if (String(next[key] ?? "") === String(value)) next[key] = "";
  }
  // Payment mode gone: its money fields go with it, as when the visitor un-picks it.
  if (!next.paymentMode) {
    next.downPayment = "";
    next.monthlyInstallment = "";
    next.installmentYears = "";
    next.deliveryDate = "";
  }
  if (Array.isArray(next.places)) {
    for (const place of filled.places || []) next.places = removePlace(next.places, place);
  }
  if (next.source_card === filled.slug) next.source_card = "";
  return next;
}

/** The private note line that carries the card to the CRM (`additionalFeatures`). */
export const SOURCE_CARD_PREFIX = "source_card=";

export function sourceCardLine(slug) {
  const card = quickCardBySlug(slug);
  return card ? `${SOURCE_CARD_PREFIX}${card.slug}` : "";
}

/** Split note lines into the buyer's own lines and a card slug ("" when none). */
export function splitSourceCard(lines) {
  const own = [];
  let slug = "";
  for (const item of Array.isArray(lines) ? lines : []) {
    const line = String(item ?? "").trim();
    if (!line) continue;
    if (line.startsWith(SOURCE_CARD_PREFIX)) {
      slug = quickCardBySlug(line.slice(SOURCE_CARD_PREFIX.length))?.slug || slug;
      continue;
    }
    own.push(line);
  }
  return { own, slug };
}
