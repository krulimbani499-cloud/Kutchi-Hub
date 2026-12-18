import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { MEMORY_TTL_S } from "./cache-policy";
import { cachedFor } from "./server-cache";
import { PACKAGE_COLUMNS, PACKAGE_SLUG_RE, fromDbPackage, isLiveOn, type TravelPackage, type TravelPackageDbRow } from "./travel-packages";

// The PUBLIC side of the travel packages: what /travel, a package page and the sitemap show. They read with the public (publishable)
// key and no login, so the database rule decides: only published packages that have not passed their end date come back. This
// file also checks that again (isLiveOn), and keeps the answer for a minute in memory (nothing here is per user).
// Until supabase/pending/travel-packages/ has run the table does not exist: every read then answers "no packages", never an error.

const ms = (s: number) => s * 1000;

async function readLive(): Promise<TravelPackage[]> {
  const { createTravelClient } = await import("./travel.server");
  const { data, error } = await createTravelClient()
    .from("travel_packages")
    .select(PACKAGE_COLUMNS)
    .eq("is_published", true)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: false })
    .limit(60);
  if (error) {
    // Only the code is logged. A missing table (SQL not run yet) is not worth a log line.
    if (error.code !== "42P01" && error.code !== "PGRST205") console.error("[travel-packages] read failed:", error.code ?? "unknown");
    return [];
  }
  return ((data ?? []) as unknown as TravelPackageDbRow[]).map(fromDbPackage).filter((p) => isLiveOn(p));
}

/** Every live package, in the order the staff set (sort_order, then newest first). */
export const listLivePackages = createServerFn({ method: "GET" }).handler(async (): Promise<TravelPackage[]> =>
  cachedFor("travel:packages", ms(MEMORY_TTL_S.landing), readLive),
);

/**
 * One live package by its address, or null (unknown, draft, past its end date, or not even a possible address). A strange address is
 * "not found", never an error: anybody can type anything after /travel/package/.
 */
export const getLivePackage = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) => z.object({ slug: z.string().max(200) }).parse(input))
  .handler(async ({ data }): Promise<TravelPackage | null> => {
    if (!PACKAGE_SLUG_RE.test(data.slug)) return null;
    const all = await cachedFor("travel:packages", ms(MEMORY_TTL_S.landing), readLive);
    return all.find((p) => p.slug === data.slug) ?? null;
  });
