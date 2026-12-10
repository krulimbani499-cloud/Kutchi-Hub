import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { citySlug } from "@/lib/seo-landing";

/**
 * A link to a category's own page: /category/<slug>/<city> when a city is chosen AND it has at least one business of that
 * category (only those pages exist), otherwise /category/<slug>.
 */
export function CategoryPageLink({
  slug,
  city,
  className,
  title,
  style,
  children,
}: {
  slug: string;
  /** Pass the city only if it has a business in this category. */
  city?: string | null;
  className?: string;
  title?: string;
  style?: React.CSSProperties;
  children: ReactNode;
}) {
  const inCity = city ? citySlug(city) : "";
  return inCity ? (
    <Link to="/category/$slug/$city" params={{ slug, city: inCity }} className={className} title={title} style={style}>
      {children}
    </Link>
  ) : (
    <Link to="/category/$slug" params={{ slug }} className={className} title={title} style={style}>
      {children}
    </Link>
  );
}
