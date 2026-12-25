import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { Link, useRouter } from "@tanstack/react-router";
import { citySlug } from "@/lib/seo-landing";
import { useQuery } from "@tanstack/react-query";
import {
  MapPin,
  Phone,
  Mail,
  Globe,
  Clock,
  BadgeCheck,
  Star,
  ThumbsUp,
  ExternalLink,
  MessageSquare,
  Navigation,
  Heart,
  Camera,
  Tag,
} from "lucide-react";
import { FileText, Link2 } from "lucide-react";
import { RichText } from "@/components/RichText";
import { safeHttpsHref } from "@/lib/url";
import { supabase } from "@/integrations/supabase/client";
import { BUSINESS_PHOTOS_BUCKET, SIGNED_BUSINESS_PHOTO_TTL_SECONDS, getBusinessPhotoStorageKey, publicPhotoPath } from "@/lib/business-photos";
import { Instagram, Facebook, Youtube } from "lucide-react";
import { StarRating } from "./StarRating";
import { BusinessMap } from "./BusinessMap";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useAuth } from "@/lib/auth";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { SectionsUpgradeCard } from "./SectionsUpgradeCard";
import { missingSections } from "@/lib/plan-features";
import { useServerFn } from "@tanstack/react-start";
import { addReview } from "@/lib/businesses.functions";
import { logBusinessEvent } from "@/lib/leads.functions";
import { listBusinessServices } from "@/lib/services.functions";
import { listBusinessProducts } from "@/lib/products.functions";
import { replyToReview, updateReview } from "@/lib/reviews.functions";
import { PhotoUploader } from "./PhotoUploader";
import { BlurFillImage } from "./BlurFillImage";
import type { LightboxPhoto } from "./PhotoLightbox";
// The full-screen photo viewer is loaded the first time a photo is opened (not with the page).
const PhotoLightbox = lazy(() => import("./PhotoLightbox").then((m) => ({ default: m.PhotoLightbox })));
import { FavoriteButton } from "./FavoriteButton";
import { SHOW_SAVED } from "@/lib/features";
import { EnquiryDialog } from "./EnquiryDialog";
import { ServicesManager, ServicesDisplay } from "./ServicesManager";
import { ProductsManager, ProductsDisplay } from "./ProductsManager";
import { ReportButton } from "./ReportButton";
import { ReviewActions } from "./ReviewActions";
import { useReviewBlocks } from "@/hooks/useReviewBlocks";
import { RelatedBusinesses } from "./RelatedBusinesses";
import { ShareMenu } from "./ShareMenu";
import { trackRecentlyViewed } from "@/hooks/useRecentlyViewed";
import type { Tables } from "@/integrations/supabase/types";
import { indiaClock, isOpenNow } from "@/lib/business-hours";
import { isDiscountActive } from "@/lib/india-date";
import { AppDiscountCard } from "./AppDiscountCard";
import { BusinessSeoContent } from "./BusinessSeoContent";
import { whatsappHref } from "@/lib/phone";
import { formatHours, formatPhone, phoneHref } from "@/lib/business-seo";

interface BusinessDetailProps {
  business: Tables<"businesses"> & {
    categories: { id: string; name: string; slug: string; color: string | null; icon: string | null } | null;
    featured_image_url?: string | null;
    /** false = the business's plan does not include the catalog (hide "View catalog"). Missing = show, as before. */
    catalog_allowed?: boolean;
    /** Which sections the business's plan includes (Silver: neither). Missing = both, as before. Admins see both whatever it says. */
    plan_sections?: { services: boolean; products: boolean };
  };
  reviews: (Tables<"business_reviews"> & {
    profiles: { display_name: string | null; avatar_url: string | null } | null;
  })[];
  photos: Tables<"business_photos">[];
  avgRating: number;
  reviewCount: number;
}

export function BusinessDetail({ business, reviews: allReviews, photos, avgRating, reviewCount }: BusinessDetailProps) {
  const { user } = useAuth();
  // "Hide user": reviews written by people this viewer hid are left out (only for this viewer).
  const { blocked: blockedAuthors, block: hideReviewAuthor, unblock: showReviewAuthor } = useReviewBlocks();
  const reviews = blockedAuthors.size > 0 ? allReviews.filter((r) => !blockedAuthors.has(r.user_id)) : allReviews;
  const hiddenByMe = allReviews.filter((r) => blockedAuthors.has(r.user_id));
  const router = useRouter();
  const submitReview = useServerFn(addReview);
  const editReview = useServerFn(updateReview);
  const logEvent = useServerFn(logBusinessEvent);
  const replyFn = useServerFn(replyToReview);
  const [rating, setRating] = useState(0);
  const [reviewText, setReviewText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [editingMyReview, setEditingMyReview] = useState(false);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [replyBusy, setReplyBusy] = useState<string | null>(null);
  const [replySaved, setReplySaved] = useState<Record<string, string>>({});
  const isOwner = !!user && user.id === business.owner_id;
  // Services / Products are shown only when the plan includes them (Silver: no). An admin always sees them. The saved items are
  // never deleted: they come back as soon as the plan includes the section again.
  const isAdmin = useIsAdmin();
  const planSections = isAdmin ? { services: true, products: true } : (business.plan_sections ?? { services: true, products: true });
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const myReview = user ? allReviews.find((r) => r.user_id === user.id) ?? null : null;

  const handleReply = async (reviewId: string) => {
    const text = (replyDrafts[reviewId] ?? "").trim();
    if (!text) return;
    setReplyBusy(reviewId);
    try {
      await replyFn({ data: { reviewId, reply: text } });
      setReplySaved((s) => ({ ...s, [reviewId]: text }));
      setReplyDrafts((d) => ({ ...d, [reviewId]: "" }));
    } catch (err) {
      console.error(err);
    } finally {
      setReplyBusy(null);
    }
  };

  // Track profile view (once per mount)
  useEffect(() => {
    if (isOwner) return;
    logEvent({ data: { businessId: business.id, eventType: "view" } }).catch(() => {});
     
  }, [business.id, isOwner]);

  // Track in "Recently viewed" (localStorage) for all users
  useEffect(() => {
    trackRecentlyViewed({
      id: business.id,
      slug: business.slug,
      name: business.name,
      city: business.city ?? null,
      category: business.categories?.name ?? null,
      featured_image: business.featured_image ?? null,
    });
  }, [business.id, business.slug, business.name, business.city, business.categories?.name, business.featured_image]);

  const { data: services = [] } = useQuery({
    enabled: planSections.services,
    queryKey: ["services", business.id],
    queryFn: () => listBusinessServices({ data: { businessId: business.id } }),
  });

  const { data: products = [] } = useQuery({
    enabled: planSections.products,
    queryKey: ["products", business.id],
    queryFn: () => listBusinessProducts({ data: { businessId: business.id } }),
  });

  // Product names for the intro / FAQ: only when the page shows products at all (same rule as the head, so both say the same).
  const seoProductNames = planSections.products && business.show_products !== false ? products.map((p) => p.name) : [];

  const trackClick = (eventType: "call_click" | "whatsapp_click" | "website_click" | "direction_click" | "share_click") => {
    if (isOwner) return;
    logEvent({ data: { businessId: business.id, eventType } }).catch(() => {});
  };

  const hours = (business.hours as Record<string, string> | null) ?? {};
  // The shop's clock (India), on the server and in the browser alike.
  const today = indiaClock().day;
  const todayHours = hours[today];
  const isOpen = isOpenNow(business.hours) === true;
  const callNumbers = [business.phone, business.phone_secondary].filter((n): n is string => !!n);
  // The area (locality) goes after the street address unless the address already names it.
  const areaPart = business.area && !(business.address ?? "").toLowerCase().includes(business.area.toLowerCase()) ? business.area : null;
  // Each part only once: an address that already ends in the city / state / pincode does not repeat it ("Khopoli, Khopoli").
  const addressLine = [business.address, areaPart, business.city, business.state, business.pincode]
    .map((p) => (p ?? "").trim())
    .reduce<string[]>((acc, part) => {
      if (!part) return acc;
      const sofar = acc.join(", ").toLowerCase();
      const esc = part.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return new RegExp(`(^|[^a-z0-9])${esc}([^a-z0-9]|$)`).test(sofar) ? acc : [...acc, part];
    }, [])
    .join(", ");
  const mapsHref = business.google_maps_url;
  // Cover first (the featured image, else the first photo), then the rest. The cover is added when it is not one of the
  // stored photos; it is never listed twice.
  const galleryPhotos = useMemo<LightboxPhoto[]>(() => {
    const keyOf = (u: string) => getBusinessPhotoStorageKey(u) ?? u;
    const all: LightboxPhoto[] = photos.map((p) => ({ id: p.id, url: p.url, caption: p.caption }));
    const cover = business.featured_image;
    if (!cover) return all;
    const at = all.findIndex((p) => keyOf(p.url) === keyOf(cover));
    if (at === -1) return [{ id: "cover", url: cover, caption: null }, ...all];
    return [all[at], ...all.slice(0, at), ...all.slice(at + 1)];
  }, [photos, business.featured_image]);
  const coverSrc = business.featured_image_url ?? galleryPhotos[0]?.url ?? null;
  // What the photos on this page are called for search engines: "<Business> <City> <category>".
  const photoAlt = [business.name, business.city, business.categories?.name].filter(Boolean).join(" ");
  const discountActive = isDiscountActive(business.app_discount_percent, business.app_discount_valid_until);

  const handleReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSubmitting(true);
    try {
      if (myReview && editingMyReview) {
        await editReview({ data: { reviewId: myReview.id, rating, review: reviewText } });
        setMessage("Review updated!");
        setEditingMyReview(false);
      } else {
        await submitReview({ data: { businessId: business.id, rating, review: reviewText } });
        setMessage("Review submitted!");
      }
      setReviewText("");
      setRating(0);
      await router.invalidate();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Failed to submit review");
    } finally {
      setSubmitting(false);
    }
  };

  const startEditMyReview = () => {
    if (!myReview) return;
    setRating(myReview.rating);
    setReviewText(myReview.review ?? "");
    setEditingMyReview(true);
    setMessage("");
  };

  const cancelEditMyReview = () => {
    setEditingMyReview(false);
    setRating(0);
    setReviewText("");
    setMessage("");
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-6">
      <div className="mb-4 flex items-center gap-2 text-xs text-muted-foreground">
        <Link to="/" className="hover:text-foreground">Home</Link>
        <span>›</span>
        {business.categories?.slug && (
          <>
            <Link to="/category/$slug" params={{ slug: business.categories.slug }} className="hover:text-foreground">
              {business.categories.name}
            </Link>
            <span>›</span>
          </>
        )}
        {business.city && (
          <>
            {/* The page this business is listed on: its category inside its city (without a category: the city). */}
            {business.categories?.slug ? (
              <Link to="/category/$slug/$city" params={{ slug: business.categories.slug, city: citySlug(business.city) }} className="hover:text-foreground">
                {business.city}
              </Link>
            ) : (
              <Link to="/city/$slug" params={{ slug: citySlug(business.city) }} className="hover:text-foreground">
                {business.city}
              </Link>
            )}
            <span>›</span>
          </>
        )}
        <span className="text-foreground">{business.name}</span>
      </div>
      {/* legacy breadcrumb tail replaced above */}
      <div className="hidden">
        <span>›</span>
        <span className="text-foreground">{business.name}</span>
      </div>

      {/* JustDial-style hero card */}
      <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
        <div className="grid gap-0 md:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
          {/* Gallery: the cover picture only; every photo opens in the full-screen viewer. */}
          <div className="relative aspect-[4/3] bg-muted md:aspect-auto md:min-h-[22rem]">
            {discountActive && (
              <div className="pointer-events-none absolute left-3 top-3 z-20 flex items-center gap-1.5 rounded-full bg-[#ff6a00] px-3 py-1.5 text-xs font-extrabold text-white shadow-lg ring-2 ring-white">
                <Tag className="h-3.5 w-3.5" />
                {business.app_discount_percent}% OFF
                <span className="hidden text-[10px] font-semibold opacity-90 sm:inline">
                  · App only
                </span>
              </div>
            )}
            <button
              type="button"
              onClick={() => setLightboxIndex(0)}
              className="absolute inset-0 block overflow-hidden bg-muted disabled:cursor-default"
              aria-label={galleryPhotos.length > 1 ? `Open all ${galleryPhotos.length} photos` : "Open photo"}
              disabled={galleryPhotos.length === 0}
            >
              {/* Whole picture over a blurred copy of itself: nothing cropped, no empty sides. */}
              <BlurFillImage
                src={publicPhotoPath(coverSrc, 1200)}
                originalSrc={coverSrc}
                alt={photoAlt}
                loading="eager"
                priority
                dimensions={{ width: 1200, height: 900 }}
                fallback={
                  <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-orange-100 to-orange-50 text-5xl font-bold text-primary">
                    {business.name.charAt(0)}
                  </div>
                }
              />
            </button>
            {galleryPhotos.length > 1 && (
              <button
                type="button"
                onClick={() => setLightboxIndex(0)}
                className="absolute bottom-3 left-3 z-10 inline-flex items-center gap-1.5 rounded-full bg-black/70 px-3 py-1.5 text-xs font-medium text-white shadow-md backdrop-blur-sm transition-colors hover:bg-black/85"
              >
                <Camera className="h-3.5 w-3.5" /> View all {galleryPhotos.length} photos
              </button>
            )}
          </div>

          {lightboxIndex !== null && galleryPhotos.length > 0 && (
            <Suspense fallback={null}>
              <PhotoLightbox
                photos={galleryPhotos}
                index={lightboxIndex}
                onClose={() => setLightboxIndex(null)}
                onIndexChange={setLightboxIndex}
              />
            </Suspense>
          )}

          {/* Summary panel */}
          <div className="flex min-w-0 flex-col justify-between gap-4 p-4 sm:p-6">
            <div>
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
                <div className="min-w-0">
                  {/* The <h1> holds the business name and nothing else; the Verified badge sits next to it, not inside it. */}
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5 sm:gap-2">
                    {/* Full name, wrapping onto as many lines as it needs (never cut off). */}
                    <h1 className="min-w-0 max-w-full break-words text-xl font-extrabold text-foreground sm:text-2xl">{business.name}</h1>
                    {business.verified && (
                      <span className="inline-flex max-w-full shrink-0 items-center gap-1 rounded-full bg-blue-50 px-1.5 py-0.5 text-[11px] font-semibold text-blue-700 ring-1 ring-blue-200 sm:px-2 sm:text-xs">
                        <BadgeCheck className="h-3.5 w-3.5" /> Verified
                      </span>
                    )}
                  </div>
                  <p className="mt-1 break-words text-xs text-muted-foreground sm:text-sm">
                    {[business.categories?.name, [business.area, business.city].filter(Boolean).join(", ")].filter(Boolean).join(" · ")}
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  {SHOW_SAVED && <FavoriteButton businessId={business.id} />}
                  {reviewCount === 0 ? (
                    // No reviews yet: a "New" pill instead of "★ 0.0 / 0 Ratings".
                    <span className="inline-flex items-center rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary sm:py-1 sm:text-sm">
                      New
                    </span>
                  ) : (
                    <>
                      <span className="inline-flex items-center gap-1 rounded-md bg-green-600 px-1.5 py-0.5 text-xs font-bold text-white sm:px-2 sm:py-1 sm:text-sm">
                        {avgRating.toFixed(1)} <Star className="h-3.5 w-3.5 fill-white" />
                      </span>
                      <span className="whitespace-nowrap text-[11px] text-muted-foreground sm:text-xs">{reviewCount} Ratings</span>
                    </>
                  )}
                </div>
              </div>

              <div className="mt-4 space-y-2 text-xs sm:text-sm">
                <div className="flex items-start gap-2 text-foreground">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#ff6a00]" />
                  <span className="min-w-0 break-words text-muted-foreground">{addressLine || "Address not provided"}</span>
                </div>
                <div className="flex min-w-0 items-center gap-2">
                  <Clock className="h-4 w-4 shrink-0 text-[#ff6a00]" />
                  <span className={`font-semibold ${isOpen ? "text-green-600" : "text-red-600"}`}>
                    {isOpen ? "Open now" : "Closed"}
                  </span>
                  {todayHours && <span className="min-w-0 truncate text-muted-foreground">· {formatHours(todayHours)}</span>}
                </div>
              </div>
            </div>

            {/* Action buttons: a 2x2 grid, switching to one row of 4 only when the panel is wide enough (>= 32rem)
                for every label to fit. Never 3 + 1. */}
            <div className="@container">
            <div className="grid grid-cols-2 gap-2 @[32rem]:grid-cols-4">
              {callNumbers.length === 2 ? (
                <Popover>
                  <PopoverTrigger asChild>
                    <Button className="h-10 min-w-0 bg-[#ff6a00] px-2 text-white hover:bg-[#e65a00] sm:h-11">
                      <Phone className="mr-1 h-4 w-4 shrink-0" />
                      <span className="whitespace-nowrap text-xs sm:text-sm">Call</span>
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent align="start" className="w-56 p-1">
                    {callNumbers.map((n) => (
                      <a
                        key={n}
                        href={phoneHref(n)}
                        onClick={() => trackClick("call_click")}
                        className="flex items-center gap-2 rounded-md px-3 py-2.5 text-sm font-medium text-foreground hover:bg-accent"
                      >
                        <Phone className="h-4 w-4 shrink-0 text-[#ff6a00]" />
                        {formatPhone(n)}
                      </a>
                    ))}
                  </PopoverContent>
                </Popover>
              ) : callNumbers.length === 1 ? (
                <Button asChild className="h-10 min-w-0 bg-[#ff6a00] px-2 text-white hover:bg-[#e65a00] sm:h-11">
                  <a href={phoneHref(callNumbers[0])} onClick={() => trackClick("call_click")} className="flex items-center justify-center">
                    <Phone className="mr-1 h-4 w-4 shrink-0" />
                    <span className="whitespace-nowrap text-xs sm:text-sm">Call</span>
                  </a>
                </Button>
              ) : null}
              {whatsappHref(business.phone) && (
                <Button asChild variant="outline" className="h-10 min-w-0 border-green-600 px-2 text-green-700 hover:bg-green-50 sm:h-11">
                  <a
                    href={whatsappHref(business.phone)!}
                    target="_blank"
                    rel="noreferrer"
                    onClick={() => trackClick("whatsapp_click")}
                    className="flex items-center justify-center"
                  >
                    <MessageSquare className="mr-1 h-4 w-4 shrink-0" />
                    <span className="whitespace-nowrap text-xs sm:text-sm">WhatsApp</span>
                  </a>
                </Button>
              )}
              {mapsHref && (
                <Button asChild variant="outline" className="h-10 min-w-0 px-2 sm:h-11">
                  <a href={mapsHref} target="_blank" rel="noreferrer" onClick={() => trackClick("direction_click")} className="flex items-center justify-center">
                    <Navigation className="mr-1 h-4 w-4 shrink-0" />
                    <span className="whitespace-nowrap text-xs sm:text-sm">Directions</span>
                  </a>
                </Button>
              )}
              {business.website ? (
                <Button asChild variant="outline" className="h-10 min-w-0 px-2 sm:h-11">
                  <a href={business.website} target="_blank" rel="noreferrer" onClick={() => trackClick("website_click")} className="flex items-center justify-center">
                    <Globe className="mr-1 h-4 w-4 shrink-0" />
                    <span className="whitespace-nowrap text-xs sm:text-sm">Website</span>
                  </a>
                </Button>
              ) : business.email ? (
                <Button asChild variant="outline" className="h-10 min-w-0 px-2 sm:h-11">
                  <a href={`mailto:${business.email}`} className="flex items-center justify-center">
                    <Mail className="mr-1 h-4 w-4 shrink-0" />
                    <span className="whitespace-nowrap text-xs sm:text-sm">Email</span>
                  </a>
                </Button>
              ) : null}
            </div>
            </div>

            {!isOwner && (
              <div className="pt-1">
                <AppDiscountCard business={business} />
                <EnquiryDialog
                  businessId={business.id}
                  businessName={business.name}
                  city={business.city}
                  defaultName={user ? undefined : ""}
                />
                <div className="mt-2">
                  <ReportButton entityType="business" entityId={business.id} label="Report listing" />
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3 text-xs text-muted-foreground">
              {business.website && (
                <a href={business.website} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:text-foreground">
                  <Globe className="h-3.5 w-3.5" /> Website <ExternalLink className="h-3 w-3" />
                </a>
              )}
              <div className="ml-auto">
                <ShareMenu
                  business={{ name: business.name, slug: business.slug, category: business.categories?.name, city: business.city }}
                  onShare={() => trackClick("share_click")}
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="mt-6 flex flex-col gap-6 lg:flex-row">
        <div className="min-w-0 flex-1">
          <div className="space-y-6 rounded-2xl border border-border bg-card p-5">
            {/* Empty sections are left out of the public page: no "No description / services / products / photos" placeholders. */}
            {business.description && (
              <section>
                <h2 className="mb-2 text-lg font-semibold text-foreground">About</h2>
                <RichText text={business.description} className="text-sm leading-relaxed text-muted-foreground" />
              </section>
            )}

            {/* Intro paragraph + FAQ, written from the listing's data (the FAQ structured data in the page head says the same). */}
            <BusinessSeoContent business={business} facts={{ avgRating, reviewCount, productNames: seoProductNames }} />

            {/* Catalog: the PDF and / or the link, each only when it exists and the plan includes the catalog. Both -> both buttons. */}
            {(() => {
              const catalogOn = business.catalog_allowed !== false;
              const linkHref = catalogOn ? safeHttpsHref(business.catalog_link) : null;
              const hasPdf = !!business.catalog_url && catalogOn;
              if (!hasPdf && !linkHref) return null;
              return (
              <section>
                <h2 className="mb-2 text-lg font-semibold text-foreground">Catalog</h2>
                <div className="space-y-2">
                {hasPdf && (
                <div className="flex items-center gap-3 rounded-lg border border-border p-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-orange-50 text-[#ff6a00]">
                    <FileText className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-sm font-medium text-foreground">{business.catalog_name || "Product catalog"}</p>
                    <p className="text-xs text-muted-foreground">PDF</p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    className="shrink-0 bg-[#ff6a00] text-white hover:bg-[#e65a00]"
                    onClick={async () => {
                      const key = getBusinessPhotoStorageKey(business.catalog_url);
                      if (!key) return;
                      const { data } = await supabase.storage
                        .from(BUSINESS_PHOTOS_BUCKET)
                        .createSignedUrl(key, SIGNED_BUSINESS_PHOTO_TTL_SECONDS);
                      if (data?.signedUrl) window.open(data.signedUrl, "_blank", "noopener");
                    }}
                  >
                    View catalog
                  </Button>
                </div>
                )}
                {linkHref && (
                  <div className="flex items-center gap-3 rounded-lg border border-border p-3" data-catalog-link-row>
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-orange-50 text-[#ff6a00]">
                      <Link2 className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-foreground">Catalog link</p>
                      <p className="truncate text-xs text-muted-foreground">{new URL(linkHref).hostname}</p>
                    </div>
                    {/* New tab; inside the Android / iOS app an address outside kutchihub.com opens in the phone's browser or the Drive app. */}
                    <Button asChild size="sm" className="shrink-0 bg-[#ff6a00] text-white hover:bg-[#e65a00]">
                      <a href={linkHref} target="_blank" rel="noopener noreferrer">View catalog</a>
                    </Button>
                  </div>
                )}
                </div>
              </section>
              );
            })()}

            {/* Services / Products: the public sees a section only when the owner switched it on AND it has at least one item.
                A missing switch (the section-toggles SQL is not applied yet) counts as on, as before. The owner always gets the manager. */}
            {/* The owner of a plan without these sections gets the same short upgrade line as in the edit form (not in the iOS app);
                the public sees nothing. */}
            {isOwner && missingSections(planSections).length > 0 && (
              <SectionsUpgradeCard missing={missingSections(planSections)} businessName={business.name} />
            )}
            {planSections.services && (isOwner || (business.show_services !== false && services.length > 0)) && (
              <section>
                <h2 className="mb-2 text-lg font-semibold text-foreground">Services</h2>
                {isOwner ? (
                  <ServicesManager businessId={business.id} visibleOnProfile={business.show_services !== false} />
                ) : (
                  <ServicesDisplay services={services} />
                )}
              </section>
            )}

            {planSections.products && (isOwner || (business.show_products !== false && products.length > 0)) && (
              <section>
                <h2 className="mb-2 text-lg font-semibold text-foreground">Products</h2>
                {isOwner ? (
                  <ProductsManager businessId={business.id} visibleOnProfile={business.show_products !== false} />
                ) : (
                  <ProductsDisplay products={products} />
                )}
              </section>
            )}

            <section>
              <h2 className="mb-2 text-lg font-semibold text-foreground">Location & Hours</h2>
              <div className="mb-4">
                <BusinessMap googleMapsUrl={business.google_maps_url} />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2 text-sm">
                  <div className="flex items-start gap-2 text-muted-foreground">
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{addressLine}</span>
                  </div>
                  {business.phone && (
                    <div className="flex items-center gap-2 text-muted-foreground">
                      <Phone className="h-4 w-4 shrink-0" />
                      <a href={phoneHref(business.phone)} className="hover:text-foreground hover:underline">{formatPhone(business.phone)}</a>
                    </div>
                  )}
                  {business.phone_secondary && (
                    <div className="flex items-center gap-2 text-muted-foreground">
                      <Phone className="h-4 w-4 shrink-0" />
                      <a href={phoneHref(business.phone_secondary)} className="hover:text-foreground hover:underline">{formatPhone(business.phone_secondary)}</a>
                    </div>
                  )}
                </div>
                <div className="space-y-1 text-sm">
                  {["mon", "tue", "wed", "thu", "fri", "sat", "sun"].map((day) => (
                    <div key={day} className={`flex justify-between ${day === today ? "font-medium text-foreground" : "text-muted-foreground"}`}>
                      <span className="capitalize">{day}</span>
                      <span>{hours[day] ? formatHours(hours[day]) : "Closed"}</span>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          </div>

          {/* Photo gallery + upload (owner only) */}
          {(isOwner || photos.length > 0) && (
          <div className="mt-6 rounded-2xl border border-border bg-card p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-semibold text-foreground">Photos</h2>
              <span className="text-xs text-muted-foreground">{photos.length} photo{photos.length === 1 ? "" : "s"}</span>
            </div>
            {isOwner ? (
              <PhotoUploader
                businessId={business.id}
                featuredImage={business.featured_image}
                initialPhotos={photos}
              />
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                {photos.map((photo) => (
                  // Tap a photo: the full-screen viewer opens on that photo (the viewer lists the cover first, so look its place up).
                  <button
                    key={photo.id}
                    type="button"
                    onClick={() => setLightboxIndex(Math.max(0, galleryPhotos.findIndex((g) => g.id === photo.id)))}
                    aria-label="Open photo"
                    className="block overflow-hidden rounded-lg border border-border text-left"
                  >
                    <div className="aspect-square w-full">
                      <BlurFillImage
                        src={publicPhotoPath(photo.url, 480)}
                        originalSrc={photo.url}
                        alt={photoAlt}
                        loading="lazy"
                        dimensions={{ width: 480, height: 480 }}
                        imgClassName="transition-transform hover:scale-105"
                      />
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
          )}

          <div className="mt-6 rounded-2xl border border-border bg-card p-5">
            {/* No reviews yet: no "Reviews" heading and no "No reviews yet" text, just the write-a-review action. */}
            <h2 className="mb-4 text-lg font-semibold text-foreground">{reviews.length > 0 ? "Reviews" : "Write a review"}</h2>
            {user && (!myReview || editingMyReview) ? (
              <form onSubmit={handleReview} className="mb-6 space-y-3">
                <div className="flex items-center gap-2">
                  <span className="text-sm text-muted-foreground">{editingMyReview ? "Edit your rating:" : "Your rating:"}</span>
                  <div className="flex">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        onClick={() => setRating(star)}
                        className={`h-6 w-6 ${star <= rating ? "fill-rating text-rating" : "text-muted-foreground"}`}
                      >
                        <Star className="h-5 w-5" />
                      </button>
                    ))}
                  </div>
                </div>
                <Textarea
                  placeholder="Write your review..."
                  value={reviewText}
                  onChange={(e) => setReviewText(e.target.value)}
                  className="min-h-[80px]"
                />
                {message && <p className="text-sm text-muted-foreground">{message}</p>}
                <div className="flex items-center gap-2">
                  <Button type="submit" disabled={rating === 0 || submitting} className="bg-primary text-primary-foreground">
                    {submitting ? "Saving..." : editingMyReview ? "Update Review" : "Submit Review"}
                  </Button>
                  {editingMyReview && (
                    <Button type="button" variant="ghost" onClick={cancelEditMyReview}>
                      Cancel
                    </Button>
                  )}
                </div>
              </form>
            ) : !user ? (
              <div className="mb-6 rounded-lg bg-muted p-4 text-sm text-muted-foreground">
                <Link to="/auth" className="font-medium text-primary hover:underline">Sign in</Link> to write a review.
              </div>
            ) : (
              <div className="mb-6 flex items-center justify-between gap-2 rounded-lg bg-muted p-4 text-sm text-muted-foreground">
                <span>You've already reviewed this business.</span>
                <Button size="sm" variant="outline" onClick={startEditMyReview}>Edit your review</Button>
              </div>
            )}

            {hiddenByMe.length > 0 && (
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted p-3 text-xs text-muted-foreground">
                <span>
                  {hiddenByMe.length === 1 ? "1 review is" : `${hiddenByMe.length} reviews are`} hidden because you hid {new Set(hiddenByMe.map((r) => r.user_id)).size === 1 ? "this user" : "these users"}.
                </span>
                <button
                  type="button"
                  className="font-medium text-primary hover:underline"
                  onClick={() => { for (const id of new Set(hiddenByMe.map((r) => r.user_id))) void showReviewAuthor(id); }}
                >
                  Show again
                </button>
              </div>
            )}

            <div className="space-y-4">
              {reviews.map((review) => (
                <div key={review.id} className="border-b border-border pb-4 last:border-0 last:pb-0">
                  <div className="mb-1 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-xs font-medium text-primary-foreground">
                        {(review.profiles?.display_name ?? "U").charAt(0).toUpperCase()}
                      </div>
                      <span className="text-sm font-medium text-foreground">{review.profiles?.display_name ?? "User"}</span>
                    </div>
                    <StarRating rating={review.rating} showValue={false} />
                  </div>
                  {review.review && <p className="mt-1 text-sm text-muted-foreground">{review.review}</p>}
                  <div className="mt-2 flex items-center gap-1 text-xs text-muted-foreground">
                    <ThumbsUp className="h-3 w-3" />
                    <span>{review.helpful_count} found helpful</span>
                    {user && user.id !== review.user_id && (
                      <ReviewActions reviewId={review.id} authorId={review.user_id} onHideUser={hideReviewAuthor} />
                    )}
                  </div>
                  {(replySaved[review.id] ?? review.owner_reply) && (
                    <div className="mt-3 rounded-lg border-l-2 border-primary bg-muted/40 p-3">
                      <div className="text-xs font-semibold text-primary">Owner reply</div>
                      <p className="mt-1 text-sm text-foreground">
                        {replySaved[review.id] ?? review.owner_reply}
                      </p>
                    </div>
                  )}
                  {isOwner && !(replySaved[review.id] ?? review.owner_reply) && (
                    <div className="mt-3 space-y-2">
                      <Textarea
                        placeholder="Reply as owner..."
                        value={replyDrafts[review.id] ?? ""}
                        onChange={(e) =>
                          setReplyDrafts((d) => ({ ...d, [review.id]: e.target.value }))
                        }
                        className="min-h-[60px]"
                      />
                      <Button
                        size="sm"
                        onClick={() => handleReply(review.id)}
                        disabled={replyBusy === review.id || !(replyDrafts[review.id] ?? "").trim()}
                      >
                        {replyBusy === review.id ? "Posting..." : "Post reply"}
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>

        <aside className="w-full shrink-0 lg:w-80">
          <div className="sticky top-20 rounded-2xl border border-border bg-card p-4 shadow-sm">
            <h3 className="mb-3 font-semibold text-foreground">Quick Info</h3>
            <div className="space-y-3 text-sm">
              {business.phone && (
                <div className="flex items-center gap-2 text-muted-foreground">
                  <Phone className="h-4 w-4 shrink-0" />
                  <a href={phoneHref(business.phone)} className="text-foreground hover:underline">{formatPhone(business.phone)}</a>
                </div>
              )}
              {business.phone_secondary && (
                <div className="flex items-center gap-2 text-muted-foreground">
                  <Phone className="h-4 w-4 shrink-0" />
                  <a href={phoneHref(business.phone_secondary)} className="text-foreground hover:underline">{formatPhone(business.phone_secondary)}</a>
                </div>
              )}
              {business.email && (
                <div className="flex items-center gap-2 text-muted-foreground">
                  <Mail className="h-4 w-4 shrink-0" />
                  <a href={`mailto:${business.email}`} className="text-foreground hover:underline">{business.email}</a>
                </div>
              )}
              {business.website && (
                <div className="flex items-center gap-2 text-muted-foreground">
                  <Globe className="h-4 w-4 shrink-0" />
                  <a href={business.website} target="_blank" rel="noreferrer" className="text-foreground hover:underline">{business.website}</a>
                </div>
              )}
              {(business.instagram_url || business.facebook_url || business.youtube_url) && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {business.instagram_url && (
                    <a
                      href={business.instagram_url}
                      target="_blank"
                      rel="noreferrer noopener"
                      aria-label="Instagram"
                      className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-pink-500 via-red-500 to-yellow-500 text-white transition-transform hover:scale-110"
                    >
                      <Instagram className="h-4 w-4" />
                    </a>
                  )}
                  {business.facebook_url && (
                    <a
                      href={business.facebook_url}
                      target="_blank"
                      rel="noreferrer noopener"
                      aria-label="Facebook"
                      className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[#1877F2] text-white transition-transform hover:scale-110"
                    >
                      <Facebook className="h-4 w-4" />
                    </a>
                  )}
                  {business.youtube_url && (
                    <a
                      href={business.youtube_url}
                      target="_blank"
                      rel="noreferrer noopener"
                      aria-label="YouTube"
                      className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[#FF0000] text-white transition-transform hover:scale-110"
                    >
                      <Youtube className="h-4 w-4" />
                    </a>
                  )}
                </div>
              )}
              <div className="flex items-start gap-2 text-muted-foreground">
                <Clock className="mt-0.5 h-4 w-4 shrink-0" />
                <span className="text-foreground">{hours[today] ? formatHours(hours[today]) : "Closed today"}</span>
              </div>
            </div>
            <div className="mt-4">
              <BusinessMap googleMapsUrl={business.google_maps_url} />
            </div>
          </div>
        </aside>
      </div>
      {business.categories?.slug && business.city && (
        <p data-back-to-listing className="mt-8 text-sm">
          <Link
            to="/category/$slug/$city"
            params={{ slug: business.categories.slug, city: citySlug(business.city) }}
            className="font-medium text-primary underline-offset-2 hover:underline"
          >
            See all {business.categories.name} in {business.city}
          </Link>
        </p>
      )}
      <RelatedBusinesses
        businessId={business.id}
        categoryId={business.categories?.id ?? null}
        city={business.city ?? null}
      />
    </div>
  );
}
