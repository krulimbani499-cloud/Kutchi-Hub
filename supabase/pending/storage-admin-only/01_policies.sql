-- ============================================================================
-- URGENT. Today six policies on storage.objects check only the bucket, so ANY signed-in person can add, replace or delete the
-- home page banners (banner-images) and category icons (category-icons).
-- RULE after this file: only admins write to these two buckets.
--
-- How the six are found: write policies whose condition is nothing but  bucket_id = 'banner-images'  or  'category-icons'
-- (whatever their names are). Exactly one per bucket for INSERT, UPDATE and DELETE is expected. Each is recreated under the SAME
-- name, for signed-in users, with  public.has_role(auth.uid(), 'admin')  added (INSERT has only WITH CHECK, DELETE only USING,
-- UPDATE both). The old definitions are saved in policy_backup.storage_admin_only for 99_rollback.sql.
-- Not touched: reading (both buckets stay public), business-photos, and the files.
--
-- All or nothing: if anything is not as expected, or anyone but an admin can still write afterwards, an error is raised and
-- NOTHING changes. Safe to run twice. No code change or deploy is needed.
-- ============================================================================
BEGIN;

CREATE SCHEMA IF NOT EXISTS policy_backup;          -- not exposed through the API; no access for visitors or users
REVOKE ALL ON SCHEMA policy_backup FROM PUBLIC, anon, authenticated;
CREATE TABLE IF NOT EXISTS policy_backup.storage_admin_only (
  policyname text PRIMARY KEY,
  permissive text NOT NULL,
  roles text[] NOT NULL,
  cmd text NOT NULL,
  qual text,
  with_check text,
  saved_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE policy_backup.storage_admin_only ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON policy_backup.storage_admin_only FROM PUBLIC, anon, authenticated;

DO $$
DECLARE
  p record;
  found int;
  done int;
  bucket text;
  condition text;
  statement text;
BEGIN
  IF to_regprocedure('public.has_role(uuid, public.app_role)') IS NULL THEN
    RAISE EXCEPTION 'public.has_role(uuid, app_role) is missing. Nothing changed.';
  END IF;

  CREATE TEMP TABLE open_policies ON COMMIT DROP AS
  SELECT policyname::text, permissive::text, roles::text[] AS roles, cmd::text, qual::text, with_check::text,
         CASE WHEN coalesce(qual, with_check) = '(bucket_id = ''banner-images''::text)' THEN 'banner-images' ELSE 'category-icons' END AS bucket
    FROM pg_policies
   WHERE schemaname = 'storage' AND tablename = 'objects' AND cmd IN ('INSERT', 'UPDATE', 'DELETE', 'ALL')
     AND coalesce(qual, with_check) IN ('(bucket_id = ''banner-images''::text)', '(bucket_id = ''category-icons''::text)')
     AND (qual IS NULL OR with_check IS NULL OR qual = with_check);

  SELECT count(*), count(DISTINCT (o.bucket, o.cmd)) FILTER (WHERE o.cmd <> 'ALL') INTO found, done FROM open_policies o;

  IF found = 0 THEN
    IF NOT EXISTS (SELECT 1 FROM policy_backup.storage_admin_only) THEN
      RAISE EXCEPTION 'No bucket-only write policy found on banner-images / category-icons. Nothing changed: send the result of 00_inspect.sql.';
    END IF;
    RAISE NOTICE 'Already applied: no bucket-only write policy is left.';
  ELSIF found <> 6 OR done <> 6 THEN
    RAISE EXCEPTION 'Expected 6 bucket-only write policies (insert, update, delete for each bucket), found %: %. Nothing changed: send the result of 00_inspect.sql.',
      found, (SELECT string_agg(format('%s [%s %s]', o.policyname, o.cmd, o.bucket), ', ') FROM open_policies o);
  END IF;

  FOR p IN SELECT * FROM open_policies LOOP
    INSERT INTO policy_backup.storage_admin_only (policyname, permissive, roles, cmd, qual, with_check)
    VALUES (p.policyname, p.permissive, p.roles, p.cmd, p.qual, p.with_check)
    ON CONFLICT (policyname) DO UPDATE
      SET permissive = excluded.permissive, roles = excluded.roles, cmd = excluded.cmd, qual = excluded.qual, with_check = excluded.with_check, saved_at = now();

    bucket := p.bucket;
    condition := format('bucket_id = %L AND public.has_role(auth.uid(), ''admin''::public.app_role)', bucket);
    statement := format('CREATE POLICY %I ON storage.objects AS %s FOR %s TO authenticated', p.policyname, p.permissive, p.cmd);
    IF p.cmd IN ('UPDATE', 'DELETE') THEN statement := statement || format(' USING (%s)', condition); END IF;
    IF p.cmd IN ('INSERT', 'UPDATE') THEN statement := statement || format(' WITH CHECK (%s)', condition); END IF;

    EXECUTE format('DROP POLICY %I ON storage.objects', p.policyname);
    EXECUTE statement;
    RAISE NOTICE 'admin only now: % (% on %)', p.policyname, p.cmd, bucket;
  END LOOP;
END
$$;

-- Proof before committing: try to write as a visitor and as a signed-in stranger (every attempt is undone again). If any works,
-- another policy still allows it and the whole file stops.
DO $$
DECLARE
  who record;
  b text;
  n bigint;
  wrote text := '';
BEGIN
  BEGIN  -- everything in this block is undone by the 'undo' error at its end
    -- Lets the attempts see the files, so that an open UPDATE / DELETE cannot hide behind a missing read policy.
    CREATE POLICY zz_probe_read ON storage.objects FOR SELECT TO anon, authenticated USING (bucket_id IN ('banner-images', 'category-icons'));
    INSERT INTO storage.objects (bucket_id, name) VALUES ('banner-images', '__probe__'), ('category-icons', '__probe__');
    PERFORM set_config('storage.allow_delete_query', 'true', true);
    PERFORM set_config('request.jwt.claim.sub', '', true);

    FOR who IN
      SELECT 'anon' AS role, '{"role":"anon"}' AS claims
      UNION ALL
      SELECT 'authenticated', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text
    LOOP
      PERFORM set_config('request.jwt.claims', who.claims, true);
      EXECUTE format('SET LOCAL ROLE %I', who.role);
      FOREACH b IN ARRAY ARRAY['banner-images', 'category-icons'] LOOP
        BEGIN
          INSERT INTO storage.objects (bucket_id, name) VALUES (b, '__probe_' || who.role);
          wrote := wrote || format('%s can upload to %s; ', who.role, b);
        EXCEPTION WHEN insufficient_privilege THEN NULL;
        END;
        BEGIN
          UPDATE storage.objects SET updated_at = now() WHERE bucket_id = b;
          GET DIAGNOSTICS n = ROW_COUNT;
          IF n > 0 THEN wrote := wrote || format('%s can change %s files in %s; ', who.role, n, b); END IF;
        EXCEPTION WHEN insufficient_privilege THEN NULL;
        END;
        BEGIN
          DELETE FROM storage.objects WHERE bucket_id = b;
          GET DIAGNOSTICS n = ROW_COUNT;
          IF n > 0 THEN wrote := wrote || format('%s can delete %s files in %s; ', who.role, n, b); END IF;
        EXCEPTION WHEN insufficient_privilege THEN NULL;
        END;
      END LOOP;
      RESET ROLE;
    END LOOP;
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'undo';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'undo' THEN RAISE; END IF;
  END;

  IF wrote <> '' THEN
    RAISE EXCEPTION 'Another policy still allows writing: % Nothing changed: send the result of 00_inspect.sql.', wrote;
  END IF;
END
$$;

COMMIT;
