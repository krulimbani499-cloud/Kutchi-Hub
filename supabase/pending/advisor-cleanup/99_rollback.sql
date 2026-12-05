-- ============================================================================
-- UNDO 01_security.sql and 02_performance.sql: the exact previous policies, function grants and search_path come back from
-- the copy those files saved in schema policy_backup, and the indexes 02 created are dropped. Safe to run twice, and safe if
-- only 01 was run. A policy that neither file touched is left alone.
-- STATUS: NOT RUN.
-- ============================================================================
BEGIN;
SET LOCAL search_path = public;
SET LOCAL lock_timeout = '5s';

DO $$
DECLARE
  i record;
BEGIN
  IF to_regclass('policy_backup.advisor_policies') IS NOT NULL THEN
    PERFORM policy_backup.advisor_restore_policies();
    FOR i IN SELECT name FROM policy_backup.advisor_created WHERE kind = 'index' LOOP
      EXECUTE format('DROP INDEX IF EXISTS public.%I', i.name);
    END LOOP;
    DROP TABLE policy_backup.advisor_policies, policy_backup.advisor_created;
    DROP FUNCTION policy_backup.advisor_restore_policies();
    DROP FUNCTION policy_backup.advisor_wrap(text);
    DROP FUNCTION policy_backup.advisor_unwrap(text);
  END IF;

  IF to_regclass('policy_backup.advisor_functions') IS NOT NULL THEN
    PERFORM policy_backup.advisor_restore_functions();
    -- the leaderboard, closed by 01: callable again by visitors and signed-in users
    GRANT EXECUTE ON FUNCTION public.get_leaderboard(integer) TO anon, authenticated;
    DROP TABLE policy_backup.advisor_functions;
    DROP FUNCTION policy_backup.advisor_restore_functions();
  END IF;
END
$$;

COMMIT;

SELECT 'rolled back' AS result,
       (SELECT count(*) FROM pg_policies WHERE schemaname = 'public') AS public_policies,
       has_function_privilege('anon', 'public.business_owner_can_edit(uuid)', 'EXECUTE') AS visitor_can_call_owner_check,
       has_function_privilege('anon', 'public.get_leaderboard(integer)', 'EXECUTE')       AS visitor_can_call_leaderboard,
       has_function_privilege('authenticated', 'public.get_leaderboard(integer)', 'EXECUTE') AS signed_in_can_call_leaderboard;
