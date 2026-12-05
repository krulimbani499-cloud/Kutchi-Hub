-- ============================================================================
-- ADVISOR CLEANUP 2/2: PERFORMANCE. Run after 01_security.sql, in the Supabase SQL editor. All or nothing.
-- STATUS: NOT RUN. Undo: 99_rollback.sql. Check afterwards: 03_verify.sql.
--
-- Nobody gains or loses access to a single row. Three changes:
--   A. auth_rls_initplan: in every public policy, auth.uid() and has_role(auth.uid(), ...) are wrapped in (select ...), so they are
--      worked out once per query instead of once per row. Rewritten from the LIVE expressions; each one is compared with the
--      original after unwrapping.
--   B. multiple_permissive_policies: where several permissive policies cover the same action, they become one, joined with OR
--      (exactly how Postgres combines them), again built from the live expressions:
--        <table>_<action>_authenticated   for signed-in users
--        <table>_select_anon              for visitors (only the "public / published" rule: the owner and admin branches can
--                                          never be true without a user, which is checked here before they are left out)
--      Tables: banner_ads, business_enquiries, business_events, business_photos, business_products, business_reviews,
--      business_services, discount_claims, point_events, reports, review_reports. Restrictive policies are not touched.
--   C. Indexes for the 12 foreign keys that had none.
--   "Unused" indexes are NOT dropped (the app is young); see README.md.
--
-- WARNING for the future: older files in supabase/pending DROP and CREATE policies by their OLD names. Running one of them again
-- after this would ADD a policy next to the merged one, so a rule made stricter there would have no effect.
-- ============================================================================
BEGIN;
SET LOCAL search_path = public;
SET LOCAL lock_timeout = '5s';

DO $$
BEGIN
  IF to_regclass('policy_backup.advisor_functions') IS NULL THEN
    RAISE EXCEPTION 'Run 01_security.sql first. Nothing changed.';
  END IF;
END
$$;

-- 0. Remember the policies as they are now (kept only the first time).
CREATE TABLE IF NOT EXISTS policy_backup.advisor_policies (
  tablename  text,
  policyname text,
  permissive text,
  roles      text[],
  cmd        text,
  qual       text,
  with_check text,
  changed    boolean NOT NULL DEFAULT false,
  PRIMARY KEY (tablename, policyname)
);
CREATE TABLE IF NOT EXISTS policy_backup.advisor_created (
  kind      text,      -- 'policy' or 'index'
  tablename text,
  name      text,
  PRIMARY KEY (kind, tablename, name)
);
ALTER TABLE policy_backup.advisor_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE policy_backup.advisor_created  ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON policy_backup.advisor_policies, policy_backup.advisor_created FROM PUBLIC, anon, authenticated;

INSERT INTO policy_backup.advisor_policies (tablename, policyname, permissive, roles, cmd, qual, with_check)
SELECT tablename, policyname, permissive, roles::text[], cmd, qual, with_check
  FROM pg_policies
 WHERE schemaname = 'public'
   AND NOT EXISTS (SELECT 1 FROM policy_backup.advisor_policies);

-- (select ...) taken off again: used to prove an expression is the same one.
CREATE OR REPLACE FUNCTION policy_backup.advisor_unwrap(expr text)
RETURNS text LANGUAGE sql IMMUTABLE AS $fn$
  SELECT regexp_replace(
           regexp_replace(expr, '\( SELECT auth\.(uid|jwt|role|email)\(\) AS \1\)', 'auth.\1()', 'g'),
           '\( SELECT has_role\(auth\.uid\(\), (''[a-z_]+''::app_role)\) AS has_role\)', 'has_role(auth.uid(), \1)', 'g')
$fn$;

CREATE OR REPLACE FUNCTION policy_backup.advisor_wrap(expr text)
RETURNS text LANGUAGE sql IMMUTABLE AS $fn$
  SELECT regexp_replace(
           regexp_replace(policy_backup.advisor_unwrap(expr), '\mauth\.(uid|jwt|role|email)\(\)', '(SELECT auth.\1())', 'g'),
           '\mhas_role\(\(SELECT auth\.uid\(\)\), (''[a-z_]+''::app_role)\)', '(SELECT has_role((SELECT auth.uid()), \1))', 'g')
$fn$;

-- Used by 99_rollback.sql, and by 03_verify.sql (inside a part it undoes) to compare with how things were.
CREATE OR REPLACE FUNCTION policy_backup.advisor_restore_policies()
RETURNS void LANGUAGE plpgsql SET search_path = public AS $fn$
DECLARE
  p record;
BEGIN
  FOR p IN SELECT tablename, name FROM policy_backup.advisor_created WHERE kind = 'policy' LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', p.name, p.tablename);
  END LOOP;
  FOR p IN SELECT * FROM policy_backup.advisor_policies WHERE changed LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', p.policyname, p.tablename);
    EXECUTE format('CREATE POLICY %I ON public.%I AS %s FOR %s TO %s %s %s',
      p.policyname, p.tablename, p.permissive, p.cmd,
      (SELECT string_agg(CASE WHEN r = 'public' THEN 'public' ELSE quote_ident(r) END, ', ') FROM unnest(p.roles) r),
      CASE WHEN p.qual IS NOT NULL THEN 'USING (' || p.qual || ')' ELSE '' END,
      CASE WHEN p.with_check IS NOT NULL THEN 'WITH CHECK (' || p.with_check || ')' ELSE '' END);
  END LOOP;
END
$fn$;
REVOKE ALL ON FUNCTION policy_backup.advisor_unwrap(text), policy_backup.advisor_wrap(text),
                       policy_backup.advisor_restore_policies() FROM PUBLIC;

-- ---------------------------------------------------------------- A. (select auth.uid()) everywhere in public policies
DO $$
DECLARE
  p record;
  after record;
BEGIN
  FOR p IN
    SELECT tablename, policyname, qual, with_check
      FROM pg_policies
     WHERE schemaname = 'public'
       AND (coalesce(policy_backup.advisor_unwrap(qual), '') ~ '\mauth\.(uid|jwt|role|email)\(\)'
         OR coalesce(policy_backup.advisor_unwrap(with_check), '') ~ '\mauth\.(uid|jwt|role|email)\(\)')
  LOOP
    EXECUTE format('ALTER POLICY %I ON public.%I %s %s', p.policyname, p.tablename,
      CASE WHEN p.qual IS NOT NULL THEN 'USING (' || policy_backup.advisor_wrap(p.qual) || ')' ELSE '' END,
      CASE WHEN p.with_check IS NOT NULL THEN 'WITH CHECK (' || policy_backup.advisor_wrap(p.with_check) || ')' ELSE '' END);

    SELECT qual, with_check INTO after
      FROM pg_policies WHERE schemaname = 'public' AND tablename = p.tablename AND policyname = p.policyname;
    IF policy_backup.advisor_unwrap(after.qual) IS DISTINCT FROM policy_backup.advisor_unwrap(p.qual)
       OR policy_backup.advisor_unwrap(after.with_check) IS DISTINCT FROM policy_backup.advisor_unwrap(p.with_check) THEN
      RAISE EXCEPTION 'Rewriting "%" on % would change its meaning. Nothing changed. Before: % / %  After: % / %',
        p.policyname, p.tablename, p.qual, p.with_check, after.qual, after.with_check;
    END IF;
    UPDATE policy_backup.advisor_policies SET changed = true WHERE tablename = p.tablename AND policyname = p.policyname;
  END LOOP;
END
$$;

-- ---------------------------------------------------------------- B. one permissive policy per role and action
DO $$
DECLARE
  -- the actions being merged, and the policies expected to be there today. Anything else: stop.
  groups CONSTANT jsonb := '{
    "banner_ads": {"actions": ["SELECT","INSERT","UPDATE","DELETE"], "expect": [
       "Admins can view all banners","Owners can view their banners","Public can view live banners",
       "Admins can create any banner","Owners can create their banners",
       "Admins can update any banner","Owners can update their banners",
       "Admins can delete any banner","Owners can delete their banners"]},
    "business_enquiries": {"actions": ["SELECT","UPDATE"], "expect": [
       "Admin can view all enquiries","Owner can view business enquiries","User can view own enquiries",
       "Admin can update any enquiry","Owner can update enquiry status"]},
    "business_events": {"actions": ["SELECT"], "expect": ["Admin can view all events","Owner can view own business events"]},
    "business_photos": {"actions": ["SELECT","INSERT","UPDATE","DELETE"], "expect": [
       "Business owners can manage photos","Photos visible for published or owned businesses"]},
    "business_products": {"actions": ["SELECT","INSERT","UPDATE","DELETE"], "expect": [
       "Admin can manage products","Owner can manage products","Products visible for published or owned businesses"]},
    "business_reviews": {"actions": ["UPDATE"], "expect": ["Owner can reply to review","Users can update their own reviews"]},
    "business_services": {"actions": ["SELECT","INSERT","UPDATE","DELETE"], "expect": [
       "Admin can manage services","Owner can manage services","Services visible for published or owned businesses"]},
    "discount_claims": {"actions": ["SELECT"], "expect": ["Owner or admin can view business claims","Users can view their own claims"]},
    "point_events": {"actions": ["SELECT"], "expect": ["Admins can view all point events","Users can view their own point events"]},
    "reports": {"actions": ["SELECT"], "expect": ["Admin can view all reports","Reporter can view own report"]},
    "review_reports": {"actions": ["SELECT"], "expect": ["Admins can read all review reports","Users can read their own review reports"]}
  }';
  -- these apply to visitors today but need a signed-in user to be true: checked below, then left out of the visitor policy
  never_for_visitors CONSTANT text[] := ARRAY['Admin can manage products', 'Owner can manage products',
                                              'Owner or admin can view business claims', 'Users can view their own claims'];
  t text;
  action text;
  verb text;
  found text[];
  expected text[];
  p record;
  hits bigint;
  using_in text;
  check_in text;
  using_anon text;
  anon_roles text;
  new_name text;
BEGIN
  FOR t IN SELECT jsonb_object_keys(groups) LOOP
    -- already merged by an earlier run
    CONTINUE WHEN EXISTS (SELECT 1 FROM policy_backup.advisor_created WHERE kind = 'policy' AND tablename = t);

    expected := ARRAY(SELECT jsonb_array_elements_text(groups -> t -> 'expect') ORDER BY 1);
    found := ARRAY(
      SELECT policyname::text FROM pg_policies
       WHERE schemaname = 'public' AND tablename = t AND permissive = 'PERMISSIVE'
         AND (cmd = 'ALL' OR cmd IN (SELECT jsonb_array_elements_text(groups -> t -> 'actions')))
       ORDER BY 1);
    IF found IS DISTINCT FROM expected THEN
      RAISE EXCEPTION 'The policies on % are not the expected ones. Found: %. Expected: %. Nothing changed.', t, found, expected;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = t AND policyname = ANY (expected)
                  AND NOT (roles::text[] <@ ARRAY['public', 'anon', 'authenticated'])) THEN
      RAISE EXCEPTION 'A policy on % is for a role other than public / anon / authenticated. Nothing changed.', t;
    END IF;

    -- proof: with no user, the owner/admin rules match no row (even before row level security narrows their sub-queries)
    PERFORM set_config('request.jwt.claim.sub', '', true);
    PERFORM set_config('request.jwt.claims', '{"role":"anon"}', true);
    FOR p IN SELECT policyname, qual, with_check FROM pg_policies
              WHERE schemaname = 'public' AND tablename = t AND policyname = ANY (expected) AND policyname = ANY (never_for_visitors) LOOP
      EXECUTE format('SELECT count(*) FROM public.%I WHERE (%s) OR (%s)', t, coalesce(p.qual, 'false'), coalesce(p.with_check, 'false'))
        INTO hits;
      IF hits > 0 THEN
        RAISE EXCEPTION '"%" on % matches % rows without a user: it cannot be left out for visitors. Nothing changed.', p.policyname, t, hits;
      END IF;
    END LOOP;
    PERFORM set_config('request.jwt.claims', '', true);

    FOR action IN SELECT jsonb_array_elements_text(groups -> t -> 'actions') LOOP
      -- signed-in users: OR of every policy that applies to them for this action. Without its own WITH CHECK a policy checks
      -- new rows with its USING expression, so that is what is OR-ed in.
      SELECT string_agg('(' || qual || ')', ' OR ' ORDER BY policyname) FILTER (WHERE qual IS NOT NULL),
             string_agg('(' || coalesce(with_check, qual) || ')', ' OR ' ORDER BY policyname)
        INTO using_in, check_in
        FROM pg_policies
       WHERE schemaname = 'public' AND tablename = t AND policyname = ANY (expected)
         AND cmd IN (action, 'ALL') AND roles::text[] && ARRAY['public', 'authenticated'];

      SELECT string_agg('(' || qual || ')', ' OR ' ORDER BY policyname) INTO using_anon
        FROM pg_policies
       WHERE schemaname = 'public' AND tablename = t AND policyname = ANY (expected)
         AND NOT policyname = ANY (never_for_visitors)
         AND cmd IN (action, 'ALL') AND roles::text[] && ARRAY['public', 'anon'];

      verb := CASE action
        WHEN 'INSERT' THEN 'WITH CHECK (' || check_in || ')'
        WHEN 'UPDATE' THEN 'USING (' || using_in || ') WITH CHECK (' || check_in || ')'
        ELSE 'USING (' || using_in || ')'
      END;
      new_name := t || '_' || lower(action) || '_authenticated';
      EXECUTE format('CREATE POLICY %I ON public.%I FOR %s TO authenticated %s', new_name, t, action, verb);
      INSERT INTO policy_backup.advisor_created VALUES ('policy', t, new_name);

      IF using_anon IS NOT NULL THEN
        IF action <> 'SELECT' THEN
          RAISE EXCEPTION 'Unexpected: visitors have a % rule on %. Nothing changed.', action, t;
        END IF;
        -- a rule written TO public also covers any other role that may read the table and is subject to RLS: keep those
        SELECT string_agg(quote_ident(r.rolname), ', ' ORDER BY r.rolname <> 'anon', r.rolname) INTO anon_roles
          FROM pg_roles r, pg_class c
         WHERE c.oid = to_regclass('public.' || quote_ident(t))
           AND (r.rolname = 'anon'
             OR (NOT r.rolsuper AND NOT r.rolbypassrls AND r.rolname !~ '^pg_'
                 AND NOT pg_has_role(r.oid, 'anon', 'USAGE') AND NOT pg_has_role(r.oid, 'authenticated', 'USAGE')
                 AND NOT pg_has_role(r.oid, c.relowner, 'USAGE') AND has_table_privilege(r.oid, c.oid, 'SELECT')
                 AND EXISTS (SELECT 1 FROM pg_policies q WHERE q.schemaname = 'public' AND q.tablename = t
                                AND q.policyname = ANY (expected) AND 'public' = ANY (q.roles::text[]))));
        new_name := t || '_select_anon';
        EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT TO %s USING (%s)', new_name, t, anon_roles, using_anon);
        INSERT INTO policy_backup.advisor_created VALUES ('policy', t, new_name);
      END IF;
    END LOOP;

    FOREACH new_name IN ARRAY expected LOOP
      EXECUTE format('DROP POLICY %I ON public.%I', new_name, t);
      UPDATE policy_backup.advisor_policies SET changed = true WHERE tablename = t AND policyname = new_name;
    END LOOP;
  END LOOP;
END
$$;

-- With the old "TO public" product rule gone, no visitor policy uses business_owner_can_edit any more: close it to visitors.
-- (If the live database has another visitor policy that uses it, it stays open.)
DO $$
BEGIN
  GRANT EXECUTE ON FUNCTION public.business_owner_can_edit(uuid) TO authenticated, service_role;
  IF NOT EXISTS (
    SELECT 1 FROM pg_depend d JOIN pg_policy pol ON d.classid = 'pg_policy'::regclass AND pol.oid = d.objid
     WHERE d.refclassid = 'pg_proc'::regclass AND d.refobjid = 'public.business_owner_can_edit(uuid)'::regprocedure
       AND (0 = ANY (pol.polroles) OR 'anon'::regrole = ANY (pol.polroles))) THEN
    REVOKE EXECUTE ON FUNCTION public.business_owner_can_edit(uuid) FROM PUBLIC, anon;
  END IF;
END
$$;

-- ---------------------------------------------------------------- C. foreign key indexes
DO $$
DECLARE
  i record;
BEGIN
  FOR i IN
    SELECT * FROM (VALUES
      ('banner_ads',             'business_id',     'idx_banner_ads_business_id'),
      ('banner_ads',             'owner_id',        'idx_banner_ads_owner_id'),
      ('business_events',        'user_id',         'idx_business_events_user_id'),
      ('business_subscriptions', 'plan_id',         'idx_business_subscriptions_plan_id'),
      ('businesses',             'archived_by',     'idx_businesses_archived_by'),
      ('categories',             'parent_id',       'idx_categories_parent_id'),
      ('events',                 'created_by',      'idx_events_created_by'),
      ('referrals',              'referrer_id',     'idx_referrals_referrer_id'),
      ('reports',                'reporter_id',     'idx_reports_reporter_id'),
      ('review_hidden',          'hidden_by',       'idx_review_hidden_hidden_by'),
      ('review_user_blocks',     'blocked_user_id', 'idx_review_user_blocks_blocked_user_id'),
      ('search_leads',           'category_id',     'idx_search_leads_category_id')
    ) AS v(tbl, col, idx)
  LOOP
    CONTINUE WHEN to_regclass('public.' || i.idx) IS NOT NULL;
    EXECUTE format('CREATE INDEX %I ON public.%I (%I)', i.idx, i.tbl, i.col);
    INSERT INTO policy_backup.advisor_created VALUES ('index', i.tbl, i.idx) ON CONFLICT DO NOTHING;
  END LOOP;
END
$$;

COMMIT;

SELECT tablename, policyname, cmd, roles::text AS roles
  FROM pg_policies
 WHERE schemaname = 'public' AND policyname ~ '_(select|insert|update|delete)_(anon|authenticated)$'
 ORDER BY 1, 3, 2;
