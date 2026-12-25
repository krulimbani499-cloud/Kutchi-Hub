import { createFileRoute, Link } from "@tanstack/react-router";
import { listPublishedPosts } from "@/lib/blog.functions";
import { BASE_URL, breadcrumbLd, canonical, itemListLd, ldScript } from "@/lib/seo";
import { pageMeta } from "@/lib/seo-landing";

const TITLE = "Blog | Kutchi Hub";
const DESCRIPTION = "Articles from the Kutchi Hub Team: practical guides for the businesses and customers of the Kutch Kadva Patidar Samaj.";

const dateText = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" }) : "");

export const Route = createFileRoute("/blog/")({
  loader: () => listPublishedPosts({ data: {} }),
  head: ({ loaderData }) => {
    const posts = loaderData ?? [];
    return {
      // Without a single article the page has nothing to show a search engine yet.
      meta: pageMeta({ title: TITLE, description: DESCRIPTION, url: canonical("/blog"), noindex: posts.length === 0 }),
      links: [{ rel: "canonical", href: canonical("/blog") }],
      scripts: [
        ldScript({ "@context": "https://schema.org", "@type": "Blog", name: "Kutchi Hub Blog", url: canonical("/blog"), publisher: { "@type": "Organization", name: "Kutchi Hub", url: BASE_URL } }),
        ldScript(
          breadcrumbLd([
            { name: "Home", url: "/" },
            { name: "Blog", url: "/blog" },
          ]),
        ),
        ...(posts.length ? [ldScript(itemListLd(posts.slice(0, 20).map((p) => ({ name: p.title, url: `/blog/${p.slug}` }))))] : []),
      ],
    };
  },
  component: BlogIndex,
});

function BlogIndex() {
  const posts = Route.useLoaderData();
  return (
    <div className="mx-auto max-w-5xl px-4 py-10">
      <h1 className="text-2xl font-bold text-foreground sm:text-3xl">Kutchi Hub Blog</h1>
      <p className="mt-2 max-w-2xl text-muted-foreground">Practical articles from the Kutchi Hub Team for the businesses and customers of the Kutch Kadva Patidar Samaj.</p>

      {posts.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-dashed border-border p-8 text-center text-muted-foreground">
          Our first articles are on the way. Meanwhile, <Link to="/categories" className="text-primary underline">browse the business categories</Link>.
        </div>
      ) : (
        <ul className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {posts.map((p) => (
            <li key={p.id}>
              <Link to="/blog/$slug" params={{ slug: p.slug }} className="group flex h-full flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-sm transition-shadow hover:shadow-md">
                {p.cover_image_url ? (
                  <img src={p.cover_image_url} alt="" loading="lazy" decoding="async" width={800} height={450} className="aspect-[16/9] w-full object-cover" />
                ) : (
                  <div aria-hidden className="aspect-[16/9] w-full bg-gradient-to-br from-[#0B3A6E] via-[#134C8C] to-[#F07A12]" />
                )}
                <div className="flex flex-1 flex-col p-4">
                  <h2 className="text-lg font-semibold leading-snug text-foreground group-hover:text-primary">{p.title}</h2>
                  <p className="mt-2 line-clamp-3 text-sm text-muted-foreground">{p.excerpt}</p>
                  <p className="mt-auto pt-3 text-xs text-muted-foreground">
                    {dateText(p.published_at)} · {p.minutes} min read
                  </p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
