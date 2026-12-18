import { useState } from "react";
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { ArrowLeft, CalendarDays, ImageOff, MapPin, Send } from "lucide-react";
import { RichText } from "@/components/RichText";
import { Button } from "@/components/ui/button";
import { useIsIosApp } from "@/hooks/useIsIosApp";
import { BASE_URL, breadcrumbLd, canonical, ldScript } from "@/lib/seo";
import { getLivePackage } from "@/lib/travel-packages.functions";
import { durationText, packagePath, packageSeo, priceText, type TravelPackage } from "@/lib/travel-packages";

// One holiday package: gallery, details, price (not in the iOS app) and "Enquire now" (opens the /travel form for this package).
// Only a published package that has not passed its end date exists here; anything else is a 404.
export const Route = createFileRoute("/travel/package/$slug")({
  loader: async ({ params }) => {
    const found = await getLivePackage({ data: { slug: params.slug } });
    if (!found) throw notFound();
    return found;
  },
  head: ({ loaderData: p }) => {
    if (!p) return {};
    const seo = packageSeo(p);
    const url = canonical(packagePath(p.slug));
    const image = p.coverImageUrl ?? undefined;
    return {
      meta: [
        { title: seo.title },
        { name: "description", content: seo.description },
        { property: "og:title", content: seo.title },
        { property: "og:description", content: seo.description },
        { property: "og:type", content: "website" },
        { property: "og:url", content: url },
        ...(image ? [{ property: "og:image", content: image }] : []),
        { name: "twitter:card", content: image ? "summary_large_image" : "summary" },
        { name: "twitter:title", content: seo.title },
        { name: "twitter:description", content: seo.description },
        ...(image ? [{ name: "twitter:image", content: image }] : []),
      ],
      links: [{ rel: "canonical", href: url }],
      scripts: [
        ldScript(
          breadcrumbLd([
            { name: "Home", url: `${BASE_URL}/` },
            { name: "Travel Booking", url: canonical("/travel") },
            { name: p.title, url },
          ]),
        ),
        ldScript({
          "@context": "https://schema.org",
          "@type": "TouristTrip",
          name: p.title,
          description: seo.description,
          url,
          ...(image ? { image: [p.coverImageUrl, ...p.galleryUrls].filter(Boolean) } : {}),
          touristType: "Holiday package",
          itinerary: { "@type": "Place", name: p.destination },
          provider: { "@type": "Organization", name: "Kutchi Hub", url: BASE_URL },
          ...(p.priceFrom != null ? { offers: { "@type": "Offer", priceCurrency: "INR", price: p.priceFrom, url, availability: "https://schema.org/InStock" } } : {}),
        }),
      ],
    };
  },
  component: PackagePage,
  notFoundComponent: () => (
    <div className="mx-auto max-w-xl px-4 py-16 text-center">
      <h1 className="text-xl font-bold text-foreground">Package not found</h1>
      <p className="mt-2 text-sm text-muted-foreground">This holiday package is no longer available.</p>
      <Button asChild className="mt-5">
        <Link to="/travel">See all travel options</Link>
      </Button>
    </div>
  ),
});

function Gallery({ p }: { p: TravelPackage }) {
  const pictures = [p.coverImageUrl, ...p.galleryUrls].filter((u): u is string => !!u);
  const [index, setIndex] = useState(0);
  if (pictures.length === 0) {
    return (
      <div className="grid aspect-[4/3] w-full place-items-center rounded-2xl bg-muted text-muted-foreground">
        <ImageOff className="h-10 w-10" aria-hidden />
      </div>
    );
  }
  return (
    <div data-package-gallery>
      <img src={pictures[index] ?? pictures[0]} alt={`${p.title} - photo ${index + 1}`} width={1600} height={1200} className="aspect-[4/3] w-full rounded-2xl object-cover" fetchPriority="high" />
      {pictures.length > 1 && (
        <ul className="mt-2 grid grid-cols-4 gap-2 sm:grid-cols-6">
          {pictures.map((u, i) => (
            <li key={u}>
              <button type="button" onClick={() => setIndex(i)} aria-label={`Show photo ${i + 1}`} aria-current={i === index} className={`block w-full overflow-hidden rounded-lg border-2 ${i === index ? "border-[#ff6a00]" : "border-transparent"}`}>
                <img src={u} alt="" loading="lazy" className="aspect-[4/3] w-full object-cover" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function PackagePage() {
  const p = Route.useLoaderData();
  const ios = useIsIosApp();
  return (
    <div className="bg-muted/30 pb-20 sm:pb-10">
      <div className="mx-auto max-w-3xl px-3 py-4 sm:px-4 sm:py-6">
        <Link to="/travel" className="inline-flex items-center gap-1 text-sm font-semibold text-muted-foreground hover:text-[#ff6a00]">
          <ArrowLeft className="h-4 w-4" aria-hidden /> Travel booking
        </Link>

        <article className="mt-3 space-y-5">
          <Gallery p={p} />

          <header className="space-y-2">
            <h1 className="text-2xl font-extrabold leading-tight text-foreground sm:text-3xl">{p.title}</h1>
            <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
              <span className="inline-flex items-center gap-1"><MapPin className="h-4 w-4" aria-hidden /> {p.destination}</span>
              <span className="inline-flex items-center gap-1"><CalendarDays className="h-4 w-4" aria-hidden /> {durationText(p.durationNights, p.durationDays)}</span>
            </p>
            {!ios && (
              <p data-ios-hide data-package-price className="text-xl font-extrabold text-[#c24e00]">
                {priceText(p.priceFrom)}
                {p.priceFrom != null && <span className="ml-1 text-sm font-medium text-muted-foreground">per person</span>}
              </p>
            )}
            {p.validUntil && <p className="text-xs text-muted-foreground">Offer valid until {p.validUntil.split("-").reverse().join("/")}</p>}
          </header>

          {p.shortDescription && <p className="text-base leading-relaxed text-foreground">{p.shortDescription}</p>}

          {p.details && (
            <section aria-labelledby="pkg-details" className="rounded-2xl border border-border bg-background p-4 sm:p-5">
              <h2 id="pkg-details" className="mb-2 text-base font-extrabold text-foreground">Details</h2>
              <RichText text={p.details} className="text-sm leading-relaxed text-foreground" />
            </section>
          )}

          <p className="text-xs text-muted-foreground">No payment on this website. Send an enquiry: our team calls you back with the best price and books it for you.</p>
        </article>
      </div>

      {/* The main action stays in reach on a phone: just above the bottom menu. */}
      <div className="fixed inset-x-0 z-30 border-t border-border bg-background/95 p-3 backdrop-blur max-sm:bottom-[calc(4rem+env(safe-area-inset-bottom))] sm:static sm:z-auto sm:border-0 sm:bg-transparent sm:p-0">
        <div className="mx-auto max-w-3xl sm:px-4">
          <Button asChild size="lg" className="h-12 w-full rounded-full bg-[#ff6a00] text-base font-bold text-white hover:bg-[#e65a00]">
            <Link to="/travel" search={{ service: "holiday", package: p.slug }} data-enquire-now>
              <Send className="mr-2 h-5 w-5" aria-hidden /> Enquire now
            </Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
