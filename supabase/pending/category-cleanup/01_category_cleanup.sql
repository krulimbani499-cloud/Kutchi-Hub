-- ============================================================================
-- CATEGORY CLEAN-UP (AdSense "low value content": duplicate / misspelt categories make thin, repeated pages)
--
--   A. SPELLING  (the page address changes, so the old address is sent on with a 301 by the site code:
--                 src/lib/renamed-categories.ts)
--        pacaging            "PACAGING"              -> packaging            "Packaging"            (2 listings)
--        air-recever         "AIR RECEVER"           -> air-receiver         "Air Receiver"         (0 listings)
--        fashion-accesiores  "Fashion Accessories."  -> fashion-accessories  "Fashion Accessories"  (1 listing; the trailing dot is removed too)
--
--   B. MERGES    (every listing / banner of the SOURCE moves to the TARGET, then the SOURCE row is deleted)
--        petrolpump               -> petrol-pump                            (source 0 listings, target 2)
--        electrician              -> electricians                           (0, 2)
--        pharma-company           -> pharmaceutical-company                 (0, 0)
--        mutual-fund-investment   -> mutual-funds                           (1, 0)   <- the one listing moves
--        saw-mill-wooden          -> saw-mill                               (0, 6)
--        steel-fabrication        -> steel-fabrication-and-ms-fabrication   (0, 1)
--      The names / slugs of the targets are NOT changed.
--
--   NOT done here (on purpose): the other categories with no listing are NOT deleted (the website already hides empty categories from the
--   lists, the menu and the sitemap, and marks their page noindex), and the "suspected duplicates" are NOT merged: decide those yourself.
--   Emojis are NOT stored in the database (the site picks them from the category name in src/components/business/CategoryGrid.tsx), so
--   there is nothing to fix in SQL for them.
--
-- Safe to run twice: a rename or merge whose source no longer exists is skipped, and nothing is renamed onto an address that is taken.
-- Run it in the Supabase SQL editor. It changes data. The last query (after COMMIT) is a read-only check: every row should say ok = true.
--
-- STATUS: NOT APPLIED. Revert: a rename can be undone by hand (UPDATE public.categories SET slug = '<old>', name = '<old name>' WHERE slug = '<new>');
-- a MERGE is NOT reversible (the source row is deleted).
-- Take a backup first if you want to be able to undo it:
--   CREATE TABLE public._categories_backup_20261225 AS SELECT * FROM public.categories;
--   CREATE TABLE public._businesses_category_backup_20261225 AS SELECT id, category_id FROM public.businesses;
-- ============================================================================
BEGIN;

-- ---------- A. spelling ----------
DO $$
DECLARE
  r record;
  v_id uuid;
BEGIN
  FOR r IN
    SELECT * FROM (VALUES
      ('pacaging',           'packaging',           'Packaging'),
      ('air-recever',        'air-receiver',        'Air Receiver'),
      ('fashion-accesiores', 'fashion-accessories', 'Fashion Accessories')
    ) AS t(old_slug, new_slug, new_name)
  LOOP
    SELECT id INTO v_id FROM public.categories WHERE slug = r.old_slug;
    IF v_id IS NULL THEN
      RAISE NOTICE 'rename % skipped: no category with this slug (already done?)', r.old_slug;
    ELSIF EXISTS (SELECT 1 FROM public.categories WHERE slug = r.new_slug) THEN
      RAISE NOTICE 'rename % skipped: the slug % is already used by another category', r.old_slug, r.new_slug;
    ELSE
      UPDATE public.categories SET slug = r.new_slug, name = r.new_name, updated_at = now() WHERE id = v_id;
      RAISE NOTICE 'renamed % -> % (%)', r.old_slug, r.new_slug, r.new_name;
    END IF;
  END LOOP;
END $$;

-- ---------- B. merges ----------
DO $$
DECLARE
  r record;
  v_src uuid;
  v_dst uuid;
  v_moved int;
BEGIN
  FOR r IN
    SELECT * FROM (VALUES
      ('petrolpump',             'petrol-pump'),
      ('electrician',            'electricians'),
      ('pharma-company',         'pharmaceutical-company'),
      ('mutual-fund-investment', 'mutual-funds'),
      ('saw-mill-wooden',        'saw-mill'),
      ('steel-fabrication',      'steel-fabrication-and-ms-fabrication')
    ) AS t(src_slug, dst_slug)
  LOOP
    SELECT id INTO v_src FROM public.categories WHERE slug = r.src_slug;
    SELECT id INTO v_dst FROM public.categories WHERE slug = r.dst_slug;
    IF v_src IS NULL THEN
      RAISE NOTICE 'merge % skipped: source does not exist (already done?)', r.src_slug;
      CONTINUE;
    END IF;
    IF v_dst IS NULL THEN
      RAISE NOTICE 'merge % skipped: target % does not exist, nothing was changed', r.src_slug, r.dst_slug;
      CONTINUE;
    END IF;

    UPDATE public.businesses SET category_id = v_dst WHERE category_id = v_src;
    GET DIAGNOSTICS v_moved = ROW_COUNT;

    UPDATE public.banner_ads SET category_id = v_dst WHERE category_id = v_src;
    UPDATE public.categories SET parent_id = v_dst WHERE parent_id = v_src;
    -- search_leads comes from supabase/pending/search-leads (may not be installed yet)
    IF to_regclass('public.search_leads') IS NOT NULL THEN
      EXECUTE 'UPDATE public.search_leads SET category_id = $1 WHERE category_id = $2' USING v_dst, v_src;
    END IF;

    DELETE FROM public.categories WHERE id = v_src;
    RAISE NOTICE 'merged % -> % (% businesses moved)', r.src_slug, r.dst_slug, v_moved;
  END LOOP;
END $$;

COMMIT;

-- ---------- check (read-only, run after COMMIT): every row should say ok = true ----------
SELECT 'old spellings are gone' AS check,
       NOT EXISTS (SELECT 1 FROM public.categories WHERE slug IN ('pacaging', 'air-recever', 'fashion-accesiores')) AS ok
UNION ALL
SELECT 'new spellings exist',
       (SELECT count(*) FROM public.categories WHERE slug IN ('packaging', 'air-receiver', 'fashion-accessories')) = 3
UNION ALL
SELECT 'merged sources are gone',
       NOT EXISTS (SELECT 1 FROM public.categories WHERE slug IN ('petrolpump', 'electrician', 'pharma-company', 'mutual-fund-investment', 'saw-mill-wooden', 'steel-fabrication'))
UNION ALL
SELECT 'no business points at a missing category',
       NOT EXISTS (SELECT 1 FROM public.businesses b LEFT JOIN public.categories c ON c.id = b.category_id WHERE c.id IS NULL);
