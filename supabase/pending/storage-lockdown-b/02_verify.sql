-- READ ONLY (changes no data and no policy). Run after 01_policies.sql: every row must show ok = true.
-- Acts as a visitor, a signed-in stranger, a real owner and a real admin, with the operation name the storage API sets for each
-- kind of request. Then run 03_verify_api.mjs, which makes the same checks through the real API.
DROP TABLE IF EXISTS storage_lockdown_check;
CREATE TEMP TABLE storage_lockdown_check (n int GENERATED ALWAYS AS IDENTITY, check_name text, expected text, actual text, ok boolean);

DO $$
DECLARE
  v_total bigint;
  v_public text[];       -- what should be signable, worked out here independently of the policy
  v_owner uuid;
  v_folder text;
  v_folder_files bigint;
  v_owned_files bigint;
  v_admin uuid;
  who record;
  op text;
  seen bigint;
  seen_folder bigint;
  got text[];
  missing bigint;
  extra bigint;
BEGIN
  SELECT count(*) INTO v_total FROM storage.objects WHERE bucket_id = 'business-photos';

  WITH pub AS (SELECT * FROM public.businesses WHERE status = 'published'),
  refs AS (
    SELECT id AS biz, featured_image AS name FROM pub
    UNION SELECT p.business_id, p.url FROM public.business_photos p JOIN pub ON pub.id = p.business_id
    UNION SELECT id, catalog_url FROM pub WHERE public.business_can_use_catalog(id)
    UNION SELECT pr.business_id, u
      FROM public.business_products pr
      JOIN pub ON pub.id = pr.business_id
      LEFT JOIN public.plans pl ON pl.id = pub.current_plan_id AND pl.is_active
      CROSS JOIN LATERAL unnest(pr.image_urls) AS u
     WHERE pr.active AND pub.show_products IS DISTINCT FROM false AND pl.max_products IS DISTINCT FROM 0
  )
  SELECT coalesce(array_agg(DISTINCT o.name), '{}') INTO v_public
    FROM storage.objects o JOIN refs r ON r.name = o.name AND r.biz::text = split_part(o.name, '/', 1)
   WHERE o.bucket_id = 'business-photos';

  INSERT INTO storage_lockdown_check (check_name, expected, actual, ok)
  SELECT 'bucket is private', 'public = false', 'public = ' || public, NOT public FROM storage.buckets WHERE id = 'business-photos';
  INSERT INTO storage_lockdown_check (check_name, expected, actual, ok)
  SELECT 'whole-bucket read policy is gone', '0', count(*)::text, count(*) = 0
    FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'Public read business photos';
  INSERT INTO storage_lockdown_check (check_name, expected, actual, ok)
  SELECT 'policies: sign, owner read, insert, update, delete', '5', count(*)::text, count(*) = 5
    FROM pg_policies
   WHERE schemaname = 'storage' AND tablename = 'objects'
     AND policyname IN ('Sign links to files of published businesses', 'Owners and admins read business photos',
                        'Owners insert business photos', 'Owners update business photos', 'Owners delete business photos');

  PERFORM set_config('request.jwt.claim.sub', '', true);
  FOR who IN
    SELECT 'visitor' AS label, 'anon' AS role, '{"role":"anon"}' AS claims
    UNION ALL
    SELECT 'signed-in stranger', 'authenticated', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text
  LOOP
    PERFORM set_config('request.jwt.claims', who.claims, true);

    FOREACH op IN ARRAY ARRAY['storage.object.list', 'storage.object.list_v2', 'storage.object.get_authenticated',
                              'storage.object.info', 'storage.object.delete_many', ''] LOOP
      EXECUTE format('SET LOCAL ROLE %I', who.role);
      PERFORM set_config('storage.operation', op, true);
      SELECT count(*) INTO seen FROM storage.objects WHERE bucket_id = 'business-photos';
      RESET ROLE;
      INSERT INTO storage_lockdown_check (check_name, expected, actual, ok)
      VALUES (who.label || ': rows visible to "' || coalesce(nullif(op, ''), 'no operation') || '"', '0', seen::text, seen = 0);
    END LOOP;

    -- the API's own list function
    EXECUTE format('SET LOCAL ROLE %I', who.role);
    PERFORM set_config('storage.operation', 'storage.object.list', true);
    SELECT count(*) INTO seen FROM storage.search('', 'business-photos', 1000);
    RESET ROLE;
    INSERT INTO storage_lockdown_check (check_name, expected, actual, ok)
    VALUES (who.label || ': storage.search() of the bucket root', '0', seen::text, seen = 0);

    FOREACH op IN ARRAY ARRAY['storage.object.sign', 'storage.object.sign_many'] LOOP
      EXECUTE format('SET LOCAL ROLE %I', who.role);
      PERFORM set_config('storage.operation', op, true);
      SELECT coalesce(array_agg(name), '{}') INTO got FROM storage.objects WHERE bucket_id = 'business-photos';
      RESET ROLE;
      SELECT count(*) INTO missing FROM unnest(v_public) AS x WHERE x <> ALL (got);
      SELECT count(*) INTO extra FROM unnest(got) AS x WHERE x <> ALL (v_public);
      INSERT INTO storage_lockdown_check (check_name, expected, actual, ok)
      VALUES (who.label || ': "' || op || '" allows exactly the published files',
              cardinality(v_public) || ' files, 0 missing, 0 extra (of ' || v_total || ')',
              cardinality(got) || ' files, ' || missing || ' missing, ' || extra || ' extra',
              missing = 0 AND extra = 0 AND cardinality(v_public) > 0);
    END LOOP;
  END LOOP;

  -- a real owner (not an admin) who has files
  SELECT b.owner_id, b.id::text INTO v_owner, v_folder
    FROM public.businesses b
   WHERE b.owner_id IS NOT NULL
     AND NOT public.has_role(b.owner_id, 'admin')
     AND EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id = 'business-photos' AND (storage.foldername(o.name))[1] = b.id::text)
   ORDER BY b.created_at
   LIMIT 1;
  IF v_owner IS NULL THEN
    INSERT INTO storage_lockdown_check (check_name, expected, actual, ok)
    VALUES ('owner checks', 'a non-admin owner with files', 'none found: check by hand in the dashboard', NULL);
  ELSE
    SELECT count(*) INTO v_folder_files FROM storage.objects o
     WHERE o.bucket_id = 'business-photos' AND (storage.foldername(o.name))[1] = v_folder;
    SELECT count(*) INTO v_owned_files FROM storage.objects o
     WHERE o.bucket_id = 'business-photos'
       AND (storage.foldername(o.name))[1] IN (SELECT b.id::text FROM public.businesses b WHERE b.owner_id = v_owner);
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    PERFORM set_config('storage.operation', 'storage.object.list', true);
    SELECT count(*) INTO seen FROM storage.objects WHERE bucket_id = 'business-photos';
    SELECT count(*) INTO seen_folder FROM storage.objects o
     WHERE o.bucket_id = 'business-photos' AND (storage.foldername(o.name))[1] = v_folder;
    RESET ROLE;
    INSERT INTO storage_lockdown_check (check_name, expected, actual, ok)
    VALUES ('owner: reads own folder', v_folder_files::text, seen_folder::text, seen_folder = v_folder_files AND seen_folder > 0);
    INSERT INTO storage_lockdown_check (check_name, expected, actual, ok)
    VALUES ('owner: lists only files of own businesses', v_owned_files::text, seen::text, seen = v_owned_files);
  END IF;

  SELECT user_id INTO v_admin FROM public.user_roles WHERE role = 'admin' LIMIT 1;
  IF v_admin IS NULL THEN
    INSERT INTO storage_lockdown_check (check_name, expected, actual, ok) VALUES ('admin check', 'an admin in user_roles', 'none found', NULL);
  ELSE
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    PERFORM set_config('storage.operation', 'storage.object.list', true);
    SELECT count(*) INTO seen FROM storage.objects WHERE bucket_id = 'business-photos';
    RESET ROLE;
    INSERT INTO storage_lockdown_check (check_name, expected, actual, ok)
    VALUES ('admin: sees every file', v_total::text, seen::text, seen = v_total);
  END IF;

  PERFORM set_config('request.jwt.claims', '', true);
  PERFORM set_config('storage.operation', '', true);
END
$$;

SELECT n, check_name, expected, actual, ok FROM storage_lockdown_check ORDER BY n;
