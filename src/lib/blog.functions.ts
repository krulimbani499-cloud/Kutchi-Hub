import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { createServerSupabaseClient } from "./businesses.server";
import { BLOG_SLUG_MAX, BLOG_SLUG_RE, excerptOf, isBlogSlug, isMissingBlogTable, readingMinutes, type BlogPost, type BlogPostSummary } from "./blog";

// The blog's server side. Visitors read published articles with the public (anon) client: the database rule lets everyone read published
// articles and nobody else's drafts. Writing is for admins only: checked here (has_role) AND by the database rule. The table is not in the
// generated types yet (supabase/pending/blog/01_blog_posts.sql), so it is addressed by name and typed here.

type Db = ReturnType<typeof createServerSupabaseClient>;
const posts = (db: Db) => db.from("blog_posts" as never) as unknown as {
  select: (cols: string, opts?: Record<string, unknown>) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
  insert: (row: Record<string, unknown>) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
  update: (row: Record<string, unknown>) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
  delete: () => any; // eslint-disable-line @typescript-eslint/no-explicit-any
};

const LIST_COLUMNS = "id, slug, title, excerpt, cover_image_url, author_name, published_at, updated_at, body_md";
const FULL_COLUMNS = "id, slug, title, excerpt, body_md, cover_image_url, author_name, is_published, published_at, created_at, updated_at";

type ListRow = Omit<BlogPostSummary, "minutes"> & { body_md: string };
/** The list card: the typed excerpt, else the start of the article (so a card never shows nothing). */
const toSummary = ({ body_md, ...rest }: ListRow): BlogPostSummary => ({ ...rest, excerpt: excerptOf({ excerpt: rest.excerpt, body_md }), minutes: readingMinutes(body_md) });

/** The published articles, newest first (an empty list, never an error, when the table is not there yet). */
export const listPublishedPosts = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) => z.object({ limit: z.number().int().min(1).max(100).optional() }).optional().parse(input) ?? {})
  .handler(async ({ data }): Promise<BlogPostSummary[]> => {
    const { data: rows, error } = await posts(createServerSupabaseClient())
      .select(LIST_COLUMNS)
      .eq("is_published", true)
      .lte("published_at", new Date().toISOString())
      .order("published_at", { ascending: false })
      .limit(data?.limit ?? 60);
    if (error) {
      if (!isMissingBlogTable(error)) console.error("[blog] list failed:", error.code ?? "unknown");
      return [];
    }
    return ((rows ?? []) as ListRow[]).map(toSummary);
  });

/** One published article, or null (no such article, a draft, or no table yet). */
export const getPublishedPost = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) => z.object({ slug: z.string().max(200) }).parse(input))
  .handler(async ({ data }): Promise<(BlogPost & { minutes: number }) | null> => {
    if (!isBlogSlug(data.slug)) return null;
    const { data: row, error } = await posts(createServerSupabaseClient())
      .select(FULL_COLUMNS)
      .eq("slug", data.slug)
      .eq("is_published", true)
      .lte("published_at", new Date().toISOString())
      .maybeSingle();
    if (error || !row) return null;
    return { ...(row as BlogPost), minutes: readingMinutes((row as BlogPost).body_md) };
  });

/** For sitemap.xml: slug + last change of every published article. Never throws. */
export async function listPublishedPostsForSitemap(): Promise<Array<{ slug: string; updatedAt: string | null }>> {
  try {
    const { data: rows, error } = await posts(createServerSupabaseClient())
      .select("slug, updated_at")
      .eq("is_published", true)
      .lte("published_at", new Date().toISOString())
      .order("published_at", { ascending: false })
      .limit(1000);
    if (error) return [];
    return ((rows ?? []) as Array<{ slug: string; updated_at: string | null }>).map((r) => ({ slug: r.slug, updatedAt: r.updated_at }));
  } catch {
    return [];
  }
}

// ---- admin ----------------------------------------------------------------------------------------------------------------------

async function assertAdmin(supabase: Db, userId: string) {
  const { data: isAdmin } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
  if (!isAdmin) throw new Error("Forbidden");
}

/** Every article, drafts too (admin only). */
export const adminListPosts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ posts: BlogPost[]; tableReady: boolean }> => {
    await assertAdmin(context.supabase as unknown as Db, context.userId);
    const { data: rows, error } = await posts(context.supabase as unknown as Db).select(FULL_COLUMNS).order("created_at", { ascending: false }).limit(500);
    if (error) {
      if (isMissingBlogTable(error)) return { posts: [], tableReady: false };
      throw new Error(error.message);
    }
    return { posts: (rows ?? []) as BlogPost[], tableReady: true };
  });

const postSchema = z.object({
  id: z.string().uuid().optional(),
  title: z.string().trim().min(3, "Title is too short").max(160, "Title is too long (160 letters at most)"),
  slug: z.string().trim().toLowerCase().max(BLOG_SLUG_MAX).regex(BLOG_SLUG_RE, "Slug: small letters, numbers and single dashes only"),
  excerpt: z.string().trim().max(300, "Excerpt: 300 letters at most").optional().nullable(),
  bodyMd: z.string().max(100_000, "The article is too long").refine((v) => v.trim().length >= 50, "The article body is too short"),
  coverImageUrl: z
    .string()
    .trim()
    .max(1000)
    .optional()
    .nullable()
    .refine((v) => !v || /^https?:\/\//i.test(v), "The cover image must be a web address (https://...)"),
  authorName: z.string().trim().max(80).optional().nullable(),
  isPublished: z.boolean(),
  /** ISO date-time. Empty + published = now. */
  publishedAt: z.string().optional().nullable(),
});

export const adminSavePost = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => postSchema.parse(input))
  .handler(async ({ data, context }): Promise<BlogPost> => {
    const db = context.supabase as unknown as Db;
    await assertAdmin(db, context.userId);
    const published = data.isPublished;
    const payload = {
      slug: data.slug,
      title: data.title,
      excerpt: data.excerpt || null,
      body_md: data.bodyMd,
      cover_image_url: data.coverImageUrl || null,
      author_name: data.authorName || null,
      is_published: published,
      // A published article needs a date: the one typed, else now. A draft keeps whatever date it had.
      ...(published ? { published_at: data.publishedAt ? new Date(data.publishedAt).toISOString() : new Date().toISOString() } : {}),
    };
    const q = data.id ? posts(db).update(payload).eq("id", data.id) : posts(db).insert({ ...payload, created_by: context.userId });
    const { data: row, error } = await q.select(FULL_COLUMNS).single();
    if (error) {
      if (error.code === "23505") throw new Error("Another article already uses this slug");
      throw new Error(error.message);
    }
    return row as BlogPost;
  });

export const adminDeletePost = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const db = context.supabase as unknown as Db;
    await assertAdmin(db, context.userId);
    const { error } = await posts(db).delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { success: true };
  });
