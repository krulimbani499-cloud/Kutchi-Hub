// Which homepage banners a visitor sees, and in what order. Pure functions (no database), so the rules are easy to test.
//
//   Top slot    : banners of the visitor's own city whose placement is "home_top".
//   Middle slot : banners of the visitor's own city whose placement is "home_middle", AND the "show in all cities"
//                 banners of other cities (Enterprise / Diamond businesses with an active plan), whatever placement they were
//                 given in their own city: one pool.
//   All locations: ONLY banners whose business has an ACTIVE All India plan (Enterprise or Diamond) (the same check as "Show in all cities", whatever
//                 that box says), each in its own placement, no cap. None qualify = the slot is hidden.
//
//   ORDER (every slot, category banners too): fair rotation. Higher priority first; banners with the SAME priority (nearly all of them)
//   in random order, a new one each time. The date a banner was created never decides anything (see shuffleByPriority).

export type BannerPlacement = "home_top" | "home_middle";

export const BANNER_PLACEMENTS: readonly BannerPlacement[] = ["home_top", "home_middle"];

export const BANNER_PLACEMENT_LABEL: Record<BannerPlacement, string> = {
  home_top: "Top",
  home_middle: "Middle",
};

export type OrderableBanner = { priority: number; id?: string };

/** A small seeded random generator (mulberry32): the same seed always gives the same sequence of numbers in [0, 1). */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Fair rotation order: the highest priority first, and banners with the SAME priority in random order (Fisher-Yates). The date a
 * banner was created is never looked at. Does not change the array it is given.
 * `rand` defaults to Math.random (a new order every call). With a seeded generator the result depends only on WHICH banners there
 * are and the seed, not on the order they arrive in (each group is put in id order before it is shuffled), so a page can keep one
 * order for the whole page view even if the same banners are fetched again in another order.
 */
export function shuffleByPriority<T extends OrderableBanner>(banners: readonly T[], rand: () => number = Math.random): T[] {
  const groups = new Map<number, T[]>();
  for (const b of banners) {
    const group = groups.get(b.priority);
    if (group) group.push(b);
    else groups.set(b.priority, [b]);
  }
  const out: T[] = [];
  for (const priority of [...groups.keys()].sort((a, b) => b - a)) {
    const group = groups.get(priority)!.sort((a, b) => (a.id ?? "").localeCompare(b.id ?? ""));
    for (let i = group.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [group[i], group[j]] = [group[j], group[i]];
    }
    out.push(...group);
  }
  return out;
}

/** The own-city banners and the "show in all cities" ones of other cities as ONE pool in fair rotation order; `limit` caps the total after the shuffle (omit = no cap). */
export function composeHomeBanners<T extends OrderableBanner>(local: readonly T[], allCities: readonly T[], limit?: number): T[] {
  const merged = shuffleByPriority([...local, ...allCities]);
  return limit === undefined ? merged : merged.slice(0, limit);
}

/** How many banners a category shows: more with "All locations", where the banners of every city come together. */
export const CATEGORY_BANNER_LIMIT_CITY = 10;
export const CATEGORY_BANNER_LIMIT_ALL = 20;

/**
 * The category banners a visitor gets: fair rotation order, then capped. With "All locations" the same picture with the same
 * link (saved once for each city) shows only once, the copy with the highest priority; a city's own list is not de-duplicated.
 */
export function pickCategoryBanners<
  T extends OrderableBanner & { image_url: string; cta_url: string | null },
>(banners: readonly T[], allLocations: boolean, rand: () => number = Math.random): T[] {
  const ordered = shuffleByPriority(banners, rand);
  if (!allLocations) return ordered.slice(0, CATEGORY_BANNER_LIMIT_CITY);
  const seen = new Set<string>();
  const unique = ordered.filter((b) => {
    const key = JSON.stringify([b.image_url.trim(), b.cta_url?.trim() ?? ""]);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return unique.slice(0, CATEGORY_BANNER_LIMIT_ALL);
}

/** Same city, ignoring upper/lower case and surrounding spaces (the same rule the database query uses). */
export function sameCity(a: string | null | undefined, b: string | null | undefined): boolean {
  return (a ?? "").trim().toLowerCase() === (b ?? "").trim().toLowerCase();
}

export type BannerCountRow = {
  active: boolean;
  city: string;
  placement?: string | null;
  start_at?: string | null;
  end_at?: string | null;
};

/** Is this banner showing right now (switched on, started, not ended)? */
export function isBannerLive(b: Pick<BannerCountRow, "active" | "start_at" | "end_at">, now = Date.now()): boolean {
  if (!b.active) return false;
  if (b.start_at && new Date(b.start_at).getTime() > now) return false;
  if (b.end_at && new Date(b.end_at).getTime() <= now) return false;
  return true;
}

/** Banners that are live now, counted per city (case-insensitive) and placement. Too many in one slot is a problem (> 5). */
export const BANNER_SLOT_WARNING_ABOVE = 5;

export function countLiveBannersBySlot(banners: readonly BannerCountRow[], now = Date.now()) {
  const map = new Map<string, { city: string; placement: BannerPlacement; count: number }>();
  for (const b of banners) {
    if (!isBannerLive(b, now)) continue;
    const placement: BannerPlacement = b.placement === "home_middle" ? "home_middle" : "home_top";
    const key = `${b.city.trim().toLowerCase()}|${placement}`;
    const row = map.get(key) ?? { city: b.city.trim(), placement, count: 0 };
    row.count += 1;
    map.set(key, row);
  }
  return [...map.values()]
    .map((r) => ({ ...r, key: `${r.city.toLowerCase()}|${r.placement}`, tooMany: r.count > BANNER_SLOT_WARNING_ABOVE }))
    .sort((a, b) => a.city.localeCompare(b.city) || a.placement.localeCompare(b.placement));
}

/**
 * Does this banner show in "All locations"? Only a homepage banner (no category) that is live right now and whose business has an
 * ACTIVE All India plan (Enterprise or Diamond). The "Show in all cities" box does not matter. `allIndiaBusinessIds` comes from the same
 * plan check the visitor query uses (activeAllIndiaBusinessIds). Used for the badge in the admin banner list.
 */
export function showsInAllLocations(
  b: { category_id?: string | null; business_id?: string | null; active: boolean; start_at?: string | null; end_at?: string | null },
  allIndiaBusinessIds: ReadonlySet<string>,
  now = Date.now(),
): boolean {
  return !b.category_id && !!b.business_id && allIndiaBusinessIds.has(b.business_id) && isBannerLive(b, now);
}
