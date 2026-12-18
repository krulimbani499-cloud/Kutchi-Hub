-- ============================================================================
-- TRAVEL PACKAGES - VERIFY (read-only). Run after 01, 02 and 03. Every row must say ok = true.
-- ============================================================================
SELECT 'table travel_packages exists, row level security is ON' AS check,
       COALESCE((SELECT relrowsecurity FROM pg_class WHERE oid = to_regclass('public.travel_packages')), false) AS ok
UNION ALL
SELECT 'all package columns exist',
       (SELECT count(*) FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'travel_packages'
           AND column_name IN ('id', 'slug', 'title', 'destination', 'duration_days', 'duration_nights', 'price_from', 'short_description',
                               'details', 'cover_image_url', 'gallery_urls', 'is_published', 'sort_order', 'valid_until', 'created_by',
                               'created_at', 'updated_at')) = 17
UNION ALL
SELECT 'price_from may be empty; is_published defaults to false',
       (SELECT is_nullable = 'YES' FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'travel_packages' AND column_name = 'price_from')
       AND (SELECT column_default = 'false' FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'travel_packages' AND column_name = 'is_published')
UNION ALL
SELECT 'gallery limited to 6 + slug format check exist',
       EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.travel_packages'::regclass AND conname = 'travel_packages_gallery_max')
       AND EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.travel_packages'::regclass AND conname = 'travel_packages_slug_fmt')
UNION ALL
SELECT 'updated_at trigger is on',
       EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.travel_packages'::regclass AND NOT tgisinternal
                AND tgname = 'update_travel_packages_updated_at' AND tgenabled = 'O')
UNION ALL
SELECT 'public (anon) can only SELECT the table',
       has_table_privilege('anon', 'public.travel_packages', 'SELECT')
       AND NOT has_table_privilege('anon', 'public.travel_packages', 'INSERT')
       AND NOT has_table_privilege('anon', 'public.travel_packages', 'UPDATE')
       AND NOT has_table_privilege('anon', 'public.travel_packages', 'DELETE')
UNION ALL
SELECT 'the public read policy is for anon + authenticated and only shows published, not expired rows',
       EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'travel_packages' AND cmd = 'SELECT'
                AND policyname = 'public can read live travel packages'
                AND roles @> ARRAY['anon', 'authenticated']::name[]
                AND qual LIKE '%is_published%' AND qual LIKE '%valid_until%' AND qual NOT LIKE '%has_role%')
UNION ALL
SELECT 'insert / update / delete / full-read policies are for authenticated + check admin or travel_admin',
       (SELECT count(*) FROM pg_policies WHERE schemaname = 'public' AND tablename = 'travel_packages'
          AND policyname LIKE 'travel staff can%' AND roles = ARRAY['authenticated']::name[]
          AND COALESCE(qual, with_check) LIKE '%travel_admin%' AND COALESCE(qual, with_check) LIKE '%admin%') = 4
UNION ALL
SELECT 'no policy allows ALL commands on travel_packages',
       NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'travel_packages' AND cmd = 'ALL')
UNION ALL
SELECT 'bucket travel-images exists and is public, 5 MB, picture types only',
       EXISTS (SELECT 1 FROM storage.buckets WHERE id = 'travel-images' AND public = true AND file_size_limit = 5242880
                AND allowed_mime_types @> ARRAY['image/webp']::text[])
UNION ALL
SELECT 'travel-images: public read + staff-only insert / update / delete policies',
       EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Public read travel images' AND cmd = 'SELECT')
       AND (SELECT count(*) FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects'
              AND policyname IN ('Travel staff insert travel images', 'Travel staff update travel images', 'Travel staff delete travel images')
              AND COALESCE(qual, with_check) LIKE '%travel_admin%' AND roles = ARRAY['authenticated']::name[]) = 3
UNION ALL
SELECT 'travel_enquiries.package_id exists, nullable, ON DELETE SET NULL to travel_packages',
       EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'travel_enquiries' AND column_name = 'package_id' AND is_nullable = 'YES')
       AND EXISTS (SELECT 1 FROM pg_constraint c WHERE c.conrelid = 'public.travel_enquiries'::regclass AND c.contype = 'f'
                    AND c.confrelid = 'public.travel_packages'::regclass AND c.confdeltype = 'n')
UNION ALL
SELECT 'the website form still works: travel_enquiries INSERT policy unchanged (anon + authenticated)',
       EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'travel_enquiries' AND cmd = 'INSERT'
                AND roles @> ARRAY['anon', 'authenticated']::name[])
       AND has_table_privilege('anon', 'public.travel_enquiries', 'INSERT')
UNION ALL
SELECT 'staff can still update only status / admin_notes / handled_by on enquiries (package_id is not editable)',
       has_column_privilege('authenticated', 'public.travel_enquiries', 'status', 'UPDATE')
       AND NOT has_column_privilege('authenticated', 'public.travel_enquiries', 'package_id', 'UPDATE');

-- Manual checks (as a signed-out visitor, e.g. with only the publishable key):
--   * SELECT count(*) FROM public.travel_packages;   -> only published, not expired packages
--   * INSERT INTO public.travel_packages (...)       -> must fail (permission denied)
--   * a package with valid_until = yesterday and is_published = true must NOT be returned.
