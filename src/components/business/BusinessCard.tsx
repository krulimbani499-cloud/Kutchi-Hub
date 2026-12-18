import { plainPreview } from "@/lib/rich-text";
import { Link } from "@tanstack/react-router";
import { MapPin, Phone, Star, BadgeCheck, MessageCircle, Clock, Tag, Crown, Gem } from "lucide-react";
import { StarRating } from "./StarRating";
import { Button } from "@/components/ui/button";
import { BlurFillImage } from "./BlurFillImage";
import { FavoriteButton } from "./FavoriteButton";
import { ShareMenu } from "./ShareMenu";
import { SHOW_SAVED } from "@/lib/features";
import { isOpenNow, hasAnyHours } from "@/lib/business-hours";
import { isDiscountActive } from "@/lib/india-date";
import { useEffect, useState, type CSSProperties } from "react";
import { useScrollAnimation } from "@/hooks/useScrollAnimation";
import { telHref, whatsappHref } from "@/lib/phone";
import { useDiwali } from "@/hooks/useDiwali";
import { useT } from "@/lib/i18n";
import { mentionsArea } from "@/lib/area";

interface BusinessCardProps {
  business: {
    id: string;
    name: string;
    slug: string;
    description: string | null;
    address: string | null;
    city: string | null;
    phone: string | null;
    verified: boolean;
    featured_image: string | null;
    featured_image_url?: string | null;
    plan_tier_order?: number | null;
    hours?: unknown;
    avgRating?: number;
    reviewCount?: number;
    app_discount_percent?: number | null;
    app_discount_valid_until?: string | null;
    categories: { id: string; name: string; slug: string; color: string | null } | null;
  };
  delayMs?: number;
  /** One of the first cards on the page: its photo is loaded at once and first (it is what the page is judged on). */
  priority?: boolean;
  /** The locality picked inside the city ("Naroda"): a business whose address mentions it gets an "In Naroda" tag. */
  areaName?: string | null;
}

export function BusinessCard({ business, delayMs, priority = false, areaName = null }: BusinessCardProps) {
  const animateOnScroll = delayMs !== undefined;
  const diwali = useDiwali().active;
  const t = useT();
  const cardRef = useScrollAnimation<HTMLDivElement>({ enabled: animateOnScroll });
  const imageSrc = business.featured_image_url ?? business.featured_image;
  const hasHours = hasAnyHours(business.hours);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const openState = mounted ? isOpenNow(business.hours) : null;
  const isOpen = openState === true;
  const discountActive = isDiscountActive(business.app_discount_percent, business.app_discount_valid_until);
  // wa.me/919825020630 whatever way the number was typed (spaces, dashes, a leading 0 or +, no country code).
  const waHref = whatsappHref(business.phone, `Hi, I found ${business.name} on Kutchi Hub. `) ?? "";

  return (
    <div
      ref={cardRef}
      className={`group relative flex flex-col overflow-hidden rounded-xl border border-border bg-card shadow-sm transition-shadow hover:shadow-md${animateOnScroll ? " animate-on-scroll" : ""}`}
      style={animateOnScroll ? ({ "--delay": `${delayMs}ms` } as CSSProperties) : undefined}
    >
      <Link to="/business/$slug" params={{ slug: business.slug }} className="absolute inset-0 z-10" />
      {/* Same box on every card. The photo is shown whole over a blurred copy of itself (no cropping, no empty sides). */}
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-muted">
        <BlurFillImage
          src={imageSrc}
          alt={business.name}
          loading="lazy"
          priority={priority}
          // ~2x the width a card is shown at in a swipe row; Supabase serves WebP to browsers that accept it.
          width={480}
          imgClassName="transition-transform group-hover:scale-105"
          fallback={
            <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-muted to-muted/50 text-muted-foreground">
              {business.categories?.name ?? "Business"}
            </div>
          }
        />
        {business.verified && (
          <div className="absolute right-2 top-2 flex items-center gap-1 rounded-full bg-success px-2 py-0.5 text-xs font-medium text-success-foreground">
            <BadgeCheck className="h-3 w-3" />
            Verified
          </div>
        )}
        {(business.plan_tier_order ?? 0) >= 6 ? (
          // Diamond (All India): a gold gem badge.
          <div className="absolute left-1/2 top-2 z-20 flex -translate-x-1/2 items-center gap-1 rounded-full bg-gradient-to-r from-[#f5d77a] via-[#c9a227] to-[#8a6a10] px-2 py-0.5 text-[11px] font-bold text-[#1f1714] shadow-md">
            <Gem className="h-3 w-3" />
            Diamond
          </div>
        ) : (
          (business.plan_tier_order ?? 0) >= 3 && (
            <div className="absolute left-1/2 top-2 z-20 flex -translate-x-1/2 items-center gap-1 rounded-full bg-gradient-to-r from-amber-500 to-orange-500 px-2 py-0.5 text-[11px] font-bold text-white shadow-md">
              <Crown className="h-3 w-3" />
              {(business.plan_tier_order ?? 0) === 5 ? "Enterprise" : (business.plan_tier_order ?? 0) === 4 ? "Platinum" : "Gold"}
            </div>
          )
        )}
        {discountActive && (
          <div className="absolute right-2 bottom-2 z-10 flex flex-col items-end gap-1">
            {/* Diwali days only, and only on cards that really have an active app discount. */}
            {diwali && (
              <div data-diwali-offer className="flex items-center rounded-full bg-gradient-to-r from-amber-300 to-orange-400 px-2 py-0.5 text-[11px] font-bold text-[#5b2100] shadow-sm">
                {t("diwali.offerTag")}
              </div>
            )}
            <div className="flex items-center gap-1 rounded-full bg-[#ff6a00] px-2 py-0.5 text-[11px] font-bold text-white shadow-sm">
              <Tag className="h-3 w-3" />
              {business.app_discount_percent}% App Discount
            </div>
          </div>
        )}
        {SHOW_SAVED && (
          <div className="absolute left-2 top-2 z-20">
            <FavoriteButton businessId={business.id} size="sm" />
          </div>
        )}
        {hasHours && mounted && openState !== null && (
          <div
            className={`absolute bottom-2 left-2 flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold shadow-sm ${
              isOpen
                ? "bg-emerald-500/95 text-white"
                : "bg-red-500/95 text-white"
            }`}
          >
            <Clock className="h-3 w-3" />
            {isOpen ? "Open now" : "Closed"}
          </div>
        )}
      </div>
      <div className="flex flex-1 flex-col p-3 sm:p-4">
        <div className="mb-1 flex items-start justify-between gap-2">
          {/* Up to 2 lines (never a 1-line "…"); the full name is in the tooltip / long-press title. */}
          <h3 title={business.name} className="min-w-0 line-clamp-2 break-words text-sm font-semibold text-foreground sm:text-base">{business.name}</h3>
          {/* No reviews yet: a "New" pill instead of "★ 0.0". Lists that don't load ratings (reviewCount missing) show nothing. */}
          {business.reviewCount === 0 ? (
            <div className="flex shrink-0 items-center rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">
              New
            </div>
          ) : business.reviewCount === undefined && business.avgRating === undefined ? null : (
            <div className="flex shrink-0 items-center gap-1 rounded bg-rating/10 px-1.5 py-0.5 text-xs font-medium text-rating">
              <Star className="h-3 w-3 fill-rating text-rating" />
              {(business.avgRating ?? 0).toFixed(1)}
            </div>
          )}
        </div>
        <p className="mb-2 line-clamp-1 text-xs text-muted-foreground">
          {business.categories?.name ?? "Business"}
          {business.reviewCount ? ` · ${business.reviewCount} reviews` : null}
        </p>
        {mentionsArea(business.address, areaName) && (
          <p data-in-area className="-mt-1 mb-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">
              <MapPin className="h-3 w-3" /> In {areaName}
            </span>
          </p>
        )}
        <p className="mb-3 line-clamp-2 text-xs text-muted-foreground sm:text-sm">{plainPreview(business.description)}</p>
        <div className="mt-auto space-y-1.5 text-xs sm:text-sm">
          <div className="flex items-center gap-1.5 text-muted-foreground">
            <MapPin className="h-3.5 w-3.5 shrink-0" />
            <span className="line-clamp-1">{business.address ?? business.city}</span>
          </div>
          {business.phone && (
            <div className="flex items-center gap-1.5 text-muted-foreground">
              <Phone className="h-3.5 w-3.5 shrink-0" />
              <span>{business.phone}</span>
            </div>
          )}
        </div>
        <div className="relative z-20 mt-4 flex gap-1.5 sm:gap-2">
          <Button
            size="sm"
            variant="outline"
            className="flex-1 px-2 text-xs sm:text-sm"
            onClick={(e) => {
              e.preventDefault();
              window.location.href = telHref(business.phone ?? "");
            }}
            disabled={!business.phone}
          >
            <Phone className="h-3.5 w-3.5 sm:mr-1" />
            <span className="hidden sm:inline">Call</span>
          </Button>
          {business.phone && (
            <Button
              size="sm"
              variant="outline"
              className="flex-1 border-emerald-500/30 bg-emerald-50 px-2 text-xs text-emerald-700 hover:bg-emerald-100 sm:text-sm"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                window.open(waHref, "_blank", "noopener,noreferrer");
              }}
              aria-label="Chat on WhatsApp"
            >
              <MessageCircle className="h-3.5 w-3.5 sm:mr-1" />
              <span className="hidden sm:inline">WhatsApp</span>
            </Button>
          )}
          <Button size="sm" className="flex-1 bg-primary px-2 text-xs text-primary-foreground sm:text-sm" asChild>
            <Link to="/business/$slug" params={{ slug: business.slug }}>
              Details
            </Link>
          </Button>
          <ShareMenu
            variant="icon"
            className="!h-8 !w-8"
            business={{ name: business.name, slug: business.slug, category: business.categories?.name, city: business.city }}
          />
        </div>
      </div>
    </div>
  );
}
