// The "<Category> in <City>" landing page, at /category/<category>/<city>. (The older address
// /city/<city>/category/<category> redirects here.)
import { isNotFound, Link, notFound, redirect } from "@tanstack/react-router";
import { useSuspenseQuery, queryOptions, type QueryClient } from "@tanstack/react-query";
import { getBannerAdsForCategory, getCityCategoryPageData } from "@/lib/businesses.functions";
import { ResultsHeader } from "@/components/search/ResultsHeader";
import { StaticResults } from "@/components/search/StaticResults";
import { CategoryChip, CityChip, LandingFaq, LandingIntro, LinkChips } from "@/components/search/LandingContent";
import { CategoryBanner } from "@/components/category/CategoryBanner";
import { renamedCategory } from "@/lib/renamed-categories";
import { citySlug, comboCopy, comboPath, landingFacts, landingHead, parseKeywords } from "@/lib/seo-landing";
import { MIN_COMBO_INDEX } from "@/lib/seo-thresholds";

const comboPageOptions = (city: string, category: string) =>
  queryOptions({
    queryKey: ["city-category-page", city, category],
    queryFn: () => getCityCategoryPageData({ data: { city, category } }),
  });

/**
 * One address per page: capitals, spaces or other spellings ("/category/Clothes/Ahmedabad") are sent on (301) to the lowercase
 * address.
 */
export function redirectToCanonicalCombo(o: { city: string; category: string; pathname: string }) {
  const city = citySlug(o.city);
  const category = citySlug(o.category);
  if (!city || !category) throw notFound();
  if (o.pathname !== comboPath(city, category)) {
    throw redirect({ to: "/category/$slug/$city", params: { slug: category, city }, search: true, statusCode: 301 });
  }
}

export async function loadCityCategory(queryClient: QueryClient, city: string, category: string, searchStr = "") {
  const data = await queryClient.ensureQueryData(comboPageOptions(city, category)).catch((error) => {
    // A category that was renamed or merged: the old address is sent on (301) to the same city under the new category.
    const moved = isNotFound(error) ? renamedCategory(category) : null;
    if (moved) throw redirect({ href: `${comboPath(city, moved)}${searchStr}`, statusCode: 301 });
    throw error;
  });
  // The category banner is loaded with the page (it needs the category id): it is in the server-rendered page and in the
  // page data, so it never pops in later and pushes the list down. A failing banner never breaks the page.
  const banners = await getBannerAdsForCategory({ data: { categoryId: data.category.id, city: data.cityName } }).catch(() => []);
  return { ...data, banners };
}

type ComboData = Awaited<ReturnType<typeof getCityCategoryPageData>>;
type ComboLoaderData = Awaited<ReturnType<typeof loadCityCategory>>;

/** The wording of the page (title, description, intro, FAQ) from its data: the head and the page read the same text. */
const copyFor = (d: ComboData) =>
  comboCopy({
    category: d.category.name,
    city: d.cityName,
    facts: landingFacts(d.businesses, d.total, d.cityName),
    keywords: parseKeywords(d.keywords),
  });

export function cityCategoryHead(d: ComboLoaderData | undefined) {
  if (!d) return {};
  const categoryPath = `/category/${d.category.slug}`;
  const path = comboPath(d.citySlug, d.category.slug);
  return landingHead({
    copy: copyFor(d),
    path,
    empty: d.total === 0,
    noindex: d.total < MIN_COMBO_INDEX,
    crumbs: [
      { name: "Home", url: "/" },
      { name: d.category.name, url: categoryPath },
      { name: d.cityName, url: path },
    ],
    items: d.businesses.map((b) => ({ name: b.name, url: `/business/${b.slug}` })),
  });
}

export function CityCategoryLanding({ city, category, banners }: { city: string; category: string; banners: ComboLoaderData["banners"] }) {
  const { data } = useSuspenseQuery(comboPageOptions(city, category));
  const { cityName, citySlug: slug, category: cat, businesses, total, otherCategories, otherCities } = data;
  const copy = copyFor(data);

  return (
    <div className="mx-auto max-w-7xl px-4 py-5 sm:py-6">
      <ResultsHeader city={cityName} category={cat} total={total} landing={{ citySlug: slug, categoryFirst: true }} heading={`${cat.name} in ${cityName}`} />
      <LandingIntro paragraphs={copy.intro} />
      <div className="mb-5 flex flex-wrap gap-2">
        <CityChip slug={slug} name={`All businesses in ${cityName}`} />
        <Link
          to="/category/$slug"
          params={{ slug: cat.slug }}
          className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-3 py-1 text-xs font-medium text-foreground hover:bg-muted"
        >
          {cat.name} in all cities
        </Link>
      </div>
      {otherCategories.length > 0 && (
        <LinkChips title={`Other categories in ${cityName}`}>
          {otherCategories.map((c) => (
            <CategoryChip key={c.slug} citySlug={slug} slug={c.slug} name={c.name} count={c.count} />
          ))}
        </LinkChips>
      )}

      <StaticResults
        businesses={businesses}
        category={cat}
        city={cityName}
        filterSearch={{ category: cat.slug, city: cityName }}
        banner={<CategoryBanner categoryId={cat.id} city={cityName} initialBanners={banners} />}
        empty={null}
      />

      {otherCities.length > 0 && (
        <div className="mt-8">
          <LinkChips title={`${cat.name} in other cities`}>
            {otherCities.map((c) => (
              <CityChip key={c.slug} slug={c.slug} category={cat.slug} name={c.name} count={c.count} />
            ))}
          </LinkChips>
        </div>
      )}

      <LandingFaq faq={copy.faq} />
    </div>
  );
}

export function CityCategoryError({ error }: { error: unknown }) {
  return (
    <div className="mx-auto max-w-3xl px-4 py-16 text-center">
      <h1 className="text-xl font-semibold">Page unavailable</h1>
      <p className="mt-2 text-muted-foreground">{error instanceof Error ? error.message : String(error)}</p>
      <Link to="/categories" className="mt-4 inline-block text-primary underline">
        Browse all categories
      </Link>
    </div>
  );
}

export function CityCategoryNotFound() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-16 text-center">
      <h1 className="text-xl font-semibold">Not found</h1>
      <Link to="/categories" className="mt-4 inline-block text-primary underline">
        Browse all categories
      </Link>
    </div>
  );
}
