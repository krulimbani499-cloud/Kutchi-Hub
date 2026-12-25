import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { getSitemapData } from "@/lib/businesses.functions";
import { listLivePackages } from "@/lib/travel-packages.functions";
import { listPublishedPostsForSitemap } from "@/lib/blog.functions";
import { packagePath } from "@/lib/travel-packages";
import { BASE_URL } from "@/lib/seo";
import { cacheControl } from "@/lib/cache-policy";

interface SitemapEntry {
  path: string;
  changefreq?: "always" | "hourly" | "daily" | "weekly" | "monthly" | "yearly" | "never";
  priority?: string;
  lastmod?: string;
}

const day = (iso: string | null | undefined) => (iso ? new Date(iso).toISOString().slice(0, 10) : undefined);
const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET: async () => {
        const entries: SitemapEntry[] = [
          { path: "/", changefreq: "weekly", priority: "1.0" },
          { path: "/categories", changefreq: "weekly", priority: "0.8" },
          { path: "/all-business", changefreq: "daily", priority: "0.8" },
          { path: "/travel", changefreq: "weekly", priority: "0.7" },
          { path: "/about", changefreq: "monthly", priority: "0.5" },
          { path: "/contact", changefreq: "yearly", priority: "0.4" },
          { path: "/privacy", changefreq: "yearly", priority: "0.3" },
          { path: "/terms", changefreq: "yearly", priority: "0.3" },
          { path: "/disclaimer", changefreq: "yearly", priority: "0.3" },
          // (/delete-account is a utility page for signed-in people: not listed.)
        ];

        let complete = true;
        try {
          const data = await getSitemapData();
          // Only indexed pages are listed (the data is built from the published businesses; city and city x category pages need
          // enough of them, see seo-thresholds.ts), each with the date its content last changed (the newest business in it).
          // The home page and the two full lists change whenever any business does.
          const newest = day(data.businesses.reduce<string | null>((a, b) => (b.updated_at && (!a || b.updated_at > a) ? b.updated_at : a), null));
          for (const e of entries) if (e.path === "/" || e.path === "/categories" || e.path === "/all-business") e.lastmod = newest;
          for (const c of data.categories) entries.push({ path: `/category/${c.slug}`, changefreq: "weekly", priority: "0.8", lastmod: day(c.lastmod) });
          for (const c of data.cities) entries.push({ path: `/city/${c.slug}`, changefreq: "weekly", priority: "0.7", lastmod: day(c.lastmod) });
          for (const c of data.combos) entries.push({ path: `/category/${c.category}/${c.city}`, changefreq: "weekly", priority: "0.7", lastmod: day(c.lastmod) });
          for (const b of data.businesses) {
            entries.push({ path: `/business/${b.slug}`, changefreq: "weekly", priority: "0.6", lastmod: day(b.updated_at) });
          }
        } catch {
          // Fall through to static entries only (and do not let the CDN keep this thin copy for an hour)
          complete = false;
        }

        // Published holiday packages (the same list the /travel page shows: published and not past their end date). Read on its own:
        // a failure here (or no table yet) never costs the rest of the sitemap, and the list itself never throws.
        try {
          const packages = await listLivePackages();
          for (const p of packages) entries.push({ path: packagePath(p.slug), changefreq: "weekly", priority: "0.6", lastmod: day(p.updatedAt) });
        } catch {
          complete = false;
        }

        // Blog articles (published ones). Read on its own, like the packages: no blog table yet is not an error.
        try {
          const posts = await listPublishedPostsForSitemap();
          // The blog list is in the sitemap only once there is an article (an empty list is noindex).
          if (posts.length > 0) entries.push({ path: "/blog", changefreq: "weekly", priority: "0.6" });
          for (const p of posts) entries.push({ path: `/blog/${p.slug}`, changefreq: "monthly", priority: "0.6", lastmod: day(p.updatedAt) });
        } catch {
          complete = false;
        }

        const urls = entries.map((e) =>
          [
            `  <url>`,
            `    <loc>${xml(`${BASE_URL}${e.path}`)}</loc>`,
            e.lastmod ? `    <lastmod>${e.lastmod}</lastmod>` : null,
            e.changefreq ? `    <changefreq>${e.changefreq}</changefreq>` : null,
            e.priority ? `    <priority>${e.priority}</priority>` : null,
            `  </url>`,
          ]
            .filter(Boolean)
            .join("\n"),
        );

        const body = [
          `<?xml version="1.0" encoding="UTF-8"?>`,
          `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`,
          ...urls,
          `</urlset>`,
        ].join("\n");

        return new Response(body, {
          headers: {
            "Content-Type": "application/xml",
            // The CDN keeps it for a few minutes (and serves the old copy while it refreshes): only crawlers read this file.
            "Cache-Control": complete ? cacheControl("sitemap") : "public, max-age=0, s-maxage=60",
          },
        });
      },
    },
  },
});
