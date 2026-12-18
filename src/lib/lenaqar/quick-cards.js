/**
 * Quick-pick home cards at the top of the buy-request dialog (owner, 18 Dec 2026).
 * A tap fills the form for the visitor; a second tap takes back only what the card filled.
 * `?card=<slug>` preselects a card (the AD-33 carousel links to these slugs).
 *
 * Numbers come only from the owner's research (broker-market-research) and the live AD-33
 * cards; `source` and `date` say where. A number we do not have stays `null`: the card then
 * fills the place and the unit type only. Places are the live catalogue's tokens
 * (/api/lenaqar/catalog-projects, read 18 Dec 2026).
 *
 * Pure (no React, no browser): `node --test` covers it.
 */

import { addPlace, placeKey, removePlace } from "./request-places.js";

export const QUICK_CARD_GROUPS = [
  // Ready to move (جاهز للاستلام).
  { id: "ready", labelKey: "lenaqar.quickCards.groups.ready", deliveryDate: "ready" },
  // Delivery in about 4 years (استلام خلال ~4 سنين).
  { id: "four_years", labelKey: "lenaqar.quickCards.groups.fourYears", deliveryDate: "less_than_4_years" },
];

/** @typedef {{slug: string, name_ar: string, area: string, group: string, image: string | null, unit_type: string, max_price: number | null, down_payment: number | null, place: object, source: string, date: string | null}} QuickCard */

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
    max_price: 15782000,
    down_payment: 789100,
    place: { city: "cairo", district: "new heliopolis", project: "sodic east" },
    source: "SODIC sheet + AD-33 card 3 (125 m², 2 rooms, finished, delivery 30 Dec 2026)",
    date: "2026-11-12",
  },
  {
    slug: "district-5",
    name_ar: "ديستركت 5",
    area: "التجمع الخامس",
    group: "ready",
    image: "/images/quick-cards/district-5.webp",
    unit_type: "apartment",
    max_price: 20607000,
    down_payment: 2060700,
    place: { city: "new cairo", district: "fifth settlement", project: "district 5" },
    source: "Marakez sheet + AD-33 card 1 (154 m², 2 rooms, semi-finished, NHF-15B-33)",
    date: "2026-12-13",
  },
  {
    slug: "el-patio-oro",
    name_ar: "الباتيو أورو",
    area: "التجمع الخامس",
    group: "ready",
    image: "/images/quick-cards/el-patio-oro.webp",
    unit_type: "apartment",
    max_price: 14580000,
    down_payment: 2916000,
    place: { city: "new cairo", district: "fifth settlement", project: "al patio oro" },
    source: "La Vista availability PDF + AD-33 card 2 (164 m², 3 rooms, semi-finished)",
    date: "2026-09-01",
  },
  {
    slug: "new-garden-city",
    name_ar: "نيو جاردن سيتي",
    area: "العاصمة الإدارية",
    group: "ready",
    image: "/images/quick-cards/new-garden-city.webp",
    unit_type: "apartment",
    max_price: 10278000,
    // Both 5% parts together, as AD-33 card 4 shows it.
    down_payment: 1027800,
    place: { city: "new administrative capital", district: "downtown", project: "new garden city" },
    source: "City Edge sheet + AD-33 card 4 (131 m², 2 rooms, 7-year price)",
    date: "2026-11-10",
  },
  {
    slug: "sodic-mostakbal",
    name_ar: "سوديك",
    area: "مدينة المستقبل",
    group: "four_years",
    // No photo yet: the card shows a plain placeholder.
    image: null,
    unit_type: "apartment",
    // Needs the owner's number (project name to confirm too).
    max_price: null,
    down_payment: null,
    place: { city: "new cairo", district: "mostaqbal city" },
    source: "owner brief 18 Dec 2026; no price in the research",
    date: null,
  },
  {
    slug: "tatweer-misr-mostakbal",
    name_ar: "تطوير مصر",
    area: "مدينة المستقبل",
    group: "four_years",
    image: null,
    unit_type: "apartment",
    max_price: null,
    down_payment: null,
    place: { city: "new cairo", district: "mostaqbal city" },
    source: "owner brief 18 Dec 2026; no price in the research",
    date: null,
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
  return QUICK_CARDS.find((card) => card.place.project === key)?.name_ar || "";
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
  if (card.max_price != null) values.max_price = String(card.max_price);
  if (card.down_payment != null) values.downPayment = String(card.down_payment);
  return values;
}

/**
 * Fill a form from a card. Returns the new form and `filled`: what the card set, so
 * `removeQuickCard` can take back exactly that. `source_card` names the card for the CRM.
 */
export function applyQuickCard(form, card) {
  if (!card) return { form, filled: null };
  const values = quickCardValues(card);
  const places = Array.isArray(form?.places) ? form.places : [];
  // Not added when already there, inside a whole city already picked, or the list is full.
  const key = placeKey(card.place);
  const had = places.some((place) => placeKey(place) === key);
  const added = addPlace(places, card.place).places;
  const placeAdded = !had && added.some((place) => placeKey(place) === key);
  const next = {
    ...form,
    ...values,
    places: placeAdded ? added : places,
    source_card: card.slug,
  };
  return {
    form: next,
    filled: { slug: card.slug, values, place: placeAdded ? card.place : null },
  };
}

/**
 * Take back what a card filled. A field the visitor changed since keeps their value; the
 * card's place is removed only when the card added it.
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
    next.deliveryDate = "";
  }
  if (filled.place && Array.isArray(next.places)) {
    next.places = removePlace(next.places, filled.place);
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
