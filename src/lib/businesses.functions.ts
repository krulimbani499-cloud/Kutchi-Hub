import { createServerFn } from "@tanstack/react-start";
import { notFound } from "@tanstack/react-router";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { activeAllIndiaBusinessIds, authEmailsByIds, createServerSupabaseClient, findAuthUserByEmail, uniqueBusinessSlug } from "./businesses.server";
import { BANNER_PLACEMENTS, composeHomeBanners, pickCategoryBanners, showsInAllLocations, type BannerPlacement } from "./banner-rules";
import { completionChecklist, publishGaps } from "./listing-completeness";
import { cachedFor, clearCached, clearPublicCaches } from "./server-cache";
import { MEMORY_TTL_S } from "./cache-policy";
import { createCategoryRecord, type CategoryDb } from "./category-create";
import { restoreArchivedBusiness, type RestoreDb } from "./business-restore";
import { planFeaturesFor, sectionPlanMessage } from "./plan-features";
import { loadPlanFeatures, type PlanDb } from "./plan-features.server";
import { findPhoneDuplicate } from "./quick-add";
import type { Json, Tables, TablesInsert } from "@/integrations/supabase/types";
import { slugify, ensureSlug } from "./slug";
import { isValidIndianMobile, PHONE_ERROR } from "./phone";
import { httpsLink, optionalUrl, requiredUrl, WEBSITE_ERROR, SOCIAL_ERROR, MAPS_ERROR } from "./url";
import { CATALOG_PLAN_MESSAGE, EDIT_LOCKED_MESSAGE, friendlyEditError, isCatalogNotAllowedError } from "./edit-lock";
import { compareCategoryName } from "./category-sort";
import { canonicalCityName } from "./geolocation";
import { resolveCoords } from "./coords.server";
import { cityKey, haversineKm } from "./places";
import { isOpenNow } from "./business-hours";
import { buildDirectory, type Directory, type DirectoryCategory, type DirectoryRow } from "./directory";
import { citySlug, parseKeywords, pickCityName } from "./seo-landing";
import { cleanSearchTerm, compareTop, matchedIn, matchesTerm, pickHasNames, visibleMatches, type ShowSwitches } from "./all-business";
import { NEARBY_WIDE_RADIUS_KM, rankNearby } from "./nearby";
import { MIN_CITY_INDEX, MIN_COMBO_INDEX, distinctPhotoCount, isThinBusiness } from "./seo-thresholds";
import cityCentres from "@/data/city-coords.json";
import { cityCentres as groupCentres, orderByNearestCity, pageOfSplit, type Point } from "./search-split";

const SEARCH_COLUMNS =
  "id, name, slug, description, address, city, state, phone, verified, plan_tier_order, featured_image, hours, status, latitude, longitude, app_discount_percent, app_discount_label, app_discount_valid_until, categories:category_id!inner(id, name, slug, color), business_reviews(rating)";

const searchSchema = z.object({
  q: z.string().optional(),
  category: z.string().optional(),
  city: z.string().optional(),
  minRating: z.coerce.number().min(0).max(5).optional(),
  sort: z.enum(["relevance", "rating", "nearest", "newest", "discount"]).optional().default("relevance"),
  hasDiscount: z.coerce.boolean().optional().default(false),
  /** Only verified businesses. */
  verified: z.boolean().optional().default(false),
  /** Only businesses open right now (India time). Businesses without opening hours are left out. */
  openNow: z.boolean().optional().default(false),
  /** Where the visitor is: needed for the "nearest" order and for the distance on each result. */
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  /** A locality was picked inside the city (lat / lng is its place): the default order puts the nearest businesses first. */
  areaFirst: z.boolean().optional(),
  /** Where the chosen city is (the header's place): the other cities are listed nearest to it first. Optional: a known centre, else the city's own businesses, are used. */
  cityLat: z.number().min(-90).max(90).optional(),
  cityLng: z.number().min(-180).max(180).optional(),
  page: z.coerce.number().min(1).optional().default(1),
  limit: z.coerce.number().min(1).max(50).optional().default(20),
});

const ms = (seconds: number) => seconds * 1000;

/**
 * Everything that changes a search answer, as one string (the cache key). The visitor's position is part of it because the distances
 * in the answer depend on it. "Open now" changes with the clock, so the minute is part of the key then.
 */
function searchCacheKey(data: z.infer<typeof searchSchema>, withPage: boolean): string {
  return JSON.stringify([
    cleanSearchTerm(data.q, 1),
    data.category ?? "",
    data.city && data.city !== "all" ? canonicalCityName(data.city).toLowerCase() : "",
    data.minRating ?? 0,
    data.sort,
    data.hasDiscount,
    data.verified,
    data.openNow ? Math.floor(Date.now() / 60_000) : false,
    data.lat ?? null,
    data.lng ?? null,
    data.areaFirst ?? false,
    data.cityLat ?? null,
    data.cityLng ?? null,
    ...(withPage ? [data.page, data.limit] : []),
  ]);
}

// Same input = same answer, so a result page is kept for 30 s per server instance: repeat searches, the "load more" of other
// visitors and crawlers cost no database work. Failed answers are never kept. See cache-policy.ts for the numbers.
export const searchBusinesses = createServerFn({ method: "GET" })
  .inputValidator((input) => searchSchema.parse(input))
  .handler(async ({ data }) => cachedFor(`search:page:${searchCacheKey(data, true)}`, ms(MEMORY_TTL_S.search), () => runSearchBusinesses(data)));

async function runSearchBusinesses(data: z.infer<typeof searchSchema>) {
    const supabase = createServerSupabaseClient();
    const offset = (data.page - 1) * data.limit;

    // The words searched for. The same rule as the All Business page: the text must START a word of the business name, city,
    // description or category name, or of a product / service the owner shows on the profile ("cement" is not found in "replacement").
    // The database pattern below is the wide first cut (the text anywhere); the exact word-start check is done on the rows (inMemory).
    const term = cleanSearchTerm(data.q, 1);
    let hasByBusiness = new Map<string, string[]>();
    let orParts: string | null = null;
    if (term) {
      const like = `%${term}%`;
      const [catRes, items] = await Promise.all([
        // The category NAME only: its seo_keywords and slug never put a business in the list.
        supabase.from("categories").select("id, name").ilike("name", like),
        matchProductsAndServices(supabase, like, term),
      ]);
      hasByBusiness = items.has;
      const parts = [`name.ilike.${like}`, `description.ilike.${like}`, `city.ilike.${like}`];
      const catIds = (catRes.data ?? []).filter((c) => matchesTerm(c.name, term)).map((c) => c.id);
      if (catIds.length > 0) parts.push(`category_id.in.(${catIds.join(",")})`);
      if (items.ids.length > 0) parts.push(`id.in.(${items.ids.join(",")})`);
      orParts = parts.join(",");
    }

    // The chosen city (a real one, not "all"): its matches come first, the other cities' matches follow under "Other locations".
    // Spelling aliases still apply: typing "Dehgam" finds the businesses saved as "Dahegam".
    const chosenCity = data.city && data.city !== "all" ? canonicalCityName(data.city) : "";
    // Same exact, case-insensitive match as the home page (so "Vadagam" never shows "Vadagam (Aravalli)").
    const cityPattern = chosenCity ? exactIlike(chosenCity) : "";

    /** The query with every filter except the city (the search text, the category, verified, offer). `scope` then picks the city side. */
    const filtered = (scope: "any" | "city" | "other") => {
      let q = supabase.from("businesses").select(SEARCH_COLUMNS, { count: "exact" }).eq("status", "published");
      if (orParts) q = q.or(orParts);
      // Inner join on categories: an unknown slug simply yields no rows.
      if (data.category && data.category !== "all") q = q.eq("categories.slug", data.category);
      if (scope === "city" || (scope === "any" && cityPattern)) q = q.ilike("city", cityPattern);
      if (scope === "other") q = q.not("city", "ilike", cityPattern);
      if (data.verified) q = q.eq("verified", true);
      if (data.hasDiscount) {
        const today = new Date().toISOString().slice(0, 10);
        q = q.gt("app_discount_percent", 0).or(`app_discount_valid_until.is.null,app_discount_valid_until.gte.${today}`);
      }
      return q;
    };

    // The order is decided in the database so every page continues exactly where the last one stopped:
    //   relevance: plan priority, featured, verified, name;  newest: newest first;  discount: biggest discount first.
    // `id` is the last tie-breaker, so two businesses can never swap places between pages (no duplicates, none skipped).
    // "rating" and a minimum rating need the reviews of every match, "nearest" needs the distance to every match and
    // "open now" needs the opening hours of every match, so those modes load all matches (the database caps a response at
    // 1000 rows) and filter / sort / page them here. The total is still the exact number of matches.
    const here = data.lat !== undefined && data.lng !== undefined ? { lat: data.lat, lng: data.lng } : null;
    // "nearest" without a position falls back to the normal order. With a picked area the DEFAULT order is the nearest first too.
    const sortMode = data.sort === "relevance" && data.areaFirst && here !== null ? "nearest" : data.sort;
    const nearest = sortMode === "nearest" && here !== null;
    // A search text is checked word by word on the rows, so (like the other in-memory modes) all matches are loaded and paged here.
    const inMemory = data.sort === "rating" || nearest || (data.minRating ?? 0) > 0 || data.openNow || !!term;
    const ordered = (q: ReturnType<typeof filtered>) => {
      let o = q;
      if (data.sort === "newest") o = o.order("created_at", { ascending: false });
      else if (data.sort === "discount") o = o.order("app_discount_percent", { ascending: false, nullsFirst: false });
      return o
        .order("plan_tier_order", { ascending: false })
        .order("plan_featured", { ascending: false })
        .order("verified", { ascending: false })
        .order("name", { ascending: true })
        .order("id", { ascending: true });
    };

    type Row = NonNullable<Awaited<ReturnType<ReturnType<typeof ordered>["range"]>>["data"]>[number];
    /** The word-start check on the rows, then the ratings and the distance. The coordinates themselves never leave the server. */
    const toResults = (businesses: Row[]) => {
      const matching = term
        ? businesses.filter(
            (b) =>
              matchesTerm(b.name, term) ||
              matchesTerm(b.city, term) ||
              matchesTerm(b.description, term) ||
              matchesTerm(b.categories?.name, term) ||
              hasByBusiness.has(b.id),
          )
        : businesses;
      return matching.map(({ business_reviews, latitude, longitude, ...b }) => {
        const reviews = business_reviews ?? [];
        const sum = reviews.reduce((total, r) => total + r.rating, 0);
        return {
          ...b,
          avgRating: reviews.length ? Number((sum / reviews.length).toFixed(1)) : 0,
          reviewCount: reviews.length,
          distanceKm: here && latitude != null && longitude != null ? Number(haversineKm(here.lat, here.lng, latitude, longitude).toFixed(1)) : null,
        };
      });
    };
    /** Minimum rating, open now, and the rating / nearest orders. Array.sort is stable: equal ratings / distances keep the plan-priority order. */
    const refine = (list: ReturnType<typeof toResults>, byNearest: boolean) => {
      let out = list;
      if ((data.minRating ?? 0) > 0) out = out.filter((b) => b.avgRating >= data.minRating!);
      if (data.openNow) {
        out = out.filter((b) => isOpenNow(b.hours) === true);
      }
      if (data.sort === "rating") out = [...out].sort((a, b) => b.avgRating - a.avgRating);
      // Nearest first; a business without a location goes last.
      if (byNearest) out = [...out].sort((a, b) => (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity));
      return out;
    };
    /** Everything that matches on one side of the city, a thousand rows at a time (the database caps one answer at 1000). */
    const loadAll = async (scope: "city" | "other") => {
      const rows: Row[] = [];
      for (let from = 0; from < 10_000; from += 1000) {
        const { data: chunk, error } = await ordered(filtered(scope)).range(from, from + 999);
        if (error) throw new Error(error.message);
        rows.push(...(chunk ?? []));
        if ((chunk?.length ?? 0) < 1000) break;
      }
      return rows;
    };
    /** The extras (more photos, service names) for the businesses on THIS page only. */
    const withExtras = async <T extends { id: string }>(results: T[]) => {
      const extras = await loadListExtras(supabase, results.map((b) => b.id));
      return results.map((b) => ({ ...b, photos: extras.photos.get(b.id) ?? [], serviceTags: extras.services.get(b.id) ?? [] }));
    };

    if (chosenCity) {
      // ---- the chosen city first, then "Other locations" (nearest city first, then package tier). Paged as ONE list, 20 at a time.
      // Loading, filtering and ordering EVERY match is the heavy part. It does not depend on the page, so it is kept for 30 s and
      // page 2, 3 ... of the same search are only cut from it.
      const { cityList, otherList } = await cachedFor(`search:list:${searchCacheKey(data, false)}`, ms(MEMORY_TTL_S.search), async () => {
        const [cityRows, otherRows] = await Promise.all([loadAll("city"), loadAll("other")]);
        const cityList = refine(toResults(cityRows), nearest);
        let otherList = refine(toResults(otherRows), data.sort === "nearest" && here !== null);
        if (data.sort === "relevance") {
          // The default order of the other cities: the city nearest to the chosen city first, inside a city the usual package order.
          const known = cityCentres as Record<string, Point>;
          const centres = groupCentres(otherRows, (k) => known[k]);
          let from: Point | null = data.cityLat !== undefined && data.cityLng !== undefined ? { lat: data.cityLat, lng: data.cityLng } : (known[cityKey(chosenCity)] ?? null);
          if (!from) {
            // No known centre for the chosen city: the average place of its own businesses (one small query).
            const own = await supabase.from("businesses").select("city, latitude, longitude").eq("status", "published").ilike("city", cityPattern).not("latitude", "is", null).limit(100);
            from = groupCentres(own.data ?? [], () => null).get(cityKey(chosenCity)) ?? null;
          }
          otherList = orderByNearestCity(otherList, from, centres);
        }
        return { cityList, otherList };
      });
      const page = pageOfSplit(cityList, otherList, offset, data.limit);
      return {
        items: await withExtras(page.items),
        /** How many businesses match in total (the chosen city's and the other cities' together). */
        total: page.total,
        /** The split: how many are in the chosen city and how many in other locations (null when no city is chosen). */
        cityTotal: cityList.length as number | null,
        otherTotal: otherList.length as number | null,
        page: data.page,
        hasMore: page.hasMore,
      };
    }

    // ---- no city chosen / All locations: one list, exactly as before
    let results: ReturnType<typeof toResults>;
    let total: number;
    if (inMemory) {
      // Up to 1000 rows loaded, word-checked, filtered and ordered: kept for 30 s (it does not depend on the page).
      const all = await cachedFor(`search:list:${searchCacheKey(data, false)}`, ms(MEMORY_TTL_S.search), async () => {
        const { data: businesses, error } = await ordered(filtered("any")).range(0, 999);
        if (error) throw new Error(error.message);
        return refine(toResults(businesses ?? []), nearest);
      });
      total = all.length;
      results = all.slice(offset, offset + data.limit);
    } else {
      const { data: businesses, error, count } = await ordered(filtered("any")).range(offset, offset + data.limit - 1);
      if (error) throw new Error(error.message);
      results = toResults(businesses ?? []);
      total = count ?? results.length;
    }

    return {
      items: (await withExtras(results)).map((b) => ({ ...b, section: "city" as "city" | "other" })),
      /** How many businesses match in total (not just on this page). */
      total,
      cityTotal: null as number | null,
      otherTotal: null as number | null,
      page: data.page,
      hasMore: offset + results.length < total,
    };
}

const LIST_PHOTOS_PER_BUSINESS = 6;
const LIST_SERVICES_PER_BUSINESS = 3;

/**
 * Extra photos and service names for the cards of one results page (one query each, for the ids on the page only).
 * A business that switched "Show Services on my profile" OFF shows no service names; if that column does not exist yet
 * (section-toggles SQL not applied) every business is treated as ON, exactly like the profile page. A failing query
 * only means the card has no extras, never an error for the whole search.
 */
async function loadListExtras(supabase: ReturnType<typeof createServerSupabaseClient>, ids: string[]) {
  const photos = new Map<string, string[]>();
  const services = new Map<string, string[]>();
  if (ids.length === 0) return { photos, services };
  const [photoRes, serviceRes, toggleRes, blocked] = await Promise.all([
    supabase.from("business_photos").select("business_id, url, display_order").in("business_id", ids).order("display_order", { ascending: true }).limit(ids.length * 10),
    supabase.from("business_services").select("business_id, name, display_order").eq("active", true).in("business_id", ids).order("display_order", { ascending: true }).limit(ids.length * 10),
    supabase.from("businesses").select("id, show_services").in("id", ids),
    planBlockedSections(supabase, ids),
  ]);
  for (const r of photoRes.data ?? []) {
    const list = photos.get(r.business_id) ?? [];
    if (list.length < LIST_PHOTOS_PER_BUSINESS && r.url) list.push(r.url);
    photos.set(r.business_id, list);
  }
  // Hidden: the owner switched Services off, or the business's plan does not include Services (Silver). Saved rows are never deleted.
  const hidden = new Set<string>(blocked.services);
  if (!toggleRes.error) for (const r of toggleRes.data ?? []) if ((r as { show_services?: boolean }).show_services === false) hidden.add(r.id);
  for (const r of serviceRes.data ?? []) {
    if (hidden.has(r.business_id) || !r.name?.trim()) continue;
    const list = services.get(r.business_id) ?? [];
    if (list.length < LIST_SERVICES_PER_BUSINESS) list.push(r.name.trim());
    services.set(r.business_id, list);
  }
  return { photos, services };
}

// ---------------------------------------------------------------------------------------------------------------------------
// ALL BUSINESS: every published business of every city (the "All Business" tab). The selected city is ignored.
// ---------------------------------------------------------------------------------------------------------------------------

const allBusinessSchema = z.object({
  /** Search text: business name, category, description, and the product / service names the owner shows publicly. */
  q: z.string().max(200).optional(),
  category: z.string().max(100).optional(),
  /** One city, as its address part (see citySlug): "himatnagar". */
  city: z.string().max(100).optional(),
  sort: z.enum(["relevance", "rating", "nearest", "newest", "discount"]).optional().default("relevance"),
  minRating: z.number().min(0).max(5).optional(),
  hasDiscount: z.boolean().optional().default(false),
  verified: z.boolean().optional().default(false),
  openNow: z.boolean().optional().default(false),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  page: z.number().int().min(1).optional().default(1),
  limit: z.number().int().min(1).max(50).optional().default(20),
});

const ALL_BUSINESS_COLUMNS =
  "id, name, slug, description, address, city, state, phone, verified, plan_tier_order, plan_featured, featured_image, hours, latitude, longitude, created_at, app_discount_percent, app_discount_label, app_discount_valid_until, categories:category_id(id, name, slug, color), business_reviews(rating)";

type AllBusinessRow = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  phone: string | null;
  verified: boolean;
  plan_tier_order: number | null;
  plan_featured: boolean | null;
  featured_image: string | null;
  hours: Json | null;
  latitude: number | null;
  longitude: number | null;
  created_at: string;
  app_discount_percent: number | null;
  app_discount_label: string | null;
  app_discount_valid_until: string | null;
  categories: { id: string; name: string; slug: string; color: string | null } | null;
  business_reviews: Array<{ rating: number }> | null;
};

/**
 * Which of these businesses have a plan WITHOUT Services / Products (Silver: both). Their saved items are not shown on the business
 * page, so they are not shown on a search card and do not make the business match a search either. A plan that cannot be read
 * blocks nothing; a business without any plan follows the free defaults (allowed), exactly like planFeaturesFor.
 */
async function planBlockedSections(supabase: ReturnType<typeof createServerSupabaseClient>, ids: string[]) {
  const blocked = { services: new Set<string>(), products: new Set<string>() };
  if (ids.length === 0) return blocked;
  const { data, error } = await supabase.from("businesses").select("id, current_plan_id, plans:current_plan_id(name, max_services, max_products)").in("id", ids);
  if (error) return blocked;
  for (const row of (data ?? []) as unknown as Array<{ id: string; current_plan_id: string | null; plans: { name: string; max_services: number | null; max_products: number | null } | null }>) {
    const f = planFeaturesFor(row.plans, { isAdmin: false, hasPlan: row.current_plan_id != null });
    if (!f.services) blocked.services.add(row.id);
    if (!f.products) blocked.products.add(row.id);
  }
  return blocked;
}

/** The product / service names that match (the search text at the start of a word), and which businesses they belong to. Only names the owner shows publicly (and whose plan includes the section) count. */
async function matchProductsAndServices(supabase: ReturnType<typeof createServerSupabaseClient>, like: string, term: string) {
  const [prodRes, svcRes] = await Promise.all([
    // Trigram-indexable pattern on the name (perf-indexes SQL); only products that are switched on.
    supabase.from("business_products").select("business_id, name").eq("active", true).ilike("name", like).limit(500),
    supabase.from("business_services").select("business_id, name").eq("active", true).ilike("name", like).limit(500),
  ]);
  // The database pattern finds the text anywhere in a name ("replacement"); only a match at the start of a word counts.
  const prodRows = (prodRes.data ?? []).filter((r) => matchesTerm(r.name, term));
  const svcRows = (svcRes.data ?? []).filter((r) => matchesTerm(r.name, term));
  const ids = new Set<string>();
  for (const r of prodRows) ids.add(r.business_id);
  for (const r of svcRows) ids.add(r.business_id);
  if (ids.size === 0) return { has: new Map<string, string[]>(), ids: [] as string[] };

  // The owner's "Show Products / Services on my profile" switches (see visibleMatches). A failing query = the columns do not exist yet.
  // And the plan: Silver has no Services / Products, so its saved items do not count at all.
  const [toggles, blocked] = await Promise.all([supabase.from("businesses").select("id, show_products, show_services").in("id", [...ids]), planBlockedSections(supabase, [...ids])]);
  return visibleMatches(prodRows, svcRows, toggles.error ? null : ((toggles.data ?? []) as ShowSwitches[]), blocked);
}

// Like searchBusinesses: the same input gives the same answer, so a result page is kept for 30 s per server instance, and the
// matching rows of one search text (the heavy part, shared by every filter / sort / page of it) too.
export const searchAllBusinesses = createServerFn({ method: "GET" })
  .inputValidator((input) => allBusinessSchema.parse(input))
  .handler(async ({ data }) =>
    cachedFor(
      `allbiz:page:${JSON.stringify([cleanSearchTerm(data.q), data.category ?? "", data.city ?? "", data.sort, data.minRating ?? 0, data.hasDiscount, data.verified, data.openNow ? Math.floor(Date.now() / 60_000) : false, data.lat ?? null, data.lng ?? null, data.page, data.limit])}`,
      ms(MEMORY_TTL_S.search),
      () => runSearchAllBusinesses(data),
    ),
  );

/** The rows that match one search text (name / description / category in the query itself, products and services beside it). */
async function loadAllBusinessRows(term: string) {
  return cachedFor(`allbiz:rows:${term}`, ms(MEMORY_TTL_S.search), async () => {
    const supabase = createServerSupabaseClient();
    // ---- which businesses match the text: name / description / category in the query itself, products and services beside it
    let orFilter: string | null = null;
    let hasByBusiness = new Map<string, string[]>();
    if (term) {
      const like = `%${term}%`;
      const [catRes, items] = await Promise.all([
        // The category NAME only: its seo_keywords and slug never put a business in the list.
        supabase.from("categories").select("id, name").ilike("name", like),
        matchProductsAndServices(supabase, like, term),
      ]);
      hasByBusiness = items.has;
      // Business name, city, description (and below: the category, and the products / services the owner shows).
      const parts = [`name.ilike.${like}`, `city.ilike.${like}`, `description.ilike.${like}`];
      const catIds = (catRes.data ?? []).filter((c) => matchesTerm(c.name, term)).map((c) => c.id);
      if (catIds.length > 0) parts.push(`category_id.in.(${catIds.join(",")})`);
      if (items.ids.length > 0) parts.push(`id.in.(${items.ids.join(",")})`);
      orFilter = parts.join(",");
    }

    // ---- the matches, a thousand rows at a time (the database caps one answer at 1000)
    const rows: AllBusinessRow[] = [];
    for (let from = 0; from < 10_000; from += 1000) {
      let q = supabase.from("businesses").select(ALL_BUSINESS_COLUMNS).eq("status", "published").order("id", { ascending: true }).range(from, from + 999);
      if (orFilter) q = q.or(orFilter);
      const { data: chunk, error } = await q;
      if (error) throw new Error(error.message);
      rows.push(...((chunk ?? []) as unknown as AllBusinessRow[]));
      if ((chunk?.length ?? 0) < 1000) break;
    }
    return { rows, hasByBusiness };
  });
}

async function runSearchAllBusinesses(data: z.infer<typeof allBusinessSchema>) {
    const supabase = createServerSupabaseClient();
    const term = cleanSearchTerm(data.q);
    const { rows, hasByBusiness } = await loadAllBusinessRows(term);

    // The database filter above is wide (the text anywhere inside a word: "cement" is in "replacement" and "reinforcement"). The
    // list keeps only the businesses where the text starts a word of the name, city, description or category name, or matched one of
    // the products / services the owner shows. The old order is untouched.
    const matching = term
      ? rows.filter(
          (b) =>
            matchesTerm(b.name, term) ||
            matchesTerm(b.city, term) ||
            matchesTerm(b.description, term) ||
            matchesTerm(b.categories?.name, term) ||
            hasByBusiness.has(b.id),
        )
      : rows;

    const here = data.lat !== undefined && data.lng !== undefined ? { lat: data.lat, lng: data.lng } : null;
    const today = new Date().toISOString().slice(0, 10);
    const rated = matching.map(({ business_reviews, latitude, longitude, ...b }) => {
      const reviews = business_reviews ?? [];
      const sum = reviews.reduce((total, r) => total + r.rating, 0);
      return {
        ...b,
        avgRating: reviews.length ? Number((sum / reviews.length).toFixed(1)) : 0,
        reviewCount: reviews.length,
        // Only the distance leaves the server, never the coordinates.
        distanceKm: here && latitude != null && longitude != null ? Number(haversineKm(here.lat, here.lng, latitude, longitude).toFixed(1)) : null,
        matchedHas: pickHasNames(hasByBusiness.get(b.id) ?? []),
        // What the text matched besides the name: the city and / or the category ("In: Dahegam").
        matchedIn: matchedIn(term, b.city, b.categories),
      };
    });

    // ---- the chips (everything except the city), then the cities with their counts, then the chosen city
    let list = rated.filter((b) => {
      if (data.category && b.categories?.slug !== data.category) return false;
      if (data.verified && !b.verified) return false;
      if (data.hasDiscount && !((b.app_discount_percent ?? 0) > 0 && (!b.app_discount_valid_until || b.app_discount_valid_until >= today))) return false;
      if ((data.minRating ?? 0) > 0 && b.avgRating < data.minRating!) return false;
      if (data.openNow && isOpenNow(b.hours) !== true) return false;
      return true;
    });
    const spellings = new Map<string, Map<string, number>>();
    for (const b of list) {
      if (!b.city) continue;
      const slug = citySlug(b.city);
      if (!slug) continue;
      const m = spellings.get(slug) ?? new Map<string, number>();
      m.set(b.city, (m.get(b.city) ?? 0) + 1);
      spellings.set(slug, m);
    }
    const cities = [...spellings.entries()]
      .map(([slug, m]) => ({ slug, name: pickCityName([...m].map(([name, count]) => ({ name, count }))), count: [...m.values()].reduce((a, b) => a + b, 0) }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
    const allTotal = list.length;
    const wantedCity = data.city ? citySlug(data.city) : "";
    if (wantedCity) list = list.filter((b) => !!b.city && citySlug(b.city) === wantedCity);

    // ---- the order: package tier, then rating, then newest (see compareTop); the other sorts fall back to it for ties
    const sort = data.sort === "nearest" && !here ? "relevance" : data.sort;
    list = [...list].sort((a, b) => {
      if (sort === "rating") return b.avgRating - a.avgRating || compareTop(a, b);
      if (sort === "newest") return b.created_at.localeCompare(a.created_at) || compareTop(a, b);
      if (sort === "discount") return (b.app_discount_percent ?? 0) - (a.app_discount_percent ?? 0) || compareTop(a, b);
      if (sort === "nearest") return (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity) || compareTop(a, b);
      return compareTop(a, b);
    });

    const offset = (data.page - 1) * data.limit;
    const pageRows = list.slice(offset, offset + data.limit);
    const extras = await loadListExtras(supabase, pageRows.map((b) => b.id));
    const items = pageRows.map((b) => ({ ...b, photos: extras.photos.get(b.id) ?? [], serviceTags: extras.services.get(b.id) ?? [] }));
    return {
      items,
      /** Matches after every filter (including the chosen city). */
      total: list.length,
      /** Matches before the city filter: what the city chips add up to. */
      allTotal,
      cities,
      page: data.page,
      hasMore: offset + pageRows.length < list.length,
    };
}

let profilesUnreadable = false;

export const getBusinessBySlug = createServerFn({ method: "GET" })
  .inputValidator((input) =>
    z
      .object({
        slug: z.string().transform((s) => s.trim().toLowerCase()),
        city: z.string().optional(),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const supabase = createServerSupabaseClient();
    // The business itself, its photos and the catalog check are kept for a minute per server instance (a crawler or a busy business
    // page costs no database work). The REVIEWS are always read live below, so a review that was just added shows at once.
    // A business that is not found / not published throws inside and is therefore never kept.
    const { business, photos, catalogAllowed, planSections } = await cachedFor(`biz:${data.slug}|${data.city ?? ""}`, ms(MEMORY_TTL_S.business), async () => {
      let query = supabase
        .from("businesses")
        .select(
          "*, categories:category_id(id, name, slug, color, icon)",
        )
        .eq("slug", data.slug)
        .eq("status", "published");

      if (data.city) {
        query = query.eq("city", data.city);
      }

      // Two businesses can share a slug in old data: show the oldest instead of failing with "multiple rows".
      const { data: found, error } = await query.order("created_at", { ascending: true }).limit(1);
      if (error) throw new Error(error.message);
      const business = found?.[0] ?? null;
      if (!business) {
        // Not published. If it's merely awaiting review, say so (and nothing more);
        // rejected or missing businesses stay a plain not-found.
        let inReview = false;
        try {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          let pendingQuery = supabaseAdmin
            .from("businesses")
            .select("status")
            .eq("slug", data.slug)
            .eq("status", "pending");
          if (data.city) pendingQuery = pendingQuery.eq("city", data.city);
          const { data: pending } = await pendingQuery.limit(1);
          inReview = !!pending && pending.length > 0;
        } catch {
          // lookup unavailable — fall back to plain not-found
        }
        throw inReview ? notFound({ data: { inReview: true } }) : notFound();
      }

      // Photos and the catalog-plan check do not depend on each other: ask for both at once.
      const [{ data: photos }, catalogAllowed] = await Promise.all([
        supabase.from("business_photos").select("*").eq("business_id", business.id).order("display_order", { ascending: true }),
        // Show the catalog only while the business's active plan includes it. Nothing is deleted: the file and the
        // saved values stay, they just are not shown. Fails open (shown, as before) if the database function is missing.
        business.catalog_url || business.catalog_link
          ? supabase
              .rpc("business_can_use_catalog", { _business_id: business.id })
              .then(({ data: canCatalog, error: canCatalogError }) => (canCatalogError ? true : canCatalog === true))
          : Promise.resolve(true),
      ]);
      // Which sections (Services, Products) the business's plan includes, for the public page (an admin sees all of them: that is
      // decided in the browser). Nothing is deleted: a section that the plan lacks is only not shown. A plan that cannot be read
      // (e.g. switched off) hides nothing.
      const planRow = business.current_plan_id
        ? (await supabase.from("plans").select("name, max_photos, max_products, max_services").eq("id", business.current_plan_id).maybeSingle()).data
        : null;
      const features = planFeaturesFor(planRow, { isAdmin: false, hasPlan: business.current_plan_id != null });
      return { business, photos: photos ?? [], catalogAllowed, planSections: { services: features.services, products: features.products } };
    });
    const { data: reviews } = await supabase.from("business_reviews").select("*").eq("business_id", business.id).order("created_at", { ascending: false });

    const userIds = [...new Set((reviews ?? []).map((r) => r.user_id))];
    const profiles: Record<string, { display_name: string | null; avatar_url: string | null }> = {};
    // The public key has no read access to profiles (permission denied since the 2026-07-07 privacy change), so this lookup
    // answers nothing. Once it has failed on this server instance it is not tried again (one wasted round trip per page view).
    if (userIds.length > 0 && !profilesUnreadable) {
      const { data: profileRows, error: profileError } = await supabase
        .from("profiles")
        .select("user_id, display_name, avatar_url")
        .in("user_id", userIds);
      if (profileError && (profileError.code === "42501" || /permission denied/i.test(profileError.message))) profilesUnreadable = true;
      for (const p of profileRows ?? []) {
        profiles[p.user_id] = p;
      }
    }

    const reviewsWithProfiles = (reviews ?? []).map((r) => ({
      ...r,
      profiles: profiles[r.user_id] ?? null,
    }));

    const avgRating =
      reviews && reviews.length > 0
        ? Number((reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length).toFixed(1))
        : 0;

    return {
      business: { ...business, catalog_allowed: catalogAllowed, plan_sections: planSections },
      reviews: reviewsWithProfiles,
      photos,
      avgRating,
      reviewCount: reviews?.length ?? 0,
    };
  });

export const getCategories = createServerFn({ method: "GET" }).handler(async () =>
  cachedFor("home:categories:list", ms(MEMORY_TTL_S.categories), async () => {
    const supabase = createServerSupabaseClient();
    const { data, error } = await supabase
      .from("categories")
      .select("*")
      .order("display_order", { ascending: true });
    if (error) throw new Error(error.message);
    return data ?? [];
  }),
);

const createCategorySchema = z.object({
  // The real rule (letters / digits / space / & / -, 2-50) is validateCategoryName in category-create.ts; this only bounds the input.
  name: z.string().min(1, "Enter the category name").max(200),
});

/** People whose category is being added right now (a second click / request from the same person waits for the answer). */
const creatingCategory = new Set<string>();

/**
 * Any signed-in person can add a category (it is saved at once, no approval). The checks are in category-create.ts: the name rule
 * (English letters, digits, space, & and -, 2-50), the duplicate check (same name or link name in any case: the old one comes back
 * with `existed: true` and is selected on screen), and 3 new categories per 24 hours for everybody who is not an admin. The category
 * is saved with who created it (categories.created_by, see supabase/pending/category-creator). The insert is done here with the
 * service role AFTER the checks: the database itself accepts category inserts from admins only, so nobody can skip these checks by
 * calling the API directly.
 */
export const createCategory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => createCategorySchema.parse(input))
  .handler(async ({ data, context }) => {
    const userId = context.userId;
    if (creatingCategory.has(userId)) throw new Error("Please wait, your category is still being added.");
    creatingCategory.add(userId);
    try {
      const { data: isAdmin } = await context.supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const res = await createCategoryRecord(supabaseAdmin as unknown as CategoryDb, data.name, { userId, isAdmin: isAdmin === true });
      if (!res.existed) clearPublicCaches(); // this server instance forgets its saved public answers at once (others within a few minutes)
      return { category: res.category as Tables<"categories">, existed: res.existed };
    } finally {
      creatingCategory.delete(userId);
    }
  });

/**
 * Admin: who created which category (only the categories that have a creator): the person's name and e-mail, whether they are an
 * admin, and when. Empty until supabase/pending/category-creator is applied. Names / e-mails never go to anybody but admins.
 */
export const adminListCategoryCreators = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as unknown as { from: (t: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any
    const { data: rows, error } = await db.from("categories").select("id, created_by, created_at").not("created_by", "is", null);
    if (error) return [] as Array<{ categoryId: string; userId: string; name: string | null; email: string | null; isAdmin: boolean; createdAt: string }>; // column not there yet
    const list = (rows ?? []) as Array<{ id: string; created_by: string; created_at: string }>;
    const ids = [...new Set(list.map((r) => r.created_by))];
    if (ids.length === 0) return [];
    const [emails, profiles, roles] = await Promise.all([
      authEmailsByIds(ids).catch(() => new Map<string, string>()),
      db.from("profiles").select("user_id, display_name").in("user_id", ids),
      db.from("user_roles").select("user_id, role").in("user_id", ids),
    ]);
    const names = new Map<string, string | null>(((profiles.data ?? []) as Array<{ user_id: string; display_name: string | null }>).map((p) => [p.user_id, p.display_name]));
    const admins = new Set(((roles.data ?? []) as Array<{ user_id: string; role: string }>).filter((r) => r.role === "admin").map((r) => r.user_id));
    return list.map((r) => ({ categoryId: r.id, userId: r.created_by, name: names.get(r.created_by) ?? null, email: emails.get(r.created_by) ?? null, isAdmin: admins.has(r.created_by), createdAt: r.created_at }));
  });

const updateCategorySchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(2).max(80),
  slug: z.string().transform((s) => slugify(s, 80)).pipe(z.string().min(2).max(80).regex(/^[a-z0-9-]+$/, "Lowercase letters, numbers and dashes only")),
  icon: z.string().trim().max(60).nullable().optional(),
  icon_url: z.string().trim().max(500).nullable().optional(),
  color: z.string().trim().max(30).nullable().optional(),
  display_order: z.coerce.number().int().min(0).max(9999).optional(),
  popular_image_url: z.string().trim().max(600000).nullable().optional(),
  popular_featured: z.boolean().optional(),
  /** Comma-separated synonyms for the landing page text ("dealers, suppliers, near me"). Needs supabase/pending/category-seo-keywords. */
  seo_keywords: z.string().trim().max(300).nullable().optional(),
});

const SEO_KEYWORDS_NEEDS_MIGRATION =
  "Keywords need a database update first (supabase/pending/category-seo-keywords). Nothing was saved.";

async function assertAdmin(supabase: ReturnType<typeof createServerSupabaseClient>, userId: string) {
  const { data, error } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Forbidden");
}

export const adminUpdateCategory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => updateCategorySchema.parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const patch: {
      name: string;
      slug: string;
      icon?: string | null;
      icon_url?: string | null;
      color?: string | null;
      display_order?: number;
      popular_image_url?: string | null;
      popular_featured?: boolean;
      seo_keywords?: string | null;
    } = {
      name: data.name.trim(),
      slug: data.slug.trim(),
    };
    if (data.icon !== undefined) patch.icon = data.icon?.trim() || null;
    if (data.icon_url !== undefined) patch.icon_url = data.icon_url?.trim() || null;
    if (data.color !== undefined) patch.color = data.color?.trim() || null;
    if (data.display_order !== undefined) patch.display_order = data.display_order;
    if (data.popular_image_url !== undefined) patch.popular_image_url = data.popular_image_url?.trim() || null;
    if (data.popular_featured !== undefined) patch.popular_featured = data.popular_featured;
    // Cleaned the same way the pages read them: lower case, no duplicates, at most 8. Empty = no keywords.
    if (data.seo_keywords !== undefined) patch.seo_keywords = parseKeywords(data.seo_keywords).join(", ") || null;

    const { data: updated, error } = await context.supabase
      .from("categories")
      .update(patch as never)
      .eq("id", data.id)
      .select("*")
      .single();
    if (error) {
      // The column does not exist yet (SQL not applied): say so, and only when keywords were being saved.
      if (data.seo_keywords !== undefined && (error.code === "42703" || error.code === "PGRST204" || /seo_keywords/i.test(error.message))) {
        throw new Error(SEO_KEYWORDS_NEEDS_MIGRATION);
      }
      throw new Error(friendlyBannerError(error));
    }
    clearCached("directory"); // the landing pages read keywords from the directory cache
    clearPublicCaches(); // this server instance forgets its saved public answers at once (others within a few minutes)
    return updated;
  });

export const adminDeleteCategory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    // Guard: reject if any business uses this category
    const { count, error: countErr } = await context.supabase
      .from("businesses")
      .select("id", { count: "exact", head: true })
      .eq("category_id", data.id);
    if (countErr) throw new Error(countErr.message);
    if ((count ?? 0) > 0) {
      throw new Error(`Cannot delete: ${count} business(es) are using this category.`);
    }
    const { error } = await context.supabase.from("categories").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    clearPublicCaches(); // this server instance forgets its saved public answers at once (others within a few minutes)
    return { ok: true };
  });

// ---------- Banner ads ----------

const normalizeBannerImageUrl = (url: string) => {
  const trimmed = url.trim();
  return trimmed.startsWith("/__l5e/") ? `https://kutchi-hub.lovable.app${trimmed}` : trimmed;
};

// Exact, case-insensitive match via ilike: escape LIKE wildcards (% and _), and drop "*"
// because PostgREST treats it as "%". No real city name contains any of these.
const exactIlike = (value: string) => value.replace(/\*/g, "").replace(/[\\%_]/g, "\\$&");

// `business` rides along in the same query: the slug of the business page a banner opens (only a published one is visible to the
// public key; anything else comes back null). It replaces a second round trip.
const BANNER_SELECT =
  "id, business_id, title, subtitle, image_url, mobile_image_url, cta_label, cta_url, city, priority, created_at, business:business_id(slug, status)";
const BANNER_SELECT_NEW = `${BANNER_SELECT}, placement, show_all_cities`;

/** True when the database does not have the placement / show_all_cities columns yet (banner-placement/01_migration.sql). */
const isMissingBannerColumns = (error: { code?: string; message?: string } | null) =>
  !!error && (error.code === "42703" || error.code === "PGRST204" || /placement|show_all_cities/.test(error.message ?? ""));

export const getBannerAdsForCity = createServerFn({ method: "GET" })
  // `all` = the person explicitly chose "All locations": every active banner, whatever its city.
  // `placement` = which homepage slot: the top one (default, as before) or the middle one.
  .inputValidator((input) =>
    z
      .object({
        city: z.string().trim().min(1).max(80).optional(),
        all: z.boolean().optional(),
        placement: z.enum(BANNER_PLACEMENTS as unknown as [BannerPlacement, ...BannerPlacement[]]).optional(),
      })
      .parse(input ?? {}),
  )
  // Kept for a minute per server instance (the random order inside a priority is drawn again each minute, see composeHomeBanners).
  .handler(async ({ data }) => {
    if (!data.city && !data.all) return [];
    return cachedFor(`banners:city:${JSON.stringify([data.city?.toLowerCase() ?? "", data.all ?? false, data.placement ?? "home_top"])}`, ms(MEMORY_TTL_S.banners), () => runBannerAdsForCity(data));
  });

async function runBannerAdsForCity(data: { city?: string; all?: boolean; placement?: BannerPlacement }) {
    const supabase = createServerSupabaseClient();
    // Only show banners for the selected city. If no city is selected AND "All locations" was not chosen,
    // return nothing so city-specific banners don't leak across locations.
    if (!data.city && !data.all) return [];
    const placement: BannerPlacement = data.placement ?? "home_top";
    const now = new Date().toISOString();

    const live = (select: string) =>
      supabase
        .from("banner_ads")
        .select(select)
        .is("category_id", null)
        .eq("active", true)
        .lte("start_at", now)
        .or(`end_at.is.null,end_at.gte.${now}`);
    type Row = {
      id: string;
      business_id: string | null;
      title: string;
      subtitle: string | null;
      image_url: string;
      mobile_image_url: string | null;
      cta_label: string | null;
      cta_url: string | null;
      city: string;
      priority: number;
      created_at: string;
      business: { slug: string; status: string } | null;
    };

    // "All locations": only banners of a business with an ACTIVE All India plan (Enterprise or Diamond; published, subscription active, started, not
    // expired: the same check as "Show in all cities"), whatever the "Show in all cities" box says. Fails closed: if the plan
    // cannot be checked, nothing shows. Nothing left = an empty list = the slot is not drawn.
    const allLocationsOnly = !!data.all && !data.city;
    const onlyActiveAllIndia = async (list: Row[]): Promise<Row[]> => {
      try {
        const ok = await activeAllIndiaBusinessIds(list.map((r) => r.business_id).filter((id): id is string => !!id));
        return list.filter((r) => !!r.business_id && ok.has(r.business_id));
      } catch {
        return [];
      }
    };

    let rows: Row[] = [];
    // 1) The visitor's own city (or, with "All locations", every city) in this slot.
    let own = live(BANNER_SELECT_NEW)
      .eq("placement", placement)
      // Priority only: the date a banner was created never decides (the order inside a priority is random, see composeHomeBanners).
      // Enough candidates are fetched so the cap of 10 below cuts a random few, not the oldest ones.
      .order("priority", { ascending: false })
      .limit(allLocationsOnly ? 500 : 200);
    // All locations: a banner without a business can never be All India, so it is left out before the plan check.
    if (allLocationsOnly) own = own.not("business_id", "is", null);
    if (data.city) own = own.ilike("city", exactIlike(data.city));
    const ownRes = await own;
    if (isMissingBannerColumns(ownRes.error)) {
      // Database not updated yet: every banner is a top banner, exactly as before. The middle slot stays empty.
      if (placement === "home_middle") return [];
      let legacy = live(BANNER_SELECT).limit(200).order("priority", { ascending: false });
      if (data.city) legacy = legacy.ilike("city", exactIlike(data.city));
      const legacyRes = await legacy;
      if (legacyRes.error) throw new Error(legacyRes.error.message);
      rows = (legacyRes.data ?? []) as unknown as Row[];
      if (allLocationsOnly) rows = await onlyActiveAllIndia(rows);
      rows = composeHomeBanners(rows, [], allLocationsOnly ? undefined : 10);
    } else {
      if (ownRes.error) throw new Error(ownRes.error.message);
      rows = (ownRes.data ?? []) as unknown as Row[];
      // 2) Middle slot of a city: then the "show in all cities" banners of OTHER cities whose business still has an
      //    active All India plan. (In "All locations" mode every banner already appears in its own slot above.)
      if (data.city && placement === "home_middle") {
        const { data: others, error: othersError } = await live(BANNER_SELECT_NEW)
          .eq("show_all_cities", true)
          .not("business_id", "is", null)
          .not("city", "ilike", exactIlike(data.city))
          .order("priority", { ascending: false })
          .limit(100);
        if (othersError) throw new Error(othersError.message);
        const candidates = (others ?? []) as unknown as Row[];
        let allowed = new Set<string>();
        try {
          allowed = await activeAllIndiaBusinessIds(candidates.map((c) => c.business_id!));
        } catch {
          // Cannot verify the plan: show nothing outside the banner's own city (fail closed).
        }
        const extra = candidates.filter((c) => c.business_id && allowed.has(c.business_id));
        rows = composeHomeBanners(rows, extra, 10);
      } else if (allLocationsOnly) {
        rows = composeHomeBanners(await onlyActiveAllIndia(rows), []);
      } else if (data.all) {
        rows = composeHomeBanners(rows, []);
      } else {
        rows = composeHomeBanners(rows, [], 10);
      }
    }
    // Banners that name a business open its page (published businesses only: a visitor cannot open anything else).
    return rows.map(({ business, ...banner }) => ({
      ...banner,
      business_slug: business && business.status === "published" ? business.slug : null,
      image_url: normalizeBannerImageUrl(banner.image_url),
      mobile_image_url: banner.mobile_image_url ? normalizeBannerImageUrl(banner.mobile_image_url) : null,
    }));
}

export const getBannerAdsForCategory = createServerFn({ method: "GET" })
  .inputValidator((input) =>
    z
      .object({ categoryId: z.string().uuid(), city: z.string().trim().min(1).max(80).optional() })
      .parse(input),
  )
  .handler(async ({ data }) => cachedFor(`banners:category:${JSON.stringify([data.categoryId, data.city?.toLowerCase() ?? ""])}`, ms(MEMORY_TTL_S.banners), () => runBannerAdsForCategory(data)));

async function runBannerAdsForCategory(data: { categoryId: string; city?: string }) {
    const supabase = createServerSupabaseClient();
    const now = new Date().toISOString();
    let query = supabase
      .from("banner_ads")
      .select("id, business_id, title, subtitle, image_url, mobile_image_url, cta_label, cta_url, city, priority")
      .eq("category_id", data.categoryId)
      .eq("active", true)
      .lte("start_at", now)
      .or(`end_at.is.null,end_at.gte.${now}`);
    // No city given ("All locations") => banners from all cities.
    if (data.city) query = query.ilike("city", exactIlike(data.city));
    const { data: banners, error } = await query.order("priority", { ascending: false }).limit(200);
    if (error) throw new Error(error.message);
    const cleaned = (banners ?? []).map((banner) => ({
      ...banner,
      image_url: normalizeBannerImageUrl(banner.image_url),
      mobile_image_url: banner.mobile_image_url ? normalizeBannerImageUrl(banner.mobile_image_url) : null,
    }));
    // Priority first, then a random order inside each priority (never by date), then the cap (and no repeats in "All locations").
    return pickCategoryBanners(cleaned, !data.city);
}

const bannerInputSchema = z.object({
  business_id: z.string().uuid().nullable().optional(),
  category_id: z.string().uuid().nullable().optional(),
  title: z.string().trim().min(2).max(120),
  subtitle: z.string().trim().max(200).nullable().optional(),
  image_url: z.string().trim().url().max(500),
  mobile_image_url: z.string().trim().url().max(500).nullable().optional(),
  cta_label: z.string().trim().max(40).nullable().optional(),
  cta_url: z.string().trim().url().max(500).nullable().optional(),
  city: z.string().trim().min(1).max(80),
  priority: z.coerce.number().int().min(0).max(9999).default(0),
  active: z.boolean().default(true),
  start_at: z.string().datetime().optional(),
  end_at: z.string().datetime().nullable().optional(),
  placement: z.enum(BANNER_PLACEMENTS as unknown as [BannerPlacement, ...BannerPlacement[]]).default("home_top"),
  show_all_cities: z.boolean().default(false),
});

const BANNER_NEEDS_MIGRATION =
  "The banner placement database update has not been applied yet (supabase/pending/banner-placement/01_migration.sql). Only top, single-city banners can be saved until then.";
const ALL_CITIES_NEEDS_ENTERPRISE = "\"Show in all cities\" needs a business with an active Enterprise or Diamond (All India) plan. Pick that business, or untick the box.";

/**
 * Rules the form cannot be trusted with. A banner shown in all cities must name a business that has an ACTIVE All India plan (Enterprise or Diamond)
 * right now, and (like every homepage banner) is not a category banner. Placement and the all-cities flag only apply to
 * homepage banners.
 */
async function assertBannerRules(data: z.infer<typeof bannerInputSchema>) {
  if (data.category_id && (data.show_all_cities || data.placement !== "home_top")) {
    throw new Error("Placement and \"Show in all cities\" are for homepage banners only. Remove the category, or use Top and leave the box unticked.");
  }
  if (!data.show_all_cities) return;
  if (!data.business_id) throw new Error(ALL_CITIES_NEEDS_ENTERPRISE);
  let ok = false;
  try {
    ok = (await activeAllIndiaBusinessIds([data.business_id])).has(data.business_id);
  } catch {
    throw new Error("Could not check the business's plan right now. Please try again.");
  }
  if (!ok) throw new Error(ALL_CITIES_NEEDS_ENTERPRISE);
}

/** The new columns are only written when they differ from the defaults, so saving an ordinary banner works before the SQL runs. */
function bannerPlacementColumns(data: { placement: BannerPlacement; show_all_cities: boolean }) {
  return data.placement === "home_top" && !data.show_all_cities ? {} : { placement: data.placement, show_all_cities: data.show_all_cities };
}

const friendlyBannerError = (error: { code?: string; message: string }) =>
  isMissingBannerColumns(error) ? BANNER_NEEDS_MIGRATION : error.message;

export const adminListBannerAds = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    // The admin check and the list run at the same time (one round trip less); nothing is returned unless the check passes.
    const [{ data: isAdmin, error: adminError }, { data, error }] = await Promise.all([
      context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" }),
      context.supabase
        .from("banner_ads")
        .select("*, business:business_id(name, city, slug)")
        .order("city", { ascending: true })
        .order("priority", { ascending: false }),
    ]);
    if (adminError) throw new Error(adminError.message);
    if (!isAdmin) throw new Error("Unauthorized");
    if (error) throw new Error(error.message);
    // A banner shows in "All locations" when it is a homepage banner that is live now and its business has an ACTIVE All India
    // plan (the same check the visitor query uses). If the plan cannot be checked, none is flagged.
    let allIndia = new Set<string>();
    try {
      allIndia = await activeAllIndiaBusinessIds((data ?? []).filter((b) => !b.category_id && b.business_id).map((b) => b.business_id as string));
    } catch {
      // no badges
    }
    return (data ?? []).map((b) => ({
      ...b,
      business: (b as unknown as { business: { name: string; city: string | null; slug: string } | null }).business,
      shows_in_all_locations: showsInAllLocations(b, allIndia),
    }));
  });

/**
 * Published businesses for the banner form's "Business" picker, each with whether it has an active All India plan (Enterprise or Diamond) right now
 * (which is what allows "Show in all cities"). Admin only.
 */
export const adminBannerBusinessOptions = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { data, error } = await context.supabase
      .from("businesses")
      .select("id, name, city")
      .eq("status", "published")
      .order("name", { ascending: true })
      .limit(2000);
    if (error) throw new Error(error.message);
    const rows = data ?? [];
    let allIndia = new Set<string>();
    try {
      allIndia = await activeAllIndiaBusinessIds(rows.map((r) => r.id));
    } catch {
      // the picker still works; the all-cities box just stays disabled
    }
    return rows.map((r) => ({ id: r.id, name: r.name, city: r.city ?? "", allIndia: allIndia.has(r.id) }));
  });

export const adminCreateBannerAd = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => bannerInputSchema.parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    await assertBannerRules(data);
    const { data: inserted, error } = await context.supabase
      .from("banner_ads")
      .insert({
        ...bannerPlacementColumns(data),
        business_id: data.business_id ?? null,
        category_id: data.category_id ?? null,
        owner_id: context.userId,
        title: data.title,
        subtitle: data.subtitle ?? null,
        image_url: normalizeBannerImageUrl(data.image_url),
        mobile_image_url: data.mobile_image_url ? normalizeBannerImageUrl(data.mobile_image_url) : null,
        cta_label: data.cta_label ?? null,
        cta_url: data.cta_url ?? null,
        city: data.city,
        priority: data.priority,
        active: data.active,
        start_at: data.start_at,
        end_at: data.end_at ?? null,
      })
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    clearPublicCaches(); // this server instance forgets its saved public answers at once (others within a few minutes)
    return inserted;
  });

export const adminUpdateBannerAd = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => bannerInputSchema.extend({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    await assertBannerRules(data);
    const { id, ...rest } = data;
    const { data: updated, error } = await context.supabase
      .from("banner_ads")
      .update({
        ...bannerPlacementColumns(rest),
        business_id: rest.business_id ?? null,
        category_id: rest.category_id ?? null,
        title: rest.title,
        subtitle: rest.subtitle ?? null,
        image_url: normalizeBannerImageUrl(rest.image_url),
        mobile_image_url: rest.mobile_image_url ? normalizeBannerImageUrl(rest.mobile_image_url) : null,
        cta_label: rest.cta_label ?? null,
        cta_url: rest.cta_url ?? null,
        city: rest.city,
        priority: rest.priority,
        active: rest.active,
        start_at: rest.start_at,
        end_at: rest.end_at ?? null,
      })
      .eq("id", id)
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    clearPublicCaches(); // this server instance forgets its saved public answers at once (others within a few minutes)
    return updated;
  });

export const adminDeleteBannerAd = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { error } = await context.supabase.from("banner_ads").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    clearPublicCaches(); // this server instance forgets its saved public answers at once (others within a few minutes)
    return { ok: true };
  });

const HOME_CATEGORY_TILES = 12;

/**
 * Number of PUBLISHED businesses per category, optionally only in one city (same exact, case-insensitive
 * match as the banners). One query shape, paged because PostgREST returns at most 1000 rows per request.
 */
async function countPublishedByCategory(supabase: ReturnType<typeof createServerSupabaseClient>, city?: string) {
  const PAGE = 1000;
  const counts = new Map<string, number>();
  for (let from = 0; ; from += PAGE) {
    let query = supabase
      .from("businesses")
      .select("category_id")
      .eq("status", "published")
      .not("category_id", "is", null)
      .order("id", { ascending: true })
      .range(from, from + PAGE - 1);
    if (city) query = query.ilike("city", exactIlike(city));
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    for (const row of data ?? []) {
      if (row.category_id) counts.set(row.category_id, (counts.get(row.category_id) ?? 0) + 1);
    }
    if ((data ?? []).length < PAGE) break;
  }
  return counts;
}

/**
 * The per-category counts, kept for a few minutes per server instance (cache-policy.ts). ONE place for this, used by the home Popular Categories and by the
 * All Categories page, so both always show the same number. No city = all cities.
 */
function cachedCategoryCounts(supabase: ReturnType<typeof createServerSupabaseClient>, city?: string) {
  const trimmed = city?.trim();
  return cachedFor(`home:counts:${trimmed ? trimmed.toLowerCase() : "*"}`, ms(MEMORY_TTL_S.counts), () => countPublishedByCategory(supabase, trimmed || undefined));
}

/**
 * All Categories page: every category that has at least one published business (in any city), A-Z, each with its number of
 * published businesses (the same count as Popular Categories, for the selected city, or all cities when none). A category with none
 * in the selected city has no `businessCount` and goes after the others (A-Z too). A category nobody is listed under at all is not
 * shown: its page would be empty ("thin"), so visitors are not sent to it.
 */
export const getCategoriesWithCounts = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) => z.object({ city: z.string().trim().max(80).optional() }).optional().parse(input) ?? {})
  .handler(async ({ data }) => {
    const supabase = createServerSupabaseClient();
    const [{ data: categories }, counts, overall] = await Promise.all([
      cachedFor("home:categories", ms(MEMORY_TTL_S.categories), async () => {
        const res = await supabase.from("categories").select("*").order("display_order", { ascending: true });
        if (res.error) throw new Error(res.error.message);
        return res;
      }),
      cachedCategoryCounts(supabase, data?.city),
      cachedCategoryCounts(supabase),
    ]);
    const withCount = (categories ?? []).filter((c) => (overall.get(c.id) ?? 0) > 0).map((c) => {
      const n = counts.get(c.id) ?? 0;
      return n > 0 ? { ...c, businessCount: n } : { ...c };
    });
    const has = withCount.filter((c) => "businessCount" in c).sort(compareCategoryName);
    const none = withCount.filter((c) => !("businessCount" in c)).sort(compareCategoryName);
    return [...has, ...none] as Array<(typeof withCount)[number] & { businessCount?: number }>;
  });

/**
 * The categories visitors may pick in the search / all-business filters: only those with at least one published business (an empty
 * category would lead to an empty page). The owner forms and the admin keep using getCategories (every category).
 */
export const getBrowsableCategories = createServerFn({ method: "GET" }).handler(async () =>
  cachedFor("home:categories:browsable", ms(MEMORY_TTL_S.categories), async () => {
    const supabase = createServerSupabaseClient();
    const [{ data, error }, counts] = await Promise.all([supabase.from("categories").select("*").order("display_order", { ascending: true }), cachedCategoryCounts(supabase)]);
    if (error) throw new Error(error.message);
    return (data ?? []).filter((c) => (counts.get(c.id) ?? 0) > 0);
  }),
);

/** Categories with at least one business, most businesses first, ties A–Z by name. */
function rankByCount<T extends { id: string; name: string }>(categories: T[], counts: Map<string, number>) {
  return categories
    .filter((c) => (counts.get(c.id) ?? 0) > 0)
    .map((c) => ({ ...c, businessCount: counts.get(c.id) as number }))
    .sort((a, b) => b.businessCount - a.businessCount || compareCategoryName(a, b));
}

/**
 * Popular Categories: the selected city's ranking first; if it has fewer categories than `limit`, the rest
 * is filled with the overall (all cities) ranking, without repeats.
 * `businessCount` (shown on the tile) is set for tiles counted in the selected city, and for every tile when no
 * city is selected. Fill-in tiles have no `businessCount`, so they show no number.
 */
function rankPopularCategories<T extends { id: string; name: string }>(
  categories: T[],
  cityCounts: Map<string, number> | null,
  overallCounts: Map<string, number>,
  limit: number,
): Array<T & { businessCount?: number }> {
  if (!cityCounts) return rankByCount(categories, overallCounts).slice(0, limit);
  const picked: Array<T & { businessCount?: number }> = rankByCount(categories, cityCounts).slice(0, limit);
  if (picked.length >= limit) return picked;
  const taken = new Set(picked.map((c) => c.id));
  const fill = rankByCount(categories, overallCounts)
    .filter((c) => !taken.has(c.id))
    .map(({ businessCount: _overall, ...category }) => category as unknown as T);
  return [...picked, ...fill].slice(0, limit);
}

/**
 * Rows that were selected with `business_reviews(rating)` embedded: turns the embedded ratings into avgRating / reviewCount.
 * (Reading ratings in the SAME query replaces a second round trip to the database on every listing page.)
 */
function withRatingSummary<T extends { business_reviews?: Array<{ rating: number }> | null }>(rows: T[] | null | undefined) {
  return (rows ?? []).map(({ business_reviews, ...rest }) => {
    const reviews = business_reviews ?? [];
    const sum = reviews.reduce((total, r) => total + r.rating, 0);
    return {
      ...rest,
      avgRating: reviews.length ? Number((sum / reviews.length).toFixed(1)) : 0,
      reviewCount: reviews.length,
    };
  });
}

/** Drops the coordinates from home rows; with a position, puts the nearest first (a business without coordinates after them, in its old order). */
function orderByDistance<T extends { latitude?: number | null; longitude?: number | null }>(rows: T[], at: { lat: number; lng: number } | null) {
  const withDistance = rows.map(({ latitude, longitude, ...rest }) => ({
    ...rest,
    distanceKm: at && latitude != null && longitude != null ? Number(haversineKm(at.lat, at.lng, latitude, longitude).toFixed(1)) : null,
  }));
  return at ? [...withDistance].sort((x, y) => (x.distanceKm ?? Infinity) - (y.distanceKm ?? Infinity)) : withDistance;
}

export const getHomeData = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) =>
    z.object({ city: z.string().optional(), lat: z.number().min(-90).max(90).optional(), lng: z.number().min(-180).max(180).optional() }).optional().parse(input) ?? {},
  )
  // The whole home answer is kept for a short time per server instance (same city + same locality = same answer).
  .handler(async ({ data }) => cachedFor(`home:data:${JSON.stringify([data?.city?.trim() ?? "", data?.lat ?? null, data?.lng ?? null])}`, ms(MEMORY_TTL_S.home), () => runHomeData(data)));

async function runHomeData(data: { city?: string; lat?: number; lng?: number } | undefined) {
    const supabase = createServerSupabaseClient();
    const city = data?.city?.trim();
    let featuredQuery = supabase
      .from("businesses")
      .select("id, name, slug, description, address, city, phone, verified, plan_tier_order, featured_image, hours, latitude, longitude, app_discount_percent, app_discount_label, app_discount_valid_until, categories:category_id(id, name, slug, color), business_reviews(rating)")
      .eq("status", "published")
      .order("plan_tier_order", { ascending: false })
      .order("plan_featured", { ascending: false })
      .order("verified", { ascending: false })
      .limit(8);
    if (city) featuredQuery = featuredQuery.ilike("city", city);

    // Platinum spotlight: Platinum (4), Enterprise (5) & Diamond (6) only — the auto-showcase perk (Diamond first)
    const SPOTLIGHT_COLS = "id, name, slug, description, address, city, phone, verified, plan_tier_order, featured_image, hours, latitude, longitude, app_discount_percent, app_discount_label, app_discount_valid_until, categories:category_id(id, name, slug, color), business_reviews(rating)";
    let spotlightQuery = supabase
      .from("businesses")
      .select(SPOTLIGHT_COLS)
      .eq("status", "published")
      .gte("plan_tier_order", 4)
      .order("plan_tier_order", { ascending: false })
      .order("verified", { ascending: false })
      .limit(8);
    if (city) spotlightQuery = spotlightQuery.ilike("city", city);
    // With a city selected, published Diamond (All India, tier 6) businesses of ANY city are shown too: a second small query,
    // merged below (never a city string inside an .or() filter). Without a city the query above already includes them, first.
    const diamondSpotlightQuery = city
      ? supabase
          .from("businesses")
          .select(SPOTLIGHT_COLS)
          .eq("status", "published")
          .gte("plan_tier_order", 6)
          .order("verified", { ascending: false })
          .limit(8)
      : null;

    const today = new Date().toISOString().slice(0, 10);
    let offersQuery = supabase
      .from("businesses")
      .select("id, name, slug, description, address, city, phone, verified, plan_tier_order, featured_image, hours, latitude, longitude, app_discount_percent, app_discount_label, app_discount_valid_until, categories:category_id(id, name, slug, color), business_reviews(rating)")
      .eq("status", "published")
      .gt("app_discount_percent", 0)
      .or(`app_discount_valid_until.is.null,app_discount_valid_until.gte.${today}`)
      .order("app_discount_percent", { ascending: false })
      .limit(8);
    if (city) offersQuery = offersQuery.ilike("city", city);

    // Popular Categories are ranked by published businesses: in the selected city first, then (to fill the
    // tiles) overall. Two count queries run in parallel with the rest — never one query per category.
    // Everything runs at once. The category list and the per-category counts change rarely, so each server instance keeps them
    // for a while (cachedFor, cache-policy.ts) instead of asking the database on every home page view.
    const [
      { data: allCategories },
      { data: featured },
      { data: offers },
      { data: spotlight },
      diamondRes,
      cityCounts,
      overallCounts,
    ] = await Promise.all([
      cachedFor("home:categories", ms(MEMORY_TTL_S.categories), async () => {
        const res = await supabase.from("categories").select("*").order("display_order", { ascending: true });
        if (res.error) throw new Error(res.error.message);
        return res;
      }),
      featuredQuery,
      offersQuery,
      spotlightQuery,
      diamondSpotlightQuery ?? Promise.resolve(null),
      city ? cachedCategoryCounts(supabase, city) : Promise.resolve(null),
      cachedCategoryCounts(supabase),
    ]);
    const categories = rankPopularCategories(allCategories ?? [], cityCounts, overallCounts, HOME_CATEGORY_TILES);

    // A locality picked inside the city (lat / lng): each section lists its businesses nearest to it first (without a position last).
    const at = data?.lat !== undefined && data?.lng !== undefined ? { lat: data.lat, lng: data.lng } : null;
    const listings = orderByDistance(withRatingSummary(featured), at);
    const topOffers = orderByDistance(withRatingSummary(offers), at);
    // Diamond first (from any city), then the city's own Platinum / Enterprise businesses, no repeats, at most 8 in all.
    // (If the Diamond query fails, the city's list is shown as before.)
    const diamondRows = diamondRes && !diamondRes.error ? (diamondRes.data ?? []) : [];
    const diamondIds = new Set(diamondRows.map((r) => (r as unknown as { id: string }).id));
    const spotlightRows = [...diamondRows, ...(spotlight ?? []).filter((r) => !diamondIds.has((r as unknown as { id: string }).id))].slice(0, 8);
    const platinumSpotlight = orderByDistance(withRatingSummary(spotlightRows as typeof spotlight), at);

    return { categories, featured: listings, topOffers, platinumSpotlight };
}

// Personalized recommendations based on the user's recently-viewed categories.
// Client passes category slugs (from localStorage) + business IDs to exclude.
export const getRecommendations = createServerFn({ method: "GET" })
  .inputValidator((input) =>
    z
      .object({
        categorySlugs: z.array(z.string().trim().min(1).max(80)).max(12).default([]),
        excludeIds: z.array(z.string().uuid()).max(24).default([]),
        city: z.string().trim().max(80).optional(),
        limit: z.coerce.number().int().min(1).max(12).optional().default(8),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    if (data.categorySlugs.length === 0) return [];
    const supabase = createServerSupabaseClient();

    const { data: cats } = await supabase
      .from("categories")
      .select("id")
      .in("slug", data.categorySlugs);
    const categoryIds = (cats ?? []).map((c) => c.id);
    if (categoryIds.length === 0) return [];

    let query = supabase
      .from("businesses")
      .select(
        "id, name, slug, description, address, city, phone, verified, plan_tier_order, featured_image, hours, app_discount_percent, app_discount_label, app_discount_valid_until, categories:category_id(id, name, slug, color)",
      )
      .eq("status", "published")
      .in("category_id", categoryIds)
      .order("plan_tier_order", { ascending: false })
      .order("plan_featured", { ascending: false })
      .order("verified", { ascending: false })
      .limit(data.limit * 2);

    if (data.city) query = query.ilike("city", data.city);
    if (data.excludeIds.length > 0) {
      query = query.not("id", "in", `(${data.excludeIds.join(",")})`);
    }

    const { data: businesses, error } = await query;
    if (error) throw new Error(error.message);

    const ids = (businesses ?? []).map((b) => b.id);
    let ratings = new Map<string, { count: number; sum: number }>();
    if (ids.length > 0) {
      const { data: counts } = await supabase
        .from("business_reviews")
        .select("business_id, rating")
        .in("business_id", ids);
      for (const r of counts ?? []) {
        const e = ratings.get(r.business_id) ?? { count: 0, sum: 0 };
        e.count += 1;
        e.sum += r.rating;
        ratings.set(r.business_id, e);
      }
    }

    return (businesses ?? []).slice(0, data.limit).map((b) => {
      const r = ratings.get(b.id);
      return {
        ...b,
        avgRating: r ? Number((r.sum / r.count).toFixed(1)) : 0,
        reviewCount: r?.count ?? 0,
      };
    });
  });

const businessFormSchema = z.object({
  id: z.string().optional(),
  name: z.string().min(2).max(120),
  slug: z.string().transform((s) => ensureSlug(s)).pipe(z.string().min(2).max(120)),
  category_id: z.string().uuid(),
  description: z.string().max(2000).optional(),
  address: z.string().max(500).optional(),
  // The locality inside the city ("Vastral"). "" clears it; left out = untouched (see createBusiness / updateBusiness).
  area: z.string().trim().max(120).optional(),
  city: z.string().max(120),
  state: z.string().max(120).optional(),
  pincode: z.string().max(20).optional(),
  phone: z.string().max(30).optional(),
  phone_secondary: z
    .string()
    .trim()
    .max(30)
    .refine((v) => v === "" || isValidIndianMobile(v), PHONE_ERROR)
    .optional(),
  email: z.string().email().max(255).optional().or(z.literal("")),
  website: optionalUrl(WEBSITE_ERROR),
  instagram_url: optionalUrl(SOCIAL_ERROR),
  facebook_url: optionalUrl(SOCIAL_ERROR),
  youtube_url: optionalUrl(SOCIAL_ERROR),
  google_maps_url: requiredUrl(MAPS_ERROR),
  // latitude / longitude are NOT accepted from the browser: the server works them out from the map link / address
  // (see resolveBusinessCoords). Any value sent is dropped by this schema.
  hours: z.record(z.string()).optional(),
  featured_image: z.string().max(1000).optional().or(z.literal("")),
  app_discount_percent: z.coerce.number().int().min(0).max(100).nullable().optional(),
  app_discount_label: z.string().max(80).optional().or(z.literal("")),
  app_discount_valid_until: z.string().max(20).optional().or(z.literal("")),
  // "Show Services / Products on my profile". Sent by the edit form only when the owner changed them.
  show_services: z.boolean().optional(),
  show_products: z.boolean().optional(),
  // Catalog link (Google Drive, ...): https:// only. "" clears it. Sent by the edit form only when it changed.
  catalog_link: httpsLink(),
});

const CATALOG_LINK_NEEDS_MIGRATION =
  "The catalog link needs a database update first (supabase/pending/catalog-link). Nothing was saved.";

const SECTION_TOGGLES_NEED_MIGRATION =
  "The Services / Products switches need a database update first (supabase/pending/section-toggles). Nothing was saved.";

/**
 * Coordinates for the "Nearby Businesses" section, worked out on the server from the Google Maps link
 * (or the address). Never throws and never takes long: when it can't be resolved the business is saved without them.
 */
async function resolveBusinessCoords(
  fields: { google_maps_url?: string | null; address?: string | null; city?: string | null; state?: string | null },
  userId: string,
): Promise<{ latitude: number; longitude: number } | null> {
  try {
    const found = await Promise.race([
      resolveCoords(fields, {
        geocodeKey: process.env.GOOGLE_MAPS_API_KEY,
        rateLimitKey: `save:${userId}`,
        // City centres we already know (src/data/city-coords.json) catch geocoder answers that landed in the wrong town.
        cityCentre: fields.city ? (cityCentres as Record<string, { lat: number; lng: number }>)[cityKey(fields.city)] : null,
      }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 9000)),
    ]);
    return found ? { latitude: found.lat, longitude: found.lng } : null;
  } catch {
    return null;
  }
}

/** True when a query failed because a column does not exist yet (the quick-listing SQL has not been applied). */
const isMissingColumnError = (error: { code?: string; message?: string } | null | undefined) =>
  !!error && (error.code === "42703" || error.code === "PGRST204" || /does not exist|schema cache/i.test(error.message ?? ""));

/** Rows in business_photos per business, for the businesses given. */
async function photoCountsFor(supabase: ReturnType<typeof createServerSupabaseClient>, ids: string[]): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  if (ids.length === 0) return counts;
  const { data } = await supabase.from("business_photos").select("business_id").in("business_id", ids).limit(20000);
  for (const row of data ?? []) counts.set(row.business_id, (counts.get(row.business_id) ?? 0) + 1);
  return counts;
}

/** True when an insert / update failed because another business already has that slug (unique index, SQLSTATE 23505). */
function isSlugConflict(error: { code?: string; message?: string }): boolean {
  return error.code === "23505" && /slug/i.test(error.message ?? "");
}

export const createBusiness = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => businessFormSchema.parse(input))
  .handler(async ({ data, context }) => {
    const supabase = context.supabase;
    const userId = context.userId;
    const coords = await resolveBusinessCoords(data, userId);

    // The slug is the page address (/business/<slug>), so it must be unique across ALL businesses. Checked here on the
    // server (the form cannot know about other owners' pending listings); a taken slug becomes slug-2, slug-3, ...
    const row = (slug: string) => ({
      ...data,
      slug,
      ...(coords ?? {}),
      owner_id: userId,
      status: "pending",
      // Only sent when there is an area (an empty value is dropped from the request, so no `area` column is needed to save without one).
      area: data.area || undefined,
      phone_secondary: data.phone_secondary || null,
      website: data.website || null,
      email: data.email || null,
      instagram_url: data.instagram_url || null,
      facebook_url: data.facebook_url || null,
      youtube_url: data.youtube_url || null,
      google_maps_url: data.google_maps_url || null,
      featured_image: data.featured_image || null,
      app_discount_percent:
        data.app_discount_percent == null || Number.isNaN(data.app_discount_percent)
          ? null
          : data.app_discount_percent,
      app_discount_label: data.app_discount_label ? data.app_discount_label : null,
      app_discount_valid_until: data.app_discount_valid_until ? data.app_discount_valid_until : null,
    });
    let business: { id: string; slug: string } | null = null;
    // Two sign-ups choosing the same slug at the same moment: the second insert fails on the unique index (once
    // unique-slug/02_migration.sql is applied); ask again and take the next free one.
    for (let attempt = 0; attempt < 3 && !business; attempt++) {
      const slug = await uniqueBusinessSlug(data.slug, { fallbackClient: supabase });
      const { data: inserted, error } = await supabase.from("businesses").insert(row(slug)).select("id, slug").single();
      if (!error) {
        business = inserted;
      } else if (!isSlugConflict(error) || attempt === 2) {
        throw new Error(error.message);
      }
    }
    if (!business) throw new Error("Could not create the business. Please try again.");

    const { data: isOwner } = await supabase.rpc("has_role", { _user_id: userId, _role: "business_owner" });
    if (!isOwner) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      await supabaseAdmin.from("user_roles").insert({ user_id: userId, role: "business_owner" }).select();
    }

    clearPublicCaches(); // this server instance forgets its saved public answers at once (others within a few minutes)
    return business;
  });

const QUICK_NEEDS_MIGRATION =
  "Quick listing is not switched on yet (supabase/pending/quick-listing/01_migration.sql has not been applied).";

const quickListingSchema = z.object({
  name: z.string().trim().min(2, "Enter the business name").max(120),
  contactName: z.string().trim().min(2, "Enter the contact person's name").max(80),
  phone: z.string().trim().max(30).refine(isValidIndianMobile, PHONE_ERROR),
  city: z.string().trim().min(1, "Choose the city").max(120),
  categoryId: z.string().uuid().nullable().optional(),
});

/** Which "list your business" form this person gets: admins always the full one; everyone else the quick one once the database is ready. */
export const getListingFlow = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    const probe = await context.supabase.from("businesses").select("quick_lead").limit(1);
    return { isAdmin: !!isAdmin, quickReady: !probe.error };
  });

/**
 * The quick form: business name, contact person, phone, city (category optional). Creates a PENDING business flagged as a
 * quick lead; nothing is invented for the fields that were not asked. Admins use the full form instead.
 */
export const createQuickListing = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => quickListingSchema.parse(input))
  .handler(async ({ data, context }) => {
    const supabase = context.supabase;
    const userId = context.userId;
    const { data: isAdmin } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
    if (isAdmin) throw new Error("Admins add businesses with the full form.");

    // A double tap sends the same lead twice: return the one just created instead of adding a second.
    const since = new Date(Date.now() - 10 * 60_000).toISOString();
    const { data: recent, error: recentError } = await supabase
      .from("businesses")
      .select("id, slug")
      .eq("owner_id", userId)
      .eq("quick_lead", true)
      .ilike("name", exactIlike(data.name))
      .gte("created_at", since)
      .limit(1);
    if (recentError) throw new Error(isMissingColumnError(recentError) ? QUICK_NEEDS_MIGRATION : recentError.message);
    if (recent && recent[0]) return { id: recent[0].id, slug: recent[0].slug };

    const base = ensureSlug(data.name);
    let business: { id: string; slug: string } | null = null;
    for (let attempt = 0; attempt < 3 && !business; attempt++) {
      const slug = await uniqueBusinessSlug(base, { fallbackClient: supabase });
      const { data: inserted, error } = await supabase
        .from("businesses")
        .insert({
          name: data.name,
          slug,
          city: data.city,
          phone: data.phone,
          contact_name: data.contactName,
          category_id: data.categoryId ?? null,
          owner_id: userId,
          status: "pending",
          quick_lead: true,
        })
        .select("id, slug")
        .single();
      if (!error) {
        business = inserted;
      } else if (isMissingColumnError(error) || error.code === "23502") {
        throw new Error(QUICK_NEEDS_MIGRATION);
      } else if (!isSlugConflict(error) || attempt === 2) {
        throw new Error(error.message);
      }
    }
    if (!business) throw new Error("Could not save your listing. Please try again.");

    const { data: isOwner } = await supabase.rpc("has_role", { _user_id: userId, _role: "business_owner" });
    if (!isOwner) {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      await supabaseAdmin.from("user_roles").insert({ user_id: userId, role: "business_owner" }).select();
    }
    clearPublicCaches(); // this server instance forgets its saved public answers at once (others within a few minutes)
    return business;
  });

export const updateBusiness = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => businessFormSchema.parse(input))
  .handler(async ({ data, context }) => {
    const supabase = context.supabase;
    const userId = context.userId;
    if (!data.id) throw new Error("Business id is required");

    const { data: existing, error: existingError } = await supabase
      .from("businesses")
      .select("owner_id, slug, google_maps_url, address, city, state, latitude, longitude")
      .eq("id", data.id)
      .maybeSingle();
    if (existingError) throw new Error(existingError.message);
    if (!existing) throw new Error("Business not found");

    const { data: isAdmin } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
    if (existing.owner_id !== userId && !isAdmin) throw new Error("Unauthorized");

    // "Show Services / Products on my profile": a plan without that section cannot switch it ON (switching OFF is always fine).
    if (!isAdmin && (data.show_services === true || data.show_products === true)) {
      const features = await loadPlanFeatures(supabase as unknown as PlanDb, userId, data.id);
      if (data.show_services === true && !features.services) throw new Error(sectionPlanMessage("services"));
      if (data.show_products === true && !features.products) throw new Error(sectionPlanMessage("products"));
    }

    // Work out the coordinates again only when the map link or address changed, or there are none yet.
    // A changed place whose new location can't be found loses the old (now wrong) coordinates.
    const same = (a?: string | null, b?: string | null) => (a ?? "").trim() === (b ?? "").trim();
    const placeChanged =
      !same(existing.google_maps_url, data.google_maps_url) ||
      !same(existing.address, data.address) ||
      !same(existing.city, data.city) ||
      !same(existing.state, data.state);
    const hasCoords = existing.latitude != null && existing.longitude != null;
    let coordsPatch: { latitude: number | null; longitude: number | null } | Record<string, never> = {};
    if (placeChanged || !hasCoords) {
      const coords = await resolveBusinessCoords(data, userId);
      if (coords) coordsPatch = coords;
      else if (placeChanged) coordsPatch = { latitude: null, longitude: null };
    }

    const { id, ...rest } = data;
    const patch = (slug: string) => ({
      ...rest,
      slug,
      ...coordsPatch,
      // undefined = untouched (dropped from the request); "" = clear the saved area.
      area: rest.area === undefined ? undefined : rest.area || null,
      phone_secondary: rest.phone_secondary || null,
      website: rest.website || null,
      email: rest.email || null,
      instagram_url: rest.instagram_url || null,
      facebook_url: rest.facebook_url || null,
      youtube_url: rest.youtube_url || null,
      google_maps_url: rest.google_maps_url || null,
      featured_image: rest.featured_image || null,
      ...(rest.catalog_link !== undefined ? { catalog_link: rest.catalog_link || null } : {}),
      app_discount_percent:
        rest.app_discount_percent == null || Number.isNaN(rest.app_discount_percent)
          ? null
          : rest.app_discount_percent,
      app_discount_label: rest.app_discount_label ? rest.app_discount_label : null,
      app_discount_valid_until: rest.app_discount_valid_until ? rest.app_discount_valid_until : null,
    });
    // A slug that did not change is kept as it is. A new one must not collide with ANY other business (taken -> slug-2, ...).
    const slugChanged = rest.slug !== existing.slug;
    let finalSlug = existing.slug;
    let updatedRows: { id: string }[] | null = null;
    for (let attempt = 0; attempt < 3 && !updatedRows; attempt++) {
      finalSlug = slugChanged ? await uniqueBusinessSlug(rest.slug, { excludeId: id, fallbackClient: supabase }) : existing.slug;
      const { data: rows, error } = await supabase.from("businesses").update(patch(finalSlug)).eq("id", id).select("id");
      if (error) {
        if (slugChanged && isSlugConflict(error) && attempt < 2) continue;
        if (isMissingColumnError(error) && /show_(services|products)/.test(error.message ?? "")) throw new Error(SECTION_TOGGLES_NEED_MIGRATION);
        if (isMissingColumnError(error) && /catalog_link/.test(error.message ?? "")) throw new Error(CATALOG_LINK_NEEDS_MIGRATION);
        if (isCatalogNotAllowedError(error)) throw new Error(CATALOG_PLAN_MESSAGE);
        throw new Error(friendlyEditError(error, error.message));
      }
      // The database silently skips an update the row-level-security policy refuses (owner of a published
      // business with no active plan): no error, zero rows. Report it instead of pretending it saved.
      if (!rows || rows.length === 0) throw new Error(EDIT_LOCKED_MESSAGE);
      updatedRows = rows;
    }
    clearPublicCaches(); // this server instance forgets its saved public answers at once (others within a few minutes)
    return { success: true, slug: finalSlug };
  });

// -------- Admin: business approval --------

export const listPendingBusinesses = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const supabase = context.supabase;

    const base =
      "id, name, slug, description, address, city, state, phone, phone_secondary, email, website, featured_image, status, created_at, owner_id, category_id, categories:category_id(name, slug)";
    const query = (cols: string) => supabase.from("businesses").select(cols).eq("status", "pending").order("created_at", { ascending: false });
    // contact_name / quick_lead exist once the quick-listing SQL has run; until then the list works as before.
    const loadRows = async () => {
      let res = await query(`${base}, contact_name, quick_lead`);
      if (res.error && isMissingColumnError(res.error)) res = await query(base);
      if (res.error) throw new Error(res.error.message);
      const found = (res.data ?? []) as unknown as Array<Record<string, unknown> & { id: string }>;
      return { found, photos: await photoCountsFor(supabase, found.map((b) => b.id)) };
    };
    // The admin check and the list run at the same time (one round trip less); nothing is returned unless the check passes.
    // (A failed list is held back until the check is known, so a non-admin always gets "Unauthorized".)
    const [{ data: isAdmin }, loaded] = await Promise.all([
      supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" }),
      loadRows().then(
        (value) => ({ value }),
        (error: unknown) => ({ error }),
      ),
    ]);
    if (!isAdmin) throw new Error("Unauthorized");
    if ("error" in loaded) throw loaded.error;
    const { found: rows, photos } = loaded.value;
    return rows.map((b) => {
      const photoCount = photos.get(b.id) ?? 0;
      return {
        ...(b as unknown as {
          id: string; name: string; slug: string; description: string | null; address: string | null; city: string | null;
          state: string | null; phone: string | null; phone_secondary: string | null; email: string | null; website: string | null;
          featured_image: string | null; status: string; created_at: string; owner_id: string | null;
        }),
        categoryName: (b as unknown as { categories: { name: string } | null }).categories?.name ?? "",
        contactName: (b.contact_name as string | null | undefined) ?? null,
        quickLead: b.quick_lead === true,
        photoCount,
        gaps: publishGaps({ category_id: b.category_id as string | null, address: b.address as string | null, featured_image: b.featured_image as string | null, photoCount }),
      };
    });
  });

export const reviewBusinessSubmission = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        id: z.string().uuid(),
        action: z.enum(["approve", "reject"]),
        force: z.boolean().optional(),
        /** "Notify users of this city" (city push). Only `false` is sent: the database default is ON. */
        notifyCity: z.boolean().optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const supabase = context.supabase;
    const { data: isAdmin } = await supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (!isAdmin) throw new Error("Unauthorized");

    // Publishing a listing with no category, no address or no photo needs a second, deliberate confirmation.
    if (data.action === "approve" && !data.force) {
      const { data: biz, error: bizError } = await supabase
        .from("businesses")
        .select("category_id, address, featured_image")
        .eq("id", data.id)
        .maybeSingle();
      if (bizError) throw new Error(bizError.message);
      if (!biz) throw new Error("Business not found");
      const photoCount = (await photoCountsFor(supabase, [data.id])).get(data.id) ?? 0;
      const gaps = publishGaps({ category_id: biz.category_id, address: biz.address, featured_image: biz.featured_image, photoCount });
      if (gaps.length > 0) return { success: false as const, needsConfirm: true as const, gaps };
    }

    const newStatus = data.action === "approve" ? "published" : "rejected";
    const patch: Record<string, unknown> = { status: newStatus };
    if (data.action === "approve" && data.notifyCity === false) patch.notify_city = false;
    const { error } = await supabase.from("businesses").update(patch as never).eq("id", data.id);
    if (error) {
      if (patch.notify_city === false && isMissingColumnError(error)) {
        throw new Error("The 'Notify users of this city' switch is not in the database yet (run supabase/pending/city-push/01_migration.sql). Nothing was published.");
      }
      throw new Error(error.message);
    }
    clearPublicCaches(); // this server instance forgets its saved public answers at once (others within a few minutes)
    return { success: true as const, needsConfirm: false as const, status: newStatus };
  });

// -------- Admin: verified toggle --------

export const adminListPublishedBusinesses = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const supabase = context.supabase;
    // The admin check and the list run at the same time (one round trip less); nothing is returned unless the check passes.
    const [{ data: isAdmin }, { data, error }] = await Promise.all([
      supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" }),
      supabase
        .from("businesses")
        .select("id, name, slug, city, phone, phone_secondary, email, verified, created_at, categories:category_id(name)")
        .eq("status", "published")
        .order("verified", { ascending: true })
        .order("created_at", { ascending: false })
        .limit(200),
    ]);
    if (!isAdmin) throw new Error("Unauthorized");
    if (error) throw new Error(error.message);
    return (data ?? []).map((b) => ({
      id: b.id,
      name: b.name,
      slug: b.slug,
      city: b.city,
      phone: b.phone,
      phoneSecondary: b.phone_secondary,
      email: b.email,
      verified: b.verified,
      created_at: b.created_at,
      categoryName: (b as unknown as { categories: { name: string } | null }).categories?.name ?? "",
    }));
  });

export const adminSetVerified = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z.object({ id: z.string().uuid(), verified: z.boolean() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const supabase = context.supabase;
    const { data: isAdmin } = await supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (!isAdmin) throw new Error("Unauthorized");

    const { error } = await supabase
      .from("businesses")
      .update({ verified: data.verified })
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    clearPublicCaches(); // this server instance forgets its saved public answers at once (others within a few minutes)
    return { success: true };
  });

export const adminListAuditLogs = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const supabase = context.supabase;
    // The admin check and the list run at the same time (one round trip less); nothing is returned unless the check passes.
    const [{ data: isAdmin }, { data, error }] = await Promise.all([
      supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" }),
      supabase
        .from("audit_logs")
        .select("id, event_type, actor_id, target_user_id, details, created_at")
        .order("created_at", { ascending: false })
        .limit(200),
    ]);
    if (!isAdmin) throw new Error("Unauthorized");
    if (error) throw new Error(error.message);
    return (data ?? []).map((row) => ({
      id: row.id,
      event_type: row.event_type,
      actor_id: row.actor_id,
      target_user_id: row.target_user_id,
      details: JSON.stringify(row.details ?? {}),
      created_at: row.created_at,
    }));
  });

export const adminGetStats = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const supabase = context.supabase;

    // The admin check runs together with the counts (one round trip less); nothing is returned unless it passes.
    const [
      { data: isAdmin },
      { count: totalBusinesses },
      { count: publishedBusinesses },
      { count: pendingBusinesses },
      { count: verifiedBusinesses },
      { count: totalCategories },
      { count: totalReviews },
      { count: totalClaims },
      { count: activeBanners },
      { count: totalRoles },
    ] = await Promise.all([
      supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" }),
      supabase.from("businesses").select("id", { count: "exact", head: true }),
      supabase.from("businesses").select("id", { count: "exact", head: true }).eq("status", "published"),
      supabase.from("businesses").select("id", { count: "exact", head: true }).eq("status", "pending"),
      supabase.from("businesses").select("id", { count: "exact", head: true }).eq("verified", true),
      supabase.from("categories").select("id", { count: "exact", head: true }),
      supabase.from("business_reviews").select("id", { count: "exact", head: true }),
      supabase.from("discount_claims").select("id", { count: "exact", head: true }),
      supabase.from("banner_ads").select("id", { count: "exact", head: true }).eq("active", true),
      supabase.from("user_roles").select("id", { count: "exact", head: true }),
    ]);
    if (!isAdmin) throw new Error("Unauthorized");

    return {
      totalBusinesses: totalBusinesses ?? 0,
      publishedBusinesses: publishedBusinesses ?? 0,
      pendingBusinesses: pendingBusinesses ?? 0,
      verifiedBusinesses: verifiedBusinesses ?? 0,
      totalCategories: totalCategories ?? 0,
      totalReviews: totalReviews ?? 0,
      totalClaims: totalClaims ?? 0,
      activeBanners: activeBanners ?? 0,
      totalRoles: totalRoles ?? 0,
    };
  });

const reviewSchema = z.object({
  businessId: z.string().uuid(),
  rating: z.coerce.number().min(1).max(5),
  review: z.string().max(1000).optional(),
});

export const addReview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => reviewSchema.parse(input))
  .handler(async ({ data, context }) => {
    const supabase = context.supabase;
    const { error } = await supabase.from("business_reviews").insert({
      business_id: data.businessId,
      user_id: context.userId,
      rating: data.rating,
      review: data.review || null,
    });
    if (error) throw new Error(error.message);
    return { success: true };
  });

const claimSchema = z.object({
  businessId: z.string().uuid(),
  message: z.string().max(1000).optional(),
});

export const submitClaim = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => claimSchema.parse(input))
  .handler(async ({ data, context }) => {
    const supabase = context.supabase;
    const { error } = await supabase.from("business_claims").insert({
      business_id: data.businessId,
      user_id: context.userId,
      message: data.message || null,
    });
    if (error) throw new Error(error.message);
    return { success: true };
  });

/** Just "is the signed-in user an admin?": one quick call for the /admin gate (getDashboard does much more). */
export const getIsAdmin = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    return { isAdmin: isAdmin === true };
  });

export const getDashboard = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const supabase = context.supabase;
    const userId = context.userId;

    const [{ data: isAdmin }, { data: isOwner }, { data: isTravelAdmin }] = await Promise.all([
      supabase.rpc("has_role", { _user_id: userId, _role: "admin" }),
      supabase.rpc("has_role", { _user_id: userId, _role: "business_owner" }),
      // The travel partner role (supabase/pending/travel-admin). Until that SQL has run the value does not exist in the enum, the call
      // answers with an error and `data` is null = "no": it can never break the dashboard. The generated enum type does not list the
      // value yet, hence the cast.
      supabase.rpc("has_role", { _user_id: userId, _role: "travel_admin" as unknown as "admin" }),
    ]);

    const baseCols =
      "id, name, slug, status, city, phone, phone_secondary, category_id, current_plan_id, plan_tier_order, plans:current_plan_id(name, slug, analytics_access, max_services, max_products), categories:category_id(name, slug)";
    const buildQuery = (cols: string) => {
      let q = supabase.from("businesses").select(cols).order("created_at", { ascending: false });
      if (!isAdmin) q = q.eq("owner_id", userId);
      return q;
    };
    // quick_lead & co exist once the quick-listing SQL has run; until then the dashboard works as before.
    // The businesses and the claims are independent: ask for both at once.
    let claimsQuery = supabase
      .from("business_claims")
      .select("id, business_id, user_id, status, message, created_at, businesses:business_id(name, slug, city)")
      .order("created_at", { ascending: false });
    if (!isAdmin) {
      claimsQuery = claimsQuery.eq("user_id", userId);
    }
    let [businessesRes, claimsRes] = await Promise.all([
      buildQuery(`${baseCols}, quick_lead, contact_name, address, description, hours, featured_image`),
      claimsQuery,
    ]);
    if (businessesRes.error && isMissingColumnError(businessesRes.error)) businessesRes = await buildQuery(baseCols);
    const businesses = businessesRes.data;
    const businessesError = businessesRes.error;
    if (businessesError) throw new Error(businessesError.message);
    const claims = claimsRes.data;
    const claimsError = claimsRes.error;
    if (claimsError) throw new Error(claimsError.message);

    // Which of the owner's businesses are locked for editing (published, no active plan). Admins are never locked.
    // Fails open if business_owner_can_edit is not installed yet.
    const lockedIds = new Set<string>();
    if (!isAdmin) {
      await Promise.all(
        (businesses ?? []).map(async (b) => {
          const id = (b as unknown as { id: string }).id;
          const { data: canEdit, error: canEditError } = await supabase.rpc("business_owner_can_edit", {
            _business_id: id,
          });
          if (!canEditError && canEdit === false) lockedIds.add(id);
        }),
      );
    }

    // Quick leads (owner view): has a plan been activated yet? If not, they wait; if so, they complete their details.
    type Quick = { quick_lead?: boolean; address?: string | null; description?: string | null; hours?: unknown; featured_image?: string | null; category_id?: string | null };
    const planActive = new Map<string, boolean>();
    const photos = new Map<string, number>();
    const quickIds = (businesses ?? [])
      .filter((b) => (b as unknown as Quick).quick_lead === true)
      .map((b) => (b as unknown as { id: string }).id);
    // Owner view only: the results are used for `!isAdmin` alone, so admins (hundreds of quick leads) skip these lookups.
    if (!isAdmin && quickIds.length > 0) {
      await Promise.all(
        quickIds.map(async (id) => {
          const { data: active, error: activeError } = await supabase.rpc("business_has_active_plan" as never, { _business_id: id } as never);
          // If the function is not installed, fall back to the edit lock (a quick lead without a plan is locked).
          planActive.set(id, activeError ? !lockedIds.has(id) : (active as unknown) === true);
        }),
      );
      for (const [id, n] of await photoCountsFor(supabase, quickIds)) photos.set(id, n);
    }

    const typedBusinesses = (businesses ?? []).map((b) => ({
      quickLead: (b as unknown as Quick).quick_lead === true,
      contactName: (b as unknown as { contact_name?: string | null }).contact_name ?? null,
      // Owner view only: a quick lead whose plan is not active yet shows "Waiting for activation".
      waitingActivation: !isAdmin && (b as unknown as Quick).quick_lead === true && planActive.get((b as unknown as { id: string }).id) !== true,
      checklist:
        !isAdmin && (b as unknown as Quick).quick_lead === true && planActive.get((b as unknown as { id: string }).id) === true
          ? completionChecklist({ ...(b as unknown as Quick), photoCount: photos.get((b as unknown as { id: string }).id) ?? 0 })
          : null,
      editLocked: lockedIds.has((b as unknown as { id: string }).id),
      id: (b as unknown as { id: string }).id,
      name: (b as unknown as { name: string }).name,
      slug: (b as unknown as { slug: string }).slug,
      status: (b as unknown as { status: string }).status,
      city: (b as unknown as { city: string | null }).city,
      phone: (b as unknown as { phone: string | null }).phone,
      phoneSecondary: (b as unknown as { phone_secondary: string | null }).phone_secondary,
      categoryName: (b as unknown as { categories: { name: string } | null }).categories?.name ?? "",
      planName: (b as unknown as { plans: { name: string } | null }).plans?.name ?? null,
      planTierOrder: (b as unknown as { plan_tier_order: number }).plan_tier_order ?? 0,
      analyticsAccess: !!(b as unknown as { plans: { analytics_access: boolean } | null }).plans?.analytics_access,
      // Which sections this business's plan includes (an admin sees everything).
      sections: (() => {
        const row = b as unknown as { current_plan_id: string | null; plans: { name: string; max_services: number | null; max_products: number | null } | null };
        const f = planFeaturesFor(row.plans, { isAdmin: !!isAdmin, hasPlan: row.current_plan_id != null });
        return { services: f.services, products: f.products };
      })(),
    }));

    const typedClaims = (claims ?? []).map((c) => ({
      id: (c as unknown as { id: string }).id,
      status: (c as unknown as { status: string }).status,
      message: (c as unknown as { message: string | null }).message,
      businessName: (c as unknown as { businesses: { name: string } | null }).businesses?.name ?? "",
    }));

    // Decided HERE (server, has_role), not in the browser: the dashboard shows the "Travel Enquiries" tab only when this is true. The
    // enquiries themselves are protected again by the database rules (RLS) for whoever asks.
    const canManageTravel = !!isAdmin || !!isTravelAdmin;
    return { businesses: typedBusinesses, claims: typedClaims, isAdmin: !!isAdmin, isOwner: !!isOwner, canManageTravel };
  });

export const updateClaimStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z.object({ claimId: z.string().uuid(), status: z.enum(["approved", "rejected"]) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const supabase = context.supabase;
    const { data: isAdmin } = await supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (!isAdmin) throw new Error("Unauthorized");

    const { data: claim } = await supabase
      .from("business_claims")
      .select("business_id, user_id")
      .eq("id", data.claimId)
      .single();
    if (!claim) throw new Error("Claim not found");

    const { error } = await supabase
      .from("business_claims")
      .update({ status: data.status })
      .eq("id", data.claimId);
    if (error) throw new Error(error.message);

    if (data.status === "approved") {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      await supabaseAdmin
        .from("businesses")
        .update({ owner_id: claim.user_id })
        .eq("id", claim.business_id);
      await supabaseAdmin.from("user_roles").insert({ user_id: claim.user_id, role: "business_owner" }).select();
    }

    return { success: true };
  });

// -------- Archive / restore / permanent delete (admin only) --------
// Businesses are never hard-deleted from the app any more: deleting a business also deletes its subscriptions and
// payment history (ON DELETE CASCADE). "Archived" hides it everywhere public and keeps every row.

async function requireAdmin(context: { supabase: ReturnType<typeof createServerSupabaseClient>; userId: string }) {
  const { data: isAdmin } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
  if (!isAdmin) throw new Error("Unauthorized");
}

/** Every business with its status, for the admin "Businesses" tab (published, pending, rejected, archived). */
export const adminListAllBusinesses = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireAdmin(context as never);
    const base =
      "id, name, slug, city, phone, phone_secondary, email, status, verified, created_at, category_id, address, featured_image, owner_id, categories:category_id(name), plans:current_plan_id(name)";
    const query = (cols: string) => context.supabase.from("businesses").select(cols).order("created_at", { ascending: false }).limit(2000);
    // lead_source exists once supabase/pending/quick-add has run, contact_name / quick_lead once quick-listing has, the archive columns once
    // supabase/pending/business-archive-info has: fall back step by step.
    let res = await query(`${base}, contact_name, quick_lead, lead_source, archived_from_status, archived_at, archived_by`);
    if (res.error && isMissingColumnError(res.error)) res = await query(`${base}, contact_name, quick_lead, lead_source`);
    if (res.error && isMissingColumnError(res.error)) res = await query(`${base}, contact_name, quick_lead`);
    if (res.error && isMissingColumnError(res.error)) res = await query(base);
    if (res.error) throw new Error(res.error.message);
    const rows = (res.data ?? []) as unknown as Array<{
      id: string; name: string; slug: string; city: string | null; phone: string | null; phone_secondary: string | null;
      email: string | null; status: string; verified: boolean; created_at: string; category_id: string | null;
      address: string | null; featured_image: string | null; owner_id: string | null; contact_name?: string | null; quick_lead?: boolean; lead_source?: string | null;
      archived_from_status?: string | null; archived_at?: string | null; archived_by?: string | null;
      categories: { name: string } | null; plans: { name: string } | null;
    }>;
    // Photo counts only for the leads that are still pending (that is where the warning is shown).
    const pendingIds = rows.filter((b) => b.status === "pending").map((b) => b.id);
    const photos = await photoCountsFor(context.supabase, pendingIds);
    // When / by whom / from which status each ARCHIVED business was archived: the columns when they exist (they cover every way of archiving),
    // otherwise the audit log entry written by adminSetBusinessStatus (only archives done after this was added).
    const archivedRows = rows.filter((b) => b.status === "archived");
    const fromAudit = archivedRows.some((b) => !b.archived_at) ? await archiveEventsFromAudit(context.supabase) : new Map<string, ArchiveEvent>();
    const archiveOf = new Map<string, ArchiveEvent>();
    for (const b of archivedRows) {
      const ev = fromAudit.get(b.id);
      archiveOf.set(b.id, { at: b.archived_at ?? ev?.at ?? null, byId: b.archived_by ?? ev?.byId ?? null, fromStatus: b.archived_from_status ?? ev?.fromStatus ?? null });
    }
    // Who owns each business (and who archived it), as an e-mail (service client, admin-only function). If it cannot be read the list still works.
    let ownerEmails = new Map<string, string>();
    try {
      ownerEmails = await authEmailsByIds([...new Set([...rows.map((b) => b.owner_id), ...[...archiveOf.values()].map((a) => a.byId)].filter((id): id is string => !!id))]);
    } catch (e) {
      console.error("[adminListAllBusinesses] owner e-mails unavailable", e);
    }
    return rows.map((b) => ({
      /** Only for archived businesses: when, by whom (e-mail) and from which status it was archived. Any part can be null (not recorded). */
      archive: b.status === "archived"
        ? (() => {
            const a = archiveOf.get(b.id);
            return { at: a?.at ?? null, byEmail: a?.byId ? ownerEmails.get(a.byId) ?? null : null, fromStatus: a?.fromStatus ?? null };
          })()
        : null,
      ownerId: b.owner_id,
      ownerEmail: b.owner_id ? ownerEmails.get(b.owner_id) ?? null : null,
      id: b.id,
      name: b.name,
      slug: b.slug,
      city: b.city,
      phone: b.phone,
      phoneSecondary: b.phone_secondary,
      email: b.email,
      status: b.status,
      verified: b.verified,
      created_at: b.created_at,
      categoryName: b.categories?.name ?? "",
      planName: b.plans?.name ?? null,
      contactName: b.contact_name ?? null,
      quickLead: b.quick_lead === true,
      leadSource: b.lead_source ?? null,
      gaps: publishGaps({ category_id: b.category_id, address: b.address, featured_image: b.featured_image, photoCount: photos.get(b.id) ?? 0 }),
    }));
  });

const adminQuickAddSchema = z.object({
  name: z.string().trim().min(2, "Enter the business name").max(120),
  contactName: z.string().trim().min(2, "Enter the contact person's name").max(80),
  phone: z.string().trim().max(30).refine(isValidIndianMobile, PHONE_ERROR),
  categoryId: z.string().uuid("Choose a category"),
  city: z.string().trim().min(1, "Choose the city").max(120),
  source: z.string().trim().max(120).nullable().optional(),
  /** true = the admin saw the "this phone already exists" warning and chose to save anyway. */
  force: z.boolean().optional(),
});

/**
 * Admin "Quick add" (leads collected at an event). Creates the business exactly like the owner quick listing: pending, quick_lead,
 * contact name, phone, unique slug; the admin is the owner for now. A phone number that already belongs to a business is NOT saved
 * unless `force` is set: the existing business is returned instead so the admin can look at it.
 */
export const adminQuickAddBusiness = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => adminQuickAddSchema.parse(input))
  .handler(async ({ data, context }) => {
    await requireAdmin(context as never);
    const supabase = context.supabase;

    if (!data.force) {
      const { data: existing, error: existingError } = await supabase
        .from("businesses")
        .select("id, name, slug, city, status, phone, phone_secondary")
        .limit(5000);
      if (existingError) throw new Error(existingError.message);
      const dup = findPhoneDuplicate(existing ?? [], data.phone);
      if (dup) {
        return {
          saved: null,
          sourceSaved: true,
          duplicate: { id: dup.id, name: dup.name, slug: dup.slug, city: dup.city, status: dup.status, phone: dup.phone ?? dup.phone_secondary },
        };
      }
    }

    const base = ensureSlug(data.name);
    const source = data.source?.trim() || null;
    let sourceSaved = true;
    let saved: { id: string; slug: string; name: string } | null = null;
    for (let attempt = 0; attempt < 3 && !saved; attempt++) {
      const slug = await uniqueBusinessSlug(base, { fallbackClient: supabase });
      const row: TablesInsert<"businesses"> = {
        name: data.name,
        slug,
        city: data.city,
        phone: data.phone,
        contact_name: data.contactName,
        category_id: data.categoryId,
        owner_id: context.userId,
        status: "pending",
        quick_lead: true,
      };
      if (source && sourceSaved) row.lead_source = source;
      let res = await supabase.from("businesses").insert(row).select("id, slug, name").single();
      if (res.error && source && sourceSaved && isMissingColumnError(res.error)) {
        // supabase/pending/quick-add has not been run yet: save the lead without its source and say so.
        sourceSaved = false;
        delete row.lead_source;
        res = await supabase.from("businesses").insert(row).select("id, slug, name").single();
      }
      if (!res.error) {
        saved = res.data;
      } else if (isMissingColumnError(res.error) || res.error.code === "23502") {
        throw new Error(QUICK_NEEDS_MIGRATION);
      } else if (!isSlugConflict(res.error) || attempt === 2) {
        throw new Error(res.error.message);
      }
    }
    if (!saved) throw new Error("Could not save the lead. Please try again.");
    clearPublicCaches(); // this server instance forgets its saved public answers at once (others within a few minutes)
    return { saved, sourceSaved: !source || sourceSaved, duplicate: null };
  });

/** The last few quick leads (newest first) for the list under the Quick add form. */
export const adminRecentQuickLeads = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireAdmin(context as never);
    const query = (cols: string) =>
      context.supabase.from("businesses").select(cols).eq("quick_lead", true).order("created_at", { ascending: false }).limit(5);
    let res = await query("id, name, contact_name, phone, city, created_at, lead_source, categories:category_id(name)");
    if (res.error && isMissingColumnError(res.error)) res = await query("id, name, contact_name, phone, city, created_at, categories:category_id(name)");
    if (res.error) {
      // quick-listing SQL not applied yet: no quick leads exist.
      if (isMissingColumnError(res.error)) return [];
      throw new Error(res.error.message);
    }
    return ((res.data ?? []) as unknown as Array<{
      id: string; name: string; contact_name: string | null; phone: string | null; city: string | null; created_at: string;
      lead_source?: string | null; categories: { name: string } | null;
    }>).map((r) => ({
      id: r.id,
      name: r.name,
      contactName: r.contact_name,
      phone: r.phone,
      city: r.city,
      createdAt: r.created_at,
      leadSource: r.lead_source ?? null,
      categoryName: r.categories?.name ?? "",
    }));
  });

const NO_ACCOUNT_MESSAGE = "No account with this email – ask the client to sign up first.";

/** Admin: find the sign-in account for an e-mail (step 1 of "Assign owner"; the dialog then asks for confirmation). */
export const adminLookupOwnerByEmail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ email: z.string().trim().toLowerCase().email("Enter a valid email address") }).parse(input))
  .handler(async ({ data, context }) => {
    await requireAdmin(context as never);
    let user: { id: string; email: string } | null = null;
    try {
      user = await findAuthUserByEmail(data.email);
    } catch (e) {
      console.error("[adminLookupOwnerByEmail] lookup failed", e);
      throw new Error("Could not look up accounts right now. Please try again.");
    }
    if (!user) throw new Error(NO_ACCOUNT_MESSAGE);
    return { userId: user.id, email: user.email };
  });

/**
 * Admin: make `userId` the owner of a business (step 2, after the admin confirmed the business name and the new owner e-mail).
 * Only businesses.owner_id changes: subscriptions, plan and everything else stay attached to the business. The new owner gets the
 * business_owner role if missing, and an in-app notification.
 */
export const adminAssignBusinessOwner = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ businessId: z.string().uuid(), userId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await requireAdmin(context as never);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const [{ data: biz, error: bizError }, { data: userRes, error: userError }] = await Promise.all([
      context.supabase.from("businesses").select("id, name, slug, owner_id, plans:current_plan_id(name)").eq("id", data.businessId).maybeSingle(),
      supabaseAdmin.auth.admin.getUserById(data.userId),
    ]);
    if (bizError) throw new Error(bizError.message);
    if (!biz) throw new Error("Business not found");
    const newOwner = userRes?.user;
    if (userError || !newOwner) throw new Error(NO_ACCOUNT_MESSAGE);
    if (biz.owner_id === data.userId) throw new Error("This person already owns this business.");

    // Runs as the admin: the row policy and the guard trigger both let only an admin change owner_id.
    const { data: updated, error } = await context.supabase.from("businesses").update({ owner_id: data.userId }).eq("id", data.businessId).select("id");
    if (error) throw new Error(error.message);
    if (!updated || updated.length === 0) throw new Error("The database did not change the owner.");

    // The new owner needs the owner role (same as when a claim is approved). Best effort: a duplicate is fine.
    try {
      const { data: hasRole } = await supabaseAdmin.from("user_roles").select("user_id").eq("user_id", data.userId).eq("role", "business_owner").limit(1);
      if (!hasRole || hasRole.length === 0) await supabaseAdmin.from("user_roles").insert({ user_id: data.userId, role: "business_owner" });
    } catch (e) {
      console.error("[adminAssignBusinessOwner] could not add business_owner role", e);
    }

    // In-app notification. Never fails the transfer.
    const planName = (biz as unknown as { plans: { name: string } | null }).plans?.name ?? "none";
    try {
      await supabaseAdmin.from("notifications").insert({
        user_id: data.userId,
        type: "business_assigned",
        title: `${biz.name} is now linked to your account`,
        body: `${biz.name} is now linked to your account. Plan: ${planName}`,
        link_url: "/dashboard",
        entity_type: "business",
        entity_id: data.businessId,
      });
    } catch (e) {
      console.error("[adminAssignBusinessOwner] notification failed", e);
    }
    clearPublicCaches(); // this server instance forgets its saved public answers at once (others within a few minutes)
    return { ok: true as const, ownerEmail: newOwner.email ?? null, planName };
  });

type ArchiveEvent = { at: string | null; byId: string | null; fromStatus: string | null };
type DbLike = ReturnType<typeof createServerSupabaseClient>;

/** The latest "business_archived" audit entry of every business (newest first wins): when, who, and the status it had before. */
async function archiveEventsFromAudit(supabase: DbLike): Promise<Map<string, ArchiveEvent>> {
  const out = new Map<string, ArchiveEvent>();
  try {
    const { data } = await supabase.from("audit_logs").select("actor_id, details, created_at").eq("event_type", "business_archived").order("created_at", { ascending: false }).limit(2000);
    for (const row of (data ?? []) as unknown as Array<{ actor_id: string | null; details: { businessId?: string; fromStatus?: string } | null; created_at: string }>) {
      const id = row.details?.businessId;
      if (id && !out.has(id)) out.set(id, { at: row.created_at, byId: row.actor_id, fromStatus: row.details?.fromStatus ?? null });
    }
  } catch (e) {
    console.error("[archiveEventsFromAudit] unavailable", e);
  }
  return out;
}

/** Writes one audit log line (service role: nobody writes the log from the browser). Never lets a logging problem fail the action. */
async function logBusinessEvent(event: "business_archived" | "business_restored", actorId: string, details: Record<string, string | null>) {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("audit_logs").insert({ event_type: event, actor_id: actorId, details });
  } catch (e) {
    console.error(`[${event}] audit log not written`, (e as Error)?.message);
  }
}

/** The status an archived business had before it was archived (the column, else the audit log), or null when nobody recorded it. */
async function statusBeforeArchive(supabase: DbLike, id: string): Promise<string | null> {
  const col = await supabase.from("businesses").select("archived_from_status" as never).eq("id", id).maybeSingle();
  const fromColumn = !col.error ? (col.data as unknown as { archived_from_status?: string | null } | null)?.archived_from_status : null;
  if (fromColumn) return fromColumn;
  return (await archiveEventsFromAudit(supabase)).get(id)?.fromStatus ?? null;
}

/** Archive (hide everywhere public). Nothing is deleted. (Bringing one back is adminRestoreBusiness.) */
export const adminSetBusinessStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid(), status: z.enum(["archived", "published"]) }).parse(input))
  .handler(async ({ data, context }) => {
    await requireAdmin(context as never);
    const { data: before } = await context.supabase.from("businesses").select("name, status").eq("id", data.id).maybeSingle();
    // Archive only a business that is not archived yet; restore only an archived one.
    const query = context.supabase.from("businesses").update({ status: data.status }).eq("id", data.id);
    const { data: rows, error } = await (data.status === "archived" ? query.neq("status", "archived") : query.eq("status", "archived")).select("id");
    if (error) throw new Error(error.message);
    if (!rows || rows.length === 0) throw new Error(data.status === "archived" ? "Business is already archived" : "Only an archived business can be restored");
    if (data.status === "archived") await logBusinessEvent("business_archived", context.userId, { businessId: data.id, name: before?.name ?? null, fromStatus: before?.status ?? null });
    clearPublicCaches(); // this server instance forgets its saved public answers at once (others within a few minutes)
    return { success: true, status: data.status };
  });

/**
 * ADMIN ONLY: bring an archived business back, as 'published' or 'pending' (the admin chooses; the screen suggests the status it had
 * before it was archived). Only the status changes: photos, services, reviews, owner and plan were never touched by the archive.
 * No city notification goes out: the enqueue trigger (supabase/pending/city-push) ignores a move out of 'archived'. A business that
 * was PUBLISHED before and comes back as 'pending' has its city-notification switch turned off, so approving it later is not
 * announced as a new business either (the admin can turn it on again in the approve list).
 */
export const adminRestoreBusiness = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid(), status: z.enum(["published", "pending"]) }).parse(input))
  .handler(async ({ data, context }) => {
    await requireAdmin(context as never);
    const { name, previous } = await restoreArchivedBusiness(context.supabase as unknown as RestoreDb, data.id, data.status, () => statusBeforeArchive(context.supabase, data.id));
    await logBusinessEvent("business_restored", context.userId, { businessId: data.id, name, restoredTo: data.status, fromStatus: previous });
    clearPublicCaches(); // this server instance forgets its saved public answers at once (others within a few minutes)
    return { success: true as const, status: data.status };
  });

/** What a permanent delete would take with it, for the confirm dialog. */
export const adminBusinessDeleteImpact = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await requireAdmin(context as never);
    const { data: subs, error } = await context.supabase
      .from("business_subscriptions" as never)
      .select("id, amount_paid")
      .eq("business_id", data.id);
    if (error) throw new Error(error.message);
    const rows = (subs ?? []) as unknown as Array<{ id: string; amount_paid: number | null }>;
    return { subscriptions: rows.length, totalPaid: rows.reduce((sum, r) => sum + Number(r.amount_paid ?? 0), 0) };
  });

/**
 * Permanent delete. Admin only, only for an ARCHIVED business, and only when the exact business name is sent back
 * (the admin typed it in the confirm dialog). Also deletes its subscriptions, payments, reviews, photos, products, ...
 */
export const adminDeleteBusinessPermanently = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ id: z.string().uuid(), confirmName: z.string() }).parse(input))
  .handler(async ({ data, context }) => {
    await requireAdmin(context as never);
    const { data: biz, error: findError } = await context.supabase
      .from("businesses")
      .select("id, name, status")
      .eq("id", data.id)
      .maybeSingle();
    if (findError) throw new Error(findError.message);
    if (!biz) throw new Error("Business not found");
    if (biz.status !== "archived") throw new Error("Archive the business first. Only an archived business can be deleted permanently.");
    if (data.confirmName !== biz.name) throw new Error("The name you typed does not match the business name exactly.");
    const { data: deleted, error } = await context.supabase.from("businesses").delete().eq("id", data.id).select("id");
    if (error) throw new Error(error.message);
    // Row-level security silently skips a delete it does not allow (e.g. before no-hard-delete/01_migration.sql is applied
    // it is allowed; after it, only admins): report instead of pretending it worked.
    if (!deleted || deleted.length === 0) throw new Error("The database did not delete the business.");
    clearPublicCaches(); // this server instance forgets its saved public answers at once (others within a few minutes)
    return { success: true };
  });

export const getBusinessForEdit = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ slug: z.string() }).parse(input))
  .handler(async ({ data, context }) => {
    const supabase = context.supabase;
    // Old data can hold two businesses with one slug: take the caller's own (an admin: the oldest) instead of failing
    // with "multiple rows". No match at all is a normal not-found page. The role check and the lookup run at once.
    const [{ data: isAdmin }, { data: found, error }] = await Promise.all([
      supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" }),
      supabase
        .from("businesses")
        .select("*, categories:category_id(id, name, slug, color, icon)")
        .eq("slug", data.slug)
        .order("created_at", { ascending: true })
        .limit(10),
    ]);
    if (error) throw new Error(error.message);
    if (!found || found.length === 0) throw notFound();
    const business = found.find((b) => b.owner_id === context.userId) ?? found[0];
    if (business.owner_id !== context.userId && !isAdmin) throw new Error("Unauthorized");

    // Photos and the two plan checks are independent: all at once. Owner of a published business without an active plan: the
    // edit form is replaced by a "plan needed" card. The database is the source of truth (business_owner_can_edit); if that
    // function is not installed yet the check is skipped (fails open) and the page behaves as before. The catalog (PDF) is only
    // for plans that allow it (admins always can); if business_can_use_catalog is not installed yet the owner keeps the uploader.
    const [{ data: photos }, canEditRes, canCatalogRes] = await Promise.all([
      supabase.from("business_photos").select("*").eq("business_id", business.id).order("display_order", { ascending: true }),
      isAdmin ? Promise.resolve(null) : supabase.rpc("business_owner_can_edit", { _business_id: business.id }),
      isAdmin ? Promise.resolve(null) : supabase.rpc("business_can_use_catalog", { _business_id: business.id }),
    ]);
    const editLocked = !!canEditRes && !canEditRes.error && canEditRes.data === false;
    const catalogAllowed = canCatalogRes ? (canCatalogRes.error ? true : canCatalogRes.data === true) : true;
    // Which sections (Services, Products) the business's plan includes: read fresh on every visit, so an upgrade shows at once.
    const planFeatures = await loadPlanFeatures(supabase as unknown as PlanDb, context.userId, business.id);

    return { business, photos: photos ?? [], editLocked, catalogAllowed, planFeatures: { services: planFeatures.services, products: planFeatures.products } };
  });

// -------- Category / City landing page data --------

const DIRECTORY_TTL_MS = ms(MEMORY_TTL_S.directory);

/** Every published business (only what the directory map needs), in pages of 1000: the database caps one answer at 1000 rows. */
async function fetchPublishedRows(): Promise<DirectoryRow[]> {
  const supabase = createServerSupabaseClient();
  const out: DirectoryRow[] = [];
  for (let from = 0; from < 50_000; from += 1000) {
    const { data, error } = await supabase
      .from("businesses")
      .select("slug, city, category_id, updated_at")
      .eq("status", "published")
      .order("id", { ascending: true })
      .range(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...((data ?? []) as DirectoryRow[]));
    if ((data?.length ?? 0) < 1000) break;
  }
  return out;
}

/**
 * The map of the directory (which cities / categories have businesses, how many): one cached answer (a minute) for the landing
 * pages and their links. `categories` are the full category rows, also those that have no business yet.
 */
async function loadDirectory(): Promise<{ dir: Directory; categories: Array<DirectoryCategory & Record<string, unknown>> }> {
  return cachedFor("directory", DIRECTORY_TTL_MS, async () => {
    const supabase = createServerSupabaseClient();
    const [rows, catRes] = await Promise.all([fetchPublishedRows(), supabase.from("categories").select("*")]);
    if (catRes.error) throw new Error(catRes.error.message);
    const categories = (catRes.data ?? []) as unknown as Array<DirectoryCategory & Record<string, unknown>>;
    return { dir: buildDirectory(rows, categories), categories };
  });
}

const BUSINESS_LIST_COLUMNS =
  "id, name, slug, description, address, city, phone, verified, plan_tier_order, featured_image, hours, categories:category_id!inner(id, name, slug, color), business_reviews(rating)";

// The three landing-page answers (category, city, city + category) and the related businesses are kept for a minute per server
// instance: the directory map they read is cached too (cache-policy.ts has the numbers).
export const getCategoryPageData = createServerFn({ method: "GET" })
  .inputValidator((input) => z.object({ slug: z.string() }).parse(input))
  .handler(async ({ data }) => cachedFor(`directory:category:${data.slug}`, ms(MEMORY_TTL_S.landing), () => runCategoryPageData(data)));

async function runCategoryPageData(data: { slug: string }) {
    const supabase = createServerSupabaseClient();
    const [{ dir, categories }, { data: businesses, error }] = await Promise.all([
      loadDirectory(),
      supabase
        .from("businesses")
        .select(BUSINESS_LIST_COLUMNS)
        .eq("status", "published")
        .eq("categories.slug", data.slug)
        .order("plan_tier_order", { ascending: false })
        .order("plan_featured", { ascending: false })
        .order("verified", { ascending: false })
        .order("name", { ascending: true })
        .limit(60),
    ]);
    const category = categories.find((c) => c.slug === data.slug);
    // An address that names no category is a normal "not found" (404), not a server error (500).
    if (!category) throw notFound();
    if (error) throw new Error(error.message);

    const listings = withRatingSummary(businesses);
    const entry = dir.categories.get(data.slug);
    return {
      // The row as it always was (the page and the admin read the same columns).
      category: category as unknown as Tables<"categories">,
      businesses: listings,
      /** Its cities with the number of businesses in each (every city that has one), most first. */
      cityLinks: entry?.cities ?? [],
      /** Exact number of published businesses in this category (the list holds at most 60). */
      total: Math.max(entry?.count ?? 0, listings.length),
      keywords: (category.seo_keywords as string | null | undefined) ?? null,
    };
}

export const getCityPageData = createServerFn({ method: "GET" })
  .inputValidator((input) => z.object({ slug: z.string() }).parse(input))
  .handler(async ({ data }) => cachedFor(`directory:city:${citySlug(data.slug)}`, ms(MEMORY_TTL_S.landing), () => runCityPageData(data)));

/** The city page lists every published business of the city (the largest has a few dozen); a ceiling all the same. */
const CITY_PAGE_LIMIT = 500;

async function runCityPageData(data: { slug: string }) {
    const supabase = createServerSupabaseClient();
    const slug = citySlug(data.slug);
    const { dir } = await loadDirectory();
    const entry = dir.cities.get(slug);
    // A city that no published business uses does not exist: "not found" (404).
    if (!entry) throw notFound();

    const { data: businesses, error } = await supabase
      .from("businesses")
      .select(
        "id, name, slug, description, address, city, phone, verified, plan_tier_order, featured_image, hours, created_at, categories:category_id(id, name, slug, color), business_reviews(rating)",
      )
      .eq("status", "published")
      .in("city", entry.variants)
      .order("plan_tier_order", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(CITY_PAGE_LIMIT);
    if (error) throw new Error(error.message);
    // Paid plans first (Diamond, Enterprise, Platinum, Gold, Silver), then rating, then newest.
    const listings = withRatingSummary(businesses).sort(compareTop);
    // The directory map can be a minute old: the last business of the city may have been unpublished since.
    if (listings.length === 0) throw notFound();
    return {
      cityName: entry.name,
      citySlug: slug,
      businesses: listings,
      total: listings.length < CITY_PAGE_LIMIT ? listings.length : Math.max(entry.count, listings.length),
      /** ALL its categories with their number of businesses. */
      categories: entry.categories,
    };
}

export const getRelatedBusinesses = createServerFn({ method: "GET" })
  .inputValidator((input) =>
    z.object({
      businessId: z.string().uuid(),
      categoryId: z.string().uuid().nullable().optional(),
      city: z.string().nullable().optional(),
    }).parse(input),
  )
  .handler(async ({ data }) => cachedFor(`biz:related:${JSON.stringify([data.businessId, data.categoryId ?? "", data.city?.toLowerCase() ?? ""])}`, ms(MEMORY_TTL_S.business), () => runRelatedBusinesses(data)));

async function runRelatedBusinesses(data: { businessId: string; categoryId?: string | null; city?: string | null }) {
    const supabase = createServerSupabaseClient();
    let query = supabase
      .from("businesses")
      .select(
        "id, name, slug, description, address, city, phone, verified, plan_tier_order, featured_image, hours, categories:category_id(id, name, slug, color)",
      )
      .eq("status", "published")
      .neq("id", data.businessId)
      .limit(6);
    if (data.categoryId) query = query.eq("category_id", data.categoryId);
    if (data.city) query = query.ilike("city", data.city);
    const { data: businesses, error } = await query
      .order("plan_tier_order", { ascending: false })
      .order("plan_featured", { ascending: false })
      .order("verified", { ascending: false })
      .order("name", { ascending: true });
    if (error) throw new Error(error.message);
    return businesses ?? [];
}

export const getCityCategoryPageData = createServerFn({ method: "GET" })
  .inputValidator((input) =>
    z.object({ city: z.string(), category: z.string() }).parse(input),
  )
  .handler(async ({ data }) => cachedFor(`directory:combo:${citySlug(data.city)}|${data.category}`, ms(MEMORY_TTL_S.landing), () => runCityCategoryPageData(data)));

/** Businesses listed on one city x category page. */
const COMBO_PAGE_LIMIT = 200;

async function runCityCategoryPageData(data: { city: string; category: string }) {
    const supabase = createServerSupabaseClient();
    const slug = citySlug(data.city);
    const { dir, categories } = await loadDirectory();
    const category = categories.find((c) => c.slug === data.category);
    if (!category) throw notFound();
    const entry = dir.cities.get(slug);
    const pair = entry?.categories.find((c) => c.slug === data.category);
    // A city x category page exists only where at least one business does: otherwise "not found" (404).
    if (!entry || !pair) throw notFound();
    const cityName = entry.name;
    const keywords = (category.seo_keywords as string | null | undefined) ?? null;
    const categoryRow = category as unknown as Tables<"categories">;
    // Links to neighbouring landing pages (every one of them has at least one business).
    const otherCategories = entry.categories.filter((c) => c.slug !== data.category).slice(0, 10);
    const otherCities = (dir.categories.get(data.category)?.cities ?? []).filter((c) => c.slug !== slug).slice(0, 10);

    // The one query of this page: the businesses with their category and ratings.
    const { data: businesses, error } = await supabase
      .from("businesses")
      .select(`${BUSINESS_LIST_COLUMNS}, created_at`)
      .eq("status", "published")
      .eq("categories.slug", data.category)
      .in("city", entry.variants)
      .order("plan_tier_order", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(COMBO_PAGE_LIMIT);
    if (error) throw new Error(error.message);
    const listings = withRatingSummary(businesses as unknown as Array<ComboRow>).sort(compareTop);
    if (listings.length === 0) throw notFound();
    const total = listings.length < COMBO_PAGE_LIMIT ? listings.length : Math.max(pair.count, listings.length);
    return { cityName, citySlug: slug, category: categoryRow, businesses: listings, total, keywords, otherCategories, otherCities };
}

type ComboRow = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  address: string | null;
  city: string | null;
  phone: string | null;
  verified: boolean;
  plan_tier_order: number | null;
  featured_image: string | null;
  hours: Json | null;
  created_at: string;
  categories: { id: string; name: string; slug: string; color: string | null };
  business_reviews: Array<{ rating: number }> | null;
};

/** Slugs of the published businesses whose page is thin (see isThinBusiness): noindex on the page, and not in the sitemap. */
async function fetchThinBusinessSlugs(): Promise<Set<string>> {
  const supabase = createServerSupabaseClient();
  const rows: Array<{ id: string; slug: string; description: string | null; featured_image: string | null }> = [];
  for (let from = 0; from < 50_000; from += 1000) {
    const { data, error } = await supabase
      .from("businesses")
      .select("id, slug, description, featured_image")
      .eq("status", "published")
      .order("id", { ascending: true })
      .range(from, from + 999);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if ((data?.length ?? 0) < 1000) break;
  }
  const photos = new Map<string, string[]>();
  for (let from = 0; from < 100_000; from += 1000) {
    const { data, error } = await supabase.from("business_photos").select("business_id, url").order("id", { ascending: true }).range(from, from + 999);
    if (error) throw new Error(error.message);
    for (const p of data ?? []) (photos.get(p.business_id) ?? photos.set(p.business_id, []).get(p.business_id)!).push(p.url);
    if ((data?.length ?? 0) < 1000) break;
  }
  return new Set(rows.filter((b) => isThinBusiness({ description: b.description, photoCount: distinctPhotoCount(b.featured_image, photos.get(b.id) ?? []) })).map((b) => b.slug));
}

/**
 * For /sitemap.xml: only pages that are indexed (city and city x category pages need enough published businesses, see
 * seo-thresholds.ts; a business page that is thin is left out too), each with the date its content last changed.
 */
export const getSitemapData = createServerFn({ method: "GET" }).handler(async () =>
  // Reads every published business (a full table scan): kept for 10 minutes per server instance. Only crawlers read the sitemap.
  cachedFor("sitemap", ms(MEMORY_TTL_S.sitemap), async () => {
    const supabase = createServerSupabaseClient();
    const [rows, { data: categoryRows }, thin] = await Promise.all([fetchPublishedRows(), supabase.from("categories").select("id, name, slug"), fetchThinBusinessSlugs()]);
    const dir = buildDirectory(rows, (categoryRows ?? []) as DirectoryCategory[]);
    return {
      businesses: rows.filter((r) => !thin.has(r.slug)).map((r) => ({ slug: r.slug, updated_at: r.updated_at })),
      /** How many published business pages are thin (noindex, not listed): for the report. */
      thinBusinessCount: rows.filter((r) => thin.has(r.slug)).length,
      categories: [...dir.categories.values()].map((c) => ({ slug: c.slug, lastmod: c.lastmod })),
      cities: [...dir.cities.values()].filter((c) => c.count >= MIN_CITY_INDEX).map((c) => ({ slug: c.slug, lastmod: c.lastmod })),
      combos: dir.combos.filter((c) => c.count >= MIN_COMBO_INDEX).map((c) => ({ city: c.city, category: c.category, lastmod: c.lastmod })),
    };
  }),
);

// -------- App-exclusive discount claims --------

function generateClaimCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < 6; i++) {
    out += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return `KH-${out}`;
}

export const claimDiscount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ businessId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: business, error: bErr } = await supabase
      .from("businesses")
      .select("id, app_discount_percent, app_discount_valid_until")
      .eq("id", data.businessId)
      .eq("status", "published")
      .maybeSingle();
    if (bErr) throw new Error(bErr.message);
    if (!business || !business.app_discount_percent || business.app_discount_percent <= 0) {
      throw new Error("No active discount for this business.");
    }
    if (business.app_discount_valid_until) {
      const today = new Date().toISOString().slice(0, 10);
      if (business.app_discount_valid_until < today) {
        throw new Error("This discount has expired.");
      }
    }
    const code = generateClaimCode();
    const { error } = await supabase.from("discount_claims").insert({
      business_id: business.id,
      user_id: userId,
      code,
      discount_percent: business.app_discount_percent,
    });
    if (error) throw new Error(error.message);
    return { code, discountPercent: business.app_discount_percent };
  });

export const listBusinessDiscountClaims = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ businessId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: rows, error } = await context.supabase
      .from("discount_claims")
      .select("id, code, discount_percent, claimed_at")
      .eq("business_id", data.businessId)
      .order("claimed_at", { ascending: false })
      .limit(100);
    if (error) throw new Error(error.message);
    return rows ?? [];
  });

const nearbySchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  limit: z.coerce.number().min(1).max(50).optional().default(12),
});

// Businesses within 25 km; if that gives fewer than 4, the search widens to 50 km (see rankNearby).
export const getNearbyBusinesses = createServerFn({ method: "GET" })
  .inputValidator((input) => nearbySchema.parse(input))
  .handler(async ({ data }) => {
    const supabase = createServerSupabaseClient();
    const { lat, lng, limit } = data;
    // One query for the wide box; the radius is applied below. ~1 deg latitude ≈ 111km; longitude varies with cos(lat)
    const latDelta = NEARBY_WIDE_RADIUS_KM / 111;
    const lngDelta = NEARBY_WIDE_RADIUS_KM / (111 * Math.max(Math.cos((lat * Math.PI) / 180), 0.01));
    // (NEARBY_* constants and rankNearby live in ./nearby.ts)

    const { data: rows, error } = await supabase
      .from("businesses")
      .select(
        "id, name, slug, description, address, city, state, phone, verified, plan_tier_order, featured_image, hours, status, app_discount_percent, app_discount_label, app_discount_valid_until, latitude, longitude, categories:category_id(id, name, slug, color)",
      )
      .eq("status", "published")
      .not("latitude", "is", null)
      .not("longitude", "is", null)
      .gte("latitude", lat - latDelta)
      .lte("latitude", lat + latDelta)
      .gte("longitude", lng - lngDelta)
      .lte("longitude", lng + lngDelta)
      .limit(500);
    if (error) throw new Error(error.message);

    return rankNearby(rows ?? [], lat, lng, limit);
  });
