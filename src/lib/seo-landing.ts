// Text and structured data for the city / category / city x category landing pages and the business pages.
// Everything here is a pure function of the data (no database, no browser): the same facts always give the same words, so the
// server-rendered page, its <head> and the JSON-LD always agree, and the wording can be tested on its own.
import { BASE_URL, SITE_NAME, breadcrumbLd, faqLd, itemListLd, ldScript, type Crumb } from "./seo";
import { tierGroup, tierLabel } from "./all-business";

// ---------------------------------------------------------------- slugs

/** "Vadagam (Aravalli)" -> "vadagam-aravalli". The ONE place a city name becomes an address part (pages, links, sitemap). */
export const citySlug = (city: string): string =>
  String(city)
    .trim()
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

export const cityPath = (city: string) => `/city/${citySlug(city)}`;
/** The page of one category in one city: /category/<category>/<city>. */
export const comboPath = (city: string, categorySlug: string) => `/category/${categorySlug}/${citySlug(city)}`;

/** "himatnagar" -> "Himatnagar", for an address part that no business uses. */
export const prettySlug = (slug: string): string =>
  slug
    .split("-")
    .filter(Boolean)
    .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
    .join(" ");

/** The display name of a city that is stored in several spellings ("HIMATNAGAR", "Himatnagar"): the most used, not all capitals. */
export function pickCityName(variants: Array<{ name: string; count: number }>): string {
  const sorted = [...variants].sort((a, b) => {
    const capsA = a.name === a.name.toUpperCase() && /[A-Z]/.test(a.name) ? 1 : 0;
    const capsB = b.name === b.name.toUpperCase() && /[A-Z]/.test(b.name) ? 1 : 0;
    return capsA - capsB || b.count - a.count || a.name.localeCompare(b.name);
  });
  const best = sorted[0]?.name ?? "";
  // Only capitals everywhere: show it as a normal name.
  return best === best.toUpperCase() && /[A-Z]{3,}/.test(best) ? best.toLowerCase().replace(/(^|[\s(-])([a-z])/g, (_m, p: string, c: string) => p + c.toUpperCase()) : best;
}

// ---------------------------------------------------------------- keywords (admin: "dealers, suppliers, near me")

const MAX_KEYWORDS = 8;
const MAX_KEYWORD_LENGTH = 30;

/** "Dealers, suppliers ,shop\nnear me" -> ["dealers", "suppliers", "shop", "near me"] (lower case, no duplicates, a sensible number). */
export function parseKeywords(raw: string | null | undefined): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of String(raw ?? "").split(/[,\n;]+/)) {
    const k = part.replace(/\s+/g, " ").trim().toLowerCase();
    if (!k || k.length > MAX_KEYWORD_LENGTH || seen.has(k)) continue;
    seen.add(k);
    out.push(k);
    if (out.length >= MAX_KEYWORDS) break;
  }
  return out;
}

const NEAR_ME = /\b(near me|nearby|near you)\b/;
const wordsOf = (keywords: string[]) => keywords.filter((k) => !NEAR_ME.test(k));
const hasNearMe = (keywords: string[]) => keywords.some((k) => NEAR_ME.test(k));
const titleCase = (s: string) => s.replace(/(^|[\s&-])([a-z])/g, (_m, p: string, c: string) => p + c.toUpperCase());
const lower = (s: string) => s.trim().toLowerCase();

/** "dealers, suppliers and wholesalers" for up to `max` keywords. */
function sayList(items: string[], max = 3): string {
  const list = items.slice(0, max);
  if (list.length <= 1) return list[0] ?? "";
  return `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`;
}

// ---------------------------------------------------------------- facts from the listed businesses

export type LandingBusiness = {
  name: string;
  address?: string | null;
  city?: string | null;
  verified?: boolean | null;
  avgRating?: number | null;
  reviewCount?: number | null;
  plan_tier_order?: number | null;
};

export type RatedPick = { name: string; rating: number; reviews: number };

export type LandingFacts = {
  /** Exact number of published businesses on the page (may be more than the ones listed). */
  count: number;
  verified: number;
  /** The first three, in the order of the list (plan priority first). */
  names: string[];
  /** Best rated (4.0 and above, at least one review), best first, up to three. */
  rated: RatedPick[];
  /** Places named in the addresses of at least two businesses ("Sahakari Jin", "Station Road"). */
  areas: string[];
  /** How many have each paid plan badge, best plan first: [{ label: "Platinum", count: 1 }, { label: "Gold", count: 2 }]. */
  plans: Array<{ label: string; count: number }>;
};

const NOT_AN_AREA = /^(india|gujarat|rajasthan|maharashtra|kutch|kachchh|gj|raj|dist\.?|district|taluka|tal\.?)$/i;

/** Parts of the addresses that at least two businesses share (so it is a real place, not one shop's house number). */
export function commonAreas(addresses: Array<string | null | undefined>, city?: string | null, max = 3): string[] {
  const counts = new Map<string, { label: string; n: number }>();
  for (const address of addresses) {
    if (!address) continue;
    const seenHere = new Set<string>();
    for (const raw of address.split(",")) {
      const part = raw.replace(/\s+/g, " ").trim();
      const key = part.toLowerCase();
      if (part.length < 4 || part.length > 32 || /\d/.test(part) || NOT_AN_AREA.test(part) || seenHere.has(key)) continue;
      if (city && (key === city.toLowerCase() || key.includes(city.toLowerCase()))) continue;
      seenHere.add(key);
      const cur = counts.get(key) ?? { label: part, n: 0 };
      cur.n += 1;
      counts.set(key, cur);
    }
  }
  return [...counts.values()]
    .filter((x) => x.n >= 2)
    .sort((a, b) => b.n - a.n || a.label.localeCompare(b.label))
    .slice(0, max)
    .map((x) => x.label);
}

export function landingFacts(businesses: LandingBusiness[], total?: number, city?: string | null): LandingFacts {
  const rated = businesses
    .map((b, i) => ({ b, i }))
    .filter(({ b }) => (b.reviewCount ?? 0) > 0 && (b.avgRating ?? 0) >= 4)
    .sort((x, y) => (y.b.avgRating ?? 0) - (x.b.avgRating ?? 0) || (y.b.reviewCount ?? 0) - (x.b.reviewCount ?? 0) || x.i - y.i)
    .slice(0, 3)
    .map(({ b }) => ({ name: b.name, rating: b.avgRating ?? 0, reviews: b.reviewCount ?? 0 }));
  return {
    count: total ?? businesses.length,
    verified: businesses.filter((b) => b.verified).length,
    names: businesses.slice(0, 3).map((b) => b.name),
    rated,
    areas: commonAreas(businesses.map((b) => b.address), city),
    plans: [6, 5, 4, 3, 2]
      .map((tier) => ({ label: tierLabel(tier), count: businesses.filter((b) => tierGroup(b.plan_tier_order) === tier).length }))
      .filter((p) => p.count > 0),
  };
}

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);
const rating1 = (n: number) => n.toFixed(1);
/** "1 business", "3 businesses". Category names are never used as the counted noun ("3 architect" is not English). */
export const businessCount = (n: number) => `${n} ${plural(n, "business", "businesses")}`;

/** "Includes 1 Platinum and 2 Gold members." Empty when nobody has a paid plan. */
function planSentence(plans: LandingFacts["plans"]): string {
  const total = plans.reduce((sum, p) => sum + p.count, 0);
  if (total === 0) return "";
  return `Includes ${sayList(plans.map((p) => `${p.count} ${p.label}`), 4)} ${plural(total, "member", "members")}.`;
}

function ratedSentence(rated: RatedPick[]): string {
  const bits = rated.map((r) => `${r.name} (${rating1(r.rating)}★, ${r.reviews} ${plural(r.reviews, "review", "reviews")})`);
  return `Top-rated picks include ${sayList(bits)}.`;
}

// ---------------------------------------------------------------- titles (about 60 characters, never cut in the middle of a word)

/** The first candidate that fits `max` characters; if none does, the shortest. */
export function fitTitle(candidates: string[], max = 60): string {
  return candidates.find((c) => c.length <= max) ?? [...candidates].sort((a, b) => a.length - b.length)[0];
}

/** "SHIV SAKTI TRADING CO.." -> "SHIV SAKTI TRADING CO." (a business name that ends with a full stop, followed by the sentence's own). */
const tidy = (s: string) => s.replace(/\.{2,}(?=\s|$)/g, ".").replace(/\s+/g, " ").trim();

export type LandingCopy = {
  title: string;
  description: string;
  /** Short paragraphs for the top of the page. */
  intro: string[];
  faq: Array<{ q: string; a: string }>;
};

const tidyCopy = (c: LandingCopy): LandingCopy => ({ ...c, intro: c.intro.map(tidy), faq: c.faq.map((x) => ({ q: tidy(x.q), a: tidy(x.a) })) });

/** Meta description of at most `max` characters: the names are dropped one by one (last first) until it fits. */
function fitDescription(build: (names: string[]) => string, names: string[], max = 160): string {
  for (let n = names.length; n >= 0; n--) {
    const d = tidy(build(names.slice(0, n)));
    if (d.length <= max) return d;
  }
  return tidy(build([]));
}

const CTA = `Call / WhatsApp directly on ${SITE_NAME}.`;

// ---------------------------------------------------------------- city x category: "Building Materials in Himatnagar"

export function comboCopy(o: { category: string; city: string; facts: LandingFacts; keywords: string[] }): LandingCopy {
  const { category: cat, city, facts, keywords } = o;
  const words = wordsOf(keywords);
  const n = facts.count;
  const head = `${cat} in ${city}`;

  // About 60 characters: the long suffix when it fits, a shorter one when it does not, none for a long category name.
  const title = fitTitle([`${head} | Kutchi Patidar Businesses - ${SITE_NAME}`, `${head} | Kutchi Patidar Businesses`, `${head} | ${SITE_NAME}`, head]);

  const found = `${head}: find ${n} trusted Kutchi Kadva Patidar ${plural(n, "business", "businesses")}.`;
  const options = [
    `${found} View phone, address, photos and reviews on ${SITE_NAME}.`,
    `${found} View phone, address and photos.`,
    found,
    `${head}: ${businessCount(n)} on ${SITE_NAME}.`,
  ];
  const description = tidy(options.find((d) => d.length <= 160) ?? options[options.length - 1]);

  const intro: string[] = [
    [
      `${SITE_NAME} lists ${businessCount(n)} under ${cat} in ${city}${facts.verified > 0 ? `, ${facts.verified} of them verified` : ""}.`,
      planSentence(facts.plans),
      facts.rated.length ? ratedSentence(facts.rated) : facts.names.length ? `Listed first: ${sayList(facts.names)}.` : "",
      facts.areas.length ? `Listings are spread around ${sayList(facts.areas)}.` : "",
    ]
      .filter(Boolean)
      .join(" "),
    words.length
      ? `Whether you are looking for ${sayList(words)}, compare ratings, opening hours and photos, then call or WhatsApp the business directly.`
      : `Compare ratings, opening hours and photos, then call or WhatsApp the business directly.`,
  ];

  const faq: LandingCopy["faq"] = [
    {
      q: `How many businesses are listed under ${cat} in ${city}?`,
      a: `${SITE_NAME} currently lists ${businessCount(n)} under ${cat} in ${city}${facts.verified > 0 ? `, and ${facts.verified} of them ${plural(facts.verified, "is", "are")} verified` : ""}.`,
    },
    {
      q: `Which are the top-rated businesses under ${cat} in ${city}?`,
      a: facts.rated.length
        ? `${ratedSentence(facts.rated).replace("Top-rated picks include", "The best rated right now are")} Ratings come from customer reviews on each listing.`
        : facts.names.length
          ? `${sayList(facts.names)} ${plural(facts.names.length, "is", "are")} listed first. Ratings appear on each listing as customers review it.`
          : `Ratings appear on each listing as customers review it.`,
    },
    {
      q: `How can I contact these businesses in ${city}?`,
      a: `Open a listing and tap Call or WhatsApp to reach the business directly. Each listing also shows the address and opening hours.`,
    },
    hasNearMe(keywords)
      ? {
          q: `Where can I find ${lower(cat)} near me in ${city}?`,
          a: `Open the filter and sort page and choose "Nearest" to see the businesses closest to you in and around ${city}.`,
        }
      : {
          q: `Can I filter these businesses in ${city} by rating or opening hours?`,
          a: `Yes. On the filter and sort page you can show only verified, 4+ rated or open-now businesses in ${city}.`,
        },
  ];
  return tidyCopy({ title, description, intro, faq });
}

// ---------------------------------------------------------------- category in all cities: "Top Building Materials"

export type CityLink = { name: string; slug: string; count: number };
export type CategoryLink = { name: string; slug: string; count: number };

export function categoryCopy(o: { category: string; facts: LandingFacts; cities: CityLink[]; keywords: string[] }): LandingCopy {
  const { category: cat, facts, cities, keywords } = o;
  const words = wordsOf(keywords);
  const n = facts.count;
  const c = cities.length;
  const topCities = cities.slice(0, 3).map((x) => x.name);
  const head = `Top ${cat}`;

  // A category nobody is listed under yet: its own wording ("0 Listings" is not a title). The page is noindex.
  if (n === 0) {
    return tidyCopy({
      title: fitTitle([`${cat} Directory | ${SITE_NAME}`, `${cat} | ${SITE_NAME}`, cat]),
      description: `No business is listed under ${cat} on ${SITE_NAME} yet. Browse other categories or add your business to the directory.`,
      intro: [`${SITE_NAME} has no business listed under ${cat} yet. If you run one, add it to the directory so customers can call or WhatsApp you.`],
      faq: [],
    });
  }

  const title = fitTitle([
    ...(c > 1 ? [`${head} – ${n} Listings in ${c} Cities | ${SITE_NAME}`, `${head} – ${n} Listings in ${c} Cities`] : []),
    `${head} – ${n} ${plural(n, "Listing", "Listings")} | ${SITE_NAME}`,
    `${head} – ${n} ${plural(n, "Listing", "Listings")}`,
    `${head} | ${SITE_NAME}`,
    head,
  ]);

  const description = fitDescription(
    (names) =>
      `${cat}: ${businessCount(n)}${c > 1 ? ` across ${c} cities` : ""}${names.length ? `, mostly in ${sayList(names)}` : ""}. ${CTA}`,
    topCities,
  );

  const intro = [
    `${SITE_NAME} lists ${n} ${plural(n, "business", "businesses")} under ${cat}${c > 0 ? ` in ${c} ${plural(c, "city", "cities")}` : ""}${topCities.length ? `, most of them in ${sayList(topCities)}` : ""}.` +
      (facts.rated.length ? ` ${ratedSentence(facts.rated)}` : ""),
    words.length
      ? `Looking for ${sayList(words)}? Pick your city below, compare ratings and opening hours, then call or WhatsApp the business directly.`
      : `Pick your city below, compare ratings and opening hours, then call or WhatsApp the business directly.`,
  ];

  const faq: LandingCopy["faq"] = [
    { q: `How many businesses are listed under ${cat} on ${SITE_NAME}?`, a: `${SITE_NAME} currently lists ${businessCount(n)} under ${cat}${c > 0 ? ` in ${c} ${plural(c, "city", "cities")}` : ""}${facts.verified > 0 ? `, and ${facts.verified} of the listed ones ${plural(facts.verified, "is", "are")} verified` : ""}.` },
    {
      q: `In which cities can I find businesses under ${cat}?`,
      a: topCities.length ? `Most of them are in ${sayList(topCities)}. Choose a city on this page to see only the businesses there.` : `Choose a city on this page to see the businesses there.`,
    },
    { q: `How can I contact a business listed under ${cat}?`, a: `Open a listing and tap Call or WhatsApp to reach the business directly.` },
    hasNearMe(keywords)
      ? { q: `How do I find ${lower(cat)} near me?`, a: `Open the filter and sort page and choose "Nearest" to see the businesses closest to you.` }
      : { q: `Can I filter these businesses by rating?`, a: `Yes. On the filter and sort page you can show only verified, 4+ rated or open-now businesses.` },
  ];
  return tidyCopy({ title, description, intro, faq });
}

// ---------------------------------------------------------------- city, all categories: "Top Businesses in Himatnagar"

export function cityCopy(o: { city: string; facts: LandingFacts; categories: CategoryLink[] }): LandingCopy {
  const { city, facts, categories } = o;
  const n = facts.count;
  const k = categories.length;
  const top = categories.slice(0, 3).map((x) => x.name);
  const head = `Top Businesses in ${city}`;

  const title = fitTitle([
    `${head} – ${n} ${plural(n, "Listing", "Listings")} | ${SITE_NAME}`,
    `${head} | ${SITE_NAME}`,
    head,
  ]);

  const description = fitDescription(
    (names) => `${n} ${plural(n, "business", "businesses")} in ${city}${k > 1 ? `, across ${k} categories` : ""}${names.length ? ` such as ${sayList(names)}` : ""}. ${CTA}`,
    top,
  );

  const intro = [
    `${SITE_NAME} lists ${n} ${plural(n, "business", "businesses")} in ${city}${k > 0 ? ` across ${k} ${plural(k, "category", "categories")}` : ""}${top.length ? `, including ${sayList(top)}` : ""}.` +
      (facts.plans.length ? ` ${planSentence(facts.plans)}` : "") +
      (facts.rated.length ? ` ${ratedSentence(facts.rated)}` : "") +
      (facts.areas.length ? ` Listings are spread around ${sayList(facts.areas)}.` : ""),
    `Choose a category below to compare ratings, opening hours and photos, then call or WhatsApp the business directly.`,
  ];

  const faq: LandingCopy["faq"] = [
    { q: `How many businesses are listed in ${city}?`, a: `${SITE_NAME} currently lists ${n} ${plural(n, "business", "businesses")} in ${city}${k > 0 ? ` across ${k} ${plural(k, "category", "categories")}` : ""}${facts.verified > 0 ? `, ${facts.verified} of the listed ones verified` : ""}.` },
    { q: `Which categories are available in ${city}?`, a: top.length ? `${sayList(top)}${k > top.length ? ` and ${k - top.length} more` : ""}. Choose a category on this page to see only those businesses.` : `Choose a category on this page to see those businesses.` },
    { q: `How can I contact a business in ${city}?`, a: `Open a listing and tap Call or WhatsApp to reach the business directly. Each listing also shows the address and opening hours.` },
  ];
  return tidyCopy({ title, description, intro, faq });
}

// ---------------------------------------------------------------- <head> pieces shared by every landing page

type Meta = Record<string, string>;

/** Title, description, canonical-independent Open Graph and Twitter tags. `noindex` for a page with nothing on it. */
export function pageMeta(o: { title: string; description: string; url: string; noindex?: boolean; image?: string | null }): Meta[] {
  const meta: Meta[] = [
    { title: o.title },
    { name: "description", content: o.description },
    { property: "og:title", content: o.title },
    { property: "og:description", content: o.description },
    { property: "og:type", content: "website" },
    { property: "og:url", content: o.url },
    { property: "og:site_name", content: SITE_NAME },
    { property: "og:locale", content: "en_IN" },
    { name: "twitter:card", content: o.image ? "summary_large_image" : "summary" },
    { name: "twitter:title", content: o.title },
    { name: "twitter:description", content: o.description },
  ];
  if (o.image) {
    meta.push({ property: "og:image", content: o.image });
    meta.push({ name: "twitter:image", content: o.image });
  }
  if (o.noindex) meta.push({ name: "robots", content: "noindex,follow" });
  return meta;
}

export const landingUrl = (path: string) => `${BASE_URL}${path}`;

/**
 * The whole <head> of a landing page: title, description, Open Graph / Twitter, canonical, and the JSON-LD (BreadcrumbList,
 * ItemList of the listed businesses, FAQPage). A page with no business gets noindex and only the breadcrumb; `noindex` also
 * hides a page that has too few businesses to be worth a search result (seo-thresholds.ts).
 */
export function landingHead(o: { copy: LandingCopy; path: string; empty: boolean; noindex?: boolean; crumbs: Crumb[]; items: Array<{ name: string; url: string }> }) {
  const url = landingUrl(o.path);
  return {
    meta: pageMeta({ title: o.copy.title, description: o.copy.description, url, noindex: o.empty || o.noindex }),
    links: [{ rel: "canonical", href: url }],
    scripts: [
      ldScript(breadcrumbLd(o.crumbs)),
      ...(o.empty ? [] : [ldScript(itemListLd(o.items.slice(0, 20))), ldScript(faqLd(o.copy.faq))]),
    ],
  };
}

// ---------------------------------------------------------------- business page

/** "9:00 AM", "9am", "21:00", "9" -> minutes after midnight; null when it is not a time. */
export function toMinutes(raw: string): number | null {
  const m = raw.trim().toLowerCase().replace(/\s+/g, "").match(/^(\d{1,2})(?::(\d{2}))?(am|pm)?$/);
  if (!m) return null;
  let h = parseInt(m[1], 10);
  const min = m[2] ? parseInt(m[2], 10) : 0;
  if (m[3] === "am" && h === 12) h = 0;
  if (m[3] === "pm" && h !== 12) h += 12;
  return h > 23 || min > 59 ? null : h * 60 + min;
}

/**
 * Opening and closing minute of one shift. "9:00 - 8:00" (no AM / PM, a morning start, an end that is not after the start) is
 * 9 AM to 8 PM, as a shop that opens in the morning closes in the evening; every other range is read as written.
 */
export function shiftMinutes(startRaw: string, endRaw: string): [number, number] | null {
  const a = toMinutes(startRaw);
  const b = toMinutes(endRaw);
  if (a === null || b === null) return null;
  const marked = (t: string) => /(am|pm)\s*$/i.test(t.trim());
  if (!marked(startRaw) && !marked(endRaw) && a <= 12 * 60 && b <= a && b < 12 * 60) return [a, b + 12 * 60];
  return [a, b];
}

const hhmm = (mins: number) => `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;

const DAYS: Record<string, string> = { mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday", sun: "Sunday" };

/**
 * Opening hours as schema.org OpeningHoursSpecification: "9:00 AM - 1:00 PM, 3:00 PM - 8:00 PM" gives two entries, "Closed" none,
 * "24 hours" is 00:00-23:59, an overnight shift ends the next morning. Times are 24-hour HH:MM.
 */
export function openingHoursSpecs(hours: unknown): Array<{ "@type": "OpeningHoursSpecification"; dayOfWeek: string; opens: string; closes: string }> {
  if (!hours || typeof hours !== "object" || Array.isArray(hours)) return [];
  const out: Array<{ "@type": "OpeningHoursSpecification"; dayOfWeek: string; opens: string; closes: string }> = [];
  for (const [key, value] of Object.entries(hours as Record<string, unknown>)) {
    const day = DAYS[key.toLowerCase().slice(0, 3)];
    const text = typeof value === "string" ? value.trim() : "";
    if (!day || !text || /^closed$/i.test(text)) continue;
    if (/^(24\s*hours?|24\/7|open\s*24)/i.test(text)) {
      out.push({ "@type": "OpeningHoursSpecification", dayOfWeek: day, opens: "00:00", closes: "23:59" });
      continue;
    }
    for (const shift of text.split(",")) {
      const parts = shift.split(/\s*(?:-|–|—|\bto\b)\s*/i).filter(Boolean);
      if (parts.length !== 2) continue;
      const range = shiftMinutes(parts[0], parts[1]);
      if (!range) continue;
      out.push({ "@type": "OpeningHoursSpecification", dayOfWeek: day, opens: hhmm(range[0]), closes: hhmm(range[1] % 1440) });
    }
  }
  // Monday to Sunday (the stored object is in no particular order).
  const order = Object.values(DAYS);
  return out.sort((x, y) => order.indexOf(x.dayOfWeek) - order.indexOf(y.dayOfWeek));
}

/** "Prayag Enterprise – Building Materials in Himatnagar | Kutchi Hub"; over 60 characters the " | Kutchi Hub" is left off. */
export function businessTitle(name: string, category: string | null | undefined, city: string | null | undefined): string {
  const cat = category?.trim();
  const c = city?.trim();
  const base = cat && c ? `${name} – ${cat} in ${c}` : cat ? `${name} – ${cat}` : c ? `${name} in ${c}` : name;
  return fitTitle([`${base} | ${SITE_NAME}`, base]);
}
