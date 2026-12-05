-- ============================================================================
-- ADVISOR CLEANUP 1/2: SECURITY. Run first, in the Supabase SQL editor. All or nothing.
-- STATUS: NOT RUN. Undo: 99_rollback.sql. Check afterwards: 03_verify.sql (after 02_performance.sql).
--
--   * 8 trigger functions: nobody can call them as RPC any more. Triggers keep firing: Postgres checks EXECUTE when a trigger is
--     CREATED, not when it fires.
--   * business_has_active_plan, get_business_plan: a visitor (anon) can no longer call them. No policy and no anon call in the
--     app uses them. (If the live database does have a visitor policy that uses one, that one is left as it is.)
--   * business_owner_can_edit is revoked from anon at the END of 02_performance.sql (a policy still needs it until then).
--   * get_leaderboard: nobody can call it through the API. No screen uses it (the leaderboard section on the home page is
--     commented out). BEFORE bringing that section back: GRANT EXECUTE ON FUNCTION public.get_leaderboard(integer) TO anon, authenticated;
--   * business_can_use_catalog, business_file_is_public, business_visible_to_caller, review_visible_to_caller,
--     apply_referral_code: unchanged (policies or the app need them).
--   * track_business_archive gets a fixed search_path.
--   * pg_net stays in schema public on purpose: moving it can break the pg_cron jobs that call it.
-- ============================================================================
BEGIN;
SET LOCAL search_path = public;
SET LOCAL lock_timeout = '5s';

-- 0. Remember how things are now (kept only the first time, so a second run does not overwrite the originals).
CREATE SCHEMA IF NOT EXISTS policy_backup;
REVOKE ALL ON SCHEMA policy_backup FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS policy_backup.advisor_functions (
  signature text PRIMARY KEY,
  acl       aclitem[],
  config    text[],
  saved_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE policy_backup.advisor_functions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON policy_backup.advisor_functions FROM PUBLIC, anon, authenticated;

INSERT INTO policy_backup.advisor_functions (signature, acl, config)
SELECT p.oid::regprocedure::text, coalesce(p.proacl, acldefault('f', p.proowner)), p.proconfig
  FROM pg_proc p
 WHERE p.pronamespace = 'public'::regnamespace
   AND p.proname IN ('enforce_banner_ad_plan_limit', 'enforce_business_plan_limit', 'enforce_plan_section_update',
                     'enqueue_city_notification', 'guard_business_admin_columns', 'guard_business_catalog',
                     'guard_business_notify_city', 'sync_business_current_plan', 'business_has_active_plan',
                     'get_business_plan', 'business_owner_can_edit', 'track_business_archive', 'get_leaderboard')
ON CONFLICT (signature) DO NOTHING;

-- Used by 99_rollback.sql, and by 03_verify.sql (inside a part it undoes) to compare with how things were.
CREATE OR REPLACE FUNCTION policy_backup.advisor_restore_functions()
RETURNS void LANGUAGE plpgsql SET search_path = public AS $fn$
DECLARE
  f record;
  g record;
BEGIN
  FOR f IN SELECT * FROM policy_backup.advisor_functions LOOP
    CONTINUE WHEN to_regprocedure(f.signature) IS NULL;
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated, service_role', f.signature);
    FOR g IN
      SELECT x.grantee, x.is_grantable
        FROM aclexplode(f.acl) x
       WHERE x.privilege_type = 'EXECUTE'
         AND x.grantee <> (SELECT proowner FROM pg_proc WHERE oid = to_regprocedure(f.signature))
    LOOP
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO %s%s', f.signature,
                     CASE WHEN g.grantee = 0 THEN 'PUBLIC' ELSE quote_ident(pg_get_userbyid(g.grantee)) END,
                     CASE WHEN g.is_grantable THEN ' WITH GRANT OPTION' ELSE '' END);
    END LOOP;
    IF f.signature LIKE '%track_business_archive()' THEN
      IF f.config IS NULL OR NOT EXISTS (SELECT 1 FROM unnest(f.config) c WHERE c LIKE 'search_path=%') THEN
        EXECUTE format('ALTER FUNCTION %s RESET search_path', f.signature);
      ELSE
        EXECUTE format('ALTER FUNCTION %s SET search_path = %s', f.signature,
                       (SELECT substr(c, length('search_path=') + 1) FROM unnest(f.config) c WHERE c LIKE 'search_path=%'));
      END IF;
    END IF;
  END LOOP;
END
$fn$;
REVOKE ALL ON FUNCTION policy_backup.advisor_restore_functions() FROM PUBLIC;

-- 1. Stop if the live database is not what this file expects.
DO $$
DECLARE
  name text;
  bad text;
BEGIN
  FOREACH name IN ARRAY ARRAY['enforce_banner_ad_plan_limit', 'enforce_business_plan_limit', 'enforce_plan_section_update',
                              'enqueue_city_notification', 'guard_business_admin_columns', 'guard_business_catalog',
                              'guard_business_notify_city', 'sync_business_current_plan'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname = name
                      AND prorettype = 'trigger'::regtype) THEN
      RAISE EXCEPTION 'public.%() is missing or is not a trigger function. Nothing changed.', name;
    END IF;
  END LOOP;

  -- No function that runs with the caller's own rights may call a helper we are about to close to visitors
  -- (a SECURITY DEFINER function runs as its owner and is not affected).
  SELECT string_agg(p.oid::regprocedure::text, ', ') INTO bad
    FROM pg_proc p
   WHERE p.pronamespace = 'public'::regnamespace
     AND NOT p.prosecdef
     AND p.prosrc ~ '\m(business_has_active_plan|get_business_plan)\s*\(';
  IF bad IS NOT NULL THEN
    RAISE EXCEPTION 'These functions call business_has_active_plan / get_business_plan with the caller''s rights: %. Nothing changed.', bad;
  END IF;
END
$$;

-- 2. Trigger functions: not callable by anyone through the API. (PUBLIC must go too, or anon keeps EXECUTE through it.)
REVOKE EXECUTE ON FUNCTION public.enforce_banner_ad_plan_limit()  FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.enforce_business_plan_limit()   FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.enforce_plan_section_update()   FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.enqueue_city_notification()     FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.guard_business_admin_columns()  FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.guard_business_catalog()        FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.guard_business_notify_city()    FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.sync_business_current_plan()    FROM PUBLIC, anon, authenticated;

-- 3. Helpers that no visitor needs. Signed-in users keep them (the dashboard calls business_has_active_plan).
DO $$
DECLARE
  fn text;
BEGIN
  FOREACH fn IN ARRAY ARRAY['public.business_has_active_plan(uuid)', 'public.get_business_plan(uuid)'] LOOP
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', fn);
    -- a policy that visitors are subject to needs it: leave it open
    CONTINUE WHEN EXISTS (
      SELECT 1 FROM pg_depend d JOIN pg_policy pol ON d.classid = 'pg_policy'::regclass AND pol.oid = d.objid
       WHERE d.refclassid = 'pg_proc'::regclass AND d.refobjid = fn::regprocedure
         AND (0 = ANY (pol.polroles) OR 'anon'::regrole = ANY (pol.polroles)));
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon', fn);
  END LOOP;
END
$$;

-- The leaderboard is not shown anywhere: closed to visitors and signed-in users.
REVOKE EXECUTE ON FUNCTION public.get_leaderboard(integer) FROM PUBLIC, anon, authenticated;

-- 4. Fixed search_path.
ALTER FUNCTION public.track_business_archive() SET search_path = public, pg_temp;

-- 5. Proof before committing.
DO $$
DECLARE
  bad text;
BEGIN
  SELECT string_agg(p.proname, ', ') INTO bad
    FROM pg_proc p
   WHERE p.pronamespace = 'public'::regnamespace
     AND p.proname IN ('enforce_banner_ad_plan_limit', 'enforce_business_plan_limit', 'enforce_plan_section_update',
                       'enqueue_city_notification', 'guard_business_admin_columns', 'guard_business_catalog',
                       'guard_business_notify_city', 'sync_business_current_plan')
     AND (has_function_privilege('anon', p.oid, 'EXECUTE') OR has_function_privilege('authenticated', p.oid, 'EXECUTE'));
  IF bad IS NOT NULL THEN
    RAISE EXCEPTION 'Still callable after the revoke: %. Nothing changed.', bad;
  END IF;
  IF has_function_privilege('anon', 'public.get_leaderboard(integer)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.get_leaderboard(integer)', 'EXECUTE') THEN
    RAISE EXCEPTION 'get_leaderboard is still callable after the revoke. Nothing changed.';
  END IF;
  IF NOT has_function_privilege('authenticated', 'public.business_has_active_plan(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Signed-in users lost business_has_active_plan. Nothing changed.';
  END IF;
END
$$;

COMMIT;

SELECT p.oid::regprocedure::text AS function,
       has_function_privilege('anon', p.oid, 'EXECUTE')          AS visitor_can_call,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') AS signed_in_can_call,
       array_to_string(p.proconfig, ' ')                         AS settings
  FROM pg_proc p
 WHERE p.pronamespace = 'public'::regnamespace
   AND p.proname IN ('enforce_banner_ad_plan_limit', 'enforce_business_plan_limit', 'enforce_plan_section_update',
                     'enqueue_city_notification', 'guard_business_admin_columns', 'guard_business_catalog',
                     'guard_business_notify_city', 'sync_business_current_plan', 'business_has_active_plan',
                     'get_business_plan', 'business_owner_can_edit', 'track_business_archive', 'get_leaderboard')
 ORDER BY 1;
