import { createFileRoute, isNotFound, Link, redirect, useRouter } from "@tanstack/react-router";
import { useSuspenseQuery, useQuery } from "@tanstack/react-query";
import { queryOptions } from "@tanstack/react-query";
import { getBusinessBySlug } from "@/lib/businesses.functions";
import { BusinessDetail } from "@/components/business/BusinessDetail";
import { BASE_URL, NOINDEX_META, SITE_NAME, absoluteUrl, ldScript } from "@/lib/seo";
import {
  businessBreadcrumbLd,
  businessFaqLd,
  businessFaqs,
  businessLd,
  businessMetaDescription,
  businessPageTitle,
  type SeoBusiness,
} from "@/lib/business-seo";
import { listBusinessProducts } from "@/lib/products.functions";
import { publicPhotoPath } from "@/lib/business-photos";
import { renamedSlug } from "@/lib/renamed-slugs";
import { distinctPhotoCount, isThinBusiness } from "@/lib/seo-thresholds";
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
          business?: SeoBusiness & { featured_image?: string; featured_image_url?: string };
          photos?: Array<{ url: string }>;
          avgRating?: number;
          reviewCount?: number;
          reviews?: Array<{ rating: number; review: string | null; created_at: string; profiles?: { display_name: string | null } | null }>;
          /** Names of the business's products (when its plan and settings show them), for the description and the FAQ. */
          productNames?: string[];
        }
      | undefined;
    const b = ld?.business;
    // Not found, awaiting review or failed to load: no canonical, no structured data, and not for search results.
    if (!b) return { meta: [{ title: `Business not found | ${SITE_NAME}` }, NOINDEX_META] };
    const business: SeoBusiness = { ...b, name: b.name ?? params.slug.replace(/-/g, " ") };
    const name = business.name;
    const rating = ld?.avgRating ?? 0;
    const reviewCount = ld?.reviewCount ?? 0;
    // "{Name}, {Area}, {City} – {Category} | Kutchi Hub" and a 150-160 character description, both built from the listing (see business-seo.ts).
    const title = businessPageTitle(business);
    const desc = businessMetaDescription(business, ld?.productNames);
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
    // A listing with a very short description and fewer than two pictures has too little to read: it stays open to visitors but is kept
    // out of search results (links on it are still followed). Same rule as the sitemap (seo-thresholds.ts).
    if (isThinBusiness({ description: b.description, photoCount: distinctPhotoCount(b.featured_image_url || b.featured_image, (ld?.photos ?? []).map((p) => p.url)) })) {
      meta.push(NOINDEX_META);
    }
    const faqs = businessFaqs(business, { productNames: ld?.productNames });
    const faqJsonLd = businessFaqLd(faqs);
    return {
      meta,
      links: [{ rel: "canonical", href: url }],
      scripts: [
        // LocalBusiness (or the more specific type of its category), the breadcrumb trail shown on the page, and the FAQ shown on the page.
        ldScript(businessLd({ business, url, image: photo, description: desc, avgRating: rating, reviewCount, reviews: ld?.reviews })),
        ldScript(businessBreadcrumbLd(business, path)),
        ...(faqJsonLd ? [ldScript(faqJsonLd)] : []),
      ],
    };
  },
  loader: async ({ context, params, location }) => {
    try {
      const data = await context.queryClient.ensureQueryData(businessQueryOptions(params.slug));
      // The product names go into the page description, the FAQ and its structured data, so they are read here (same key as the page's
      // own products query: the page reuses it). Only when the page shows products at all; a failure only means no product names.
      let productNames: string[] = [];
      const business = data.business as { id: string; show_products?: boolean | null; plan_sections?: { products?: boolean } };
      if (business.plan_sections?.products !== false && business.show_products !== false) {
        try {
          const rows = await context.queryClient.ensureQueryData({
            queryKey: ["products", business.id],
            queryFn: () => listBusinessProducts({ data: { businessId: business.id } }),
          });
          productNames = rows.map((r) => r.name).filter(Boolean);
        } catch {
          productNames = [];
        }
      }
      return { ...data, productNames };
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
