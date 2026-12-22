import { Link } from "@tanstack/react-router";
import { ImageOff, MapPin } from "lucide-react";
import { useIsIosApp } from "@/hooks/useIsIosApp";
import { durationText, priceText, type TravelPackage } from "@/lib/travel-packages";

/**
 * A package card: photo, title, destination, "5 Nights / 6 Days" and "From ₹24,999" (or "Price on request").
 * The iOS app shows no price at all (Apple 3.1.1, the same rule as the plans page): the line is left out of the page there
 * (useIsIosApp) and, before the app's code has run, hidden by data-ios-hide (styles in __root.tsx).
 */
export function PackageCard({ p }: { p: TravelPackage }) {
  const ios = useIsIosApp();
  return (
    <Link
      to="/travel/package/$slug"
      params={{ slug: p.slug }}
      data-package-card
      className="group block h-full overflow-hidden rounded-[18px] border border-[#DCE2EC] bg-white shadow-[0_4px_16px_rgba(11,58,110,0.08)] transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ff6a00]/60"
    >
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-muted">
        {p.coverImageUrl ? (
          <img src={p.coverImageUrl} alt={`${p.title} - ${p.destination}`} width={1600} height={1200} loading="lazy" decoding="async" className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105" />
        ) : (
          <div className="grid h-full w-full place-items-center text-muted-foreground">
            <ImageOff className="h-8 w-8" aria-hidden />
          </div>
        )}
      </div>
      <div className="space-y-1 p-3">
        <h3 className="line-clamp-2 text-base font-bold leading-snug text-foreground">{p.title}</h3>
        <p className="flex items-center gap-1 text-sm text-muted-foreground">
          <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden /> {p.destination}
        </p>
        <p className="text-sm font-medium text-foreground">{durationText(p.durationNights, p.durationDays)}</p>
        {!ios && (
          <p data-ios-hide data-package-price className="text-sm font-extrabold text-[#B35207]">
            {priceText(p.priceFrom)}
          </p>
        )}
      </div>
    </Link>
  );
}
