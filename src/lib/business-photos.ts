export const BUSINESS_PHOTOS_BUCKET = "business-photos";
/** The one photo shape everywhere (cards, lists, cover) is 4:3; this is what owners are told when they upload. */
export const PHOTO_SIZE_HINT = "Best size: 1200 × 900 (landscape 4:3). Keep the shop name/logo in the middle. Avoid portrait photos.";
export const SIGNED_BUSINESS_PHOTO_TTL_SECONDS = 60 * 60 * 24;

export function getBusinessPhotoStorageKey(value: string | null | undefined) {
  const trimmed = value?.trim();
  if (!trimmed) return null;

  const bucketPrefix = `${BUSINESS_PHOTOS_BUCKET}/`;
  if (trimmed.startsWith(bucketPrefix)) {
    return trimmed.slice(bucketPrefix.length).split(/[?#]/)[0] || null;
  }

  const bucketMarker = `/${BUSINESS_PHOTOS_BUCKET}/`;
  const markerIndex = trimmed.indexOf(bucketMarker);
  if (markerIndex !== -1) {
    const key = trimmed.slice(markerIndex + bucketMarker.length).split(/[?#]/)[0];
    return key ? decodeURIComponent(key) : null;
  }

  if (trimmed.includes("://") || trimmed.startsWith("/")) return null;

  return trimmed.split(/[?#]/)[0] || null;
}

/** The widths the public photo address serves (a fixed list, so nobody can ask for endless new sizes). */
export const PUBLIC_PHOTO_WIDTHS = [480, 1200] as const;
export type PublicPhotoWidth = (typeof PUBLIC_PHOTO_WIDTHS)[number];

/**
 * The ONE kind of file the public address serves, a listing photo as the uploaders name it: "<business id>/<file id>.<picture type>".
 * An exact allowlist: product pictures (".../products/..."), PDF catalogs and every other name do not match.
 */
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const LISTING_PHOTO_KEY = new RegExp(`^(${UUID})/${UUID}\\.(?:jpe?g|png|webp|avif|JPE?G|PNG|WEBP|AVIF)$`);

/** The business whose folder a listing photo is in, or null when the key is not a listing photo. */
export function listingPhotoBusinessId(key: string): string | null {
  return LISTING_PHOTO_KEY.exec(key)?.[1] ?? null;
}

/**
 * A stored photo as an address that never changes (/photo/<key>?w=1200, routes/photo.$.ts), so it can be written into the
 * server-rendered page, og:image and JSON-LD. A signed URL cannot: it expires. Anything that is not a stored picture is returned
 * as it was.
 */
export function publicPhotoPath(value: string | null | undefined, width: PublicPhotoWidth): string | null {
  const key = getBusinessPhotoStorageKey(value);
  if (!key || !listingPhotoBusinessId(key)) return value?.trim() || null;
  return `/photo/${key}?w=${width}`;
}

/** The widths /img serves (lib/image-proxy.server.ts): a fixed list, because Cloudflare bills each new size of a picture. */
export const IMG_WIDTHS = [120, 240, 480, 800, 1200, 1600] as const;
export const snapWidth = (w: number) => IMG_WIDTHS.find((x) => x >= w) ?? IMG_WIDTHS[IMG_WIDTHS.length - 1];

/** A stored picture, scaled down by Cloudflare: /img/<bucket>/<path>?w=<width>. */
export function imgPath(bucket: string, key: string, width: number): string {
  return `/img/${bucket}/${key.split("/").map(encodeURIComponent).join("/")}?w=${snapWidth(width)}`;
}
