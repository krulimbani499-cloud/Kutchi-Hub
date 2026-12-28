// /img/<bucket>/<path>?w=<width>: a stored picture, scaled down by Cloudflare (the Worker's Images binding) instead of Supabase's
// paid "Image Transformations" (not available on the Supabase Free plan).
//
// Why here and not in the browser: the resized copy is kept by the Cloudflare cache, so Supabase sends each original only once per
// data centre (low egress), and Cloudflare bills a size of a picture once a month (5,000 a month are free; the widths below are few).
//
// What may be served, and anything else is "not found":
//   * business-photos (a private bucket): only what Supabase itself lets an anonymous visitor sign, i.e. files of a PUBLISHED business
//     (storage policy "Sign links to files of published businesses"). The publishable key is used, never the service key.
//   * banner-images, category-icons, travel-images: public buckets.
//   * only JPEG, PNG, WebP or AVIF pictures (checked by their first bytes, see public-photo.server.ts).
// When the Images binding is missing or fails, the original picture is passed on (never a broken image).
import { IMG_WIDTHS } from "./business-photos";
import { pictureTypeOf } from "./public-photo.server";

const PRIVATE_BUCKET = "business-photos";
const PUBLIC_BUCKETS = new Set(["banner-images", "category-icons", "travel-images"]);


const SIGNED_URL_SECONDS = 60;
// File names are never reused (each upload gets a new one), so a week is safe. A photo whose listing is unpublished can still be
// served from a cache for up to a week.
const FOUND_CACHE = "public, max-age=604800, s-maxage=604800";
const MAX_ORIGINAL_BYTES = 25 * 1024 * 1024;

type ImagesBinding = {
  input(stream: ReadableStream<Uint8Array>): {
    transform(t: { width?: number; fit?: string }): {
      output(o: { format: string; quality?: number }): Promise<{ response(): Response }>;
    };
  };
};

const notFound = () =>
  new Response("Not found", { status: 404, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=0, s-maxage=60" } });

/** Bucket, file and width an address asks for, or null for anything that is not exactly "/img/<bucket>/<path>?w=<one of IMG_WIDTHS>". */
export function parseImgRequest(url: URL): { bucket: string; key: string; width: number } | null {
  const m = /^\/img\/([a-z-]+)\/(.+)$/.exec(url.pathname);
  if (!m) return null;
  const [, bucket, rawKey] = m;
  if (bucket !== PRIVATE_BUCKET && !PUBLIC_BUCKETS.has(bucket)) return null;
  let key: string;
  try {
    key = decodeURIComponent(rawKey);
  } catch {
    return null;
  }
  if (!key || key.includes("..") || key.startsWith("/") || key.includes("\\")) return null;
  const params = [...url.searchParams.keys()];
  const width = Number(url.searchParams.get("w"));
  if (params.length !== 1 || !IMG_WIDTHS.includes(width as (typeof IMG_WIDTHS)[number])) return null;
  return { bucket, key, width };
}

const encodePath = (key: string) => key.split("/").map(encodeURIComponent).join("/");

async function originalUrl(bucket: string, key: string): Promise<string | null> {
  const base = process.env.SUPABASE_URL;
  const anon = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!base) return null;
  if (PUBLIC_BUCKETS.has(bucket)) return `${base}/storage/v1/object/public/${bucket}/${encodePath(key)}`;
  if (!anon) return null;
  // Supabase's own policy decides whether this file may be shown (published business only).
  const res = await fetch(`${base}/storage/v1/object/sign/${bucket}/${encodePath(key)}`, {
    method: "POST",
    headers: { apikey: anon, authorization: `Bearer ${anon}`, "content-type": "application/json" },
    body: JSON.stringify({ expiresIn: SIGNED_URL_SECONDS }),
  });
  if (!res.ok) return null;
  const data = (await res.json().catch(() => null)) as { signedURL?: string; signedUrl?: string } | null;
  const path = data?.signedURL ?? data?.signedUrl;
  if (!path) return null;
  return path.startsWith("http") ? path : `${base}/storage/v1${path}`;
}

async function imagesBinding(): Promise<ImagesBinding | null> {
  try {
    // @ts-expect-error - provided by the Workers runtime only
    const mod = (await import("cloudflare:workers")) as { env?: { IMAGES?: ImagesBinding } };
    return mod.env?.IMAGES ?? null;
  } catch {
    return null;
  }
}

/** The picture scaled down to `width` (never up) by the Images binding, or null when the binding is missing or fails. */
export async function resizeBytes(bytes: Uint8Array, width: number, webp: boolean): Promise<{ body: ReadableStream<Uint8Array> | null; type: string } | null> {
  const images = await imagesBinding();
  if (!images) return null;
  try {
    const out = await images
      .input(new Response(bytes as BodyInit).body as ReadableStream<Uint8Array>)
      .transform({ width, fit: "scale-down" })
      .output({ format: webp ? "image/webp" : "image/jpeg", quality: width >= 1200 ? 82 : 72 });
    return { body: out.response().body, type: webp ? "image/webp" : "image/jpeg" };
  } catch {
    console.error("[img] resize failed, sending original");
    return null;
  }
}

export async function serveResizedImage(request: Request): Promise<Response> {
  if (request.method !== "GET" && request.method !== "HEAD") return notFound();
  const asked = parseImgRequest(new URL(request.url));
  if (!asked) return notFound();
  try {
    const src = await originalUrl(asked.bucket, asked.key);
    if (!src) return notFound();
    const original = await fetch(src, { redirect: "error" });
    if (!original.ok || !original.body) {
      await original.body?.cancel();
      return notFound();
    }
    const bytes = new Uint8Array(await original.arrayBuffer());
    if (bytes.byteLength > MAX_ORIGINAL_BYTES) return notFound();
    const type = pictureTypeOf(bytes.subarray(0, 32));
    if (!type) return notFound();

    // Always WebP (every browser and app webview in use reads it): one copy per size, so the cache never mixes formats.
    const headers = new Headers({ "cache-control": FOUND_CACHE, "x-content-type-options": "nosniff" });
    const resized = await resizeBytes(bytes, asked.width, true);
    if (resized) {
      headers.set("content-type", resized.type);
      if (request.method === "HEAD") return new Response(null, { status: 200, headers });
      return new Response(resized.body, { status: 200, headers });
    }
    headers.set("content-type", type);
    if (request.method === "HEAD") return new Response(null, { status: 200, headers });
    return new Response(bytes as BodyInit, { status: 200, headers });
  } catch {
    // The error itself is not logged: a failed fetch can name a signed URL.
    console.error("[img] could not serve", asked.bucket);
    return new Response("Temporarily unavailable", { status: 503, headers: { "cache-control": "no-store" } });
  }
}
