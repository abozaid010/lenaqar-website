import ar from "../../../public/locales/ar.js";
import { madinatyPhaseAr } from "./arabic-labels.js";
import { formatEgpNumber } from "./metrics.js";
import { mayShowMoneySplit } from "./unit-trust.js";
import { deliveryDisplay } from "./delivery-display.js";

/**
 * Arabic display strings for a public listing: H1, <title>, meta description.
 *
 * Every clause is dropped when its field is absent — no placeholder text and no
 * derived claims. The listing gate guarantees `totalPrice > 0`; everything else
 * is optional in the payload and therefore optional in the copy.
 *
 * Reuses the CRM's `property.buildingTypes` dictionary rather than a second one.
 */

const BUILDING_TYPES_AR = ar?.property?.buildingTypes ?? {};

/**
 * The API sends city and district as lowercase English tokens. This map covers
 * the names the feed uses most; the locations catalog fills the rest when a
 * listing is enriched. Anything still unmapped falls through to the raw value.
 *
 * Project and developer names are filled from the public catalogs before
 * render (`projectAr` / `developerAr`). This map is only for places.
 * A phase code such as "b14" or "mu-23" stays as sent when it is not a place.
 */
const PLACES_AR = {
  // Cities
  cairo: "القاهرة",
  giza: "الجيزة",
  alexandria: "الإسكندرية",
  "north coast": "الساحل الشمالي",
  "ain sokhna": "العين السخنة",
  "ras el hekma": "رأس الحكمة",
  "new administrative capital": "العاصمة الإدارية الجديدة",
  "new capital": "العاصمة الإدارية الجديدة",
  matrouh: "مطروح",
  "red sea": "البحر الأحمر",
  suez: "السويس",
  mansoura: "المنصورة",
  // Districts
  "new cairo": "القاهرة الجديدة",
  "noor city": "مدينة نور",
  "el shorouk city": "مدينة الشروق",
  "el alamein": "العلمين",
  "el dabaa": "الضبعة",
  haram: "الهرم",
  hammam: "الحمام",
  "sheikh zayed": "الشيخ زايد",
  "6th of october": "6 أكتوبر",
  "sixth of october": "6 أكتوبر",
  maadi: "المعادي",
  "nasr city": "مدينة نصر",
  heliopolis: "مصر الجديدة",
  "badr city": "مدينة بدر",
  "sheraton": "شيراتون",
  "mostakbal city": "مدينة المستقبل",
  "mostaqbal city": "مدينة المستقبل", // the units' spelling
  "third settlement": "التجمع الثالث",
  "first settlement": "التجمع الأول",
  "badya": "بادية",
  "fifth settlement": "التجمع الخامس",
  "6 october": "6 أكتوبر",
  "6 october city": "6 أكتوبر",
  "el shorouk": "الشروق",
  "alamein new city": "العلمين الجديدة",
  madinaty: "مدينتي",
  rehab: "الرحاب",
  "el rehab": "الرحاب",
  montaza: "المنتزه",
  "al-abbaseya": "العباسية",
  marina: "مارينا",
  // Same places under the spellings the feed actually sends.
  alamein: "العلمين",
  "new alamein": "العلمين الجديدة",
  "mohamed naguib axis": "محور محمد نجيب",
  r8: "حي R8",
  "palm hills alexandria": "بالم هيلز الإسكندرية",
  "gardenia heights 1": "جاردينيا هايتس",
  "gardinia heights 1": "جاردينيا هايتس",
  "town center mall": "تاون سنتر مول",
};

function clean(value) {
  return typeof value === "string" ? value.trim() : "";
}

function toPositive(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Arabic building type, falling back to the raw token when unmapped. */
export function buildingTypeAr(buildingType) {
  const raw = clean(buildingType);
  if (!raw) return "";
  return BUILDING_TYPES_AR[raw.toLowerCase()] || raw;
}

/** Arabic place name when the token is in the map, otherwise "". */
export function knownPlaceAr(place) {
  const raw = clean(place);
  if (!raw) return "";
  return PLACES_AR[raw.toLowerCase()] || "";
}

/** Arabic place name (city or district), falling back to the raw token. */
export function placeAr(place) {
  return knownPlaceAr(place) || clean(place);
}

/** Arabic room counts follow singular / dual / plural, not a single form. */
export function roomsLabelAr(roomsCount) {
  const n = toPositive(roomsCount);
  if (n == null) return "";
  if (n === 1) return "غرفة واحدة";
  if (n === 2) return "غرفتين";
  if (n <= 10) return `${n} غرف`;
  return `${n} غرفة`;
}

/**
 * Project name in Arabic: the unit's `projectAr`, then a Madinaty phase,
 * then a place name stored in the project field, then the raw value.
 */
export function projectLabel(unit) {
  return (
    clean(unit?.projectAr) ||
    madinatyPhaseAr(unit?.project) ||
    knownPlaceAr(unit?.project) ||
    clean(unit?.project) ||
    ""
  );
}

export function developerLabel(unit) {
  return clean(unit?.developerAr) || clean(unit?.developer) || "";
}

/**
 * H1 / title text: "شقة 3 غرف للبيع في مدينتي — 145 م²".
 * Falls back to the project name, then the code, so it is never empty.
 */
export function buildListingHeadline(unit) {
  if (!unit) return "";

  const type = buildingTypeAr(unit.buildingType);
  const rooms = roomsLabelAr(unit.roomsCount);
  const project = projectLabel(unit);
  const area = toPositive(unit.landArea);

  const subject = [type, rooms].filter(Boolean).join(" ");
  if (!subject) return project || clean(unit.code);

  const head = project ? `${subject} للبيع في ${project}` : `${subject} للبيع`;
  return area ? `${head} — ${area} م²` : head;
}

/**
 * Meta description: location, size, then the cash actually required and the
 * plan that follows it. Mirrors what the page itself shows.
 */
export function buildListingDescription(unit) {
  if (!unit) return "";

  const type = buildingTypeAr(unit.buildingType) || "وحدة";
  const rooms = roomsLabelAr(unit.roomsCount);
  const project = projectLabel(unit);
  const city = clean(unit.cityAr) || placeAr(unit.city);
  const district = clean(unit.districtAr) || placeAr(unit.district);
  const area = toPositive(unit.landArea);
  const showMoneySplit = mayShowMoneySplit(unit);
  const cash = showMoneySplit ? toPositive(unit.downPayment) : null;
  const totalPrice = toPositive(unit.totalPrice);

  const place = [project, district, city].filter(Boolean).join("، ");

  const opening = [type, rooms].filter(Boolean).join(" ");
  const first = place
    ? `${opening} للبيع في ${place}`
    : `${opening} للبيع`;

  const sentences = [area ? `${first}، مساحة ${area} م².` : `${first}.`];

  if (cash) {
    // Delivery year is not a repayment end date.
    const tail = " والباقي حسب خطة السداد المعروضة.";
    sentences.push(`الكاش المطلوب دلوقتي ${formatEgpNumber(cash)} ج.م${tail}`);
  } else if (totalPrice) {
    sentences.push(`السعر الإجمالي المعروض ${formatEgpNumber(totalPrice)} ج.م.`);
  }

  return sentences.join(" ");
}

/**
 * `updatedAt` as an ISO string, for `dateModified` and `<time dateTime>`.
 * It is a "last modified" date only — never a posting or verification date.
 * Null when the value does not parse or lies in the future.
 */
export function isoDateModified(value, now = new Date()) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  if (date.getTime() > now.getTime()) return null;
  return date.toISOString();
}

/**
 * schema.org RealEstateListing wrapping an Accommodation.
 *
 * Only allowlisted, API-sourced fields are emitted. `downPayment` is exposed as
 * an `additionalProperty` rather than the offer price, because the offer price
 * is the unit's total price — conflating the two would misstate the listing.
 */
export function buildListingSchema(unit, url) {
  if (!unit) return null;

  const name = buildListingHeadline(unit);
  const type = buildingTypeAr(unit.buildingType);
  const rooms = toPositive(unit.roomsCount);
  const bathrooms = toPositive(unit.bathroomCount);
  const area = toPositive(unit.landArea);
  const totalPrice = toPositive(unit.totalPrice);
  const showMoneySplit = mayShowMoneySplit(unit);
  const cash = showMoneySplit ? toPositive(unit.downPayment) : null;
  const city = clean(unit.cityAr) || placeAr(unit.city);
  const district = clean(unit.districtAr) || placeAr(unit.district);
  const images = (unit.images || [])
    .map((image) => clean(image?.url))
    .filter(Boolean);
  const dateModified = isoDateModified(unit.updatedAt);

  const accommodation = {
    "@type": "Accommodation",
    name,
    ...(type && { accommodationCategory: type }),
    ...(rooms != null && { numberOfRooms: rooms }),
    ...(bathrooms != null && {
      numberOfBathroomsTotal: bathrooms,
    }),
    ...(area != null && {
      floorSize: { "@type": "QuantitativeValue", value: area, unitCode: "MTK" },
    }),
    ...((city || district) && {
      address: {
        "@type": "PostalAddress",
        ...(district && { addressLocality: district }),
        ...(city && { addressRegion: city }),
        addressCountry: "EG",
      },
    }),
  };

  const additionalProperty = [];
  if (cash != null) {
    additionalProperty.push({
      "@type": "PropertyValue",
      name: "الكاش المطلوب دلوقتي",
      value: cash,
      unitText: "EGP",
    });
  }
  if (showMoneySplit && toPositive(unit.remainingAmount) != null) {
    additionalProperty.push({
      "@type": "PropertyValue",
      name: "المتبقي",
      value: toPositive(unit.remainingAmount),
      unitText: "EGP",
    });
  }
  // Plan duration only when the money split is trusted; years already
  // sanitized via plausibleInstallmentYears in toPublicOpportunity.
  const years = toPositive(unit.installmentYears);
  if (showMoneySplit && years != null && years <= 40) {
    additionalProperty.push({
      "@type": "PropertyValue",
      name: "مدة التقسيط",
      value: years,
      unitText: "ANN",
    });
  }
  // A delivered unit's stored year is a past marker (today − 2 years), not its handover year.
  if (toPositive(unit.deliveryYear) != null && !deliveryDisplay(unit).ready) {
    additionalProperty.push({
      "@type": "PropertyValue",
      name: "سنة الاستلام",
      value: toPositive(unit.deliveryYear),
    });
  }

  return {
    "@context": "https://schema.org",
    "@type": "RealEstateListing",
    url,
    name,
    description: buildListingDescription(unit),
    ...(unit.datePosted && { datePosted: unit.datePosted }),
    ...(dateModified && { dateModified }),
    ...(images.length > 0 && { image: images }),
    // additionalProperty belongs to Accommodation (a Place), not WebPage.
    mainEntity: {
      ...accommodation,
      ...(additionalProperty.length > 0 && { additionalProperty }),
    },
    ...(totalPrice != null && {
      offers: {
        "@type": "Offer",
        price: totalPrice,
        priceCurrency: "EGP",
        availability: "https://schema.org/InStock",
        url,
      },
    }),
  };
}
