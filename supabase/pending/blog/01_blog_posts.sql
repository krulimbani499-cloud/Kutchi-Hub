-- ============================================================================
-- BLOG: public.blog_posts  (the /blog pages and the admin "Blog" tab)
--
--   One row per article: title, slug (the address /blog/<slug>), excerpt, body_md (Markdown), cover_image_url, author_name,
--   is_published + published_at, and created_by / created_at / updated_at.
--
--   RLS
--     * everybody (anon + signed-in) can READ an article that is published and whose date has come:
--         is_published AND published_at <= now()           (a future date = scheduled; a draft is never public)
--     * admins (public.has_role(uid, 'admin')) can read, add, change and delete everything (the admin Blog tab uses the signed-in
--       admin's own session, so these policies are what let it write).
--     * nobody else can write.
--
--   Needs the existing public.has_role(uuid, app_role) and public.update_updated_at_column() functions.
--   Until this file runs: /blog shows "first articles are on the way" (and is noindex), the sitemap has no blog articles, and the admin
--   Blog tab tells you to run this file. Nothing breaks.
--
-- Safe to run twice. STATUS: NOT APPLIED. Revert: see the bottom (commented).
-- ============================================================================
BEGIN;

CREATE TABLE IF NOT EXISTS public.blog_posts (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  slug            text        NOT NULL,
  title           text        NOT NULL,
  excerpt         text,
  body_md         text        NOT NULL,
  cover_image_url text,
  author_name     text,
  is_published    boolean     NOT NULL DEFAULT false,
  published_at    timestamptz,
  created_by      uuid        REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT blog_posts_slug_key        UNIQUE (slug),
  CONSTRAINT blog_posts_slug_format_chk CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(slug) <= 100),
  CONSTRAINT blog_posts_title_len_chk   CHECK (char_length(title) BETWEEN 3 AND 160),
  CONSTRAINT blog_posts_excerpt_len_chk CHECK (excerpt IS NULL OR char_length(excerpt) <= 300),
  CONSTRAINT blog_posts_cover_chk       CHECK (cover_image_url IS NULL OR cover_image_url ~* '^https?://'),
  -- a published article always has a date
  CONSTRAINT blog_posts_published_date_chk CHECK (NOT is_published OR published_at IS NOT NULL)
);

-- the public list: newest published first
CREATE INDEX IF NOT EXISTS idx_blog_posts_published ON public.blog_posts (published_at DESC) WHERE is_published;

ALTER TABLE public.blog_posts ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.blog_posts FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.blog_posts TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.blog_posts TO authenticated;
GRANT ALL ON public.blog_posts TO service_role;

DROP POLICY IF EXISTS "public read published blog posts" ON public.blog_posts;
CREATE POLICY "public read published blog posts"
  ON public.blog_posts FOR SELECT
  TO anon, authenticated
  USING (is_published AND published_at <= now());

DROP POLICY IF EXISTS "admins manage blog posts" ON public.blog_posts;
CREATE POLICY "admins manage blog posts"
  ON public.blog_posts FOR ALL
  TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin')))
  WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin')));

DROP TRIGGER IF EXISTS update_blog_posts_updated_at ON public.blog_posts;
CREATE TRIGGER update_blog_posts_updated_at
  BEFORE UPDATE ON public.blog_posts
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

COMMIT;

-- ---------- check (read-only, run after COMMIT): every row should say ok = true ----------
SELECT 'table exists' AS check, to_regclass('public.blog_posts') IS NOT NULL AS ok
UNION ALL
SELECT 'row level security is on',
       (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.blog_posts'::regclass)
UNION ALL
SELECT 'public read policy exists (anon + authenticated, published only)',
       EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'blog_posts' AND cmd = 'SELECT'
                AND qual LIKE '%is_published%' AND qual LIKE '%published_at%')
UNION ALL
SELECT 'admin write policy exists (has_role admin)',
       EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'blog_posts' AND cmd = 'ALL'
                AND qual LIKE '%has_role%' AND qual LIKE '%admin%')
UNION ALL
SELECT 'anon cannot write',
       NOT has_table_privilege('anon', 'public.blog_posts', 'INSERT') AND NOT has_table_privilege('anon', 'public.blog_posts', 'UPDATE')
       AND NOT has_table_privilege('anon', 'public.blog_posts', 'DELETE');

-- ---------- revert (only if you want the blog gone; it deletes every article) ----------
-- BEGIN;
-- DROP TABLE IF EXISTS public.blog_posts;
-- COMMIT;
