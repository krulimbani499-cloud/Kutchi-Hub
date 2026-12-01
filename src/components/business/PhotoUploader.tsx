import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Loader2, Trash2, Star, Upload } from "lucide-react";
import { BUSINESS_PHOTOS_BUCKET, PHOTO_SIZE_HINT, getBusinessPhotoStorageKey } from "@/lib/business-photos";
import { BusinessPhotoImage } from "./BusinessPhotoImage";
import type { Tables } from "@/integrations/supabase/types";
import { toast } from "sonner";
import { EDIT_LOCKED_MESSAGE, friendlyEditError, isEditLockedError } from "@/lib/edit-lock";
import { usePlanLimits } from "@/hooks/usePlanLimits";
import { prepareUploadPhoto } from "@/lib/photo-upload";
import { UNREADABLE_PHOTO_MESSAGE, takePickedFiles, type PickedFiles } from "@/lib/picked-files";

interface PhotoUploaderProps {
  businessId: string;
  featuredImage: string | null;
  initialPhotos: Tables<"business_photos">[];
  onFeaturedChange?: (url: string) => void;
}

type PhotoRow = Tables<"business_photos">;

export function PhotoUploader({ businessId, featuredImage, initialPhotos, onFeaturedChange }: PhotoUploaderProps) {
  const [photos, setPhotos] = useState<PhotoRow[]>(initialPhotos);
  const [featured, setFeatured] = useState<string | null>(featuredImage);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string>("");
  const [activeMenuId, setActiveMenuId] = useState<string | null>(null);
  const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const startPress = (photoId: string) => {
    if (pressTimer.current) clearTimeout(pressTimer.current);
    pressTimer.current = setTimeout(() => {
      setActiveMenuId(photoId);
      if (typeof navigator !== "undefined" && "vibrate" in navigator) {
        try { navigator.vibrate?.(30); } catch { /* noop */ }
      }
    }, 450);
  };
  const cancelPress = () => {
    if (pressTimer.current) {
      clearTimeout(pressTimer.current);
      pressTimer.current = null;
    }
  };
  useEffect(() => () => cancelPress(), []);

  // Two separate effects: choosing a featured photo must not put back the list the page was opened with (that hid new uploads).
  useEffect(() => {
    setPhotos(initialPhotos);
  }, [initialPhotos]);
  useEffect(() => {
    setFeatured(featuredImage);
  }, [featuredImage]);

  // The plan's photo limit (-1 = unlimited). While it is unknown, or if it could not be read, the old cap of 10 applies.
  const planLimits = usePlanLimits(businessId);
  const MAX_PHOTOS = planLimits.photos == null ? 10 : planLimits.photos < 0 ? Infinity : planLimits.photos;
  const maxLabel = MAX_PHOTOS === Infinity ? "unlimited" : String(MAX_PHOTOS);

  const pickPhotos = async (input: HTMLInputElement) => {
    // First of all the copy into memory: Android lets a picked file be read only for a moment.
    const reading = takePickedFiles(input, Math.max(0, MAX_PHOTOS - photos.length));
    setUploading(true);
    try {
      await uploadPhotos(await reading);
    } finally {
      setUploading(false);
    }
  };

  const uploadPhotos = async ({ files, unreadable, picked: pickedCount }: PickedFiles) => {
    if (pickedCount === 0) return;
    setError(unreadable ? UNREADABLE_PHOTO_MESSAGE : "");
    if (photos.length >= MAX_PHOTOS) {
      setError(`Photo limit reached (max ${maxLabel}). Delete some photos first.`);
      return;
    }
    const remaining = MAX_PHOTOS - photos.length;
    if (pickedCount > remaining) {
      setError(`Only ${remaining} more photo${remaining === 1 ? "" : "s"} allowed. Uploading first ${remaining}.`);
    }
    try {
      let displayOrder = photos.length;
      for (const picked of files) {
        // Checks the picture and converts an iPhone HEIC to JPEG; a file that cannot be used is skipped with the reason.
        let file: File;
        try {
          file = await prepareUploadPhoto(picked);
        } catch (e) {
          setError(e instanceof Error ? e.message : "Upload failed");
          continue;
        }
        const ext = file.name.split(".").pop() ?? "jpg";
        const key = `${businessId}/${crypto.randomUUID()}.${ext}`;
        const { error: upErr } = await supabase.storage
          .from(BUSINESS_PHOTOS_BUCKET)
          .upload(key, file, { cacheControl: "3600", upsert: false });
        if (upErr) throw new Error(upErr.message);

        const { data: row, error: rowErr } = await supabase
          .from("business_photos")
          .insert({ business_id: businessId, url: key, display_order: displayOrder++ })
          .select()
          .single();
        if (rowErr) throw new Error(rowErr.message);
        setPhotos((p) => [...p, row]);
      }
    } catch (e) {
      setError(friendlyEditError(e, e instanceof Error ? e.message : "Upload failed"));
      if (isEditLockedError(e)) toast.error(EDIT_LOCKED_MESSAGE);
    }
  };

  const deletePhoto = async (photo: PhotoRow) => {
    setError("");
    try {
      // Row first: if the database refuses (no active plan) it deletes nothing and we stop before touching the file.
      const { data: deleted, error: delErr } = await supabase
        .from("business_photos")
        .delete()
        .eq("id", photo.id)
        .select("id");
      if (delErr) throw new Error(delErr.message);
      if (!deleted || deleted.length === 0) throw new Error(EDIT_LOCKED_MESSAGE);
      const key = getBusinessPhotoStorageKey(photo.url);
      if (key) {
        await supabase.storage.from(BUSINESS_PHOTOS_BUCKET).remove([key]);
      }
      setPhotos((p) => p.filter((x) => x.id !== photo.id));
      if (featured === photo.url) {
        setFeatured(null);
        onFeaturedChange?.("");
      }
    } catch (e) {
      setError(friendlyEditError(e, e instanceof Error ? e.message : "Delete failed"));
      if (isEditLockedError(e)) toast.error(EDIT_LOCKED_MESSAGE);
    }
  };

  // Setting / clearing the featured image updates the business row; if the database refuses, undo and say why.
  const saveFeatured = async (value: string | null, previous: string | null) => {
    setFeatured(value);
    onFeaturedChange?.(value ?? "");
    const { data: rows, error: updErr } = await supabase
      .from("businesses")
      .update({ featured_image: value })
      .eq("id", businessId)
      .select("id");
    if (updErr || !rows || rows.length === 0) {
      setFeatured(previous);
      onFeaturedChange?.(previous ?? "");
      setError(friendlyEditError(updErr ?? new Error(EDIT_LOCKED_MESSAGE)));
      toast.error(EDIT_LOCKED_MESSAGE);
    }
  };

  const setAsFeatured = async (photo: PhotoRow) => saveFeatured(photo.url, featured);

  const clearFeatured = async () => saveFeatured(null, featured);

  return (
    <div className="space-y-4">
      {activeMenuId && (
        <div
          className="fixed inset-0 z-40"
          onClick={() => setActiveMenuId(null)}
          onContextMenu={(e) => { e.preventDefault(); setActiveMenuId(null); }}
        />
      )}
      <div className="flex flex-wrap items-center gap-3">
        <label
          className={`inline-flex items-center gap-2 rounded-lg border border-dashed border-border bg-muted px-4 py-2 text-sm font-medium text-foreground ${
            photos.length >= MAX_PHOTOS ? "cursor-not-allowed opacity-50" : "cursor-pointer hover:bg-accent"
          }`}
        >
          {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
          <span>{uploading ? "Uploading..." : "Upload photos"}</span>
          <input
            type="file"
            multiple
            accept="image/*"
            className="hidden"
            onChange={(e) => void pickPhotos(e.currentTarget)}
            disabled={uploading || photos.length >= MAX_PHOTOS}
          />
        </label>
        <p className="text-xs text-muted-foreground">
          JPG, PNG, WebP up to 10MB each · {photos.length}/{maxLabel} photos
          <br />
          {PHOTO_SIZE_HINT}
        </p>
      </div>
      {error && <p className="text-xs text-destructive">{error}</p>}
      {featured ? (
        <p className="text-xs text-muted-foreground">
          <Star className="mr-1 inline h-3 w-3 fill-rating text-rating" />
          Featured image is set. Tap and hold on a photo to change or remove it.
        </p>
      ) : photos.length > 0 ? (
        <p className="text-xs text-muted-foreground">Tap and hold on a photo to set it as the featured image.</p>
      ) : null}
      {photos.length > 0 && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
          {photos.map((photo) => (
            <div
              key={photo.id}
              className="relative select-none overflow-hidden rounded-lg border border-border"
              onPointerDown={() => startPress(photo.id)}
              onPointerUp={cancelPress}
              onPointerLeave={cancelPress}
              onPointerCancel={cancelPress}
              onContextMenu={(e) => { e.preventDefault(); setActiveMenuId(photo.id); }}
            >
              <BusinessPhotoImage
                src={photo.url}
                alt={photo.caption ?? "Business photo"}
                className="pointer-events-none aspect-square w-full object-cover"
                width={400}
              />
              {featured === photo.url && (
                <div className="pointer-events-none absolute left-1 top-1 flex items-center gap-1 rounded bg-rating px-1.5 py-0.5 text-[10px] font-bold text-white">
                  <Star className="h-3 w-3 fill-white" />
                  Featured
                </div>
              )}
              {activeMenuId === photo.id && (
                <div className="absolute inset-0 z-50 flex flex-col items-stretch justify-center gap-2 bg-black/70 p-3">
                  {featured === photo.url ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={(e) => { e.stopPropagation(); clearFeatured(); setActiveMenuId(null); }}
                      className="h-8 gap-1 text-xs"
                    >
                      <Star className="h-3.5 w-3.5" /> Remove featured
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      onClick={(e) => { e.stopPropagation(); setAsFeatured(photo); setActiveMenuId(null); }}
                      className="h-8 gap-1 text-xs"
                    >
                      <Star className="h-3.5 w-3.5 fill-rating text-rating" /> Set as featured
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    onClick={(e) => { e.stopPropagation(); deletePhoto(photo); setActiveMenuId(null); }}
                    className="h-8 gap-1 text-xs"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Delete photo
                  </Button>
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); setActiveMenuId(null); }}
                    className="text-[11px] text-white/80 underline underline-offset-2"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}