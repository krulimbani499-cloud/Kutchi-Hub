import { createFileRoute, isNotFound, notFound, redirect } from "@tanstack/react-router";
import { getCityCategoryPageData } from "@/lib/businesses.functions";
import { CityCategoryError, CityCategoryNotFound } from "@/components/search/CityCategoryLanding";
import { renamedCategory } from "@/lib/renamed-categories";
import { citySlug, comboPath } from "@/lib/seo-landing";

// The older address of the "<Category> in <City>" page: moved for good (301) to /category/<category>/<city>, with the query
// string. Only a page that exists is redirected; an unknown city, category or combination stays a 404.
export const Route = createFileRoute("/city/$slug_/category/$category")({
  loader: async ({ params, location }) => {
    const city = citySlug(params.slug);
    const category = citySlug(params.category);
    if (!city || !category) throw notFound();
    // Throws "not found" when no published business is in this category in this city.
    try {
      await getCityCategoryPageData({ data: { city, category } });
    } catch (error) {
      // A category that was renamed or merged: the old address goes straight to the new one (also checked: it must exist).
      const moved = isNotFound(error) ? renamedCategory(category) : null;
      if (!moved) throw error;
      await getCityCategoryPageData({ data: { city, category: moved } });
      throw redirect({ href: `${comboPath(city, moved)}${location.searchStr}`, statusCode: 301 });
    }
    throw redirect({ href: `${comboPath(city, category)}${location.searchStr}`, statusCode: 301 });
  },
  errorComponent: CityCategoryError,
  notFoundComponent: CityCategoryNotFound,
});
