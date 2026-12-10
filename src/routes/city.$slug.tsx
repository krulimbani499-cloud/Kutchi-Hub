import { createFileRoute, Link, notFound, redirect } from "@tanstack/react-router";
import { ListingPageSkeleton } from "@/components/layout/PageSkeleton";
import { useSuspenseQuery, queryOptions } from "@tanstack/react-query";
import { getCityPageData } from "@/lib/businesses.functions";
import { ResultsHeader } from "@/components/search/ResultsHeader";
import { StaticResults, type ResultGroup } from "@/components/search/StaticResults";
import { CategoryChip, LandingFaq, LandingIntro, LinkChips } from "@/components/search/LandingContent";
import { cityCopy, citySlug, landingFacts, landingHead } from "@/lib/seo-landing";
import { MIN_CITY_INDEX } from "@/lib/seo-thresholds";

const cityPageOptions = (slug: string) =>
  queryOptions({
    queryKey: ["city-page", slug],
    queryFn: () => getCityPageData({ data: { slug } }),
  });

type CityData = Awaited<ReturnType<typeof getCityPageData>>;

/** The wording of the page (title, description, intro, FAQ) from its data: the head and the page read the same text. */
const copyFor = (d: CityData) => cityCopy({ city: d.cityName, facts: landingFacts(d.businesses, d.total, d.cityName), categories: d.categories });

/**
 * The city's businesses under their categories, the category with the most businesses first. Inside a category the order of the
 * list is kept (paid plans, then rating, then newest).
 */
function groupByCategory(d: CityData): ResultGroup<CityData["businesses"][number]>[] {
  const bySlug = new Map<string, CityData["businesses"]>();
  for (const b of d.businesses) {
    const key = b.categories?.slug ?? "";
    bySlug.set(key, [...(bySlug.get(key) ?? []), b]);
  }
  return [...bySlug]
    .map(([slug, businesses]) => ({
      key: slug || "other",
      name: businesses[0].categories?.name ?? "Other businesses",
      href: slug ? { category: slug, city: d.citySlug } : null,
      businesses,
    }))
    // Businesses without a category go last.
    .sort((a, b) => Number(!a.href) - Number(!b.href) || b.businesses.length - a.businesses.length || a.name.localeCompare(b.name))
    .map((g) => ({
      key: g.key,
      businesses: g.businesses,
      heading: g.href ? (
        <Link to="/category/$slug/$city" params={{ slug: g.href.category, city: g.href.city }} className="hover:text-primary hover:underline">
          {g.name} in {d.cityName} ({g.businesses.length})
        </Link>
      ) : (
        `${g.name} (${g.businesses.length})`
      ),
    }));
}

export const Route = createFileRoute("/city/$slug")({
  // One address per city: "/city/Ahmedabad" and other spellings are sent on (301) to the lowercase address.
  beforeLoad: ({ params, location }) => {
    const slug = citySlug(params.slug);
    if (!slug) throw notFound();
    if (location.pathname !== `/city/${slug}`) throw redirect({ to: "/city/$slug", params: { slug }, search: true, statusCode: 301 });
  },
  loader: ({ context, params }) => context.queryClient.ensureQueryData(cityPageOptions(params.slug)),
  head: ({ loaderData }) => {
    if (!loaderData) return {};
    const path = `/city/${loaderData.citySlug}`;
    return landingHead({
      copy: copyFor(loaderData),
      path,
      empty: loaderData.total === 0,
      noindex: loaderData.total < MIN_CITY_INDEX,
      crumbs: [
        { name: "Home", url: "/" },
        { name: loaderData.cityName, url: path },
      ],
      // In the order they appear on the page (by category).
      items: groupByCategory(loaderData)
        .flatMap((g) => g.businesses)
        .map((b) => ({ name: b.name, url: `/business/${b.slug}` })),
    });
  },
  pendingComponent: ListingPageSkeleton,
  component: CityPage,
  errorComponent: ({ error }) => (
    <div className="mx-auto max-w-3xl px-4 py-16 text-center">
      <h1 className="text-xl font-semibold">City page unavailable</h1>
      <p className="mt-2 text-muted-foreground">{error instanceof Error ? error.message : String(error)}</p>
      <Link to="/search" className="mt-4 inline-block text-primary underline">Search all businesses</Link>
    </div>
  ),
  notFoundComponent: () => (
    <div className="mx-auto max-w-3xl px-4 py-16 text-center">
      <h1 className="text-xl font-semibold">City not found</h1>
      <Link to="/search" className="mt-4 inline-block text-primary underline">Search businesses</Link>
    </div>
  ),
});

function CityPage() {
  const { slug } = Route.useParams();
  const { data } = useSuspenseQuery(cityPageOptions(slug));
  const { cityName, citySlug: ownSlug, businesses, categories, total } = data;
  const copy = copyFor(data);

  return (
    <div className="mx-auto max-w-7xl px-4 py-5 sm:py-6">
      <ResultsHeader city={cityName} total={total} landing={{ citySlug: ownSlug }} heading={`Top Businesses in ${cityName}`} />
      <LandingIntro paragraphs={copy.intro} />
      {categories.length > 0 && (
        <LinkChips title={`Browse ${cityName} by category`}>
          {categories.map((c) => (
            <CategoryChip key={c.slug} citySlug={ownSlug} slug={c.slug} name={c.name} count={c.count} />
          ))}
        </LinkChips>
      )}

      <StaticResults businesses={businesses} groups={groupByCategory(data)} city={cityName} filterSearch={{ city: cityName }} empty={null} />

      <LandingFaq faq={copy.faq} />
    </div>
  );
}
