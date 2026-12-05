-- ============================================================================
-- VERIFY 01 + 02. Run in the Supabase SQL editor after both. Every row must show ok = true (null = nothing to test with).
-- STATUS: NOT RUN. It keeps nothing: every change it makes to try something out is undone before it ends.
--
--   1. Same access, before and after, on the SAME data at the same moment: it measures what a visitor, owners, admins and a
--      stranger can see / change with the new policies, then puts the saved old policies back inside a part that is undone,
--      measures again and compares the exact rows.
--   2. The advisor's own conditions are gone, grants are as planned.
--   3. On a throw-away business (undone): every trigger still fires, and its owner can still upload and edit.
--
-- Part 1 locks the tables whose policies it swaps for a second or two. Run it at a quiet time.
-- ============================================================================
SET search_path = public;
SET lock_timeout = '5s';

DROP TABLE IF EXISTS advisor_check;
CREATE TEMP TABLE advisor_check (n int GENERATED ALWAYS AS IDENTITY, section text, check_name text, expected text, actual text, ok boolean);

-- Run one statement as a given role and user; says 'ok:<rows>' or 'err:<code> <message>'.
CREATE OR REPLACE FUNCTION pg_temp.advisor_try(_role text, _uid uuid, _sql text)
RETURNS text LANGUAGE plpgsql AS $fn$
DECLARE
  n bigint;
  out text;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', coalesce(_uid::text, ''), true);
  PERFORM set_config('request.jwt.claims', json_strip_nulls(json_build_object('sub', _uid, 'role', _role))::text, true);
  IF _role <> 'postgres' THEN
    EXECUTE format('SET LOCAL ROLE %I', _role);
  ELSE
    PERFORM set_config('request.jwt.claims', '', true);
  END IF;
  BEGIN
    EXECUTE _sql;
    GET DIAGNOSTICS n = ROW_COUNT;
    out := 'ok:' || n;
  EXCEPTION WHEN OTHERS THEN
    out := 'err:' || SQLSTATE || ' ' || SQLERRM;
  END;
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub', '', true);
  PERFORM set_config('request.jwt.claims', '', true);
  RETURN out;
END
$fn$;

-- Does a policy that visitors are subject to use this function? Then it has to stay open to them.
CREATE OR REPLACE FUNCTION pg_temp.advisor_visitor_needs(_fn text)
RETURNS boolean LANGUAGE sql STABLE AS $fn$
  SELECT EXISTS (
    SELECT 1 FROM pg_depend d JOIN pg_policy pol ON d.classid = 'pg_policy'::regclass AND pol.oid = d.objid
     WHERE d.refclassid = 'pg_proc'::regclass AND d.refobjid = _fn::regprocedure
       AND (0 = ANY (pol.polroles) OR 'anon'::regrole = ANY (pol.polroles)))
$fn$;

-- What each persona can see, lock for update, delete, insert and change. Anything that writes is undone at once.
CREATE OR REPLACE FUNCTION pg_temp.advisor_measure(_personas jsonb)
RETURNS jsonb LANGUAGE plpgsql AS $fn$
DECLARE
  result jsonb := '{}';
  who jsonb;
  role_name text;
  uid uuid;
  own uuid;
  other uuid;
  t text;
  kind text;
  q text;
  v text;
  probe record;
BEGIN
  FOR who IN SELECT * FROM jsonb_array_elements(_personas) LOOP
    uid := (who ->> 'uid')::uuid;
    own := (who ->> 'own')::uuid;
    other := (who ->> 'other')::uuid;
    role_name := CASE WHEN uid IS NULL THEN 'anon' ELSE 'authenticated' END;
    PERFORM set_config('request.jwt.claim.sub', coalesce(uid::text, ''), true);
    PERFORM set_config('request.jwt.claims', json_strip_nulls(json_build_object('sub', uid, 'role', role_name))::text, true);

    -- exact rows: visible, updatable (FOR UPDATE applies the update policies), deletable
    FOREACH t IN ARRAY ARRAY['businesses', 'business_products', 'banner_ads', 'business_reviews', 'business_services',
                             'business_photos', 'business_enquiries', 'business_events', 'discount_claims', 'point_events',
                             'reports', 'review_reports'] LOOP
      FOREACH kind IN ARRAY ARRAY['see', 'update', 'delete'] LOOP
        CONTINUE WHEN kind = 'delete' AND t NOT IN ('business_products', 'banner_ads', 'business_reviews', 'business_services', 'business_photos');
        q := CASE kind
          WHEN 'see' THEN format('SELECT count(*) || '':'' || md5(coalesce(string_agg(ctid::text, '','' ORDER BY ctid), '''')) FROM public.%I', t)
          WHEN 'update' THEN format('SELECT count(*) || '':'' || md5(coalesce(string_agg(ctid::text, '','' ORDER BY ctid), '''')) FROM (SELECT ctid FROM public.%I FOR UPDATE) s', t)
          ELSE format('WITH d AS (DELETE FROM public.%I RETURNING ctid) SELECT count(*) || '':'' || md5(coalesce(string_agg(ctid::text, '','' ORDER BY ctid), '''')) FROM d', t)
        END;
        BEGIN
          EXECUTE format('SET LOCAL ROLE %I', role_name);
          EXECUTE q INTO v;
          RAISE EXCEPTION USING ERRCODE = 'ZZ001';   -- undo (row locks, deletes)
        EXCEPTION
          WHEN SQLSTATE 'ZZ001' THEN NULL;
          WHEN OTHERS THEN v := 'err:' || SQLSTATE;
        END;
        result := result || jsonb_build_object((who ->> 'label') || ' | ' || t || ' | ' || kind, v);
      END LOOP;
    END LOOP;

    -- inserts and changes that the WITH CHECK rules decide, on the persona's own business and on someone else's
    FOR probe IN
      SELECT * FROM (VALUES
        ('add product, own',    format('INSERT INTO public.business_products (business_id, name) VALUES (%L, ''zz'')', own)),
        ('add product, other',  format('INSERT INTO public.business_products (business_id, name) VALUES (%L, ''zz'')', other)),
        ('add service, own',    format('INSERT INTO public.business_services (business_id, name) VALUES (%L, ''zz'')', own)),
        ('add service, other',  format('INSERT INTO public.business_services (business_id, name) VALUES (%L, ''zz'')', other)),
        ('add photo, own',      format('INSERT INTO public.business_photos (business_id, url) VALUES (%L, ''zz'')', own)),
        ('add photo, other',    format('INSERT INTO public.business_photos (business_id, url) VALUES (%L, ''zz'')', other)),
        ('add banner, own',     format('INSERT INTO public.banner_ads (title, image_url, city, business_id, owner_id) VALUES (''zz'', ''zz'', ''zz'', %L, %L)', own, uid)),
        ('add banner, other',   format('INSERT INTO public.banner_ads (title, image_url, city, business_id, owner_id) VALUES (''zz'', ''zz'', ''zz'', %L, %L)', other, uid)),
        ('add banner, no shop', format('INSERT INTO public.banner_ads (title, image_url, city, owner_id) VALUES (''zz'', ''zz'', ''zz'', %L)', uid)),
        ('move product away',   format('UPDATE public.business_products SET business_id = %L WHERE business_id = %L', other, own)),
        ('move service away',   format('UPDATE public.business_services SET business_id = %L WHERE business_id = %L', other, own)),
        ('move photo away',     format('UPDATE public.business_photos SET business_id = %L WHERE business_id = %L', other, own)),
        ('move banner away',    format('UPDATE public.banner_ads SET business_id = %L WHERE business_id = %L', other, own)),
        ('save products',       'UPDATE public.business_products SET name = name'),
        ('save services',       'UPDATE public.business_services SET name = name'),
        ('save banners',        'UPDATE public.banner_ads SET title = title'),
        ('save enquiries',      'UPDATE public.business_enquiries SET status = status'),
        ('save reviews',        'UPDATE public.business_reviews SET rating = rating'),
        ('save own business',   format('UPDATE public.businesses SET description = description WHERE id = %L', own))
      ) AS p(name, statement)
    LOOP
      BEGIN
        EXECUTE format('SET LOCAL ROLE %I', role_name);
        EXECUTE probe.statement;
        GET DIAGNOSTICS v = ROW_COUNT;
        v := 'ok:' || v;
        RAISE EXCEPTION USING ERRCODE = 'ZZ001';
      EXCEPTION
        WHEN SQLSTATE 'ZZ001' THEN NULL;
        WHEN OTHERS THEN v := 'err:' || SQLSTATE;
      END;
      result := result || jsonb_build_object((who ->> 'label') || ' | ' || probe.name, v);
    END LOOP;
  END LOOP;
  PERFORM set_config('request.jwt.claim.sub', '', true);
  PERFORM set_config('request.jwt.claims', '', true);
  RETURN result;
END
$fn$;

-- ------------------------------------------------------------------ 1. same access before and after
DO $$
DECLARE
  personas jsonb := '[]';
  v_owner uuid;
  v_admin uuid;
  who record;
  now_ jsonb;
  before jsonb;
  t text;
  label text;
  k text;
  differences text[];
BEGIN
  IF to_regclass('policy_backup.advisor_policies') IS NULL OR to_regclass('policy_backup.advisor_functions') IS NULL THEN
    RAISE EXCEPTION 'Run 01_security.sql and 02_performance.sql first.';
  END IF;

  -- the owner shown in the report: not an admin, preferably with a published business on an active plan
  SELECT b.owner_id INTO v_owner
    FROM public.businesses b
   WHERE b.owner_id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = b.owner_id AND r.role = 'admin')
   ORDER BY (b.status = 'published' AND public.business_has_active_plan(b.id)) DESC,
            (EXISTS (SELECT 1 FROM public.business_products p WHERE p.business_id = b.id)) DESC, b.id
   LIMIT 1;
  SELECT user_id INTO v_admin FROM public.user_roles WHERE role = 'admin' ORDER BY user_id LIMIT 1;

  FOR who IN
    WITH people AS (
      SELECT 1 AS rank, 'visitor' AS label, NULL::uuid AS uid
      UNION ALL SELECT 2, 'owner', v_owner WHERE v_owner IS NOT NULL
      UNION ALL SELECT 3, 'admin', v_admin WHERE v_admin IS NOT NULL
      UNION ALL SELECT 4, 'stranger', gen_random_uuid()
      UNION ALL
      SELECT 5, 'user ' || row_number() OVER (ORDER BY u), u FROM (
        SELECT DISTINCT u FROM (
          (SELECT owner_id AS u FROM public.businesses ORDER BY 1 LIMIT 6)
          UNION ALL (SELECT owner_id FROM public.banner_ads LIMIT 3)
          UNION ALL (SELECT user_id FROM public.business_reviews LIMIT 3)
          UNION ALL (SELECT user_id FROM public.business_enquiries LIMIT 3)
          UNION ALL (SELECT user_id FROM public.discount_claims LIMIT 3)
          UNION ALL (SELECT user_id FROM public.point_events LIMIT 2)
          UNION ALL (SELECT reporter_id FROM public.reports LIMIT 2)
          UNION ALL (SELECT reporter_id FROM public.review_reports LIMIT 2)
        ) s WHERE u IS NOT NULL AND u IS DISTINCT FROM v_owner AND u IS DISTINCT FROM v_admin
      ) d
    )
    SELECT * FROM people ORDER BY rank, label
  LOOP
    personas := personas || jsonb_build_object(
      'label', who.label,
      'uid', who.uid,
      'own', coalesce((SELECT id FROM public.businesses WHERE owner_id = who.uid ORDER BY (status = 'published') DESC, id LIMIT 1),
                      (SELECT id FROM public.businesses WHERE owner_id = v_owner ORDER BY id LIMIT 1),
                      (SELECT id FROM public.businesses ORDER BY id LIMIT 1)),
      'other', (SELECT id FROM public.businesses WHERE owner_id IS DISTINCT FROM coalesce(who.uid, v_owner)
                 ORDER BY (status = 'published') DESC, id LIMIT 1));
  END LOOP;

  -- today (new policies)
  BEGIN
    now_ := pg_temp.advisor_measure(personas);
    RAISE EXCEPTION USING ERRCODE = 'ZZ002';
  EXCEPTION WHEN SQLSTATE 'ZZ002' THEN NULL;
  END;
  -- as it was: old grants and policies come back, are measured, and the whole step is undone
  BEGIN
    PERFORM policy_backup.advisor_restore_functions();
    PERFORM policy_backup.advisor_restore_policies();
    before := pg_temp.advisor_measure(personas);
    RAISE EXCEPTION USING ERRCODE = 'ZZ002';
  EXCEPTION WHEN SQLSTATE 'ZZ002' THEN NULL;
  END;

  FOREACH t IN ARRAY ARRAY['businesses', 'business_products', 'banner_ads', 'business_reviews'] LOOP
    FOREACH label IN ARRAY ARRAY['visitor', 'owner', 'admin'] LOOP
      k := label || ' | ' || t || ' | see';
      INSERT INTO advisor_check (section, check_name, expected, actual, ok)
      VALUES ('same rows', label || ': rows visible in ' || t || ' (before / after)',
              split_part(before ->> k, ':', 1), split_part(now_ ->> k, ':', 1),
              CASE WHEN now_ ? k THEN before ->> k = now_ ->> k AND (now_ ->> k) NOT LIKE 'err:%' END);
    END LOOP;
  END LOOP;

  SELECT array_agg(key || ' [' || coalesce(before ->> key, '-') || ' -> ' || coalesce(now_ ->> key, '-') || ']' ORDER BY key) INTO differences
    FROM (SELECT jsonb_object_keys(before) AS key UNION SELECT jsonb_object_keys(now_)) keys
   WHERE (before ->> key) IS DISTINCT FROM (now_ ->> key);
  INSERT INTO advisor_check (section, check_name, expected, actual, ok)
  SELECT 'same rows',
         format('%s people x every see / update / delete / insert test: %s results compared', jsonb_array_length(personas),
                (SELECT count(*) FROM jsonb_object_keys(now_))),
         '0 differences',
         coalesce(cardinality(differences), 0) || ' differences' || coalesce(': ' || array_to_string(differences[1:8], '; '), ''),
         differences IS NULL;
END
$$;

-- ------------------------------------------------------------------ 2. same expressions, advisor conditions, grants
-- Every policy that was kept (all tables, not only the ones measured above) says exactly what it said before.
INSERT INTO advisor_check (section, check_name, expected, actual, ok)
SELECT 'same logic', count(*) || ' kept policies: same roles, action and condition once (select ...) is taken off', '0 different',
       count(*) FILTER (WHERE differs) || ' different' || coalesce(': ' || string_agg(name, ', ') FILTER (WHERE differs), ''),
       count(*) FILTER (WHERE differs) = 0
  FROM (
    SELECT o.tablename || '."' || o.policyname || '"' AS name,
           (p.policyname IS NULL OR p.permissive IS DISTINCT FROM o.permissive OR p.cmd IS DISTINCT FROM o.cmd
             OR p.roles::text[] IS DISTINCT FROM o.roles
             OR policy_backup.advisor_unwrap(p.qual) IS DISTINCT FROM policy_backup.advisor_unwrap(o.qual)
             OR policy_backup.advisor_unwrap(p.with_check) IS DISTINCT FROM policy_backup.advisor_unwrap(o.with_check)) AS differs
      FROM policy_backup.advisor_policies o
      LEFT JOIN pg_policies p ON p.schemaname = 'public' AND p.tablename = o.tablename AND p.policyname = o.policyname
     WHERE NOT (o.changed AND p.policyname IS NULL
                AND EXISTS (SELECT 1 FROM policy_backup.advisor_created c WHERE c.kind = 'policy' AND c.tablename = o.tablename))
  ) x;

INSERT INTO advisor_check (section, check_name, expected, actual, ok)
SELECT 'same logic', 'policies added by anything other than 02', '0',
       count(*) || coalesce(': ' || string_agg(p.tablename || '."' || p.policyname || '"', ', '), ''), count(*) = 0
  FROM pg_policies p
 WHERE p.schemaname = 'public'
   AND NOT EXISTS (SELECT 1 FROM policy_backup.advisor_policies o WHERE o.tablename = p.tablename AND o.policyname = p.policyname)
   AND NOT EXISTS (SELECT 1 FROM policy_backup.advisor_created c WHERE c.kind = 'policy' AND c.tablename = p.tablename AND c.name = p.policyname);

INSERT INTO advisor_check (section, check_name, expected, actual, ok)
SELECT 'advisor', 'policies that call auth.*() once per row', '0', count(*)::text, count(*) = 0
  FROM pg_policies
 WHERE schemaname = 'public'
   AND (   (qual ~ 'auth\.(uid|jwt|role|email)\(\)' AND lower(qual) !~ 'select auth\.(uid|jwt|role|email)\(\)')
        OR (with_check ~ 'auth\.(uid|jwt|role|email)\(\)' AND lower(with_check) !~ 'select auth\.(uid|jwt|role|email)\(\)'));

INSERT INTO advisor_check (section, check_name, expected, actual, ok)
SELECT 'advisor', 'table + role + action with several permissive policies', '0', count(*)::text, count(*) = 0
  FROM (
    SELECT p.polrelid, r.oid, a.cmd
      FROM pg_policy p
      JOIN pg_class c ON c.oid = p.polrelid AND c.relnamespace = 'public'::regnamespace
      JOIN pg_roles r ON (p.polroles @> ARRAY[r.oid] OR p.polroles = ARRAY[0::oid])
                     AND r.rolname !~ '^pg_' AND r.rolname !~ '^supabase.*admin$' AND NOT r.rolbypassrls
     CROSS JOIN LATERAL unnest(CASE p.polcmd WHEN 'r' THEN ARRAY['SELECT'] WHEN 'a' THEN ARRAY['INSERT'] WHEN 'w' THEN ARRAY['UPDATE']
                                              WHEN 'd' THEN ARRAY['DELETE'] ELSE ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE'] END) a(cmd)
     WHERE p.polpermissive
     GROUP BY p.polrelid, r.oid, a.cmd
    HAVING count(*) > 1
  ) x;

INSERT INTO advisor_check (section, check_name, expected, actual, ok)
SELECT 'advisor', 'foreign keys without an index', '0',
       count(*) || coalesce(': ' || string_agg(c.conname, ', '), ''), count(*) = 0
  FROM pg_constraint c
 WHERE c.contype = 'f' AND c.connamespace = 'public'::regnamespace
   AND NOT EXISTS (SELECT 1 FROM pg_index i WHERE i.indrelid = c.conrelid AND i.indisvalid
                      AND (string_to_array(i.indkey::text, ' ')::smallint[])[1:cardinality(c.conkey)] = c.conkey);

INSERT INTO advisor_check (section, check_name, expected, actual, ok)
SELECT 'grants', f.signature || ' (visitor / signed-in may call)',
       f.anon || ' / ' || f.auth,
       has_function_privilege('anon', f.signature, 'EXECUTE') || ' / ' || has_function_privilege('authenticated', f.signature, 'EXECUTE'),
       has_function_privilege('anon', f.signature, 'EXECUTE') = f.anon
         AND has_function_privilege('authenticated', f.signature, 'EXECUTE') = f.auth
  FROM (VALUES
    ('public.enforce_banner_ad_plan_limit()', false, false),
    ('public.enforce_business_plan_limit()', false, false),
    ('public.enforce_plan_section_update()', false, false),
    ('public.enqueue_city_notification()', false, false),
    ('public.guard_business_admin_columns()', false, false),
    ('public.guard_business_catalog()', false, false),
    ('public.guard_business_notify_city()', false, false),
    ('public.sync_business_current_plan()', false, false),
    ('public.business_has_active_plan(uuid)', pg_temp.advisor_visitor_needs('public.business_has_active_plan(uuid)'), true),
    ('public.business_owner_can_edit(uuid)', pg_temp.advisor_visitor_needs('public.business_owner_can_edit(uuid)'), true),
    ('public.get_business_plan(uuid)', pg_temp.advisor_visitor_needs('public.get_business_plan(uuid)'), true),
    ('public.business_can_use_catalog(uuid)', true, true),
    ('public.business_file_is_public(text)', true, true),
    ('public.business_visible_to_caller(uuid)', true, true),
    ('public.review_visible_to_caller(uuid,uuid)', true, true),
    ('public.get_leaderboard(integer)', false, false),
    ('public.apply_referral_code(text)', false, true)
  ) AS f(signature, anon, auth);

INSERT INTO advisor_check (section, check_name, expected, actual, ok)
SELECT 'grants', 'track_business_archive has a fixed search_path', 'search_path=public, pg_temp',
       coalesce(array_to_string(proconfig, ' '), 'none'), 'search_path=public, pg_temp' = ANY (coalesce(proconfig, '{}'))
  FROM pg_proc WHERE oid = 'public.track_business_archive()'::regprocedure;

-- ------------------------------------------------------------------ 3. triggers fire, owner can upload and edit
DO $$
DECLARE
  log jsonb := '[]';
  v_user uuid;
  v_basic uuid;
  v_full uuid;
  b uuid;
  v_product uuid;
  v_stranger uuid := gen_random_uuid();
  v_tag text := substr(md5(random()::text), 1, 8);
  step record;
  got text;
BEGIN
  SELECT u.id INTO v_user FROM auth.users u
   WHERE NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = u.id AND r.role = 'admin')
   LIMIT 1;
  IF v_user IS NULL THEN
    INSERT INTO advisor_check (section, check_name, expected, actual, ok)
    VALUES ('triggers', 'a user who is not an admin, to test with', '1', 'none', NULL);
    RETURN;
  END IF;

  BEGIN  -- everything from here is undone
    PERFORM set_config('request.jwt.claim.sub', '', true);
    PERFORM set_config('request.jwt.claims', '', true);
    -- "basic": no products, services, banners or catalog. "full": all of them.
    INSERT INTO public.plans (name, slug, max_photos, max_products, max_services, banner_ad_slots, allow_catalog)
    VALUES ('zz verify basic', 'zz-basic-' || v_tag, 5, 0, 0, 0, false) RETURNING id INTO v_basic;
    INSERT INTO public.plans (name, slug, max_photos, max_products, max_services, banner_ad_slots, allow_catalog)
    VALUES ('zz verify full', 'zz-full-' || v_tag, 10, -1, -1, 5, true) RETURNING id INTO v_full;
    INSERT INTO public.businesses (name, slug, city, status, owner_id)
    VALUES ('zz advisor verify', 'zz-verify-' || v_tag, 'Zzverify', 'pending', v_user) RETURNING id INTO b;
    INSERT INTO public.business_subscriptions (business_id, plan_id, status, started_at, expires_at)
    VALUES (b, v_full, 'active', now() - interval '1 hour', now() + interval '1 day');
    INSERT INTO public.business_products (business_id, name, active) VALUES (b, 'zz old product', false) RETURNING id INTO v_product;
    UPDATE public.business_subscriptions SET plan_id = v_basic WHERE business_id = b;

    FOR step IN
      SELECT * FROM (VALUES
        -- who, what it proves, statement, what must come back
        (1,  'postgres', 'sync_business_current_plan: subscription sets the current plan',
             format('SELECT 1 FROM public.businesses WHERE id = %L AND current_plan_id = %L', b, v_basic), 'ok:1'),
        (2,  'postgres', 'publish the test business',
             format('UPDATE public.businesses SET status = ''published'' WHERE id = %L', b), 'ok:1'),
        (3,  'postgres', 'enqueue_city_notification: publishing queued a notification',
             format('SELECT 1 FROM public.city_notify_queue WHERE business_id = %L', b), 'ok:1'),
        (4,  'postgres', 'archive it', format('UPDATE public.businesses SET status = ''archived'' WHERE id = %L', b), 'ok:1'),
        (5,  'postgres', 'track_business_archive: remembers it was published',
             format('SELECT 1 FROM public.businesses WHERE id = %L AND archived_from_status = ''published''', b), 'ok:1'),
        (6,  'postgres', 'restore it', format('UPDATE public.businesses SET status = ''published'' WHERE id = %L', b), 'ok:1'),

        (10, 'owner', 'owner can edit their listing',
             format('UPDATE public.businesses SET description = ''zz edited'' WHERE id = %L', b), 'ok:1'),
        (11, 'owner', 'guard_business_admin_columns: owner cannot verify themselves',
             format('UPDATE public.businesses SET verified = NOT coalesce(verified, false) WHERE id = %L', b), 'err:42501 Only an admin%'),
        (12, 'owner', 'guard_business_notify_city: owner tries to switch it',
             format('UPDATE public.businesses SET notify_city = false WHERE id = %L', b), 'ok:1'),
        (13, 'owner', 'guard_business_notify_city: ... and it stayed on',
             format('SELECT 1 FROM public.businesses WHERE id = %L AND notify_city', b), 'ok:1'),
        (14, 'owner', 'guard_business_catalog: no catalog link without a catalog plan',
             format('UPDATE public.businesses SET catalog_link = ''https://drive.google.com/file/d/zz/view'' WHERE id = %L', b), 'err:42501 Product catalog%'),
        (15, 'owner', 'enforce_business_plan_limit: no product beyond the plan',
             format('INSERT INTO public.business_products (business_id, name) VALUES (%L, ''zz'')', b), 'err:23514 Plan limit reached%'),
        (16, 'owner', 'enforce_plan_section_update: old product cannot be switched on',
             format('UPDATE public.business_products SET active = true WHERE id = %L', v_product), 'err:23514 Plan limit reached%'),
        (17, 'owner', 'enforce_banner_ad_plan_limit: no banner without a banner slot',
             format('INSERT INTO public.banner_ads (title, image_url, city, business_id, owner_id) VALUES (''zz'', ''zz'', ''zz'', %L, %L)', b, v_user),
             'err:23514 Banner ad limit%'),
        (18, 'owner', 'owner can add a photo',
             format('INSERT INTO public.business_photos (business_id, url) VALUES (%L, %L)', b, b || '/zz.jpg'), 'ok:1'),
        (19, 'owner', 'owner can upload a photo file',
             format('INSERT INTO storage.objects (bucket_id, name) VALUES (''business-photos'', %L)', b || '/zz.jpg'), 'ok:1'),
        (20, 'owner', 'catalog PDF refused without a catalog plan',
             format('INSERT INTO storage.objects (bucket_id, name) VALUES (''business-photos'', %L)', b || '/zz.pdf'), 'err:42501%'),

        (30, 'postgres', 'move the test business to the full plan',
             format('UPDATE public.business_subscriptions SET plan_id = %L WHERE business_id = %L', v_full, b), 'ok:1'),
        (31, 'owner', 'owner can add a product',
             format('INSERT INTO public.business_products (business_id, name) VALUES (%L, ''zz new'')', b), 'ok:1'),
        (32, 'owner', 'owner can edit a product',
             format('UPDATE public.business_products SET name = ''zz renamed'', active = true WHERE id = %L', v_product), 'ok:1'),
        (33, 'owner', 'owner can delete a product',
             format('DELETE FROM public.business_products WHERE id = %L', v_product), 'ok:1'),
        (34, 'owner', 'owner can add a service',
             format('INSERT INTO public.business_services (business_id, name) VALUES (%L, ''zz'')', b), 'ok:1'),
        (35, 'owner', 'owner can edit and see that service',
             format('UPDATE public.business_services SET name = ''zz2'' WHERE business_id = %L', b), 'ok:1'),
        (36, 'owner', 'owner can set a catalog link on a catalog plan',
             format('UPDATE public.businesses SET catalog_link = ''https://drive.google.com/file/d/zz/view'' WHERE id = %L', b), 'ok:1'),
        (37, 'owner', 'owner can upload a catalog PDF',
             format('INSERT INTO storage.objects (bucket_id, name) VALUES (''business-photos'', %L)', b || '/zz.pdf'), 'ok:1'),
        (38, 'owner', 'owner can add a banner',
             format('INSERT INTO public.banner_ads (title, image_url, city, business_id, owner_id) VALUES (''zz'', ''zz'', ''zz'', %L, %L)', b, v_user), 'ok:1'),
        (39, 'owner', 'owner can delete their photo',
             format('DELETE FROM public.business_photos WHERE business_id = %L', b), 'ok:1'),

        (50, 'stranger', 'another user cannot edit the listing',
             format('UPDATE public.businesses SET description = ''x'' WHERE id = %L', b), 'ok:0'),
        (51, 'stranger', 'another user cannot add a product',
             format('INSERT INTO public.business_products (business_id, name) VALUES (%L, ''x'')', b), 'err:42501%'),
        (52, 'stranger', 'another user cannot upload into the folder',
             format('INSERT INTO storage.objects (bucket_id, name) VALUES (''business-photos'', %L)', b || '/x.jpg'), 'err:42501%'),
        (53, 'anon', 'visitor sees the published product',
             format('SELECT 1 FROM public.business_products WHERE business_id = %L', b), 'ok:1'),
        (54, 'anon', 'visitor cannot add a product',
             format('INSERT INTO public.business_products (business_id, name) VALUES (%L, ''x'')', b), 'err:42501%'),
        (55, 'anon', 'visitor: catalog check still answers (business page)',
             format('SELECT public.business_can_use_catalog(%L)', b), 'ok:1'),
        (56, 'anon', 'visitor cannot call the leaderboard', 'SELECT 1 FROM public.get_leaderboard(1)', 'err:42501%'),
        (57, 'anon', 'visitor cannot call a trigger function', 'SELECT public.enforce_business_plan_limit()', 'err:42501%'),
        (58, 'owner', 'signed-in user cannot call a trigger function', 'SELECT public.sync_business_current_plan()', 'err:42501%'),
        (61, 'owner', 'signed-in user cannot call the leaderboard', 'SELECT 1 FROM public.get_leaderboard(1)', 'err:42501%'),
        (59, 'anon', 'visitor and the plan check: closed, unless a visitor policy needs it', format('SELECT public.business_has_active_plan(%L)', b),
             CASE WHEN pg_temp.advisor_visitor_needs('public.business_has_active_plan(uuid)') THEN 'ok:1' ELSE 'err:42501%' END),
        (60, 'owner', 'owner dashboard checks still answer',
             format('SELECT public.business_owner_can_edit(%L), public.business_has_active_plan(%L)', b, b), 'ok:1')
      ) AS s(n, who, name, statement, expect)
      ORDER BY n
    LOOP
      got := pg_temp.advisor_try(
        CASE step.who WHEN 'postgres' THEN 'postgres' WHEN 'anon' THEN 'anon' ELSE 'authenticated' END,
        CASE step.who WHEN 'owner' THEN v_user WHEN 'stranger' THEN v_stranger END,
        step.statement);
      log := log || jsonb_build_object('name', step.name, 'expect', step.expect, 'got', got);
    END LOOP;
    RAISE EXCEPTION USING ERRCODE = 'ZZ003';
  EXCEPTION
    WHEN SQLSTATE 'ZZ003' THEN NULL;
    WHEN OTHERS THEN log := log || jsonb_build_object('name', 'setting up the test business', 'expect', 'ok:1', 'got', 'err:' || SQLSTATE || ' ' || SQLERRM);
  END;

  INSERT INTO advisor_check (section, check_name, expected, actual, ok)
  SELECT 'triggers / owner', x ->> 'name', x ->> 'expect', left(x ->> 'got', 120), (x ->> 'got') LIKE (x ->> 'expect')
    FROM jsonb_array_elements(log) AS x;
END
$$;

INSERT INTO advisor_check (section, check_name, expected, actual, ok)
SELECT 'summary', 'checks that failed', '0', count(*)::text, count(*) = 0 FROM advisor_check WHERE ok IS FALSE;

RESET search_path;
RESET lock_timeout;
SELECT n, section, check_name, expected, actual, ok FROM advisor_check ORDER BY (section = 'summary') DESC, n;
