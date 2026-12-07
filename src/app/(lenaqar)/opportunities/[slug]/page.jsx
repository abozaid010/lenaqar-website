import { BRAND } from "@/config/brand";
import { notFound, permanentRedirect } from "next/navigation";
import { listingShareImages } from "@/lib/lenaqar/listing-og-image";
import { SITE } from "@/config/site";
import { fetchOpportunities, resolveOpportunity } from "@/lib/lenaqar/opportunities.server";
import { removedUnitPath } from "@/lib/lenaqar/listing-state";
import { getPublicProject } from "@/lib/lenaqar/projects.server";
import {
  buildListingDescription,
  buildListingHeadline,
} from "@/lib/lenaqar/listing-seo";
import { isOpportunityIndexable } from "@/lib/lenaqar/unit-trust";
import { getIndexableGuideLinks } from "@/lib/guides/load";
import { areaGuideHrefsForUnit } from "@/lib/guides/area-guides";
import { getDoor } from "@/lib/lenaqar/doors";
import OpportunityDetailContent from "./opportunity-detail-content";

export const revalidate = 900;

export const dynamicParams = true;

export async function generateStaticParams() {
  if (!SITE.feed.enabled) return [];
  try {
    const units = await fetchOpportunities();
    return units.map((unit) => ({ slug: unit.code }));
  } catch (error) {
    console.error("[lenaqar] generateStaticParams failed", error);
    return [];
  }
}

export async function generateMetadata({ params }) {
  const { slug } = await params;
  const listing = await resolveOpportunity(slug);
  const unit = listing.state === "live" ? listing.unit : null;
  // Removed (308) and not-found (404) pages carry no canonical and stay noindex.
  if (!unit) {
    // Next adds the one robots noindex to a 404; clear the layout's robots and canonical.
    return { title: "الوحدة غير متاحة", robots: null, alternates: { canonical: null } };
  }
  const title = unit
    ? buildListingHeadline(unit)
    : "الوحدة غير متاحة";
  const description = unit
    ? buildListingDescription(unit)
    : "تفاصيل الوحدة غير متاحة حالياً على لينا عقار. راجع قائمة الفرص أو تواصل معنا على واتساب.";

  const indexable = unit ? isOpportunityIndexable(unit) : false;
  const shareImages = listingShareImages(unit, {
    fallbackUrl: `${SITE.url}${BRAND.socialImage}`,
    alt: unit ? title : SITE.name,
  });

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      url: `${SITE.url}/opportunities/${encodeURIComponent(slug)}`,
      locale: "ar_EG",
      siteName: SITE.name,
      type: "website",
      images: shareImages,
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: shareImages.map((image) => image.url),
    },
    alternates: {
      canonical: `${SITE.url}/opportunities/${encodeURIComponent(slug)}`,
    },
    robots: indexable
      ? { index: true, follow: true }
      : { index: false, follow: true },
  };
}

export default async function OpportunityDetailPage({ params }) {
  const { slug } = await params;
  // Throws when the state is unknown: an uncached 5xx, never a 404 or a redirect.
  const listing = await resolveOpportunity(slug);
  if (listing.state === "removed") {
    // Sold or hidden in the CRM: send visitors and crawlers to the closest live page.
    permanentRedirect(removedUnitPath(listing.location, getPublicProject));
  }
  if (listing.state !== "live") notFound();
  const { unit } = listing;
  const guideLinks = getIndexableGuideLinks(areaGuideHrefsForUnit(unit));
  // «قبل ما تشتري» reuses the approved /before-you-pay copy; no new claims.
  const buyChecks = getDoor("before-you-pay")?.bullets || [];
  const [checklistGuide = null] = getIndexableGuideLinks([
    "/guides/buying/contract-registration-checklist",
  ]);
  return (
    <OpportunityDetailContent
      unit={unit}
      guideLinks={guideLinks}
      buyChecks={buyChecks}
      checklistGuide={checklistGuide}
    />
  );
}
