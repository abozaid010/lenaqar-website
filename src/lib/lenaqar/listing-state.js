import { BUYER_LANDINGS } from "./buyer-landings.js";
import { projectSlug } from "./project-summary.js";

/**
 * What /opportunities/{code} does with a code (plan v7 §7). Pure: the catalogue
 * and the backend lookup are passed in.
 *
 * - In the catalogue → live (0 backend calls).
 * - Else ask the backend's listing state (Redis on the backend, 0 Firestore reads):
 *   live → render, removed → 308 to the closest page, not_found → 404.
 * - Any failure → throw, so the page answers an uncached 5xx: never a 404 or a
 *   redirect on an error.
 *
 * @param {object} args
 * @param {string} args.code normalised opportunity code
 * @param {Array<{code: string}> | null} args.catalog loaded catalogue, or null when unavailable
 * @param {(code: string) => Promise<any>} args.lookupState backend body of /public/listing/{code}, or null on failure
 * @param {(raw: object) => Promise<object|null>} args.toUnit allowlist + listable gate for a live listing
 */
export async function decideListingState({ code, catalog, lookupState, toUnit }) {
  if (!code) return { state: "not_found" };
  const hit = Array.isArray(catalog) ? catalog.find((unit) => unit.code === code) : null;
  if (hit) return { state: "live", unit: hit };

  const body = await lookupState(code);
  const state = body?.status === true ? body?.data?.state : null;
  if (state === "live") {
    const unit = body.data.listing ? await toUnit(body.data.listing) : null;
    return unit ? { state: "live", unit } : { state: "not_found" };
  }
  if (state === "removed") return { state: "removed", location: body.data.location || {} };
  if (state === "not_found") return { state: "not_found" };
  throw new Error(`listing state unavailable for ${code}`);
}

function norm(value) {
  return String(value || "").trim().toLowerCase();
}

const AREA_LANDINGS = BUYER_LANDINGS.filter(
  (page) => Array.isArray(page.matchKeywords) && page.matchKeywords.length > 0 && !page.matchDeliveryReady,
);

function areaLandingFor(place) {
  const text = norm(place);
  if (!text) return null;
  // A landing named after the place wins ("Fifth Settlement" → /apartments-for-sale/fifth-settlement).
  const slug = projectSlug(text);
  const named = AREA_LANDINGS.find((page) => page.href.split("/").pop() === slug);
  if (named) return named.href;
  // Longest keyword first, so "fifth settlement" beats "new cairo" for the same text.
  let best = null;
  for (const page of AREA_LANDINGS) {
    for (const keyword of page.matchKeywords) {
      const k = norm(keyword);
      if (k.length >= 3 && text.includes(k) && (!best || k.length > best.length)) {
        best = { href: page.href, length: k.length };
      }
    }
  }
  return best?.href ?? null;
}

/**
 * Where a removed unit's URL goes: its project page if LenaQar publishes one,
 * else the most specific area page, else /opportunities.
 * @param {{project?: string, city?: string, district?: string}} location
 * @param {(slug: string) => any} findProject
 */
export function removedUnitPath(location = {}, findProject = () => null) {
  const slug = location.project ? projectSlug(location.project) : "";
  if (slug && findProject(slug)) return `/projects/${slug}`;
  return areaLandingFor(location.district) || areaLandingFor(location.city) || "/opportunities";
}

/**
 * The LenaQar inventory rule, the same equality filters the cursor walk sends
 * to /public/v1/units (purpose, is_primary). The tenant is scoped by the backend.
 */
export function isLenaqarInventory(raw, inventory = {}) {
  if (!raw || typeof raw !== "object") return false;
  if (inventory.purpose && raw.purpose !== inventory.purpose) return false;
  if (inventory.isPrimary === true || inventory.isPrimary === false) {
    const primary = raw.is_primary ?? raw.isPrimary;
    if (primary !== inventory.isPrimary) return false;
  }
  return true;
}
