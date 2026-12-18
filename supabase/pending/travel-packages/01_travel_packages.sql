-- ============================================================================
-- TRAVEL PACKAGES - STEP 1 of 3: the table, its rules (RLS) and the updated_at trigger
--
-- Holiday packages that the travel partner (role travel_admin) and the admins add and edit, and that show on kutchihub.com/travel.
-- Run the files of this folder in order: 01, 02, 03, then 04 (verify). 05 is only for undoing.
-- Needs: the role 'travel_admin' (supabase/pending/travel-admin/01 + 02 first), public.has_role(), public.update_updated_at_column().
-- IDEMPOTENT: safe to run more than once. STATUS: NOT APPLIED.
--
-- WHO MAY DO WHAT
--   read    anon + signed-in visitors: ONLY rows with is_published = true AND (valid_until is empty or today / a later day, India time).
--           admin + travel_admin: every row (drafts and expired ones too).
--   insert / update / delete   admin + travel_admin only.
--   Nobody else (no other table, no other role) gets anything from this file.
-- ============================================================================
BEGIN;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_enum WHERE enumtypid = 'public.app_role'::regtype AND enumlabel = 'travel_admin') THEN
    RAISE EXCEPTION 'The role travel_admin does not exist yet: run supabase/pending/travel-admin/01_add_travel_admin_role.sql first';
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.travel_packages (
  id                uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  slug              text        NOT NULL UNIQUE,                       -- the address: /travel/package/<slug>
  title             text        NOT NULL,
  destination       text        NOT NULL,                              -- also pre-fills "To city" of the enquiry form
  duration_days     integer     NOT NULL,
  duration_nights   integer     NOT NULL,
  price_from        integer,                                           -- rupees; empty = "Price on request"
  short_description text,                                              -- the card on /travel and the page's search-result text
  details           text,                                              -- itinerary / inclusions / exclusions: plain text, "- " lines become bullets
  cover_image_url   text,
  gallery_urls      text[]      NOT NULL DEFAULT '{}',                 -- at most 6
  is_published      boolean     NOT NULL DEFAULT false,
  sort_order        integer     NOT NULL DEFAULT 0,                    -- smaller first
  valid_until       date,                                              -- empty = no end date
  created_by        uuid        DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT travel_packages_slug_fmt        CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(slug) BETWEEN 2 AND 100),
  CONSTRAINT travel_packages_title_len       CHECK (char_length(btrim(title)) BETWEEN 2 AND 120),
  CONSTRAINT travel_packages_destination_len CHECK (char_length(btrim(destination)) BETWEEN 2 AND 80),
  CONSTRAINT travel_packages_days_range      CHECK (duration_days BETWEEN 1 AND 90),
  CONSTRAINT travel_packages_nights_range    CHECK (duration_nights BETWEEN 0 AND 90),
  CONSTRAINT travel_packages_price_range     CHECK (price_from IS NULL OR price_from BETWEEN 0 AND 100000000),
  CONSTRAINT travel_packages_short_len       CHECK (short_description IS NULL OR char_length(short_description) <= 300),
  CONSTRAINT travel_packages_details_len     CHECK (details IS NULL OR char_length(details) <= 20000),
  CONSTRAINT travel_packages_gallery_max     CHECK (cardinality(gallery_urls) <= 6)
);

COMMENT ON TABLE public.travel_packages IS
  'Holiday packages shown on kutchihub.com/travel. Managed by travel_admin + admin; the public sees only published, not expired rows.';

CREATE INDEX IF NOT EXISTS travel_packages_public_idx ON public.travel_packages (is_published, sort_order, created_at DESC);

DROP TRIGGER IF EXISTS update_travel_packages_updated_at ON public.travel_packages;
CREATE TRIGGER update_travel_packages_updated_at
  BEFORE UPDATE ON public.travel_packages
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ---- Row level security -------------------------------------------------------------------------------------------------------
ALTER TABLE public.travel_packages ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.travel_packages FROM PUBLIC, anon, authenticated;
GRANT SELECT                         ON public.travel_packages TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.travel_packages TO authenticated;
GRANT ALL                            ON public.travel_packages TO service_role;

-- Public: only what is published and not past its end date (India time). No has_role() here on purpose: a signed-out visitor must
-- never depend on a function they may not run.
DROP POLICY IF EXISTS "public can read live travel packages" ON public.travel_packages;
CREATE POLICY "public can read live travel packages"
  ON public.travel_packages FOR SELECT
  TO anon, authenticated
  USING (
    is_published = true
    AND (valid_until IS NULL OR valid_until >= (now() AT TIME ZONE 'Asia/Kolkata')::date)
  );

-- Staff: every row.
DROP POLICY IF EXISTS "travel staff can read all travel packages" ON public.travel_packages;
CREATE POLICY "travel staff can read all travel packages"
  ON public.travel_packages FOR SELECT
  TO authenticated
  USING (
    (SELECT public.has_role((SELECT auth.uid()), 'admin'))
    OR (SELECT public.has_role((SELECT auth.uid()), 'travel_admin'))
  );

DROP POLICY IF EXISTS "travel staff can add travel packages" ON public.travel_packages;
CREATE POLICY "travel staff can add travel packages"
  ON public.travel_packages FOR INSERT
  TO authenticated
  WITH CHECK (
    ((SELECT public.has_role((SELECT auth.uid()), 'admin')) OR (SELECT public.has_role((SELECT auth.uid()), 'travel_admin')))
    AND (created_by IS NULL OR created_by = (SELECT auth.uid()))
  );

DROP POLICY IF EXISTS "travel staff can edit travel packages" ON public.travel_packages;
CREATE POLICY "travel staff can edit travel packages"
  ON public.travel_packages FOR UPDATE
  TO authenticated
  USING (
    (SELECT public.has_role((SELECT auth.uid()), 'admin'))
    OR (SELECT public.has_role((SELECT auth.uid()), 'travel_admin'))
  )
  WITH CHECK (
    (SELECT public.has_role((SELECT auth.uid()), 'admin'))
    OR (SELECT public.has_role((SELECT auth.uid()), 'travel_admin'))
  );

DROP POLICY IF EXISTS "travel staff can delete travel packages" ON public.travel_packages;
CREATE POLICY "travel staff can delete travel packages"
  ON public.travel_packages FOR DELETE
  TO authenticated
  USING (
    (SELECT public.has_role((SELECT auth.uid()), 'admin'))
    OR (SELECT public.has_role((SELECT auth.uid()), 'travel_admin'))
  );

COMMIT;
