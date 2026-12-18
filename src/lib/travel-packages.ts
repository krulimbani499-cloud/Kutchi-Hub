// Travel packages (holiday packages on /travel): the rules shared by the public pages, the server functions and the Travel Desk
// form. Pure functions (no database, no React), so the browser and the server always apply exactly the same checks.
// The rows live in public.travel_packages (supabase/pending/travel-packages/).
import { z } from "zod";
import { todayInIndia } from "./india-date";
import { slugify } from "./slug";

/** What a package address can look like (also the database rule): lowercase letters and digits, single dashes. */
export const PACKAGE_SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export const MAX_GALLERY_IMAGES = 6;
/** Longest side of an uploaded package picture (it is compressed to WebP in the browser first). */
export const MAX_PACKAGE_IMAGE_SIDE = 1600;
export const TRAVEL_IMAGES_BUCKET = "travel-images";

/** The columns every read asks for. */
export const PACKAGE_COLUMNS =
  "id, slug, title, destination, duration_days, duration_nights, price_from, short_description, details, cover_image_url, gallery_urls, is_published, sort_order, valid_until, created_by, created_at, updated_at";

export type TravelPackageDbRow = {
  id: string;
  slug: string;
  title: string;
  destination: string;
  duration_days: number;
  duration_nights: number;
  price_from: number | null;
  short_description: string | null;
  details: string | null;
  cover_image_url: string | null;
  gallery_urls: string[] | null;
  is_published: boolean;
  sort_order: number;
  valid_until: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type TravelPackage = {
  id: string;
  slug: string;
  title: string;
  destination: string;
  durationDays: number;
  durationNights: number;
  /** Rupees, or null = "Price on request". */
  priceFrom: number | null;
  shortDescription: string | null;
  details: string | null;
  coverImageUrl: string | null;
  galleryUrls: string[];
  isPublished: boolean;
  sortOrder: number;
  validUntil: string | null;
  createdAt: string;
  updatedAt: string;
};

export const fromDbPackage = (r: TravelPackageDbRow): TravelPackage => ({
  id: r.id,
  slug: r.slug,
  title: r.title,
  destination: r.destination,
  durationDays: r.duration_days,
  durationNights: r.duration_nights,
  priceFrom: r.price_from,
  shortDescription: r.short_description,
  details: r.details,
  coverImageUrl: r.cover_image_url,
  galleryUrls: r.gallery_urls ?? [],
  isPublished: r.is_published,
  sortOrder: r.sort_order,
  validUntil: r.valid_until,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

/** Is the package on the public site on `today` (India date, YYYY-MM-DD)? The database rule says the same; this is the second check. */
export const isLiveOn = (p: Pick<TravelPackage, "isPublished" | "validUntil">, today: string = todayInIndia()): boolean =>
  p.isPublished && (!p.validUntil || p.validUntil >= today);

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** "5 Nights / 6 Days". */
export const durationText = (nights: number, days: number): string => `${plural(nights, "Night", "Nights")} / ${plural(days, "Day", "Days")}`;

/** 1250000 -> "12,50,000" (Indian grouping). Written by hand, not Intl: the server and every browser must print the same text. */
export function indianGrouping(n: number): string {
  const digits = String(Math.max(0, Math.round(n)));
  if (digits.length <= 3) return digits;
  const last3 = digits.slice(-3);
  const rest = digits.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${rest},${last3}`;
}

/** "From ₹24,999", or "Price on request" when no price is set. */
export const priceText = (priceFrom: number | null | undefined): string =>
  priceFrom == null ? "Price on request" : `From ₹${indianGrouping(priceFrom)}`;

export const packagePath = (slug: string) => `/travel/package/${slug}`;

/** The text of a package's own page: title, description, og text. */
export function packageSeo(p: Pick<TravelPackage, "title" | "destination" | "durationNights" | "durationDays" | "shortDescription">) {
  const length = durationText(p.durationNights, p.durationDays);
  const full = `${p.title} - ${p.destination} Holiday Package (${length}) | Kutchi Hub Travel`;
  const title = full.length <= 70 ? full : `${p.title} | Kutchi Hub Travel`.slice(0, 70);
  const base = p.shortDescription?.trim() || `${p.title}: ${length} holiday package to ${p.destination}.`;
  const description = `${base} Send an enquiry on Kutchi Hub, our team calls you back with the best price.`.slice(0, 300);
  return { title, description: description.length > 160 ? description.slice(0, 157).replace(/\s+\S*$/, "") + "..." : description };
}

/** The key of a stored picture inside the bucket, from its public address (null when it is not one of ours). */
export function travelImageKey(url: string | null | undefined): string | null {
  if (!url) return null;
  const marker = `/${TRAVEL_IMAGES_BUCKET}/`;
  const at = url.indexOf(marker);
  if (at === -1) return null;
  const key = url.slice(at + marker.length).split(/[?#]/)[0];
  return key ? decodeURIComponent(key) : null;
}

// ---- The Travel Desk form ------------------------------------------------------------------------------------------------------

export type PackageFormInput = {
  title: string;
  slug: string;
  destination: string;
  durationNights: string;
  durationDays: string;
  priceFrom: string;
  shortDescription: string;
  details: string;
  validUntil: string;
  sortOrder: string;
  isPublished: boolean;
  coverImageUrl: string | null;
  galleryUrls: string[];
};

export type PackageFormErrors = Partial<Record<keyof PackageFormInput, string>>;

/** The row to save (snake_case), made from a checked form. */
export type PackageDbValues = {
  slug: string;
  title: string;
  destination: string;
  duration_days: number;
  duration_nights: number;
  price_from: number | null;
  short_description: string | null;
  details: string | null;
  cover_image_url: string | null;
  gallery_urls: string[];
  is_published: boolean;
  sort_order: number;
  valid_until: string | null;
};

const collapse = (s: string) => s.replace(/\s+/g, " ").trim();
const isRealDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(new Date(`${v}T00:00:00Z`).getTime()) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;

const wholeNumber = (label: string, min: number, max: number) =>
  z
    .string()
    .trim()
    .refine((v) => /^-?\d+$/.test(v), `${label}: number daalo`)
    .transform(Number)
    .refine((n) => n >= min && n <= max, `${label}: ${min} se ${max} ke beech`);

/** Checks the form: `errors` is empty when it is fine, and `data` is then the row to save. */
export function validatePackageForm(input: PackageFormInput): { errors: PackageFormErrors; data: PackageDbValues | null } {
  const errors: PackageFormErrors = {};
  const fail = (k: keyof PackageFormInput, m: string) => {
    if (!errors[k]) errors[k] = m;
  };

  const title = collapse(input.title);
  if (title.length < 2 || title.length > 120) fail("title", "Title 2 se 120 letters ka ho");
  const slug = slugify(input.slug, 100);
  if (slug.length < 2) fail("slug", "Slug daalo (English letters / numbers, jaise dubai-5-nights)");
  const destination = collapse(input.destination);
  if (destination.length < 2 || destination.length > 80) fail("destination", "Destination 2 se 80 letters ka ho");

  const nights = wholeNumber("Nights", 0, 90).safeParse(input.durationNights);
  const days = wholeNumber("Days", 1, 90).safeParse(input.durationDays);
  if (!nights.success) fail("durationNights", nights.error.issues[0].message);
  if (!days.success) fail("durationDays", days.error.issues[0].message);
  if (nights.success && days.success && days.data < nights.data) fail("durationDays", "Days, nights se kam nahi ho sakte");

  let price: number | null = null;
  if (input.priceFrom.trim() !== "") {
    const p = wholeNumber("Price", 0, 100_000_000).safeParse(input.priceFrom.replace(/[,\s₹]/g, ""));
    if (p.success) price = p.data;
    else fail("priceFrom", "Price sirf number (rupees) ho, ya khaali chhodo");
  }

  const short = input.shortDescription.trim();
  if (short.length > 300) fail("shortDescription", "Short description 300 letters se zyada nahi");
  const details = input.details.trim();
  if (details.length > 20000) fail("details", "Details bahut lambi hain (20,000 letters tak)");

  let validUntil: string | null = null;
  if (input.validUntil.trim() !== "") {
    if (isRealDate(input.validUntil.trim())) validUntil = input.validUntil.trim();
    else fail("validUntil", "Sahi tareekh chuno");
  }

  let sortOrder = 0;
  if (input.sortOrder.trim() !== "") {
    const s = wholeNumber("Order", -9999, 9999).safeParse(input.sortOrder);
    if (s.success) sortOrder = s.data;
    else fail("sortOrder", "Order: -9999 se 9999 ke beech ka number");
  }

  if (input.galleryUrls.length > MAX_GALLERY_IMAGES) fail("galleryUrls", `Gallery mein ${MAX_GALLERY_IMAGES} se zyada photos nahi`);
  if (input.isPublished && !input.coverImageUrl) fail("coverImageUrl", "Publish karne ke liye cover photo chahiye");

  if (Object.keys(errors).length > 0 || !nights.success || !days.success) return { errors, data: null };
  return {
    errors,
    data: {
      slug,
      title,
      destination,
      duration_days: days.data,
      duration_nights: nights.data,
      price_from: price,
      short_description: short || null,
      details: details || null,
      cover_image_url: input.coverImageUrl,
      gallery_urls: input.galleryUrls,
      is_published: input.isPublished,
      sort_order: sortOrder,
      valid_until: validUntil,
    },
  };
}

/** What the form starts with: an empty one, or an existing package. */
export function packageToForm(p: TravelPackage | null): PackageFormInput {
  return {
    title: p?.title ?? "",
    slug: p?.slug ?? "",
    destination: p?.destination ?? "",
    durationNights: p ? String(p.durationNights) : "",
    durationDays: p ? String(p.durationDays) : "",
    priceFrom: p?.priceFrom != null ? String(p.priceFrom) : "",
    shortDescription: p?.shortDescription ?? "",
    details: p?.details ?? "",
    validUntil: p?.validUntil ?? "",
    sortOrder: p ? String(p.sortOrder) : "0",
    isPublished: p?.isPublished ?? false,
    coverImageUrl: p?.coverImageUrl ?? null,
    galleryUrls: p?.galleryUrls ?? [],
  };
}

/** What went wrong with a database call, in the words the Travel Desk needs. */
export function packageDbProblem(e: { code?: string | null; message?: string | null }): "missing" | "duplicate-slug" | "denied" | "other" {
  const message = e.message ?? "";
  if (e.code === "42P01" || e.code === "PGRST205" || (/travel_packages/i.test(message) && /does not exist|schema cache|not find/i.test(message))) return "missing";
  if (e.code === "23505" && /slug/i.test(message)) return "duplicate-slug";
  if (e.code === "42501" || /permission denied|row-level security/i.test(message)) return "denied";
  return "other";
}
