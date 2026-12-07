import { cache } from "react";
import { API_BASE_URL, PUBLIC_X_API_KEY } from "@/lib/apiConfig";
import { bffFetch, isCloudflareChallenge } from "@/lib/bffFetch";
import { SITE, lenaqarInventoryQuery } from "@/config/site";
import { mapSlimUnitToListItem } from "@/lib/units/slim-unit-list-mapper";
import { toPublicOpportunity } from "./to-public-opportunity";
import {
  catalogPlaceAr,
  getArabicLabelMaps,
} from "./arabic-labels.server";
import { applyArabicLabels } from "./arabic-labels";
import { READY_DELIVERY, deliveryDisplay } from "./delivery-display.js";
import { isListableOpportunity, validateUnit } from "./validate-unit";
import { fetchCursorPages } from "./fetch-cursor-pages";
import { sharedSwrMemo } from "./swr-memo.js";
import { lenaqarSnapshotStore } from "./snapshot-config.server.js";
import {
  applyCatalogApiFilters,
  hasCatalogApiFilters,
} from "./catalog-api-filters.js";
import { normalizeOpportunityCode } from "./unit-lookup.js";
import { decideListingState, isLenaqarInventory } from "./listing-state.js";
import {
  marketplaceCitiesMatch,
  resolveMarketplaceCityToken,
} from "./marketplace-city-filters";

function yearFromDate(value) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.getFullYear();
}

function pickSearchString(params, key) {
  const value = params?.[key];
  return typeof value === "string" ? value.trim() : "";
}

function pickPositiveNumber(params, key) {
  const n = Number(pickSearchString(params, key));
  return Number.isFinite(n) && n > 0 ? n : "";
}

/**
 * URL query → listing filters.
 * city / district / bedrooms / min_price / max_price are the same keys
 * `requirementToUnitsFilter` sends to slim-list / public units.
 */
export function parseOpportunitySearchParams(params = {}) {
  return {
    area: pickSearchString(params, "area"),
    maxCash: pickSearchString(params, "cash"),
    deliveryYear: pickSearchString(params, "delivery"),
    city: pickSearchString(params, "city"),
    district: pickSearchString(params, "district"),
    subDistrict: pickSearchString(params, "sub_district"),
    project:
      pickSearchString(params, "project") ||
      pickSearchString(params, "project_name"),
    bedrooms: pickPositiveNumber(params, "bedrooms"),
    minPrice: pickPositiveNumber(params, "min_price"),
    maxPrice: pickPositiveNumber(params, "max_price"),
    propertyType: pickSearchString(params, "property_type"),
  };
}

/**
 * The one server->backend GET for the public catalog. Returns the parsed body,
 * or null when the call could not be made or did not succeed.
 *
 * Deliberately cookie-free: anything that reads cookies (the CRM's axiosInstance
 * did) opts the calling route into dynamic rendering, which costs TTFB on every
 * listing page and defeats `generateStaticParams`.
 *
 * `dataCache: false` skips Next's fetch cache entirely (`next.internal`: Next
 * hands the call straight to the platform fetch, with no caching and no
 * static/dynamic bookkeeping). Use it only where an in-process memo owns the
 * caching, so the call is safe from ISR renders and from background refreshes.
 */
export async function publicApiGet(path, { dataCache = true } = {}) {
  if (!PUBLIC_X_API_KEY) {
    console.error(
      "[lenaqar] public API call skipped — no X_API_KEY / NEXT_PUBLIC_X_API_KEY configured"
    );
    return null;
  }

  try {
    const response = await bffFetch(`${API_BASE_URL}${path}`, {
      headers: { accept: "application/json", "X-API-Key": PUBLIC_X_API_KEY },
      next: dataCache ? { revalidate: 900 } : { internal: true },
    });

    if (!response.ok) {
      const body = await response.text().catch(() => "");
      const cf = isCloudflareChallenge(response, body);
      console.error(
        "[lenaqar] public API call failed",
        path,
        response.status,
        cf
          ? "(Cloudflare JS challenge on api.lenaai.net — origin never saw this request)"
          : response.status === 401
            ? "(check X_API_KEY on the server)"
            : response.status === 403
              ? "(check BFF_SECRET on Vercel — backend blocks serverless egress without it)"
              : ""
      );
      return null;
    }

    return await response.json();
  } catch (error) {
    console.error("[lenaqar] public API call failed", path, error);
    return null;
  }
}

async function fetchPage(query) {
  const qs = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value == null || value === "") continue;
    qs.set(key, String(value));
  }

  // Cursor pages bypass Next's data cache: the assembled catalog is memoised
  // below, and per-page entries keyed by cursor URL mostly missed anyway.
  const json = await publicApiGet(`/public/v1/units?${qs}`, { dataCache: false });
  if (!json) {
    throw new Error("Catalog page request failed; refusing to use incomplete catalog data");
  }

  const units = json?.data?.units ?? json?.units;
  const pagination = json?.data?.pagination ?? json?.pagination;
  if (!Array.isArray(units) || typeof pagination?.has_more_next !== "boolean") {
    throw new Error("Catalog page response did not match the cursor pagination contract");
  }
  return {
    units: Array.isArray(units) ? units : [],
    pagination,
  };
}

async function fetchBoundedPages() {
  return fetchCursorPages({
    fetchPage: async (cursor) => {
      const query = {
        ...lenaqarInventoryQuery(),
        page_size: SITE.feed.pageSize,
        cursor,
      };
      const { units, pagination } = await fetchPage(query);
      return {
        records: units,
        hasMore: pagination.has_more_next,
        nextCursor: pagination.next_cursor,
      };
    },
    getRecordKey: (unit) => unit?.code,
    maxPages: SITE.feed.maxPages,
    maxRecords: SITE.feed.maxUnits,
    maxDurationMs: SITE.feed.maxDurationMs,
  });
}

function matchesExact(value, needle) {
  if (!needle) return true;
  const want = String(needle).trim().toLowerCase();
  if (!want) return true;
  return String(value || "").trim().toLowerCase() === want;
}

function matchesCity(value, needle) {
  if (!needle) return true;
  // Catalog city tokens + aliases (e.g. "new capital" → "new administrative capital")
  return marketplaceCitiesMatch(value, needle);
}

function matchesArea(unit, area) {
  if (!area) return true;
  const needle = String(area).trim().toLowerCase();
  if (!needle) return true;
  const resolvedNeedle = resolveMarketplaceCityToken(needle);
  return [unit.city, unit.district, unit.subDistrict].some((value) => {
    const raw = String(value || "").trim().toLowerCase();
    if (!raw) return false;
    if (raw === needle) return true;
    return resolveMarketplaceCityToken(raw) === resolvedNeedle;
  });
}

function matchesProject(unit, project) {
  if (!project) return true;
  const needle = String(project).trim().toLowerCase();
  if (!needle) return true;
  return [unit.project, unit.projectAr].some(
    (value) => String(value || "").trim().toLowerCase() === needle
  );
}

function matchesMaxCash(unit, maxCash) {
  if (maxCash == null || maxCash === "") return true;
  const cap = Number(maxCash);
  if (!Number.isFinite(cap) || cap <= 0) return true;
  const cash = Number(unit.downPayment);
  if (!Number.isFinite(cash) || cash <= 0) return false;
  return cash <= cap;
}

function matchesDeliveryYear(unit, deliveryYear) {
  if (deliveryYear == null || deliveryYear === "") return true;
  const ready = deliveryDisplay(unit).ready;
  if (deliveryYear === READY_DELIVERY) return ready;
  if (ready) return false;
  const year = Number(deliveryYear);
  if (!Number.isFinite(year)) return true;
  const unitYear =
    Number(unit.deliveryYear) || yearFromDate(unit.deliveryDate);
  if (!unitYear) return false;
  return unitYear === year;
}

function matchesPropertyType(unit, propertyType) {
  if (!propertyType) return true;
  const needle = String(propertyType).trim().toLowerCase();
  if (!needle) return true;
  return String(unit.buildingType || "").trim().toLowerCase() === needle;
}

export function applyInProcessFilters(
  units,
  {
    area,
    city,
    district,
    subDistrict,
    project,
    maxCash,
    deliveryYear,
    propertyType,
  } = {}
) {
  return units.filter(
    (unit) =>
      matchesArea(unit, area) &&
      matchesCity(unit.city, city) &&
      matchesExact(unit.district, district) &&
      matchesExact(unit.subDistrict, subDistrict) &&
      matchesProject(unit, project) &&
      matchesMaxCash(unit, maxCash) &&
      matchesDeliveryYear(unit, deliveryYear) &&
      matchesPropertyType(unit, propertyType)
  );
}

async function enrichLabeled(unit) {
  const nameMaps = await getArabicLabelMaps();
  return applyArabicLabels(unit, { ...nameMaps, placeAr: catalogPlaceAr });
}

function toFeedItem(raw) {
  const unit = toPublicOpportunity(mapSlimUnitToListItem(raw));
  if (!unit) return null;
  if (!isListableOpportunity(unit)) return null;

  // Never attach cashMultiple when the payment split was redacted.
  if (unit.paymentSplitHidden) {
    return { ...unit, cashMultiple: null };
  }

  const gate = validateUnit(unit);
  return {
    ...unit,
    cashMultiple: gate.ok ? gate.cashMultiple : null,
  };
}

function sortFeed(units) {
  return [...units].sort((a, b) => (b.cashMultiple ?? 0) - (a.cashMultiple ?? 0));
}

function toCatalog(rawUnits, nameMaps) {
  const seen = new Set();
  const validated = [];
  for (const row of rawUnits) {
    const item = toFeedItem(row);
    if (!item || seen.has(item.code)) continue;
    seen.add(item.code);
    validated.push(applyArabicLabels(item, { ...nameMaps, placeAr: catalogPlaceAr }));
  }
  return sortFeed(validated);
}

/**
 * One GET of the backend's public catalogue (Redis on the backend: 0 Firestore
 * reads), scoped to the LenaQar tenant. With the last ETag a quiet poll is a 304.
 * Returns { notModified } | { etag, units } | null on any failure.
 */
async function fetchCatalogFeed(etag) {
  if (!PUBLIC_X_API_KEY) return null;
  const qs = new URLSearchParams({ client_id: SITE.clientId });
  try {
    const response = await bffFetch(`${API_BASE_URL}/public/listings/catalog?${qs}`, {
      headers: {
        accept: "application/json",
        "X-API-Key": PUBLIC_X_API_KEY,
        ...(etag ? { "If-None-Match": etag } : {}),
      },
      next: { internal: true },
    });
    if (response.status === 304) return { notModified: true };
    if (!response.ok) {
      console.error("[lenaqar] catalogue feed failed", response.status);
      return null;
    }
    const body = await response.json();
    if (!Array.isArray(body?.units)) {
      console.error("[lenaqar] catalogue feed did not match its contract");
      return null;
    }
    return { etag: response.headers.get("etag"), units: body.units };
  } catch (error) {
    console.error("[lenaqar] catalogue feed failed", error?.message || error);
    return null;
  }
}

/** The catalogue the last poll built, and when the cursor walk last ran (per process). */
function feedState() {
  const slot = Symbol.for("lenaqar.catalog-feed-state");
  if (!globalThis[slot]) globalThis[slot] = { etag: null, catalog: null, lastWalkAt: 0 };
  return globalThis[slot];
}

/** Poll interval: a CRM change reaches the site within this. */
const CATALOG_FRESH_MS = 5 * 60 * 1000;
/** With the feed down, the last complete catalogue is served this long. */
const CATALOG_MAX_STALE_MS = 72 * 60 * 60 * 1000;
/** The cursor walk (≈1,150 Firestore reads) runs only when the feed failed and the catalogue is older than this… */
const WALK_FALLBACK_AFTER_MS = 12 * 60 * 60 * 1000;
/** …and at most this often; with no catalogue at all, at most every 15 min. */
const WALK_MIN_INTERVAL_MS = 12 * 60 * 60 * 1000;
const WALK_MIN_INTERVAL_EMPTY_MS = 15 * 60 * 1000;

/**
 * Whether the old cursor walk may run now (feed already failed). Exported for tests.
 * @param {{ hasCatalog: boolean, catalogAgeMs: number, sinceWalkMs: number }} args
 */
export function mayWalkCatalog({ hasCatalog, catalogAgeMs, sinceWalkMs }) {
  if (hasCatalog && catalogAgeMs < WALK_FALLBACK_AFTER_MS) return false;
  return sinceWalkMs >= (hasCatalog ? WALK_MIN_INTERVAL_MS : WALK_MIN_INTERVAL_EMPTY_MS);
}

/**
 * The LenaQar catalogue: the backend feed (ETag/304), else the last complete
 * catalogue, else, rarely, the old cursor walk. A failed load throws and never
 * replaces the last complete catalogue (swr-memo).
 */
async function buildCatalog(memoKey) {
  const state = feedState();
  const startedAt = Date.now();
  const feed = await fetchCatalogFeed(state.catalog ? state.etag : null);
  if (feed?.notModified && state.catalog) return state.catalog;
  if (feed?.units) {
    const nameMaps = await getArabicLabelMaps();
    const inventory = feed.units.filter((unit) => isLenaqarInventory(unit, SITE.inventory));
    const catalog = toCatalog(inventory, nameMaps);
    state.etag = feed.etag;
    state.catalog = catalog;
    console.info(
      "[lenaqar] catalog loaded",
      memoKey,
      `feed ${state.etag}: ${catalog.length} units in ${Date.now() - startedAt}ms`,
    );
    return catalog;
  }

  const current = catalogMemo.peek(FULL_CATALOG_KEY);
  const hasCatalog = Boolean(current?.hasValue);
  const walk = mayWalkCatalog({
    hasCatalog,
    catalogAgeMs: hasCatalog ? Date.now() - current.fetchedAt : Infinity,
    sinceWalkMs: Date.now() - state.lastWalkAt,
  });
  if (!walk) throw new Error("catalogue feed unavailable; serving the last complete catalogue");
  state.lastWalkAt = Date.now();
  const [raw, nameMaps] = await Promise.all([fetchBoundedPages(), getArabicLabelMaps()]);
  const catalog = toCatalog(raw, nameMaps);
  state.etag = null;
  state.catalog = catalog;
  console.warn(
    "[lenaqar] catalog loaded by cursor walk (feed down)",
    memoKey,
    `${catalog.length} units in ${Date.now() - startedAt}ms`,
  );
  return catalog;
}

/**
 * The assembled unfiltered catalogue, stale-while-revalidate. Filtered views
 * are derived from it in process (catalog-api-filters.js), so a new filter
 * set never waits on a load of its own.
 * A load that fails (feed down, bad walk page) never replaces the last
 * complete catalogue and is never cached; with no catalogue yet it throws.
 */
const catalogMemo = sharedSwrMemo("opportunity-catalog", {
  load: buildCatalog,
  freshMs: CATALOG_FRESH_MS,
  maxStaleMs: CATALOG_MAX_STALE_MS,
  maxEntries: 1,
  onBackgroundError: (error, key) => {
    console.error(
      "[lenaqar] catalog refresh or snapshot failed; serving the last complete catalog",
      key,
      error?.message || error,
    );
  },
  // A restarted container serves the last complete catalogue from disk at once.
  persist: lenaqarSnapshotStore({
    name: "opportunity-catalog",
    deserialize: (data) => {
      if (!Array.isArray(data) || data.some((unit) => typeof unit?.code !== "string")) {
        throw new Error("catalog snapshot is not a list of units");
      }
      return data;
    },
  }),
});

const FULL_CATALOG_KEY = "all";

// React `cache` pins one catalogue per render, so generateMetadata and the page
// agree even if a background refresh lands between them.
const loadFullCatalog = cache(() => catalogMemo.get(FULL_CATALOG_KEY));

const loadCatalog = cache(async (apiKey) => {
  const full = await loadFullCatalog();
  const filters = JSON.parse(apiKey);
  return hasCatalogApiFilters(filters) ? applyCatalogApiFilters(full, filters) : full;
});

function catalogApiKey({
  city,
  district,
  subDistrict,
  project,
  minPrice,
  maxPrice,
  bedrooms,
} = {}) {
  return JSON.stringify({
    city: city || "",
    district: district || "",
    subDistrict: subDistrict || "",
    project: project || "",
    minPrice: minPrice || "",
    maxPrice: maxPrice || "",
    bedrooms: bedrooms || "",
  });
}

/**
 * Cursor-paginated public listing, mapped through the slim list shape
 * then the privacy allowlist. Never forwards the raw unit document.
 * API filters (city, district, project, price, bedrooms) are applied in
 * process to the one memoised catalogue, with the backend's own rules.
 */
export async function fetchOpportunityCatalog(apiFilters = {}) {
  return loadCatalog(catalogApiKey(apiFilters));
}

/**
 * Start loading the unfiltered catalogue without waiting (server boot), so the
 * first visitor after a deploy does not pay for the walk.
 */
export function warmOpportunityCatalog() {
  if (!SITE.feed.enabled) return;
  catalogMemo.warm(FULL_CATALOG_KEY);
}

/**
 * Readiness for the blue/green deploy: true once a complete catalogue is in
 * memory (loaded or restored from a snapshot of this build).
 */
export function opportunityCatalogStatus() {
  const entry = catalogMemo.peek(FULL_CATALOG_KEY);
  return {
    ready: !SITE.feed.enabled || Boolean(entry?.hasValue),
    units: entry?.size ?? null,
    ageSeconds: entry?.hasValue ? Math.round((Date.now() - entry.fetchedAt) / 1000) : null,
    refreshing: Boolean(entry?.loading),
  };
}

/**
 * Cursor-paginated fetch, bounded by SITE.feed.maxPages.
 * Honoured API params first, then in-process area/cash/delivery/type.
 */
export async function fetchOpportunities({
  city,
  district,
  subDistrict,
  project,
  minPrice,
  maxPrice,
  bedrooms,
  area,
  maxCash,
  deliveryYear,
  propertyType,
} = {}) {
  // Always query the backend with the catalog city token
  // ("new capital" → "new administrative capital").
  const resolvedCity = resolveMarketplaceCityToken(city) || city;
  const catalog = await fetchOpportunityCatalog({
    city: resolvedCity,
    district,
    subDistrict,
    project,
    minPrice,
    maxPrice,
    bedrooms,
  });
  return applyInProcessFilters(catalog, {
    area,
    city: resolvedCity,
    district,
    subDistrict,
    project,
    maxCash,
    deliveryYear,
    propertyType,
  });
}

/**
 * /opportunities/{code}: { state: "live", unit } | { state: "removed", location } | { state: "not_found" }.
 * Throws when neither the catalogue nor the backend can say (the page then
 * answers an uncached 5xx, never a 404 or a redirect). One answer per render.
 */
export const resolveOpportunity = cache(async (code) => {
  const needle = normalizeOpportunityCode(code);
  let catalog = null;
  if (needle && SITE.feed.enabled) {
    try {
      catalog = await fetchOpportunities();
    } catch (error) {
      console.error("[lenaqar] catalogue unavailable for a unit page", error?.message || error);
    }
  }
  const qs = new URLSearchParams({ client_id: SITE.clientId });
  return decideListingState({
    code: needle,
    catalog,
    // Redis on the backend; uncached, so a failure is never cached as an answer.
    lookupState: (value) =>
      publicApiGet(`/public/listing/${encodeURIComponent(value)}?${qs}`, { dataCache: false }),
    toUnit: async (raw) => {
      if (!isLenaqarInventory(raw, SITE.inventory)) return null;
      const item = toFeedItem(raw);
      return item ? enrichLabeled(item) : null;
    },
  });
});
