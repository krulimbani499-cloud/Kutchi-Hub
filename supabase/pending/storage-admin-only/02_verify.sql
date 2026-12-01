-- Run after 01_policies.sql: every row with an ok value must show ok = true. It changes nothing: every write it tries (and the
-- helper policy and probe files it needs) is undone inside the script.
DROP TABLE IF EXISTS admin_only_check;
CREATE TEMP TABLE admin_only_check (n int GENERATED ALWAYS AS IDENTITY, check_name text, expected text, actual text, ok boolean);

DO $$
DECLARE
  v_admin uuid;
  who record;
  b text;
  can_upload boolean;
  changed bigint;
  deleted bigint;
  results jsonb := '[]'::jsonb;
  r jsonb;
  stranger_business boolean := false;
  admin_sees jsonb := '{}'::jsonb;
  seen bigint;
BEGIN
  SELECT user_id INTO v_admin FROM public.user_roles WHERE role = 'admin' LIMIT 1;
  IF v_admin IS NULL THEN RAISE EXCEPTION 'No admin found in user_roles'; END IF;
  PERFORM set_config('request.jwt.claim.sub', '', true);

  -- what an admin can SEE today, without any helper (deleting an old file needs this)
  FOREACH b IN ARRAY ARRAY['banner-images', 'category-icons'] LOOP
    PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
    SET LOCAL ROLE authenticated;
    SELECT count(*) INTO seen FROM storage.objects WHERE bucket_id = b;
    RESET ROLE;
    admin_sees := admin_sees || jsonb_build_object(b, seen);
  END LOOP;

  BEGIN  -- undone by the 'undo' error at the end
    CREATE POLICY zz_probe_read ON storage.objects FOR SELECT TO anon, authenticated USING (bucket_id IN ('banner-images', 'category-icons'));
    INSERT INTO storage.objects (bucket_id, name) VALUES ('banner-images', '__probe__'), ('category-icons', '__probe__');
    PERFORM set_config('storage.allow_delete_query', 'true', true);

    FOR who IN
      SELECT 1 AS sort, 'visitor' AS label, 'anon' AS role, '{"role":"anon"}' AS claims
      UNION ALL
      SELECT 2, 'signed-in stranger', 'authenticated', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text
      UNION ALL
      SELECT 3, 'admin', 'authenticated', json_build_object('sub', v_admin, 'role', 'authenticated')::text
      ORDER BY sort
    LOOP
      PERFORM set_config('request.jwt.claims', who.claims, true);
      EXECUTE format('SET LOCAL ROLE %I', who.role);
      FOREACH b IN ARRAY ARRAY['banner-images', 'category-icons'] LOOP
        can_upload := false;
        BEGIN
          INSERT INTO storage.objects (bucket_id, name) VALUES (b, '__probe_new__');
          can_upload := true;
          RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'undo';
        EXCEPTION
          WHEN insufficient_privilege THEN NULL;
          WHEN raise_exception THEN NULL;
        END;
        changed := 0;
        deleted := 0;
        BEGIN
          UPDATE storage.objects SET updated_at = now() WHERE bucket_id = b AND name = '__probe__';
          GET DIAGNOSTICS changed = ROW_COUNT;
          RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'undo';
        EXCEPTION
          WHEN insufficient_privilege THEN NULL;
          WHEN raise_exception THEN NULL;
        END;
        BEGIN
          DELETE FROM storage.objects WHERE bucket_id = b AND name = '__probe__';
          GET DIAGNOSTICS deleted = ROW_COUNT;
          RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'undo';
        EXCEPTION
          WHEN insufficient_privilege THEN NULL;
          WHEN raise_exception THEN NULL;
        END;
        results := results || jsonb_build_object('who', who.label, 'bucket', b, 'upload', can_upload, 'update', changed = 1, 'delete', deleted = 1);
      END LOOP;
      IF who.label = 'signed-in stranger' THEN
        BEGIN
          INSERT INTO storage.objects (bucket_id, name) VALUES ('business-photos', gen_random_uuid()::text || '/__probe__.jpg');
          stranger_business := true;
          RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'undo';
        EXCEPTION
          WHEN insufficient_privilege THEN NULL;
          WHEN raise_exception THEN NULL;
        END;
      END IF;
      RESET ROLE;
    END LOOP;
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'undo';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'undo' THEN RAISE; END IF;
  END;

  INSERT INTO admin_only_check (check_name, expected, actual, ok)
  SELECT 'no write policy on the two buckets without the admin check', '0', count(*)::text, count(*) = 0
    FROM pg_policies
   WHERE schemaname = 'storage' AND tablename = 'objects' AND cmd <> 'SELECT'
     AND (coalesce(qual, '') || coalesce(with_check, '')) ~ '(banner-images|category-icons)'
     AND NOT ((cmd = 'INSERT' OR coalesce(qual, '') ~ 'has_role') AND (with_check IS NULL OR with_check ~ 'has_role'));
  INSERT INTO admin_only_check (check_name, expected, actual, ok)
  SELECT 'old definitions saved for rollback', '6', count(*)::text, count(*) = 6 FROM policy_backup.storage_admin_only;
  INSERT INTO admin_only_check (check_name, expected, actual, ok)
  SELECT 'both buckets still public (pictures still load)', 'true, true', string_agg(public::text, ', ' ORDER BY id), bool_and(public) AND count(*) = 2
    FROM storage.buckets WHERE id IN ('banner-images', 'category-icons');

  FOR r IN SELECT * FROM jsonb_array_elements(results) LOOP
    FOR b IN SELECT unnest(ARRAY['upload', 'update', 'delete']) LOOP
      INSERT INTO admin_only_check (check_name, expected, actual, ok)
      VALUES (format('%s: %s in %s', r ->> 'who', b, r ->> 'bucket'),
              CASE WHEN r ->> 'who' = 'admin' THEN 'allowed' ELSE 'refused' END,
              CASE WHEN (r ->> b)::boolean THEN 'allowed' ELSE 'refused' END,
              (r ->> b)::boolean = (r ->> 'who' = 'admin'));
    END LOOP;
  END LOOP;

  INSERT INTO admin_only_check (check_name, expected, actual, ok)
  VALUES ('signed-in stranger: upload into somebody else''s business-photos folder', 'refused',
          CASE WHEN stranger_business THEN 'allowed' ELSE 'refused' END, NOT stranger_business);

  -- information only (reading rules are not changed by 01)
  FOREACH b IN ARRAY ARRAY['banner-images', 'category-icons'] LOOP
    INSERT INTO admin_only_check (check_name, expected, actual, ok)
    SELECT format('info: files in %s an admin can list (needed to delete an old file)', b), count(*)::text, admin_sees ->> b, NULL
      FROM storage.objects WHERE bucket_id = b;
  END LOOP;

  PERFORM set_config('request.jwt.claims', '', true);
  PERFORM set_config('storage.allow_delete_query', '', true);
END
$$;

SELECT n, check_name, expected, actual, ok FROM admin_only_check ORDER BY n;
