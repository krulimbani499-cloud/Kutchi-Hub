-- Undo option B: the storage policies exactly as before 01_policies.sql (which checks the old policy against the repo before
-- dropping it), and the helper function removed. No other policy was changed. Safe to run twice.
BEGIN;

DROP POLICY IF EXISTS "Public read business photos" ON storage.objects;
CREATE POLICY "Public read business photos"
  ON storage.objects FOR SELECT
  TO anon, authenticated
  USING (bucket_id = 'business-photos');

DROP POLICY IF EXISTS "Sign links to files of published businesses" ON storage.objects;
DROP POLICY IF EXISTS "Owners and admins read business photos" ON storage.objects;
DROP FUNCTION IF EXISTS public.business_file_is_public(text);

COMMIT;
