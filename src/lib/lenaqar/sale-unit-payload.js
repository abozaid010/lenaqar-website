import { SITE } from "../../config/site.js";
import { parseAmount } from "../../utils/parse-amount.js";

/**
 * SITE name / country are LenaQar platform constants, not seller-supplied
 * facts — safe to fix here (never guessed on the seller's behalf).
 */
const PUBLIC_UNIT_CLIENT_NAME = "لينا عقار";
// Lowercase, as every backend path stores it (lead_unit_service, firestore_units_db setdefault).
const PUBLIC_UNIT_COUNTRY = "egypt";
// The form cannot be sent without «بأكد إني صاحب الوحدة بنفسي، ومش وسيط عقاري»: the seller states
// they are the owner. Backend vocabulary for a sale owner (EnumOwnerType.SELLER).
const PUBLIC_UNIT_OWNER_TYPE = "seller";

/**
 * Build the SalePropertyDetails-shaped body from the public sell form.
 *
 * `clientId`/`dataSource` are included with placeholder-safe values because
 * they are required-present fields on the backend Pydantic model — the
 * backend overwrites both unconditionally after parsing
 * (src/api_routers/public_units_router.py), so these values are never
 * trusted, only present so validation succeeds.
 *
 * `visibility`, `author`, and `presentValue` are intentionally NOT sent —
 * the backend forces those too, and omitting them here means there is
 * nothing for a forged client to override even in principle.
 *
 * `paidAmount` maps to both `downPayment` (required by the schema; models
 * "cash paid today") and the optional `paid_amount` field — the seller only
 * answers this once.
 */
export function buildSaleUnitPayload({
  developer,
  project,
  buildingType,
  city,
  district,
  subDistrict,
  landArea,
  totalPrice,
  paidAmount,
  remainingAmount,
  installmentYears,
  ownerName,
  ownerPhone,
}) {
  const paid = parseAmount(paidAmount);
  const remaining = parseAmount(remainingAmount);
  const years = parseAmount(installmentYears);
  return {
    clientId: SITE.clientId,
    dataSource: "website",
    clientName: PUBLIC_UNIT_CLIENT_NAME,
    country: PUBLIC_UNIT_COUNTRY,
    purpose: "sell",
    owner_type: PUBLIC_UNIT_OWNER_TYPE,
    developer: String(developer || "").trim() || undefined,
    project: String(project || "").trim() || undefined,
    buildingType,
    city: city || undefined,
    district: district || undefined,
    sub_district: subDistrict || undefined,
    landArea: parseAmount(landArea) || 0,
    totalPrice: parseAmount(totalPrice),
    downPayment: paid,
    paid_amount: paid,
    // Optional: only a partly-paid unit has a balance and a term; never send 0 (backend reads it as a value).
    remaining_amount: remaining > 0 ? remaining : undefined,
    installment_years: years > 0 ? years : undefined,
    images: [],
    owner_name: String(ownerName || "").trim() || undefined,
    owner_mobile: String(ownerPhone || "").trim() || undefined,
  };
}
