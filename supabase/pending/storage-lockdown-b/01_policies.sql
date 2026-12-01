-- ============================================================================
-- OPTION B. RULE for the business-photos bucket:
--   visitors (and signed-in people on other people's files): may only ask for a signed link to a file that a PUBLISHED business
--     shows: gallery photo, cover, picture of a product in a visible Products section, or its PDF catalog (plan permitting).
--     No listing, no info, no direct download, nothing about other files.
--   owners: read the files in their own business folder; admins: all.   Upload / replace / delete policies are not touched.
--
-- Needs NO code change: the site signs links from the browser (and /photo signs with the public key) exactly as it does today.
--
-- All or nothing: if anything is not as expected, an error is raised and NOTHING changes. Safe to run twice.
-- Note: links that visitors signed BEFORE this stays valid until the expiry THEY chose (the storage API accepts years), until the
-- file is deleted. That is true today and cannot be undone by any policy.
-- Undo: 99_rollback.sql
-- ============================================================================
BEGIN;

-- 1. Preflight.
DO $$
DECLARE
  p record;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'business-photos' AND public = false) THEN
    RAISE EXCEPTION 'Bucket business-photos is missing or PUBLIC (a public bucket ignores read policies). Nothing changed.';
  END IF;
  IF NOT (SELECT c.relrowsecurity FROM pg_class c WHERE c.oid = 'storage.objects'::regclass) THEN
    RAISE EXCEPTION 'Row level security is off on storage.objects. Nothing changed.';
  END IF;
  IF to_regprocedure('storage.allow_any_operation(text[])') IS NULL OR to_regprocedure('storage.operation()') IS NULL THEN
    RAISE EXCEPTION 'storage.allow_any_operation() is not available in this project. Nothing changed.';
  END IF;
  IF to_regprocedure('public.business_can_use_catalog(uuid)') IS NULL THEN
    RAISE EXCEPTION 'public.business_can_use_catalog() is missing (supabase/pending/catalog-gold-only). Nothing changed.';
  END IF;

  SELECT permissive, cmd, qual, ARRAY(SELECT r::text FROM unnest(roles) AS r ORDER BY 1) AS roles
    INTO p
    FROM pg_policies
   WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Public read business photos';
  IF FOUND THEN
    IF p.permissive <> 'PERMISSIVE' OR p.cmd <> 'SELECT' OR p.roles <> ARRAY['anon', 'authenticated']
       OR p.qual IS DISTINCT FROM '(bucket_id = ''business-photos''::text)' THEN
      RAISE EXCEPTION '"Public read business photos" differs from the repo (% % % %), so the rollback would not restore it exactly. Nothing changed: send the result of 00_inspect.sql.',
        p.permissive, p.cmd, p.roles, p.qual;
    END IF;
  ELSIF NOT EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Owners and admins read business photos'
  ) THEN
    RAISE EXCEPTION 'Neither the old read policy nor the new ones exist: the live policies differ from the repo. Nothing changed: send the result of 00_inspect.sql.';
  END IF;
END
$$;

-- 2. "Does a published business show exactly this file?"  The file name starts with the business id, and only THAT business's
--    records count. SECURITY DEFINER: the answer must not depend on what the caller may read. Mirrors the business page:
--      catalog  : only while the plan includes it (business_can_use_catalog)
--      products : only an active product, while the section is switched on and the plan allows products (an inactive, unreadable
--                 plan hides nothing, as on the page)
CREATE OR REPLACE FUNCTION public.business_file_is_public(_name text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.businesses b
    WHERE b.id = CASE WHEN split_part(_name, '/', 1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                      THEN split_part(_name, '/', 1)::uuid END
      AND b.status = 'published'
      AND (
        b.featured_image = _name
        OR EXISTS (SELECT 1 FROM public.business_photos ph WHERE ph.business_id = b.id AND ph.url = _name)
        OR (b.catalog_url = _name AND public.business_can_use_catalog(b.id))
        OR (
          b.show_products IS DISTINCT FROM false
          AND NOT EXISTS (SELECT 1 FROM public.plans pl WHERE pl.id = b.current_plan_id AND pl.is_active AND pl.max_products = 0)
          AND EXISTS (SELECT 1 FROM public.business_products pr WHERE pr.business_id = b.id AND pr.active AND _name = ANY (pr.image_urls))
        )
      )
  )
$$;
REVOKE ALL ON FUNCTION public.business_file_is_public(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.business_file_is_public(text) TO anon, authenticated;

-- 3. Owners (own folder, whatever the status or plan) and admins read. Upload, delete and their own listing need this.
DROP POLICY IF EXISTS "Owners and admins read business photos" ON storage.objects;
CREATE POLICY "Owners and admins read business photos"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'business-photos'
    AND (
      public.has_role(auth.uid(), 'admin')
      OR EXISTS (
        SELECT 1 FROM public.businesses b
        WHERE b.id::text = (storage.foldername(storage.objects.name))[1]
          AND b.owner_id = auth.uid()
      )
    )
  );

-- 4. Everybody else: sign a link to a public file, nothing more. (Listing, info and download are other operations.)
DROP POLICY IF EXISTS "Sign links to files of published businesses" ON storage.objects;
CREATE POLICY "Sign links to files of published businesses"
  ON storage.objects FOR SELECT
  TO anon, authenticated
  USING (
    bucket_id = 'business-photos'
    AND storage.allow_any_operation(ARRAY['storage.object.sign', 'storage.object.sign_many'])
    AND public.business_file_is_public(name)
  );

-- 5. The whole-bucket read goes.
DROP POLICY IF EXISTS "Public read business photos" ON storage.objects;

-- 6. Proof before committing, as a visitor and as a signed-in stranger: nothing to list; signing sees some files, none of them
--    outside published businesses. Any other policy that still opens the bucket stops the whole migration here.
DO $$
DECLARE
  who record;
  listed bigint;
  signable bigint;
  signable_unpublished bigint;
  published uuid[];
BEGIN
  SELECT coalesce(array_agg(id), '{}') INTO published FROM public.businesses WHERE status = 'published';
  PERFORM set_config('request.jwt.claim.sub', '', true);
  FOR who IN
    SELECT 'anon' AS role, '{"role":"anon"}' AS claims
    UNION ALL
    SELECT 'authenticated', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text
  LOOP
    PERFORM set_config('request.jwt.claims', who.claims, true);
    EXECUTE format('SET LOCAL ROLE %I', who.role);
    PERFORM set_config('storage.operation', 'storage.object.list', true);
    SELECT count(*) INTO listed FROM storage.objects WHERE bucket_id = 'business-photos';
    PERFORM set_config('storage.operation', 'storage.object.sign', true);
    SELECT count(*), count(*) FILTER (WHERE NOT EXISTS (SELECT 1 FROM unnest(published) AS id WHERE id::text = split_part(o.name, '/', 1)))
      INTO signable, signable_unpublished
      FROM storage.objects o WHERE o.bucket_id = 'business-photos';
    RESET ROLE;
    IF listed > 0 OR signable_unpublished > 0 OR (signable = 0 AND cardinality(published) > 0) THEN
      RAISE EXCEPTION 'Check failed for %: lists % files, may sign % (% of them outside published businesses). Nothing changed: send the result of 00_inspect.sql.',
        who.role, listed, signable, signable_unpublished;
    END IF;
  END LOOP;
  PERFORM set_config('request.jwt.claims', '', true);
  PERFORM set_config('storage.operation', '', true);
END
$$;

COMMIT;
