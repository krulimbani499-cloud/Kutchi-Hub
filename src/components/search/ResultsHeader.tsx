import { Fragment, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { listingCountLabel, resultsHeading } from "@/lib/search-filters";
import { citySlug } from "@/lib/seo-landing";

type Crumb = {
  label: string;
  /** Where it goes: the city / category page. */
  landing?: { kind: "categories" } | { kind: "city"; slug: string } | { kind: "category"; slug: string };
};

/**
 * The top of the results: the trail "Home › City › Category › 24+ Listings" and the heading "Top Dentists in Bhuj".
 * `total` is null while the first answer is still loading (the trail then ends at the category).
 * The city / category crumbs link to the city / category pages. Landing pages pass `landing` (their own city address part).
 */
export function ResultsHeader({
  q,
  city,
  category,
  total,
  right,
  landing,
  heading,
  cityHasPage = true,
}: {
  q?: string;
  city?: string;
  category?: { name: string; slug: string } | null;
  total: number | null;
  right?: ReactNode;
  /** `categoryFirst`: the category x city page, whose trail is "Home › Category › City". */
  landing?: { citySlug?: string; categories?: boolean; categoryFirst?: boolean };
  /** Overrides the heading text (the city page says "Top Businesses in Bhuj"). */
  heading?: string;
  /** false: the chosen city has no business, so it has no page of its own to link to. */
  cityHasPage?: boolean;
}) {
  const crumbs: Crumb[] = [{ label: "Home" }];
  if (landing?.categoryFirst && category && city) {
    crumbs.push({ label: category.name, landing: { kind: "category", slug: category.slug } });
    crumbs.push({ label: city });
  } else {
    if (landing?.categories && category && !city) crumbs.push({ label: "Categories", landing: { kind: "categories" } });
    if (city) {
      const slug = landing?.citySlug || citySlug(city);
      crumbs.push(slug && cityHasPage ? { label: city, landing: { kind: "city", slug } } : { label: city });
    }
    if (category) crumbs.push({ label: category.name, landing: { kind: "category", slug: category.slug } });
    else if (q) crumbs.push({ label: `“${q}”` });
    if (total !== null) crumbs.push({ label: listingCountLabel(total) });
  }

  return (
    <header className="mb-4">
      <nav aria-label="Breadcrumb" data-breadcrumb className="mb-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <ol className="flex w-max items-center gap-1 whitespace-nowrap text-xs text-muted-foreground sm:text-sm">
          {crumbs.map((c, i) => {
            const last = i === crumbs.length - 1;
            const cls = "hover:text-foreground";
            return (
              <Fragment key={`${i}-${c.label}`}>
                {i > 0 && <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden />}
                <li aria-current={last ? "page" : undefined}>
                  {last ? (
                    <span className="font-medium text-foreground">{c.label}</span>
                  ) : i === 0 ? (
                    <Link to="/" className={cls}>
                      {c.label}
                    </Link>
                  ) : c.landing?.kind === "categories" ? (
                    <Link to="/categories" className={cls}>
                      {c.label}
                    </Link>
                  ) : c.landing?.kind === "city" ? (
                    <Link to="/city/$slug" params={{ slug: c.landing.slug }} className={cls}>
                      {c.label}
                    </Link>
                  ) : c.landing?.kind === "category" ? (
                    <Link to="/category/$slug" params={{ slug: c.landing.slug }} className={cls}>
                      {c.label}
                    </Link>
                  ) : (
                    <span>{c.label}</span>
                  )}
                </li>
              </Fragment>
            );
          })}
        </ol>
      </nav>
      {/* flex-wrap: a long count ("3 in Ahmedabad · 6 in other locations") drops under the heading on a phone instead of widening the page. */}
      <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-1">
        <h1 data-results-heading className="text-2xl font-bold leading-tight text-foreground sm:text-3xl">
          {heading ?? resultsHeading({ q, categoryName: category?.name, city })}
        </h1>
        {right}
      </div>
    </header>
  );
}
