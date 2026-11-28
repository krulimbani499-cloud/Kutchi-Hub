import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { getBannerAdsForCity } from "@/lib/businesses.functions";
import { useCity } from "@/hooks/useCity";
import { BannerImage, bannerCarouselHasMobileImage } from "@/components/BannerImage";
import { useShuffledBanners } from "@/hooks/useShuffledBanners";
import type { BannerPlacement } from "@/lib/banner-rules";

interface Props {
  intervalMs?: number;
  /** Which homepage slot: under the search box (default) or between Popular Categories and Nearby. Hidden when it has no banners. */
  placement?: BannerPlacement;
}

export function MarketingBanner({ intervalMs = 4500, placement = "home_top" }: Props) {
  const { city, allLocations } = useCity();
  const { data: fetched = [] } = useQuery({
    // "All locations" is its own key: every active banner. No choice at all (null) still shows nothing, as before.
    queryKey: ["banner-ads", placement, city ?? (allLocations ? "__all__" : "none")],
    queryFn: () => getBannerAdsForCity({ data: { city: city ?? undefined, all: allLocations || undefined, placement } }),
    staleTime: 5 * 60_000,
  });
  // Fair rotation: higher priority first, the same priority in random order, decided once per page view (never by date).
  const banners = useShuffledBanners(fetched);
  const [index, setIndex] = useState(0);
  // Which banners the slider holds, in order. A different list (another city, new data) starts again at its first banner,
  // already while this render runs: an effect would be too late, the old slide number may not exist in the new list.
  const listKey = banners.map((b) => b.id).join("|");
  const [shownList, setShownList] = useState(listKey);
  if (shownList !== listKey) {
    setShownList(listKey);
    setIndex(0);
  }

  // The slides only turn while the banner is on screen and the app / tab is in front: no timer, no re-render, no picture download
  // for a banner nobody can see (scrolled away, another tab, the app in the background).
  const boxRef = useRef<HTMLElement>(null);
  const [onScreen, setOnScreen] = useState(true);
  const [tabVisible, setTabVisible] = useState(true);
  useEffect(() => {
    const el = boxRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setOnScreen(!!e?.isIntersecting), { threshold: 0.2 });
    io.observe(el);
    return () => io.disconnect();
  }, [banners.length]);
  useEffect(() => {
    const onVis = () => setTabVisible(!document.hidden);
    onVis();
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  const rotating = banners.length > 1 && onScreen && tabVisible;
  // The timer starts afresh for each new list.
  useEffect(() => {
    if (!rotating) return;
    const t = setInterval(() => setIndex((i) => (i + 1) % banners.length), intervalMs);
    return () => clearInterval(t);
  }, [rotating, listKey, banners.length, intervalMs]);

  if (banners.length === 0) return null;
  // Never point past the end of the list.
  const shown = index < banners.length ? index : 0;
  const current = banners[shown]!;
  const carouselHasMobile = bannerCarouselHasMobileImage(banners);

  return (
    // Phones: 8px side margins (wider, so taller at the same 3:1 ratio the banner images already have); md+ keeps 16px.
    <section ref={boxRef} data-banner-slot={placement} className="mx-auto w-full max-w-7xl px-2 pt-4 md:px-4">
      <div className="relative overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
        {current.cta_url ? (
          // An address typed on the banner wins ...
          <a href={current.cta_url} target="_blank" rel="noreferrer" className="block">
            <BannerImage banner={current} carouselHasMobile={carouselHasMobile} priority={placement === "home_top" && shown === 0} />
          </a>
        ) : current.business_slug ? (
          // ... otherwise a banner made for a business opens that business's page.
          <Link to="/business/$slug" params={{ slug: current.business_slug }} className="block">
            <BannerImage banner={current} carouselHasMobile={carouselHasMobile} priority={placement === "home_top" && shown === 0} />
          </Link>
        ) : (
          <div className="block">
            <BannerImage banner={current} carouselHasMobile={carouselHasMobile} priority={placement === "home_top" && shown === 0} />
          </div>
        )}

        {banners.length > 1 && (
          <>
            <button
              type="button"
              aria-label="Previous banner"
              onClick={() => setIndex((i) => (i - 1 + banners.length) % banners.length)}
              className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-white/90 p-1.5 text-foreground shadow hover:bg-white"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              aria-label="Next banner"
              onClick={() => setIndex((i) => (i + 1) % banners.length)}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-white/90 p-1.5 text-foreground shadow hover:bg-white"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
            <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 gap-1.5">
              {banners.map((_, i) => (
                <button
                  key={i}
                  type="button"
                  aria-label={`Show banner ${i + 1}`}
                  onClick={() => setIndex(i)}
                  className={`h-1.5 rounded-full transition-all ${
                    i === shown ? "w-6 bg-white" : "w-1.5 bg-white/60"
                  }`}
                />
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
}