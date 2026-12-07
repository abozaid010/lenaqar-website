/**
 * "Real units" guides (`/guides/<city>/real-units`) list units from the live
 * LenaQar catalogue, so a sold or hidden unit leaves the guide with the
 * catalogue (≤5 min) instead of staying as a dead link in markdown.
 * Places match the catalogue's own city / district tokens exactly (the same
 * tokens the price guides use), so a Madinaty unit never shows on the Fifth
 * Settlement guide. Tokens seen in the catalogue on 2026-12-07.
 */
export const REAL_UNITS_GUIDES = {
  "/guides/madinaty/real-units": { placeAr: "مدينتي", districts: ["madinaty"] },
  "/guides/el-shorouk/real-units": { placeAr: "الشروق", districts: ["el shorouk city", "el shorouk"] },
  "/guides/sheikh-zayed/real-units": { placeAr: "الشيخ زايد", cities: ["sheikh zayed"] },
  "/guides/6th-of-october/real-units": { placeAr: "6 أكتوبر", cities: ["6 october", "6th of october"] },
  "/guides/mostakbal-city/real-units": { placeAr: "مدينة المستقبل", districts: ["mostaqbal city", "mostakbal city"] },
  "/guides/fifth-settlement/real-units": { placeAr: "التجمع الخامس", districts: ["fifth settlement"] },
  "/guides/new-cairo/real-units": { placeAr: "القاهرة الجديدة", cities: ["new cairo"] },
};

export const REAL_UNITS_LIMIT = 6;

function canonicalPath(slug) {
  const path = String(slug || "").trim().replace(/\/+$/, "");
  return path.startsWith("/") ? path : `/${path}`;
}

/** Config for a guide slug, or null. */
export function realUnitsConfigForGuide(slug) {
  return REAL_UNITS_GUIDES[canonicalPath(slug)] || null;
}

function token(value) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

function inPlace(unit, config) {
  return (
    (config.cities || []).includes(token(unit.city)) ||
    (config.districts || []).includes(token(unit.district))
  );
}

/**
 * Up to REAL_UNITS_LIMIT catalogue units for the guide's place, in catalogue
 * order. Only display fields leave here (the catalogue is already allowlisted).
 */
export function selectRealUnits(units, config, limit = REAL_UNITS_LIMIT) {
  if (!config) return [];
  const out = [];
  const seen = new Set();
  for (const unit of Array.isArray(units) ? units : []) {
    if (out.length >= limit) break;
    const code = typeof unit?.code === "string" ? unit.code : "";
    const price = Number(unit?.totalPrice);
    if (!code || seen.has(code) || !(price > 0)) continue;
    if (!inPlace(unit, config)) continue;
    seen.add(code);
    const area = Number(unit.landArea);
    out.push({
      code,
      project: unit.projectAr || unit.project || null,
      area: area > 0 ? area : null,
      totalPrice: price,
    });
  }
  return out;
}
