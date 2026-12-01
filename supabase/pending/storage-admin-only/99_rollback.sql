-- Undo 01_policies.sql: puts the six policies back exactly as 01 saved them. WARNING: that lets any signed-in person write to the
-- banners and category icons again, so use it only if admin uploads stop working, and tell the developer. Safe to run twice.
BEGIN;

DO $$
DECLARE
  p record;
  statement text;
BEGIN
  IF to_regclass('policy_backup.storage_admin_only') IS NULL THEN
    RAISE NOTICE 'Nothing to restore: 01 has not been applied, or it was already rolled back.';
    RETURN;
  END IF;
  FOR p IN SELECT * FROM policy_backup.storage_admin_only LOOP
    statement := format('CREATE POLICY %I ON storage.objects AS %s FOR %s TO %s', p.policyname, p.permissive, p.cmd,
                        (SELECT string_agg(CASE WHEN r = 'public' THEN 'public' ELSE quote_ident(r) END, ', ') FROM unnest(p.roles) AS r));
    IF p.qual IS NOT NULL THEN statement := statement || format(' USING (%s)', p.qual); END IF;
    IF p.with_check IS NOT NULL THEN statement := statement || format(' WITH CHECK (%s)', p.with_check); END IF;
    EXECUTE format('DROP POLICY IF EXISTS %I ON storage.objects', p.policyname);
    EXECUTE statement;
    RAISE NOTICE 'restored: %', p.policyname;
  END LOOP;
  DROP TABLE policy_backup.storage_admin_only;
END
$$;

COMMIT;
