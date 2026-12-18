import { NextResponse } from "next/server";
import { compressedJson } from "@/lib/compressed-json.server";
import { fetchPublicCatalogProjectNames } from "@/lib/lenaqar/project-names.server";

export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const data = await fetchPublicCatalogProjectNames();
    return compressedJson(request, { data }, {
      cacheKey: data,
      headers: {
        "Cache-Control": "private, max-age=300, stale-while-revalidate=3600",
      },
    });
  } catch (error) {
    console.error(
      "[lenaqar] catalog-projects failed",
      error?.code || error?.message,
    );
    return NextResponse.json({ data: [] });
  }
}
