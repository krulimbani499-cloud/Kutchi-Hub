// When is a landing page worth showing to Google? A page with too few businesses is "thin": it still works for visitors, but it is
// marked noindex,follow and left out of sitemap.xml. The pages and the sitemap both read these numbers, so they always agree.

/** City x category page (/category/<category>/<city>): indexed with at least this many published businesses. */
export const MIN_COMBO_INDEX = 2;

/** City page (/city/<city>): indexed with at least this many published businesses. */
export const MIN_CITY_INDEX = 3;

/**
 * A business page with hardly any content of its own: a description under 40 words AND fewer than 2 photos (the cover counts as one).
 * Such a page stays visible to visitors but is marked noindex,follow and left out of sitemap.xml until the owner fills it in.
 */
export const THIN_BUSINESS_MAX_WORDS = 40;
export const THIN_BUSINESS_MIN_PHOTOS = 2;

/** Words in a description (list markers and punctuation-only bits are not words). */
export function wordCount(text: string | null | undefined): number {
  return (text ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/^[\s\-*\u2022\u00b7]+|(?<=\n)[\s\-*\u2022\u00b7]+/g, " ")
    .split(/\s+/)
    .filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}

/** How many different pictures a business has: its cover plus the rows of business_photos (the same picture twice counts once). */
export function distinctPhotoCount(cover: string | null | undefined, urls: ReadonlyArray<string | null | undefined>): number {
  const set = new Set<string>();
  for (const u of [cover, ...urls]) if (u && u.trim()) set.add(u.trim());
  return set.size;
}

/** `photoCount` = the distinct pictures of the business: its cover plus the rows of business_photos (a picture used twice counts once). */
export function isThinBusiness(b: { description?: string | null; photoCount: number }): boolean {
  return wordCount(b.description) < THIN_BUSINESS_MAX_WORDS && b.photoCount < THIN_BUSINESS_MIN_PHOTOS;
}
