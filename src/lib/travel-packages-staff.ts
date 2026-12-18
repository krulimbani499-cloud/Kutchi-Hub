// The Travel Desk's side of the travel packages (named *-staff, not *.client: the build refuses *.client.* files on the server). Runs with the signed-in person's own Supabase session, so
// the database rules (RLS, supabase/pending/travel-packages/) decide who may read drafts, add, edit and delete, and who may upload
// pictures. No service key is involved. Pure rules are in travel-packages.ts.
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { compressTravelImage } from "./travel-image";
import {
  PACKAGE_COLUMNS,
  TRAVEL_IMAGES_BUCKET,
  fromDbPackage,
  packageDbProblem,
  travelImageKey,
  type PackageDbValues,
  type TravelPackage,
  type TravelPackageDbRow,
} from "./travel-packages";

// The generated Database type does not know these tables yet, so the client is used untyped for them (still the user's own session).
const db = () => supabase as unknown as SupabaseClient;

export class PackageDbError extends Error {
  constructor(
    message: string,
    readonly problem: "missing" | "duplicate-slug" | "denied" | "other",
  ) {
    super(message);
  }
}

const fail = (e: { code?: string | null; message?: string | null }): never => {
  throw new PackageDbError(e.message ?? "Database error", packageDbProblem(e));
};

/** Every package (drafts and expired ones too: the staff rule), in the order of the public page. */
export async function loadPackagesAsStaff(): Promise<TravelPackage[]> {
  const { data, error } = await db().from("travel_packages").select(PACKAGE_COLUMNS).order("sort_order", { ascending: true }).order("created_at", { ascending: false });
  if (error) fail(error);
  return ((data ?? []) as unknown as TravelPackageDbRow[]).map(fromDbPackage);
}

/** Adds (with the id the pictures were already uploaded under) or edits a package. */
export async function savePackage(id: string, isNew: boolean, values: PackageDbValues): Promise<void> {
  const { error } = isNew ? await db().from("travel_packages").insert({ id, ...values }) : await db().from("travel_packages").update(values).eq("id", id);
  if (error) fail(error);
}

export async function setPackagePublished(id: string, isPublished: boolean): Promise<void> {
  // .select(): a row the database rules did not let us change comes back empty and is reported instead of ignored.
  const { data, error } = await db().from("travel_packages").update({ is_published: isPublished }).eq("id", id).select("id");
  if (error) fail(error);
  if (!data || data.length === 0) throw new PackageDbError("Could not update (not allowed or not found)", "denied");
}

/** Compresses (WebP, 1600 px) and uploads one picture to <package id>/<random>.webp; returns its public address. */
export async function uploadTravelImage(packageId: string, picked: File): Promise<string> {
  const { blob, extension } = await compressTravelImage(picked);
  const key = `${packageId}/${crypto.randomUUID()}.${extension}`;
  const { error } = await db().storage.from(TRAVEL_IMAGES_BUCKET).upload(key, blob, { cacheControl: "31536000", upsert: false, contentType: blob.type });
  if (error) throw new Error(error.message);
  return db().storage.from(TRAVEL_IMAGES_BUCKET).getPublicUrl(key).data.publicUrl;
}

/** Removes pictures (by their public addresses) from the bucket. Best effort: a picture left behind is harmless. */
export async function removeTravelImages(urls: readonly (string | null | undefined)[]): Promise<void> {
  const keys = [...new Set(urls.map(travelImageKey).filter((k): k is string => !!k))];
  if (keys.length === 0) return;
  try {
    await db().storage.from(TRAVEL_IMAGES_BUCKET).remove(keys);
  } catch {
    /* ignore */
  }
}

/** Deletes a package, then every picture in its folder (best effort). Enquiries about it stay (their link becomes empty). */
export async function deletePackage(p: TravelPackage): Promise<void> {
  const { data, error } = await db().from("travel_packages").delete().eq("id", p.id).select("id");
  if (error) fail(error);
  if (!data || data.length === 0) throw new PackageDbError("Could not delete (not allowed or not found)", "denied");
  try {
    const { data: files } = await db().storage.from(TRAVEL_IMAGES_BUCKET).list(p.id);
    const keys = (files ?? []).map((f) => `${p.id}/${f.name}`);
    if (keys.length > 0) await db().storage.from(TRAVEL_IMAGES_BUCKET).remove(keys);
  } catch {
    /* ignore */
  }
}
