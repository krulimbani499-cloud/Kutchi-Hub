import { createFileRoute, isNotFound, Link, redirect, useRouter } from "@tanstack/react-router";
import { useSuspenseQuery, useQuery } from "@tanstack/react-query";
import { queryOptions } from "@tanstack/react-query";
import { getBusinessBySlug } from "@/lib/businesses.functions";
import { BusinessDetail } from "@/components/business/BusinessDetail";
import { plainPreview } from "@/lib/rich-text";
import { BASE_URL, NOINDEX_META, SITE_NAME, absoluteUrl, breadcrumbLd, ldScript } from "@/lib/seo";
import { businessTitle, citySlug, comboPath, openingHoursSpecs } from "@/lib/seo-landing";
import { publicPhotoPath } from "@/lib/business-photos";
import { renamedSlug } from "@/lib/renamed-slugs";
import ogImage from "@/assets/kutchi-hub-og.jpg";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { useT } from "@/lib/i18n";

const businessQueryOptions = (slug: string) =>
  queryOptions({
    queryKey: ["business", slug],
    queryFn: () => getBusinessBySlug({ data: { slug } }),
  });

export const Route = createFileRoute("/business/$slug")({
  head: ({ params, loaderData }) => {
    const ld = loaderData as
      | {
          business?: {
            slug?: string;
            name?: string;
            city?: string;
            state?: string;
            pincode?: string;
            address?: string;
            phone?: string;
            phone_secondary?: string | null;
            description?: string;
            featured_image?: string;
            featured_image_url?: string;
            latitude?: number | null;
            longitude?: number | null;
            hours?: Record<string, string> | null;
            website?: string | null;
            instagram_url?: string | null;
            facebook_url?: string | null;
            youtube_url?: string | null;
            price_range?: string | null;
            categories?: { name?: string; slug?: string } | null;
          };
          photos?: Array<{ url: string }>;
          avgRating?: number;
          reviewCount?: number;
          reviews?: Array<{ rating: number; review: string | null; created_at: string; profiles?: { display_name: string | null } | null }>;
        }
      | undefined;
    const b = ld?.business;
    // Not found, awaiting review or failed to load: no canonical, no structured data, and not for search results.
    if (!b) return { meta: [{ title: `Business not found | ${SITE_NAME}` }, NOINDEX_META] };
    const name = b?.name ?? params.slug.replace(/-/g, " ");
    const city = b?.city ?? "";
    const cat = b?.categories?.name ?? "";
    const rating = ld?.avgRating ?? 0;
    const reviewCount = ld?.reviewCount ?? 0;
    const title = businessTitle(name, cat || "Business", city);
    const desc = b?.description
      ? plainPreview(String(b.description)).slice(0, 155) || `${name} on Kutchi Hub`
      : `${name}${cat ? ` · ${cat}` : ""}${city ? ` in ${city}` : ""}. View reviews, hours, phone and directions on Kutchi Hub.`;
    // The first photo (the cover, else the first of the gallery) as a full address that does not expire.
    const photoPath = publicPhotoPath(b.featured_image_url || b.featured_image || ld?.photos?.[0]?.url, 1200);
    // Only something that is an address (a stored value that is not a picture is left as it is, and would not load).
    const photo = photoPath && /^(\/|https?:\/\/)/.test(photoPath) ? absoluteUrl(photoPath) : undefined;
    // A link preview without a photo shows the Kutchi Hub picture.
    const shareImage = photo ?? `${BASE_URL}${ogImage}`;
    const path = `/business/${b.slug ?? params.slug}`;
    const url = `${BASE_URL}${path}`;
    const meta: Array<Record<string, string>> = [
      { title },
      { name: "description", content: desc },
      { property: "og:title", content: title },
      { property: "og:description", content: desc },
      { property: "og:type", content: "article" },
      { property: "og:url", content: url },
      { property: "og:site_name", content: SITE_NAME },
      { property: "og:locale", content: "en_IN" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: title },
      { name: "twitter:description", content: desc },
      { property: "og:image", content: shareImage },
      { property: "og:image:alt", content: name },
      { name: "twitter:image", content: shareImage },
      { name: "twitter:image:alt", content: name },
    ];
    const jsonLd: Record<string, unknown> = {
      "@context": "https://schema.org",
      "@type": "LocalBusiness",
      name,
      description: desc,
      url,
      address: b.address || city ? {
        "@type": "PostalAddress",
        streetAddress: b.address || undefined,
        addressLocality: city || undefined,
        addressRegion: b.state || undefined,
        postalCode: b.pincode || undefined,
        addressCountry: "IN",
      } : undefined,
      telephone: (() => {
        const t = [b?.phone, b?.phone_secondary].filter((n): n is string => !!n);
        return t.length === 0 ? undefined : t.length === 1 ? t[0] : t;
      })(),
      // Only a real photo of the business (never the site's own picture).
      image: photo,
    };
    if (typeof b?.latitude === "number" && typeof b?.longitude === "number") {
      jsonLd.geo = { "@type": "GeoCoordinates", latitude: b.latitude, longitude: b.longitude };
    }
    if (b?.price_range) {
      jsonLd.priceRange = b.price_range;
    }
    const sameAs = [b?.website, b?.instagram_url, b?.facebook_url, b?.youtube_url].filter(
      (u): u is string => typeof u === "string" && u.length > 0,
    );
    if (sameAs.length > 0) jsonLd.sameAs = sameAs;
    // "9:00 AM - 1:00 PM, 3:00 PM - 8:00 PM" -> two 24-hour entries; "Closed" -> none (see openingHoursSpecs).
    const specs = openingHoursSpecs(b?.hours);
    if (specs.length > 0) jsonLd.openingHoursSpecification = specs;
    if (reviewCount > 0 && rating > 0) {
      jsonLd.aggregateRating = {
        "@type": "AggregateRating",
        ratingValue: rating,
        bestRating: 5,
        worstRating: 1,
        reviewCount,
      };
    }
    // The text of a review is in the `review` column; reviews with only stars are left out.
    const topReviews = (ld?.reviews ?? []).filter((r) => r.review?.trim()).slice(0, 5);
    if (topReviews.length > 0) {
      jsonLd.review = topReviews.map((r) => ({
        "@type": "Review",
        reviewRating: { "@type": "Rating", ratingValue: r.rating, bestRating: 5 },
        author: { "@type": "Person", name: r.profiles?.display_name ?? "Customer" },
        reviewBody: r.review,
        datePublished: r.created_at,
      }));
    }
    return {
      meta,
      links: [{ rel: "canonical", href: url }],
      scripts: [
        ldScript(jsonLd),
        ldScript(
          breadcrumbLd([
            { name: "Home", url: "/" },
            // Home > Category > City, as on the page; the city step is the category inside that city.
            ...(cat && b?.categories?.slug ? [{ name: cat, url: `/category/${b.categories.slug}` }] : []),
            ...(city ? [{ name: city, url: b?.categories?.slug ? comboPath(city, b.categories.slug) : `/city/${citySlug(city)}` }] : []),
            { name, url: path },
          ]),
        ),
      ],
    };
  },
  loader: async ({ context, params, location }) => {
    try {
      return await context.queryClient.ensureQueryData(businessQueryOptions(params.slug));
    } catch (error) {
      // A listing whose address was renamed: links that were already shared keep working (301, with the query string).
      const moved = isNotFound(error) ? renamedSlug(params.slug) : null;
      if (moved) throw redirect({ href: `/business/${moved}${location.searchStr}`, statusCode: 301 });
      throw error;
    }
  },
  component: BusinessPage,
  errorComponent: BusinessError,
  notFoundComponent: BusinessNotFound,
});

function BusinessNotFound({ data }: { data?: unknown }) {
  const { slug } = Route.useParams();
  if ((data as { inReview?: boolean } | undefined)?.inReview) {
    return <BusinessInReview slug={slug} />;
  }
  return (
    <div className="mx-auto max-w-xl px-4 py-20 text-center">
      <h1 className="mb-2 text-2xl font-bold text-foreground">Business not found</h1>
      <p className="mb-6 text-muted-foreground">
        The listing “{slug.replace(/-/g, " ")}” is no longer available.
      </p>
      <Link to="/" className="text-primary underline">
        Back to home
      </Link>
    </div>
  );
}

function BusinessInReview({ slug }: { slug: string }) {
  const t = useT();
  const { user } = useAuth();
  const { data: isOwner } = useQuery({
    queryKey: ["business-in-review-owner", slug, user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data } = await supabase
        .from("businesses")
        .select("id")
        .eq("slug", slug)
        .eq("status", "pending")
        .eq("owner_id", user!.id)
        .limit(1);
      return (data ?? []).length > 0;
    },
  });
  return (
    <div className="mx-auto max-w-xl px-4 py-20 text-center">
      <h1 className="mb-2 text-2xl font-bold text-foreground">{t("business.inReview.title")}</h1>
      <p className="mb-6 text-muted-foreground">
        {isOwner ? t("business.inReview.ownerText") : t("business.inReview.text")}
      </p>
      <Link to="/" className="text-primary underline">
        {t("business.backHome")}
      </Link>
    </div>
  );
}

function BusinessError({ reset }: { error: unknown; reset: () => void }) {
  const router = useRouter();
  return (
    <div className="mx-auto max-w-xl px-4 py-20 text-center">
      <h1 className="mb-2 text-2xl font-bold text-foreground">Something went wrong</h1>
      <p className="mb-6 text-muted-foreground">We couldn’t load this business right now.</p>
      <button
        className="rounded-md bg-primary px-4 py-2 text-primary-foreground"
        onClick={() => {
          router.invalidate();
          reset();
        }}
      >
        Retry
      </button>
    </div>
  );
}

function BusinessPage() {
  const { slug } = Route.useParams();
  const { data } = useSuspenseQuery(businessQueryOptions(slug));

  return (
    <BusinessDetail
      business={data.business}
      reviews={data.reviews}
      photos={data.photos}
      avgRating={data.avgRating}
      reviewCount={data.reviewCount}
    />
  );
}
