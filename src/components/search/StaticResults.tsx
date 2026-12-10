import { Fragment, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { SlidersHorizontal } from "lucide-react";
import { LeadForm } from "./LeadForm";
import { SHOW_SEARCH_LEAD_FORM } from "@/lib/features";
import { ResultCard, type ResultBusiness } from "./ResultCard";
import type { SearchParams } from "@/lib/search-filters";

/** On a phone the "Get the list" form sits in the list after this many results. */
const PHONE_FORM_AFTER = 5;

/** A titled part of the list (the city page shows its businesses under their categories). */
export type ResultGroup<T extends ResultBusiness = ResultBusiness> = { key: string; heading: ReactNode; businesses: T[] };

/**
 * The list layout of the category / city landing pages (their businesses are loaded with the page, so they can be found by
 * search engines): the same result cards and the same "Get the list of top ..." form as the search page. Sorting and
 * filtering live on the search page: the "Filter and sort" link opens it with this category / city already chosen.
 */
export function StaticResults({
  businesses,
  groups,
  category,
  city,
  filterSearch,
  banner,
  empty,
}: {
  businesses: ResultBusiness[];
  /** The same businesses split into titled parts; without it, one plain list. */
  groups?: ResultGroup[];
  category?: { id: string; name: string } | null;
  city?: string | null;
  /** What the "Filter and sort" link carries over to the search page. */
  filterSearch: SearchParams;
  /** Shown above the list (e.g. the category banner). */
  banner?: ReactNode;
  /** Shown instead of the list when there are no businesses. */
  empty: ReactNode;
}) {
  const form = (className = "") => <LeadForm categoryId={category?.id ?? null} categoryName={category?.name ?? null} city={city} className={className} />;
  const formAt = Math.min(PHONE_FORM_AFTER, businesses.length) - 1;
  // The order the cards appear in: the first two load their photo at once, the rest only when scrolled to.
  const shown = groups ? groups.flatMap((g) => g.businesses) : businesses;
  const card = (b: ResultBusiness) => {
    const i = shown.indexOf(b);
    return (
      <Fragment key={b.id}>
        <ResultCard business={b} priority={i < 2} />
        {SHOW_SEARCH_LEAD_FORM && i === formAt && <div className="lg:hidden">{form()}</div>}
      </Fragment>
    );
  };
  return (
    <div className={SHOW_SEARCH_LEAD_FORM ? "grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]" : "grid gap-6"}>
      <div className="min-w-0">
        {banner}
        {businesses.length === 0 ? (
          <>
            {empty}
            {SHOW_SEARCH_LEAD_FORM && <div className="mt-4 lg:hidden">{form()}</div>}
          </>
        ) : (
          <>
            <div className="mb-3 flex items-center justify-between gap-3">
              <p className="text-sm text-muted-foreground">
                {businesses.length} {businesses.length === 1 ? "result" : "results"}
              </p>
              <Link
                to="/search"
                search={filterSearch}
                data-filter-link
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-background px-3.5 text-sm font-medium text-foreground hover:border-[#ff6a00]/40 hover:text-[#ff6a00]"
              >
                <SlidersHorizontal className="h-4 w-4" /> Filter and sort
              </Link>
            </div>
            <div data-results-list className="flex flex-col gap-4">
              {groups
                ? groups.map((g) => (
                    <section key={g.key} data-result-group={g.key} className="flex flex-col gap-4 [&:not(:first-child)]:mt-3">
                      <h2 className="text-lg font-semibold text-foreground">{g.heading}</h2>
                      {g.businesses.map(card)}
                    </section>
                  ))
                : businesses.map(card)}
            </div>
          </>
        )}
      </div>
      {SHOW_SEARCH_LEAD_FORM && (
        <aside className="hidden lg:block" aria-label="Get the list">
          <div className="sticky top-24">{form()}</div>
        </aside>
      )}
    </div>
  );
}
