import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { BlogMarkdown } from "@/components/blog/BlogMarkdown";
import { getPublishedPost } from "@/lib/blog.functions";
import { excerptOf, isBlogSlug, markdownToText, wordsInMarkdown } from "@/lib/blog";
import { BASE_URL, NOINDEX_META, SITE_NAME, absoluteUrl, breadcrumbLd, canonical, ldScript } from "@/lib/seo";
import { brandTitle, pageMeta } from "@/lib/seo-landing";

const dateText = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" }) : "");

export const Route = createFileRoute("/blog/$slug")({
  loader: async ({ params }) => {
    if (!isBlogSlug(params.slug)) throw notFound();
    const post = await getPublishedPost({ data: { slug: params.slug } });
    if (!post) throw notFound();
    return post;
  },
  head: ({ loaderData, params }) => {
    const post = loaderData;
    if (!post) return { meta: [{ title: `Article not found | ${SITE_NAME}` }, NOINDEX_META] };
    const url = canonical(`/blog/${post.slug || params.slug}`);
    const description = excerptOf(post);
    const image = absoluteUrl(post.cover_image_url);
    const meta = pageMeta({ title: brandTitle([post.title]), description, url, image });
    // An article is an "article" for sharing (the shared helper says "website").
    const og = meta.find((m) => m.property === "og:type");
    if (og) og.content = "article";
    return {
      meta,
      links: [{ rel: "canonical", href: url }],
      scripts: [
        ldScript({
          "@context": "https://schema.org",
          "@type": "Article",
          headline: post.title.slice(0, 110),
          description,
          ...(image ? { image: [image] } : {}),
          datePublished: post.published_at ?? post.created_at,
          dateModified: post.updated_at,
          wordCount: wordsInMarkdown(post.body_md),
          articleSection: "Business directory",
          inLanguage: "en-IN",
          mainEntityOfPage: { "@type": "WebPage", "@id": url },
          author: post.author_name ? { "@type": "Person", name: post.author_name } : { "@type": "Organization", name: SITE_NAME, url: BASE_URL },
          publisher: { "@type": "Organization", name: SITE_NAME, url: BASE_URL, logo: { "@type": "ImageObject", url: `${BASE_URL}/favicon.png` } },
        }),
        ldScript(
          breadcrumbLd([
            { name: "Home", url: "/" },
            { name: "Blog", url: "/blog" },
            { name: post.title, url: `/blog/${post.slug}` },
          ]),
        ),
      ],
    };
  },
  component: BlogPostPage,
  notFoundComponent: () => (
    <div className="mx-auto max-w-3xl px-4 py-16 text-center">
      <h1 className="text-xl font-semibold">Article not found</h1>
      <Link to="/blog" className="mt-4 inline-block text-primary underline">Back to the blog</Link>
    </div>
  ),
});

function BlogPostPage() {
  const post = Route.useLoaderData();
  // The plain text is only used to make sure the page is never empty for a reader without styles.
  const plain = markdownToText(post.body_md);
  return (
    <article className="mx-auto max-w-3xl px-4 py-8 sm:py-10">
      <nav aria-label="Breadcrumb" className="mb-4 text-sm text-muted-foreground">
        <Link to="/" className="hover:text-primary">Home</Link> / <Link to="/blog" className="hover:text-primary">Blog</Link>
      </nav>
      <h1 className="text-2xl font-bold leading-tight text-foreground sm:text-3xl">{post.title}</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        {post.author_name ? `${post.author_name} · ` : "Kutchi Hub Team · "}
        <time dateTime={post.published_at ?? post.created_at}>{dateText(post.published_at ?? post.created_at)}</time> · {post.minutes} min read
      </p>
      {post.cover_image_url ? <img src={post.cover_image_url} alt="" decoding="async" fetchPriority="high" className="mt-5 w-full rounded-2xl border border-border" /> : null}
      <div className="mt-2">{plain ? <BlogMarkdown markdown={post.body_md} /> : null}</div>
      <div className="mt-10 rounded-2xl border border-border bg-card p-5 text-sm text-muted-foreground">
        <p className="font-semibold text-foreground">Looking for a trusted business of the samaj?</p>
        <p className="mt-1">
          Browse the <Link to="/categories" className="text-primary underline">business categories</Link> or <Link to="/search" className="text-primary underline">search the directory</Link> on Kutchi Hub.
        </p>
      </div>
    </article>
  );
}
