-- ============================================================================
-- TRAVEL PACKAGES - STEP 2 of 3: the picture bucket 'travel-images'
--
-- A PUBLIC bucket (pictures are shown on kutchihub.com/travel with a plain address, like banner-images), so anybody can read;
-- only admin + travel_admin can upload, replace or delete. Same shape as the banner-images bucket.
-- The app uploads WebP pictures of at most 1600 px (compressed in the browser first) to <package id>/<random>.webp; the bucket itself
-- also refuses anything over 5 MB or that is not a JPG / PNG / WebP picture.
-- Needs the role travel_admin (supabase/pending/travel-admin). IDEMPOTENT. STATUS: NOT APPLIED.
-- ============================================================================
BEGIN;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_enum WHERE enumtypid = 'public.app_role'::regtype AND enumlabel = 'travel_admin') THEN
    RAISE EXCEPTION 'The role travel_admin does not exist yet: run supabase/pending/travel-admin/01_add_travel_admin_role.sql first';
  END IF;
END $$;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('travel-images', 'travel-images', true, 5242880, ARRAY['image/webp', 'image/jpeg', 'image/png'])
ON CONFLICT (id) DO UPDATE
  SET public = true,
      file_size_limit = 5242880,
      allowed_mime_types = ARRAY['image/webp', 'image/jpeg', 'image/png'];

DROP POLICY IF EXISTS "Public read travel images" ON storage.objects;
CREATE POLICY "Public read travel images"
  ON storage.objects FOR SELECT
  TO anon, authenticated
  USING (bucket_id = 'travel-images');

DROP POLICY IF EXISTS "Travel staff insert travel images" ON storage.objects;
CREATE POLICY "Travel staff insert travel images"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'travel-images'
    AND ((SELECT public.has_role((SELECT auth.uid()), 'admin')) OR (SELECT public.has_role((SELECT auth.uid()), 'travel_admin')))
  );

DROP POLICY IF EXISTS "Travel staff update travel images" ON storage.objects;
CREATE POLICY "Travel staff update travel images"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'travel-images'
    AND ((SELECT public.has_role((SELECT auth.uid()), 'admin')) OR (SELECT public.has_role((SELECT auth.uid()), 'travel_admin')))
  );

DROP POLICY IF EXISTS "Travel staff delete travel images" ON storage.objects;
CREATE POLICY "Travel staff delete travel images"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'travel-images'
    AND ((SELECT public.has_role((SELECT auth.uid()), 'admin')) OR (SELECT public.has_role((SELECT auth.uid()), 'travel_admin')))
  );

COMMIT;
