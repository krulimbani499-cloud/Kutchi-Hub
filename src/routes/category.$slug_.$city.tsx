import { createFileRoute } from "@tanstack/react-router";
import { ListingPageSkeleton } from "@/components/layout/PageSkeleton";
import {
  CityCategoryError,
  CityCategoryLanding,
  CityCategoryNotFound,
  cityCategoryHead,
  loadCityCategory,
  redirectToCanonicalCombo,
} from "@/components/search/CityCategoryLanding";

// /category/<category>/<city>, e.g. /category/clothes/ahmedabad. The "_" after $slug keeps it a page of its own (the category
// page is not loaded around it).
export const Route = createFileRoute("/category/$slug_/$city")({
  beforeLoad: ({ params, location }) => redirectToCanonicalCombo({ city: params.city, category: params.slug, pathname: location.pathname }),
  loader: ({ context, params, location }) => loadCityCategory(context.queryClient, params.city, params.slug, location.searchStr),
  head: ({ loaderData }) => cityCategoryHead(loaderData),
  pendingComponent: ListingPageSkeleton,
  component: Page,
  errorComponent: CityCategoryError,
  notFoundComponent: CityCategoryNotFound,
});

function Page() {
  const { slug, city } = Route.useParams();
  const { banners } = Route.useLoaderData();
  return <CityCategoryLanding city={city} category={slug} banners={banners} />;
}
