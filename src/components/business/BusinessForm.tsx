import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { sectionTogglesKey } from "@/hooks/useSectionToggles";
import { prepareUploadPhoto } from "@/lib/photo-upload";
import { UNREADABLE_PHOTO_MESSAGE, takePickedFiles } from "@/lib/picked-files";
import { Button } from "@/components/ui/button";
import { Loader2, Plus, Upload, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { createBusiness, updateBusiness } from "@/lib/businesses.functions";
import { ADD_CATEGORY_VALUE, AddCategoryDialog } from "@/components/admin/AddCategoryDialog";
import { CityAutocomplete } from "./CityAutocomplete";
import { PhotoUploader } from "./PhotoUploader";
import { PHOTO_SIZE_HINT } from "@/lib/business-photos";
import { CatalogUploader } from "./CatalogUploader";
import { CatalogUpgradeCard } from "./CatalogUpgradeCard";
import { ServicesManager } from "./ServicesManager";
import { ProductsManager } from "./ProductsManager";
import { SectionsUpgradeCard } from "./SectionsUpgradeCard";
import { missingSections } from "@/lib/plan-features";
import type { Tables } from "@/integrations/supabase/types";
import { slugify, slugifyInput, ensureSlug } from "@/lib/slug";
import { sortCategoriesAZ } from "@/lib/category-sort";
import { isValidIndianMobile, PHONE_ERROR } from "@/lib/phone";
import { optionalUrl, requiredUrl, httpsLink, normalizeHttpsLink, isGoogleDriveLink, DRIVE_HINT, WEBSITE_ERROR, SOCIAL_ERROR, MAPS_ERROR } from "@/lib/url";
import { EDIT_LOCKED_MESSAGE, friendlyEditError, isEditLockedError } from "@/lib/edit-lock";
import { toast } from "sonner";

const businessFormSchema = z.object({
  name: z.string().min(2, "Name must be at least 2 characters").max(120),
  slug: z.string().min(2).max(120).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lowercase letters, numbers and hyphens only"),
  category_id: z.string().uuid("Select a category"),
  description: z.string().max(2000).optional(),
  address: z.string().max(500).optional(),
  // The locality inside the city ("Vastral"): shown on the page and in its search-engine title. "" = clear the saved one.
  area: z.string().trim().max(120, "Area is too long").optional(),
  city: z.string().min(1, "City is required").max(120),
  state: z.string().max(120).optional(),
  pincode: z.string().max(20).optional(),
  phone: z.string().max(30).optional(),
  phone_secondary: z
    .string()
    .trim()
    .max(30)
    .refine((v) => v === "" || isValidIndianMobile(v), PHONE_ERROR)
    .optional(),
  email: z.union([z.string().email().max(255), z.literal("")]).optional(),
  website: optionalUrl(WEBSITE_ERROR),
  instagram_url: optionalUrl(SOCIAL_ERROR),
  facebook_url: optionalUrl(SOCIAL_ERROR),
  youtube_url: optionalUrl(SOCIAL_ERROR),
  google_maps_url: requiredUrl(MAPS_ERROR),
  featured_image: z.string().max(1000).optional(),
  hours: z.record(z.string()).optional(),
  app_discount_percent: z
    .union([z.coerce.number().int().min(0).max(100), z.literal("")])
    .optional(),
  app_discount_label: z.string().max(80).optional(),
  app_discount_valid_until: z.string().max(20).optional(),
  catalog_link: httpsLink(),
});

interface BusinessFormProps {
  categories: Tables<"categories">[];
  initial?: Tables<"businesses">;
  photos?: Tables<"business_photos">[];
  /** False only for an owner whose active plan does not include the catalog. Defaults to true (admins, and before the SQL is applied). */
  catalogAllowed?: boolean;
  /** Which sections the business's plan includes. Defaults to both (admins, and when the plan could not be read). Silver: neither. */
  planFeatures?: { services: boolean; products: boolean };
}

const NO_PHOTOS: Tables<"business_photos">[] = [];

export function BusinessForm({ categories, initial, photos = NO_PHOTOS, catalogAllowed = true, planFeatures = { services: true, products: true } }: BusinessFormProps) {
  const navigate = useNavigate();
  const createFn = useServerFn(createBusiness);
  const updateFn = useServerFn(updateBusiness);
  const queryClient = useQueryClient();
  // "Show Services / Products on my profile". A missing value (the section-toggles SQL is not applied yet) counts as ON: that is how profiles behave today.
  const [sections, setSections] = useState({ services: initial?.show_services ?? true, products: initial?.show_products ?? true });
  const [savedSections, setSavedSections] = useState(sections);
  // Catalog link (Google Drive, ...). Sent only when it changed, so a save that does not touch it never needs the new column.
  const [catalogLink, setCatalogLink] = useState(initial?.catalog_link ?? "");
  const [savedCatalogLink, setSavedCatalogLink] = useState(normalizeHttpsLink(initial?.catalog_link ?? ""));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [formMessage, setFormMessage] = useState("");
  const [categoryList, setCategoryList] = useState(categories);
  const [addCategoryOpen, setAddCategoryOpen] = useState(false);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [pendingPreview, setPendingPreview] = useState<string | null>(null);
  const [preparingPhoto, setPreparingPhoto] = useState(false);

  const [form, setForm] = useState({
    name: initial?.name ?? "",
    slug: initial?.slug ?? "",
    category_id: initial?.category_id ?? "",
    description: initial?.description ?? "",
    address: initial?.address ?? "",
    area: initial?.area ?? "",
    city: initial?.city ?? "",
    state: initial?.state ?? "",
    pincode: initial?.pincode ?? "",
    phone: initial?.phone ?? "",
    phone_secondary: initial?.phone_secondary ?? "",
    email: initial?.email ?? "",
    website: initial?.website ?? "",
    instagram_url: (initial as any)?.instagram_url ?? "",
    facebook_url: (initial as any)?.facebook_url ?? "",
    youtube_url: (initial as any)?.youtube_url ?? "",
    google_maps_url: initial?.google_maps_url ?? "",
    featured_image: initial?.featured_image ?? "",
    app_discount_percent:
      initial?.app_discount_percent != null ? String(initial.app_discount_percent) : "",
    app_discount_label: initial?.app_discount_label ?? "",
    app_discount_valid_until: initial?.app_discount_valid_until ?? "",
  });

  const [hours, setHours] = useState<Record<string, string>>(() => {
    const h = initial?.hours;
    if (h && typeof h === "object" && !Array.isArray(h)) {
      return h as Record<string, string>;
    }
    return {};
  });

  const updateName = (value: string) => {
    const name = value;
    const slug = initial ? form.slug : slugify(name);
    setForm((f) => ({ ...f, name, slug }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});
    setFormMessage("");
    setSubmitting(true);

    try {
      const normalized = {
        ...form,
        // Sent only when there is an area to save, or an old one to clear (so a save that never touches it needs no new column).
        area: form.area.trim() || (initial?.area ? "" : undefined),
        app_discount_percent:
          form.app_discount_percent === "" ? undefined : Number(form.app_discount_percent),
        app_discount_label: form.app_discount_label || undefined,
        app_discount_valid_until: form.app_discount_valid_until || undefined,
      };
      const catalogLinkChanged = !!initial && normalizeHttpsLink(catalogLink) !== savedCatalogLink;
      const payload = businessFormSchema.parse({
        ...normalized,
        slug: ensureSlug(form.slug.trim() ? form.slug : form.name),
        hours,
        ...(catalogLinkChanged ? { catalog_link: catalogLink } : {}),
      });
      if (initial) {
        // The two switches are sent only when they changed, so a save that does not touch them never needs the new columns.
        const toggles = {
          ...(sections.services !== savedSections.services ? { show_services: sections.services } : {}),
          ...(sections.products !== savedSections.products ? { show_products: sections.products } : {}),
        };
        const saved = await updateFn({ data: { ...payload, ...toggles, id: initial.id } });
        setSavedSections(sections);
        if (catalogLinkChanged) {
          setSavedCatalogLink(payload.catalog_link ?? "");
          setCatalogLink(payload.catalog_link ?? "");
          void queryClient.invalidateQueries({ queryKey: ["business"] });
        }
        void queryClient.invalidateQueries({ queryKey: sectionTogglesKey(initial.id) });
        if (saved.slug !== payload.slug) {
          // Another business already had that slug: the server saved the next free one. Show it in the form.
          setForm((f) => ({ ...f, slug: saved.slug }));
          setFormMessage(`Business updated successfully. The slug "${payload.slug}" was already taken, so the link is now "${saved.slug}".`);
        } else {
          setFormMessage("Business updated successfully.");
        }
      } else {
        const result = await createFn({ data: { ...payload } });
        // Upload pending image (if any) into the newly created business folder
        if (pendingFile) {
          try {
            const ext = pendingFile.name.split(".").pop() ?? "jpg";
            const key = `${result.id}/${crypto.randomUUID()}.${ext}`;
            const { error: upErr } = await supabase.storage
              .from("business-photos")
              .upload(key, pendingFile, { cacheControl: "3600", upsert: false });
            if (upErr) throw new Error(upErr.message);
            await supabase.from("business_photos").insert({ business_id: result.id, url: key, display_order: 0 });
            await supabase.from("businesses").update({ featured_image: key }).eq("id", result.id);
          } catch (uploadErr) {
            // Don't block navigation on photo upload failure; surface a soft message
            console.error("Photo upload failed after create:", uploadErr);
          }
        }
        void navigate({ to: "/business/$slug", params: { slug: result.slug } });
      }
    } catch (err) {
      if (err instanceof z.ZodError) {
        const map: Record<string, string> = {};
        for (const issue of err.issues) {
          map[issue.path.join(".")] = issue.message;
        }
        setErrors(map);
      } else if (err instanceof Error) {
        // A save the database refuses (published business, no active plan) gets the friendly plan message.
        setFormMessage(friendlyEditError(err));
        if (isEditLockedError(err)) toast.error(EDIT_LOCKED_MESSAGE);
      } else {
        setFormMessage("Something went wrong.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const pickPhoto = async (input: HTMLInputElement) => {
    // First of all the copy into memory: Android lets a picked file be read only for a moment.
    const reading = takePickedFiles(input, 1);
    setPreparingPhoto(true);
    const { files, unreadable } = await reading;
    setPreparingPhoto(false);
    if (unreadable) setFormMessage(UNREADABLE_PHOTO_MESSAGE);
    else if (files[0]) await handlePickFile(files[0]);
  };

  /** A copy already in memory (or null: remove the picked photo). */
  const handlePickFile = async (picked: File | null) => {
    if (!picked) {
      setPendingFile(null);
      setPendingPreview(null);
      return;
    }
    // Checks the picture and converts an iPhone HEIC to JPEG (which every browser can also preview).
    setPreparingPhoto(true);
    try {
      const file = await prepareUploadPhoto(picked);
      setPendingFile(file);
      setPendingPreview(URL.createObjectURL(file));
      setFormMessage("");
    } catch (e) {
      setFormMessage(e instanceof Error ? e.message : "Please select an image file.");
    } finally {
      setPreparingPhoto(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {formMessage && (
        <div className={`rounded-lg px-4 py-3 text-sm ${formMessage.includes("success") ? "bg-success text-success-foreground" : "bg-destructive text-destructive-foreground"}`}>
          {formMessage}
        </div>
      )}
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="name">Business name</Label>
          <Input id="name" value={form.name} onChange={(e) => updateName(e.target.value)} required />
          {errors.name && <p className="text-xs text-destructive">{errors.name}</p>}
        </div>
        <div className="space-y-2">
          <Label htmlFor="slug">Slug</Label>
          <Input
            id="slug"
            value={form.slug}
            onChange={(e) => setForm((f) => ({ ...f, slug: slugifyInput(e.target.value) }))}
            onBlur={() => setForm((f) => ({ ...f, slug: slugify(f.slug) }))}
            placeholder="Auto-generated if left empty"
          />
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="category">Category</Label>
        <Select
          // "" (not undefined) keeps the select controlled, so choosing "+ Add new category" can not leave it showing that text
          value={form.category_id}
          onValueChange={(value) => {
            if (value === ADD_CATEGORY_VALUE) setAddCategoryOpen(true); // the choice stays as it was
            else if (value) setForm((f) => ({ ...f, category_id: value })); // "" is the select's own reset while its list changes: ignored
          }}
        >
          <SelectTrigger id="category">
            <SelectValue placeholder="Select a category" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ADD_CATEGORY_VALUE} className="font-medium text-primary">+ Add new category</SelectItem>
            {sortCategoriesAZ(categoryList).map((cat) => (
              <SelectItem key={cat.id} value={cat.id}>
                {cat.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {/* Owners and admins both: the server checks the name, duplicates and the daily limit. */}
        <AddCategoryDialog
          open={addCategoryOpen}
          onOpenChange={setAddCategoryOpen}
          onDone={(created) => {
            setCategoryList((list) => (list.some((c) => c.id === created.id) ? list : [...list, created]));
            // Selected one tick later, when the new item is in the select's list (the select can not pick what it does not have yet).
            window.setTimeout(() => setForm((f) => ({ ...f, category_id: created.id })), 0);
            setErrors((e) => ({ ...e, category_id: "" }));
            // Marked old, not fetched now (another server instance may still send the old list and drop the new category).
            void queryClient.invalidateQueries({ queryKey: ["categories"], refetchType: "none" });
          }}
        />
        {errors.category_id && <p className="text-xs text-destructive">{errors.category_id}</p>}
      </div>

      <div className="space-y-2">
        <Label htmlFor="description">Description</Label>
        <Textarea id="description" value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} rows={4} />
        <p className="text-xs text-muted-foreground">Tip: start lines with - for bullet points</p>
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="address">Address</Label>
          <Input id="address" value={form.address} onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="city">City *</Label>
          <CityAutocomplete id="city" value={form.city} onChange={(city) => setForm((f) => ({ ...f, city }))} required />
          {errors.city && <p className="text-xs text-destructive">{errors.city}</p>}
        </div>
        <div className="space-y-2">
          <Label htmlFor="area">Area / locality (optional)</Label>
          <Input id="area" placeholder="e.g. Vastral, Naroda, Maninagar" maxLength={120} value={form.area} onChange={(e) => setForm((f) => ({ ...f, area: e.target.value }))} />
          {errors.area && <p className="text-xs text-destructive">{errors.area}</p>}
        </div>
        <div className="space-y-2">
          <Label htmlFor="state">State</Label>
          <Input id="state" value={form.state} onChange={(e) => setForm((f) => ({ ...f, state: e.target.value }))} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="pincode">Pincode</Label>
          <Input id="pincode" value={form.pincode} onChange={(e) => setForm((f) => ({ ...f, pincode: e.target.value }))} />
        </div>
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="phone">Phone</Label>
          <Input id="phone" value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} />
          <div className="space-y-2 pt-3">
            <Label htmlFor="phone_secondary">Second mobile number (optional)</Label>
            <Input
              id="phone_secondary"
              type="tel"
              inputMode="tel"
              placeholder="+91 98xxxxxxxx"
              value={form.phone_secondary}
              onChange={(e) => setForm((f) => ({ ...f, phone_secondary: e.target.value }))}
            />
            {errors.phone_secondary && <p className="text-xs text-destructive">{errors.phone_secondary}</p>}
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="email">Email</Label>
          <Input id="email" type="email" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} />
          {errors.email && <p className="text-xs text-destructive">{errors.email}</p>}
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="website">Website</Label>
        <Input id="website" value={form.website} onChange={(e) => setForm((f) => ({ ...f, website: e.target.value }))} />
        {errors.website && <p className="text-xs text-destructive">{errors.website}</p>}
      </div>

      <div className="rounded-lg border border-border bg-muted/30 p-4">
        <Label className="text-base">Social media links <span className="text-xs font-normal text-muted-foreground">(optional)</span></Label>
        <p className="mb-3 text-xs text-muted-foreground">Add your profile URLs so customers can follow you.</p>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="instagram_url" className="text-xs">Instagram</Label>
            <Input id="instagram_url" placeholder="https://instagram.com/..." value={form.instagram_url} onChange={(e) => setForm((f) => ({ ...f, instagram_url: e.target.value }))} />
            {errors.instagram_url && <p className="text-xs text-destructive">{errors.instagram_url}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="facebook_url" className="text-xs">Facebook</Label>
            <Input id="facebook_url" placeholder="https://facebook.com/..." value={form.facebook_url} onChange={(e) => setForm((f) => ({ ...f, facebook_url: e.target.value }))} />
            {errors.facebook_url && <p className="text-xs text-destructive">{errors.facebook_url}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="youtube_url" className="text-xs">YouTube</Label>
            <Input id="youtube_url" placeholder="https://youtube.com/@..." value={form.youtube_url} onChange={(e) => setForm((f) => ({ ...f, youtube_url: e.target.value }))} />
            {errors.youtube_url && <p className="text-xs text-destructive">{errors.youtube_url}</p>}
          </div>
        </div>
      </div>

      <div className="rounded-lg border border-[#ff6a00]/30 bg-[#ff6a00]/5 p-4">
        <div className="mb-1 flex items-center gap-2">
          <Label className="text-base">App-exclusive discount</Label>
          <span className="rounded-full bg-[#ff6a00] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
            Optional
          </span>
        </div>
        <p className="mb-3 text-xs text-muted-foreground">
          Offer a special % OFF only for customers who show your listing on Kutchi Hub at your shop.
          Leave blank to skip.
        </p>
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="app_discount_percent">Discount %</Label>
            <Input
              id="app_discount_percent"
              type="number"
              min={0}
              max={100}
              placeholder="e.g. 10"
              value={form.app_discount_percent}
              onChange={(e) =>
                setForm((f) => ({ ...f, app_discount_percent: e.target.value }))
              }
            />
            {errors.app_discount_percent && (
              <p className="text-xs text-destructive">{errors.app_discount_percent}</p>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="app_discount_label">Label (optional)</Label>
            <Input
              id="app_discount_label"
              placeholder="e.g. On total bill"
              value={form.app_discount_label}
              onChange={(e) =>
                setForm((f) => ({ ...f, app_discount_label: e.target.value }))
              }
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="app_discount_valid_until">Valid until (optional)</Label>
            <Input
              id="app_discount_valid_until"
              type="date"
              value={form.app_discount_valid_until}
              onChange={(e) =>
                setForm((f) => ({ ...f, app_discount_valid_until: e.target.value }))
              }
            />
          </div>
        </div>
      </div>

      <HoursEditor hours={hours} onChange={setHours} />

      <div className="space-y-2">
        <Label htmlFor="google_maps_url">Google Maps Link</Label>
        <Input
          id="google_maps_url"
          placeholder="https://maps.app.goo.gl/..."
          value={form.google_maps_url}
          onChange={(e) => setForm((f) => ({ ...f, google_maps_url: e.target.value }))}
          required
        />
        {errors.google_maps_url && <p className="text-xs text-destructive">{errors.google_maps_url}</p>}
      </div>

      {!initial && (
        <div className="space-y-2">
          <Label>Featured image</Label>
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-border bg-muted px-4 py-2 text-sm font-medium text-foreground hover:bg-accent">
              <Upload className="h-4 w-4" />
              <span>{pendingFile ? "Change image" : "Upload image"}</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                disabled={preparingPhoto}
                onChange={(e) => void pickPhoto(e.currentTarget)}
              />
            </label>
            {pendingPreview && (
              <div className="relative">
                <img src={pendingPreview} alt="Preview" className="h-20 w-20 rounded-md object-cover" />
                <button
                  type="button"
                  onClick={() => handlePickFile(null)}
                  className="absolute -right-2 -top-2 rounded-full bg-destructive p-1 text-white shadow"
                  aria-label="Remove image"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            )}
            <p className="text-xs text-muted-foreground">
              JPG, PNG or WebP. Up to 10MB.
              <br />
              {PHOTO_SIZE_HINT}
            </p>
          </div>
        </div>
      )}
      {initial && (
        <div className="space-y-2">
          <Label>Photos</Label>
          <p className="text-xs text-muted-foreground">
            Upload photos below. Tap and hold on any photo to set it as the featured image or delete it.
          </p>
          <PhotoUploader
            businessId={initial.id}
            featuredImage={form.featured_image || null}
            initialPhotos={photos}
            onFeaturedChange={(url) => setForm((f) => ({ ...f, featured_image: url }))}
          />
        </div>
      )}

      {initial && (
        <div className="rounded-lg border border-border bg-muted/50 p-4">
          <Label className="mb-2 block">Catalog (PDF or link)</Label>
          {catalogAllowed ? (
            <>
              <p className="mb-3 text-xs text-muted-foreground">
                Upload your product/price catalog as a PDF. Customers can view or download it from your listing.
              </p>
              <CatalogUploader
                businessId={initial.id}
                initialUrl={initial.catalog_url ?? null}
                initialName={initial.catalog_name ?? null}
              />
              <div className="mt-4 space-y-2 border-t border-border pt-4">
                <Label htmlFor="catalog-link">Catalog link (Google Drive, etc.)</Label>
                <Input
                  id="catalog-link"
                  type="text"
                  inputMode="url"
                  autoComplete="off"
                  placeholder="https://drive.google.com/..."
                  value={catalogLink}
                  maxLength={500}
                  onChange={(e) => setCatalogLink(e.target.value)}
                  aria-invalid={!!errors.catalog_link}
                />
                {errors.catalog_link && <p className="text-xs text-destructive">{errors.catalog_link}</p>}
                {isGoogleDriveLink(catalogLink) && (
                  <p data-drive-hint className="text-xs font-medium text-amber-700">{DRIVE_HINT}</p>
                )}
                <p className="text-xs text-muted-foreground">
                  Optional. You can add a PDF, a link, or both. Customers see a "View catalog" button for each. Saved with "Update Business".
                </p>
              </div>
            </>
          ) : (
            // Plan without the catalog (Silver): explain instead of offering the uploader. Admins always get the uploader.
            <CatalogUpgradeCard businessName={initial.name} hasExistingCatalog={!!initial.catalog_url} />
          )}
        </div>
      )}

      {/* A plan without Services / Products (Silver) gets ONE short line + WhatsApp instead of those sections. Admins always get both. */}
      {initial && missingSections(planFeatures).length > 0 && <SectionsUpgradeCard missing={missingSections(planFeatures)} businessName={initial.name} />}

      {initial && planFeatures.services && (
        <div className="rounded-lg border border-border bg-muted/50 p-4">
          <Label className="mb-2 block">Services</Label>
          <div className="mb-3 flex items-start justify-between gap-3 rounded-md border border-border bg-background p-3">
            <div className="min-w-0">
              <Label htmlFor="show-services" className="text-sm font-medium">Show Services on my profile</Label>
              <p className="mt-0.5 text-xs text-muted-foreground">Customers see this section only when it is on and you have added at least one service. Saved with "Update Business".</p>
            </div>
            <Switch id="show-services" checked={sections.services} onCheckedChange={(v) => setSections((s) => ({ ...s, services: v }))} aria-label="Show Services on my profile" />
          </div>
          <p className="mb-3 text-xs text-muted-foreground">
            Add, edit or remove services you offer. Changes save instantly.
          </p>
          <ServicesManager businessId={initial.id} visibleOnProfile={sections.services} />
        </div>
      )}

      {initial && planFeatures.products && (
        <div className="rounded-lg border border-border bg-muted/50 p-4">
          <Label className="mb-2 block">Products</Label>
          <div className="mb-3 flex items-start justify-between gap-3 rounded-md border border-border bg-background p-3">
            <div className="min-w-0">
              <Label htmlFor="show-products" className="text-sm font-medium">Show Products on my profile</Label>
              <p className="mt-0.5 text-xs text-muted-foreground">Customers see this section only when it is on and you have added at least one product. Saved with "Update Business".</p>
            </div>
            <Switch id="show-products" checked={sections.products} onCheckedChange={(v) => setSections((s) => ({ ...s, products: v }))} aria-label="Show Products on my profile" />
          </div>
          <p className="mb-3 text-xs text-muted-foreground">
            Add products with photos, price and stock. Changes save instantly.
          </p>
          <ProductsManager businessId={initial.id} visibleOnProfile={sections.products} />
        </div>
      )}

      <Button type="submit" disabled={submitting || preparingPhoto} className="bg-primary text-primary-foreground">
        {submitting ? (initial ? "Updating..." : "Creating...") : initial ? "Update Business" : "Create Business"}
      </Button>
    </form>
  );
}

const DAYS: { key: string; label: string }[] = [
  { key: "mon", label: "Monday" },
  { key: "tue", label: "Tuesday" },
  { key: "wed", label: "Wednesday" },
  { key: "thu", label: "Thursday" },
  { key: "fri", label: "Friday" },
  { key: "sat", label: "Saturday" },
  { key: "sun", label: "Sunday" },
];

function HoursEditor({
  hours,
  onChange,
}: {
  hours: Record<string, string>;
  onChange: (h: Record<string, string>) => void;
}) {
  const setDay = (key: string, value: string) => {
    const next = { ...hours };
    if (!value) delete next[key];
    else next[key] = value;
    onChange(next);
  };

  const applyToAll = () => {
    const first = hours[DAYS[0].key];
    if (!first) return;
    const next: Record<string, string> = {};
    for (const d of DAYS) next[d.key] = first;
    onChange(next);
  };

  return (
    <div className="rounded-lg border border-border bg-muted/50 p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div>
          <Label>Business hours</Label>
          <p className="mt-0.5 text-xs text-muted-foreground">
            e.g. <span className="font-mono">9:00 AM - 9:00 PM</span> or leave blank / type <span className="font-mono">Closed</span>.
          </p>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={applyToAll}>
          Copy Mon to all
        </Button>
      </div>
      <div className="space-y-2">
        {DAYS.map((d) => {
          const val = hours[d.key] ?? "";
          const closed = val.trim().toLowerCase() === "closed";
          return (
            <div key={d.key} className="grid grid-cols-[90px_1fr_auto] items-center gap-2">
              <span className="text-sm font-medium text-foreground">{d.label}</span>
              <Input
                placeholder="9:00 AM - 9:00 PM"
                value={val}
                disabled={closed}
                onChange={(e) => setDay(d.key, e.target.value)}
                className="h-9"
              />
              <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  checked={closed}
                  onChange={(e) => setDay(d.key, e.target.checked ? "Closed" : "")}
                />
                Closed
              </label>
            </div>
          );
        })}
      </div>
    </div>
  );
}
