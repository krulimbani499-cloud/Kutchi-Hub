// What /photo/<business id>/<file id>.<ext>?w=480|1200 serves (routes/photo.$.ts). A file is passed on only when ALL of this holds,
// and anything else is "not found":
//   1. the whole address is exactly that shape (no escapes, extra segments or other parameters);
//   2. a PUBLISHED business has a photo record (gallery or cover) for exactly this file, in its own folder;
//   3. what storage returns is a JPEG, PNG, WebP or AVIF picture, by its declared type AND by its first bytes.
// The signed storage URL is used here, on the server, and never leaves it: no redirect, header, body or log line holds it.
import { PUBLIC_PHOTO_WIDTHS, listingPhotoBusinessId, type PublicPhotoWidth } from "./business-photos";

export type PhotoSources = {
  /** Does a published business have a gallery or cover record for exactly this file? Throws when it cannot tell. */
  isListedPhoto: (businessId: string, key: string) => Promise<boolean>;
  /** A signed URL of the resized picture, or null when storage has no such picture. */
  signedUrl: (key: string, width: PublicPhotoWidth) => Promise<string | null>;
  fetch: typeof fetch;
};

// A file name is never reused (each upload gets a new one). A photo that stops being public (business archived, photo removed)
// can still be served from the CDN for up to a day.
const FOUND_CACHE = "public, max-age=86400, s-maxage=86400";

const text = (status: number, body: string, cache: string) =>
  new Response(body, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": cache, "x-content-type-options": "nosniff" } });

export const photoNotFound = () => text(404, "Not found", "public, max-age=0, s-maxage=60");
const unavailable = () => text(503, "Temporarily unavailable", "no-store");

/**
 * Path and query as the client sent them. The server rewrites request.url before a route sees it ("%30" decoded, "/../" and "\"
 * resolved), so on a Node server the untouched request line is read; elsewhere request.url is all there is.
 */
export function addressAsSent(request: Request): string {
  const sent = (request as Request & { runtime?: { node?: { req?: { url?: string } } } }).runtime?.node?.req?.url;
  return sent ?? request.url.replace(/^https?:\/\/[^/?#]*/, "");
}

/** The file and width an address asks for, or null for every address that is not exactly "/photo/<listing photo>?w=<width>". */
export function parsePhotoRequest(address: string): { key: string; businessId: string; width: PublicPhotoWidth } | null {
  const [, key = "", asked] = /^\/photo\/([^?#]+)\?w=(\d+)$/.exec(address) ?? [];
  const width = PUBLIC_PHOTO_WIDTHS.find((w) => String(w) === asked);
  const businessId = listingPhotoBusinessId(key);
  return width && businessId ? { key, businessId, width } : null;
}

const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/avif"]);

/** The picture type the first bytes of a file show, or null when it is none of the allowed ones (a PDF, a page, an SVG ...). */
export function pictureTypeOf(b: Uint8Array): string | null {
  const ascii = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if ([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b[i] === v)) return "image/png";
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp";
  if (ascii(4, 8) === "ftyp" && /avif|avis/.test(ascii(8, 32))) return "image/avif";
  return null;
}

/** Reads the first bytes of a body and gives back the whole body, those bytes included, still streaming. */
async function peek(source: ReadableStream<Uint8Array>, wanted = 32) {
  const reader = source.getReader();
  const first: Uint8Array[] = [];
  let size = 0;
  while (size < wanted) {
    const { value, done } = await reader.read();
    if (done) break;
    first.push(value);
    size += value.byteLength;
  }
  const head = new Uint8Array(size);
  first.reduce((at, chunk) => (head.set(chunk, at), at + chunk.byteLength), 0);
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of first) controller.enqueue(chunk);
    },
    async pull(controller) {
      const { value, done } = await reader.read();
      if (done) controller.close();
      else controller.enqueue(value);
    },
    cancel: (reason) => reader.cancel(reason),
  });
  return { head, body };
}

export async function servePublicPhoto(request: Request, sources: () => Promise<PhotoSources>): Promise<Response> {
  if (request.method !== "GET" && request.method !== "HEAD") return photoNotFound();
  const asked = parsePhotoRequest(addressAsSent(request));
  if (!asked) return photoNotFound();
  try {
    const from = await sources();
    if (!(await from.isListedPhoto(asked.businessId, asked.key))) return photoNotFound();
    const signed = await from.signedUrl(asked.key, asked.width);
    if (!signed) return photoNotFound();
    // A browser that reads WebP gets WebP (about a tenth of the size of a large PNG); anyone else the original format.
    const accept = request.headers.get("accept")?.includes("image/webp") ? "image/webp,*/*" : "*/*";
    // Storage answers directly: a redirect somewhere else is never followed.
    const picture = await from.fetch(signed, { headers: { accept }, redirect: "error" });
    const declared = (picture.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    if (!picture.ok || !picture.body || !ALLOWED_TYPES.has(declared)) {
      await picture.body?.cancel();
      return photoNotFound();
    }
    const { head, body } = await peek(picture.body);
    const type = pictureTypeOf(head);
    if (!type) {
      await body.cancel();
      return photoNotFound();
    }
    // Only these headers: nothing storage sends is passed on.
    const headers = new Headers({ "content-type": type, "cache-control": FOUND_CACHE, vary: "Accept", "x-content-type-options": "nosniff" });
    // Scaled down by Cloudflare (Supabase's paid resizing is not used). Without the Images binding: the original.
    const bytes = new Uint8Array(await new Response(body).arrayBuffer());
    const { resizeBytes } = await import("./image-proxy.server");
    const resized = await resizeBytes(bytes, asked.width, accept.startsWith("image/webp"));
    if (resized) headers.set("content-type", resized.type);
    if (request.method === "HEAD") return new Response(null, { status: 200, headers });
    return new Response(resized ? resized.body : (bytes as BodyInit), { status: 200, headers });
  } catch {
    // The error itself is not logged: a failed fetch can name the signed URL.
    console.error("[photo] could not serve", asked.key);
    return unavailable();
  }
}
