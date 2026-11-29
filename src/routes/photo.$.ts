import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { BUSINESS_PHOTOS_BUCKET } from "@/lib/business-photos";
import type { PhotoSources } from "@/lib/public-photo.server";

// The unchanging public address of a listing photo: /photo/<business id>/<file id>.<ext>?w=480|1200. Search engines and link previews
// need one; the photo bucket is private, so the server fetches the picture and passes it on (not a redirect: storage answers
// "X-Robots-Tag: none", which would keep the photos out of image search). What may be served: lib/public-photo.server.ts.

// The signed URL is used at once, by this server only.
const SIGNED_URL_SECONDS = 60;

/** The database and storage, with the PUBLIC key only (never the service key): row-level security applies here too. */
async function photoSources(): Promise<PhotoSources> {
  const { createServerSupabaseClient } = await import("@/lib/businesses.server");
  const supabase = createServerSupabaseClient();
  return {
    async isListedPhoto(businessId, key) {
      // The record decides, not the address: a gallery photo or the cover of THIS business, which must be published.
      const [gallery, cover] = await Promise.all([
        supabase
          .from("business_photos")
          .select("id, businesses!inner(status)")
          .eq("business_id", businessId)
          .eq("url", key)
          .eq("businesses.status", "published")
          .limit(1),
        supabase.from("businesses").select("id").eq("id", businessId).eq("status", "published").eq("featured_image", key).limit(1),
      ]);
      if (gallery.error || cover.error) throw new Error("photo lookup failed");
      return gallery.data.length > 0 || cover.data.length > 0;
    },
    async signedUrl(key, width) {
      const { data, error } = await supabase.storage
        .from(BUSINESS_PHOTOS_BUCKET)
        // "contain" = scaled down in proportion, never cropped (the same settings as the pictures on the site).
        .createSignedUrl(key, SIGNED_URL_SECONDS, { transform: { width, resize: "contain", quality: width >= 1200 ? 85 : 72 } });
      return error ? null : (data?.signedUrl ?? null);
    },
    fetch,
  };
}

async function handle({ request }: { request: Request }): Promise<Response> {
  const { servePublicPhoto } = await import("@/lib/public-photo.server");
  return servePublicPhoto(request, photoSources);
}

export const Route = createFileRoute("/photo/$")({
  // GET also answers HEAD; ANY keeps every other method from falling through to a page.
  server: { handlers: { GET: handle, ANY: handle } },
});
