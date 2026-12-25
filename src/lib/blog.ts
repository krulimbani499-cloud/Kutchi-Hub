// The blog: article rules shared by the pages, the server functions and the admin screen. Pure functions (no React, no database).
// An article is stored in public.blog_posts (supabase/pending/blog/01_blog_posts.sql) with its body as Markdown.

export type BlogPost = {
  id: string;
  slug: string;
  title: string;
  /** One or two sentences for the list and the meta description. Empty = made from the start of the body. */
  excerpt: string | null;
  body_md: string;
  cover_image_url: string | null;
  author_name: string | null;
  is_published: boolean;
  published_at: string | null;
  created_at: string;
  updated_at: string;
};

/** What the public list needs (no body). */
export type BlogPostSummary = Pick<BlogPost, "id" | "slug" | "title" | "excerpt" | "cover_image_url" | "author_name" | "published_at" | "updated_at"> & { minutes: number };

export const BLOG_SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const BLOG_SLUG_MAX = 100;

/** "Top 5 Packaging Tips!" -> "top-5-packaging-tips". */
export function slugifyTitle(title: string): string {
  return title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, BLOG_SLUG_MAX)
    .replace(/-+$/g, "");
}

export const isBlogSlug = (v: unknown): v is string => typeof v === "string" && v.length <= BLOG_SLUG_MAX && BLOG_SLUG_RE.test(v);

/** The Markdown as plain text (no marks, no links, no images): for the excerpt, the word count and the Article JSON-LD. */
export function markdownToText(md: string): string {
  return md
    .replace(/\r\n?/g, "\n")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+[.)])\s+/gm, "")
    .replace(/^\s*([-*_]\s*){3,}$/gm, " ")
    .replace(/(\*\*|__|\*|_|`)/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export const wordsInMarkdown = (md: string): number => (markdownToText(md).match(/[\p{L}\p{N}]+/gu) ?? []).length;

/** Minutes to read at about 200 words a minute (at least 1). */
export const readingMinutes = (md: string): number => Math.max(1, Math.round(wordsInMarkdown(md) / 200));

/** The excerpt typed by the admin, else the start of the article cut at a word (about 155 characters, good for a meta description). */
export function excerptOf(post: { excerpt?: string | null; body_md: string }, max = 155): string {
  const typed = (post.excerpt ?? "").replace(/\s+/g, " ").trim();
  const text = typed || markdownToText(post.body_md);
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const at = cut.lastIndexOf(" ");
  return `${(at > max * 0.6 ? cut.slice(0, at) : cut).replace(/[\s,;:\-–]+$/, "")}…`;
}

// ---- Markdown blocks ------------------------------------------------------------------------------------------------------------
// A small, safe subset: # / ## / ### headings, paragraphs, - / * bullet lists, 1. numbered lists, > quotes, --- rules, ``` code blocks,
// a picture on its own line ![alt](https://...), and inside text **bold**, *italic*, `code` and [links](https://...). No raw HTML is
// ever passed through: the page builds React elements from these blocks.

export type MdBlock =
  | { type: "heading"; level: 2 | 3 | 4; text: string }
  | { type: "paragraph"; text: string }
  | { type: "list"; ordered: boolean; items: string[] }
  | { type: "quote"; text: string }
  | { type: "code"; text: string }
  | { type: "image"; alt: string; src: string }
  | { type: "rule" };

/** Only web addresses, mail / phone links and links inside the site: never "javascript:" and the like. */
export function safeUrl(url: string): string | null {
  const u = url.trim();
  if (/^(https?:\/\/|mailto:|tel:)/i.test(u)) return u;
  if (u.startsWith("/") && !u.startsWith("//")) return u;
  return null;
}

export function parseMarkdown(md: string): MdBlock[] {
  const lines = md.replace(/\r\n?/g, "\n").split("\n");
  const blocks: MdBlock[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) blocks.push({ type: "paragraph", text: para.join(" ").trim() });
    para = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const t = line.trim();
    if (t.startsWith("```")) {
      flush();
      const code: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith("```")) code.push(lines[i++]);
      blocks.push({ type: "code", text: code.join("\n") });
      continue;
    }
    if (!t) {
      flush();
      continue;
    }
    const heading = /^(#{1,6})\s+(.*)$/.exec(t);
    if (heading) {
      flush();
      // The page's own h1 is the title: a "#" inside the body is shown as a section heading too.
      blocks.push({ type: "heading", level: Math.min(4, Math.max(2, heading[1].length)) as 2 | 3 | 4, text: heading[2].trim() });
      continue;
    }
    if (/^([-*_])(\s*\1){2,}$/.test(t)) {
      flush();
      blocks.push({ type: "rule" });
      continue;
    }
    const image = /^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)$/.exec(t);
    if (image) {
      flush();
      blocks.push({ type: "image", alt: image[1], src: image[2] });
      continue;
    }
    if (t.startsWith(">")) {
      flush();
      const quote: string[] = [t.replace(/^>\s?/, "")];
      while (i + 1 < lines.length && lines[i + 1].trim().startsWith(">")) quote.push(lines[++i].trim().replace(/^>\s?/, ""));
      blocks.push({ type: "quote", text: quote.join(" ").trim() });
      continue;
    }
    const bullet = /^[-*+]\s+(.*)$/.exec(t);
    const numbered = /^\d+[.)]\s+(.*)$/.exec(t);
    if (bullet || numbered) {
      flush();
      const ordered = !!numbered;
      const items: string[] = [(bullet ?? numbered)![1]];
      while (i + 1 < lines.length) {
        const next = lines[i + 1].trim();
        const m = ordered ? /^\d+[.)]\s+(.*)$/.exec(next) : /^[-*+]\s+(.*)$/.exec(next);
        if (!m) break;
        items.push(m[1]);
        i++;
      }
      blocks.push({ type: "list", ordered, items });
      continue;
    }
    para.push(t);
  }
  flush();
  return blocks;
}

export type MdInline = { type: "text"; text: string } | { type: "strong" | "em" | "code"; text: string } | { type: "link"; text: string; href: string };

/** The marks inside one line of text. Unknown or unsafe things stay plain text. */
export function parseInline(text: string): MdInline[] {
  const out: MdInline[] = [];
  const re = /(\*\*([^*]+)\*\*|__([^_]+)__|`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)\)|\*([^*\s][^*]*)\*|_([^_\s][^_]*)_)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push({ type: "text", text: text.slice(last, m.index) });
    if (m[2] !== undefined || m[3] !== undefined) out.push({ type: "strong", text: m[2] ?? m[3] });
    else if (m[4] !== undefined) out.push({ type: "code", text: m[4] });
    else if (m[5] !== undefined) {
      const href = safeUrl(m[6]);
      out.push(href ? { type: "link", text: m[5], href } : { type: "text", text: m[5] });
    } else out.push({ type: "em", text: m[7] ?? m[8] });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ type: "text", text: text.slice(last) });
  return out;
}

/** Table-missing answers of the database (the SQL has not been run yet): the blog then simply has no articles. */
export const isMissingBlogTable = (e: { code?: string; message?: string } | null | undefined): boolean =>
  !!e && (e.code === "42P01" || e.code === "PGRST205" || (/blog_posts/i.test(e.message ?? "") && /does not exist|schema cache|not find/i.test(e.message ?? "")));
