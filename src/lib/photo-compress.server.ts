// Keeps Supabase Storage small (the Free plan has 1 GB): a Cron Trigger (wrangler.jsonc, server.ts "scheduled") takes the biggest
// stored pictures over 400 KB and saves them again at most 2000 px on the long side as WebP (quality 85). The site never shows a
// picture wider than 1600 px, so nothing visible changes; a 5-18 MB phone photo becomes ~150-400 KB.
//
// Which files: public.photos_to_compress(n) (service role only) lists pictures not yet in public.photo_compress_log. Every file is
// logged once (compressed, kept because the result was not smaller, or skipped), so nothing is worked on twice. New uploads are picked
// up by the next run automatically.
//
// The file keeps its name (the database points at it); only its content and content type change. Uses SUPABASE_SERVICE_ROLE_KEY on the
// server only; nothing is logged but bucket names and sizes.
import { pictureTypeOf } from "./public-photo.server";

const MAX_SIDE = 2000;
const QUALITY = 85;
const PER_RUN = 12; // about 3 subrequests each: well under the 50 a run may make

type Row = { bucket_id: string; name: string; size: number; mimetype: string | null };
type ImagesBinding = {
  input(stream: ReadableStream<Uint8Array>): {
    transform(t: { width?: number; height?: number; fit?: string }): {
      output(o: { format: string; quality?: number }): Promise<{ response(): Response }>;
    };
  };
};

const encodePath = (key: string) => key.split("/").map(encodeURIComponent).join("/");

export async function compressStoredPhotos(images: ImagesBinding | undefined): Promise<void> {
  const base = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key || !images) return;
  const auth = { apikey: key, authorization: `Bearer ${key}` };

  const list = await fetch(`${base}/rest/v1/rpc/photos_to_compress`, {
    method: "POST",
    headers: { ...auth, "content-type": "application/json" },
    body: JSON.stringify({ n: PER_RUN }),
  });
  if (!list.ok) {
    console.error("[compress] could not list files", list.status);
    return;
  }
  const rows = (await list.json()) as Row[];
  for (const row of rows) {
    let status = "skipped";
    let after: number | null = null;
    try {
      const path = `${row.bucket_id}/${encodePath(row.name)}`;
      const original = await fetch(`${base}/storage/v1/object/authenticated/${path}`, { headers: auth });
      if (original.ok) {
        const bytes = new Uint8Array(await original.arrayBuffer());
        if (pictureTypeOf(bytes.subarray(0, 32))) {
          const out = await images
            .input(new Response(bytes as BodyInit).body as ReadableStream<Uint8Array>)
            .transform({ width: MAX_SIDE, height: MAX_SIDE, fit: "scale-down" })
            .output({ format: "image/webp", quality: QUALITY });
          const small = new Uint8Array(await out.response().arrayBuffer());
          if (small.byteLength > 0 && small.byteLength < bytes.byteLength * 0.9 && pictureTypeOf(small.subarray(0, 32)) === "image/webp") {
            const up = await fetch(`${base}/storage/v1/object/${path}`, {
              method: "PUT",
              headers: { ...auth, "content-type": "image/webp", "x-upsert": "true", "cache-control": "max-age=31536000" },
              body: small as BodyInit,
            });
            if (up.ok) {
              status = "compressed";
              after = small.byteLength;
            } else {
              status = `upload_failed_${up.status}`;
            }
          } else {
            status = "kept";
          }
        }
      } else {
        status = `download_failed_${original.status}`;
      }
    } catch {
      status = "error";
    }
    // A failed upload is logged too (so one bad file cannot block the queue); those rows can be deleted to try again.
    await fetch(`${base}/rest/v1/photo_compress_log`, {
      method: "POST",
      headers: { ...auth, "content-type": "application/json", prefer: "resolution=merge-duplicates" },
      body: JSON.stringify({ bucket_id: row.bucket_id, name: row.name, before_bytes: row.size, after_bytes: after, status }),
    }).catch(() => undefined);
    console.log("[compress]", row.bucket_id, status, row.size, "->", after ?? "-");
  }
}
