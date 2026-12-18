import { useRef, useState, type ReactNode } from "react";
import { ImagePlus, Loader2, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { takePickedFiles, UNREADABLE_PHOTO_MESSAGE } from "@/lib/picked-files";
import { slugify, slugifyInput } from "@/lib/slug";
import { MAX_GALLERY_IMAGES, packageToForm, validatePackageForm, type PackageFormErrors, type PackageFormInput, type TravelPackage } from "@/lib/travel-packages";
import { PackageDbError, deletePackage, removeTravelImages, savePackage, uploadTravelImage } from "@/lib/travel-packages-staff";

function Field({ label, htmlFor, error, hint, children }: { label: string; htmlFor: string; error?: string; hint?: string; children: ReactNode }) {
  return (
    <div className="min-w-0 space-y-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {hint && !error && <p className="text-xs text-muted-foreground">{hint}</p>}
      {error && (
        <p role="alert" className="text-xs font-medium text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

/**
 * Add / edit one package: every field, the cover picture and up to 6 gallery pictures. Pictures are compressed in the browser (WebP,
 * 1600 px) and uploaded at once; the ones taken out, and the ones of a form that is cancelled, are removed from storage at the right
 * moment (on save / on cancel), so nothing the saved package still shows is ever deleted.
 */
export function PackageForm({ initial, onDone }: { initial: TravelPackage | null; onDone: () => void }) {
  const isNew = !initial;
  // New packages get their id here, so the pictures can be uploaded into their own folder before the package is saved.
  const [packageId] = useState(() => initial?.id ?? crypto.randomUUID());
  const [values, setValues] = useState<PackageFormInput>(() => packageToForm(initial));
  const [errors, setErrors] = useState<PackageFormErrors>({});
  const [slugTouched, setSlugTouched] = useState(!isNew); // an existing package keeps its address unless the person edits it
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(0);
  const uploadedNow = useRef<string[]>([]);
  const removed = useRef<string[]>([]);

  const set = <K extends keyof PackageFormInput>(key: K, value: PackageFormInput[K]) => setValues((v) => ({ ...v, [key]: value }));

  const onTitle = (title: string) => setValues((v) => ({ ...v, title, slug: slugTouched ? v.slug : slugify(title, 100) }));

  const uploadFiles = async (files: File[]): Promise<string[]> => {
    const urls: string[] = [];
    setUploading((n) => n + files.length);
    for (const file of files) {
      try {
        const url = await uploadTravelImage(packageId, file);
        uploadedNow.current.push(url);
        urls.push(url);
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Upload nahi hua");
      } finally {
        setUploading((n) => n - 1);
      }
    }
    return urls;
  };

  const onCover = async (input: HTMLInputElement) => {
    const reading = takePickedFiles(input, 1); // first: all reads start before any await
    const { files, unreadable } = await reading;
    if (unreadable > 0) toast.error(UNREADABLE_PHOTO_MESSAGE);
    const [url] = await uploadFiles(files);
    if (!url) return;
    if (values.coverImageUrl) removed.current.push(values.coverImageUrl);
    set("coverImageUrl", url);
  };

  const onGallery = async (input: HTMLInputElement) => {
    const room = Math.max(0, MAX_GALLERY_IMAGES - values.galleryUrls.length);
    const reading = takePickedFiles(input, room);
    const { files, unreadable, picked } = await reading;
    if (unreadable > 0) toast.error(UNREADABLE_PHOTO_MESSAGE);
    if (picked > room) toast.error(`Gallery mein ${MAX_GALLERY_IMAGES} photos tak hi ho sakti hain.`);
    const urls = await uploadFiles(files);
    if (urls.length > 0) setValues((v) => ({ ...v, galleryUrls: [...v.galleryUrls, ...urls].slice(0, MAX_GALLERY_IMAGES) }));
  };

  const dropGallery = (url: string) => {
    removed.current.push(url);
    setValues((v) => ({ ...v, galleryUrls: v.galleryUrls.filter((u) => u !== url) }));
  };

  const dropCover = () => {
    if (values.coverImageUrl) removed.current.push(values.coverImageUrl);
    set("coverImageUrl", null);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || uploading > 0) return;
    const checked = validatePackageForm(values);
    setErrors(checked.errors);
    if (!checked.data) {
      const first = Object.keys(checked.errors)[0];
      if (first) document.getElementById(`pk-${first}`)?.focus();
      return;
    }
    setSaving(true);
    try {
      await savePackage(packageId, isNew, checked.data);
      const keep = new Set([checked.data.cover_image_url, ...checked.data.gallery_urls]);
      await removeTravelImages(removed.current.filter((u) => !keep.has(u)));
      toast.success(isNew ? "Package add ho gaya" : "Package save ho gaya");
      onDone();
    } catch (err) {
      if (err instanceof PackageDbError && err.problem === "duplicate-slug") setErrors({ slug: "Yeh slug pehle se kisi package ka hai. Doosra daalo." });
      else if (err instanceof PackageDbError && err.problem === "denied") toast.error("Is account ko packages save karne ki permission nahi mili.");
      else if (err instanceof PackageDbError && err.problem === "missing") toast.error("Packages ka table abhi set nahi hai (SQL run karni hai).");
      else toast.error(err instanceof Error ? err.message : "Save nahi hua");
    } finally {
      setSaving(false);
    }
  };

  const cancel = async () => {
    // Pictures uploaded in this form that the saved package never had: take them back out.
    const stillSaved = new Set([initial?.coverImageUrl, ...(initial?.galleryUrls ?? [])]);
    await removeTravelImages(uploadedNow.current.filter((u) => !stillSaved.has(u)));
    onDone();
  };

  const remove = async () => {
    if (!initial) return;
    if (!confirm(`"${initial.title}" ko delete karein? Yeh wapas nahi aayega (isse jude enquiries bache rahenge).`)) return;
    setSaving(true);
    try {
      await deletePackage(initial);
      toast.success("Package delete ho gaya");
      onDone();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Delete nahi hua");
      setSaving(false);
    }
  };

  const busy = saving || uploading > 0;

  return (
    <form onSubmit={submit} noValidate className="space-y-5" data-package-form>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-foreground">{isNew ? "New package" : "Edit package"}</h2>
        <Button type="button" size="sm" variant="ghost" onClick={() => void cancel()} disabled={saving}>
          <X className="mr-1 h-4 w-4" /> Cancel
        </Button>
      </div>

      <div className="space-y-4 rounded-2xl border border-border bg-background p-4">
        <Field label="Title" htmlFor="pk-title" error={errors.title}>
          <Input id="pk-title" value={values.title} maxLength={120} onChange={(e) => onTitle(e.target.value)} placeholder="e.g. Dubai Dhamaka" />
        </Field>
        <Field label="Address (slug)" htmlFor="pk-slug" error={errors.slug} hint={`kutchihub.com/travel/package/${values.slug || "..."}`}>
          <Input
            id="pk-slug"
            value={values.slug}
            maxLength={100}
            autoCapitalize="none"
            onChange={(e) => {
              setSlugTouched(true);
              set("slug", slugifyInput(e.target.value));
            }}
            onBlur={() => set("slug", slugify(values.slug, 100))}
          />
        </Field>
        <Field label="Destination" htmlFor="pk-destination" error={errors.destination} hint="Also fills 'To city' in the enquiry form">
          <Input id="pk-destination" value={values.destination} maxLength={80} onChange={(e) => set("destination", e.target.value)} placeholder="e.g. Dubai" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Nights" htmlFor="pk-durationNights" error={errors.durationNights}>
            <Input id="pk-durationNights" inputMode="numeric" value={values.durationNights} onChange={(e) => set("durationNights", e.target.value)} placeholder="5" />
          </Field>
          <Field label="Days" htmlFor="pk-durationDays" error={errors.durationDays}>
            <Input id="pk-durationDays" inputMode="numeric" value={values.durationDays} onChange={(e) => set("durationDays", e.target.value)} placeholder="6" />
          </Field>
        </div>
        <Field label="Price from (₹)" htmlFor="pk-priceFrom" error={errors.priceFrom} hint="Per person. Leave empty to show 'Price on request'">
          <Input id="pk-priceFrom" inputMode="numeric" value={values.priceFrom} onChange={(e) => set("priceFrom", e.target.value)} placeholder="24999" />
        </Field>
        <Field label="Short description" htmlFor="pk-shortDescription" error={errors.shortDescription} hint={`${values.shortDescription.length}/300 · shown on the card and in Google`}>
          <Textarea id="pk-shortDescription" rows={2} maxLength={300} value={values.shortDescription} onChange={(e) => set("shortDescription", e.target.value)} />
        </Field>
        <Field label="Details" htmlFor="pk-details" error={errors.details} hint="Itinerary, inclusions, exclusions. A line starting with '- ' becomes a bullet; a blank line starts a new paragraph.">
          <Textarea id="pk-details" rows={10} value={values.details} onChange={(e) => set("details", e.target.value)} placeholder={"Day 1: Arrival in Dubai...\n\nIncluded:\n- Flights\n- 4-star hotel\n\nNot included:\n- Visa"} />
        </Field>
      </div>

      <div className="space-y-4 rounded-2xl border border-border bg-background p-4">
        <div className="space-y-2">
          <Label>Cover photo</Label>
          {values.coverImageUrl ? (
            <div className="relative w-full max-w-xs">
              <img src={values.coverImageUrl} alt="Cover" className="aspect-[4/3] w-full rounded-xl object-cover" />
              <button type="button" onClick={dropCover} aria-label="Remove cover photo" className="absolute right-2 top-2 grid h-8 w-8 place-items-center rounded-full bg-black/60 text-white">
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No cover photo yet.</p>
          )}
          <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-md border border-input bg-background px-3 text-sm font-medium shadow-sm hover:bg-accent">
            {uploading > 0 ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}
            {values.coverImageUrl ? "Change cover" : "Upload cover"}
            <input id="pk-coverImageUrl" type="file" accept="image/*,.heic,.heif" className="sr-only" disabled={busy} onChange={(e) => void onCover(e.currentTarget)} />
          </label>
          {errors.coverImageUrl && <p role="alert" className="text-xs font-medium text-destructive">{errors.coverImageUrl}</p>}
        </div>

        <div className="space-y-2">
          <Label>
            Gallery <span className="font-normal text-muted-foreground">({values.galleryUrls.length}/{MAX_GALLERY_IMAGES})</span>
          </Label>
          {values.galleryUrls.length > 0 && (
            <ul className="grid grid-cols-3 gap-2">
              {values.galleryUrls.map((url) => (
                <li key={url} className="relative">
                  <img src={url} alt="" className="aspect-[4/3] w-full rounded-lg object-cover" />
                  <button type="button" onClick={() => dropGallery(url)} aria-label="Remove photo" className="absolute right-1 top-1 grid h-7 w-7 place-items-center rounded-full bg-black/60 text-white">
                    <X className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <label
            className={`inline-flex h-10 items-center gap-2 rounded-md border border-input bg-background px-3 text-sm font-medium shadow-sm ${
              values.galleryUrls.length >= MAX_GALLERY_IMAGES || busy ? "cursor-not-allowed opacity-50" : "cursor-pointer hover:bg-accent"
            }`}
          >
            {uploading > 0 ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}
            Add photos
            <input id="pk-galleryUrls" type="file" accept="image/*,.heic,.heif" multiple className="sr-only" disabled={busy || values.galleryUrls.length >= MAX_GALLERY_IMAGES} onChange={(e) => void onGallery(e.currentTarget)} />
          </label>
          <p className="text-xs text-muted-foreground">Photos are compressed to WebP (max 1600 px) before they are uploaded.</p>
          {errors.galleryUrls && <p role="alert" className="text-xs font-medium text-destructive">{errors.galleryUrls}</p>}
        </div>
      </div>

      <div className="space-y-4 rounded-2xl border border-border bg-background p-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Valid until" htmlFor="pk-validUntil" error={errors.validUntil} hint="Optional. Hidden from the site after this date.">
            <Input id="pk-validUntil" type="date" value={values.validUntil} onChange={(e) => set("validUntil", e.target.value)} />
          </Field>
          <Field label="Order" htmlFor="pk-sortOrder" error={errors.sortOrder} hint="Smaller number shows first">
            <Input id="pk-sortOrder" inputMode="numeric" value={values.sortOrder} onChange={(e) => set("sortOrder", e.target.value)} />
          </Field>
        </div>
        <div className="flex items-center justify-between gap-3">
          <div>
            <Label htmlFor="pk-isPublished">Published</Label>
            <p className="text-xs text-muted-foreground">{values.isPublished ? "Visible on kutchihub.com/travel" : "Draft: only the travel team sees it"}</p>
          </div>
          <Switch id="pk-isPublished" checked={values.isPublished} onCheckedChange={(on) => set("isPublished", on)} />
        </div>
        {errors.isPublished && <p role="alert" className="text-xs font-medium text-destructive">{errors.isPublished}</p>}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={busy} className="bg-[#ff6a00] text-white hover:bg-[#e65f00]">
          {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {uploading > 0 ? "Uploading photos…" : "Save package"}
        </Button>
        <Button type="button" variant="outline" onClick={() => void cancel()} disabled={saving}>
          Cancel
        </Button>
        {!isNew && (
          <Button type="button" variant="outline" className="ml-auto border-destructive/40 text-destructive hover:bg-destructive/5" onClick={() => void remove()} disabled={busy}>
            <Trash2 className="mr-1 h-4 w-4" /> Delete
          </Button>
        )}
      </div>
    </form>
  );
}
