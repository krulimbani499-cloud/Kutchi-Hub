-- ============================================================================
-- TRAVEL PARTNER PANEL (/travel-admin) - STEP 2 of 2: what the role may touch
--
-- Run 01_add_travel_admin_role.sql FIRST (separately). This file checks that and stops with a clear message if it was not done.
-- Also needs public.travel_enquiries (supabase/sql/travel_enquiries.sql). IDEMPOTENT: safe to run more than once. STATUS: NOT APPLIED.
--
-- WHAT IT DOES
--   1. travel_enquiries columns status / admin_notes / updated_at (+ handled_by) and the updated_at trigger: they are ALREADY in
--      supabase/sql/travel_enquiries.sql, so on a database that ran it these lines change nothing (ADD COLUMN IF NOT EXISTS).
--   2. Row level security:
--        INSERT  unchanged: anon + signed-in visitors can still send the website form (this file does not touch that policy).
--        SELECT  an enquiry's own sender (the "My travel enquiries" list on the site) + admin + travel_admin.
--        UPDATE  admin + travel_admin only, and only the columns status, admin_notes, handled_by (column privileges below).
--        DELETE  admin only.
--   3. Nothing else: no policy of any other table is created or changed, so travel_admin gets NO extra access to businesses, plans,
--      banners, profiles, user_roles of others, ... (a verify query at the end proves no other table's policy mentions it).
--
-- The status list stays new / contacted / quoted / booked / cancelled ('quoted' is used by the existing admin tab and the site's
-- "My travel enquiries" wording), so no existing row or screen breaks.
-- ============================================================================
BEGIN;

-- ---- 0. Guards: stop early with a clear message --------------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.travel_enquiries') IS NULL THEN
    RAISE EXCEPTION 'public.travel_enquiries does not exist: run supabase/sql/travel_enquiries.sql first';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_enum WHERE enumtypid = 'public.app_role'::regtype AND enumlabel = 'travel_admin') THEN
    RAISE EXCEPTION 'The role travel_admin does not exist yet: run 01_add_travel_admin_role.sql first, let it finish, then run this file';
  END IF;
END $$;

-- ---- 1. Columns + updated_at trigger (no-ops when travel_enquiries.sql was run) -------------------------------------------------
ALTER TABLE public.travel_enquiries ADD COLUMN IF NOT EXISTS status      text        NOT NULL DEFAULT 'new';
ALTER TABLE public.travel_enquiries ADD COLUMN IF NOT EXISTS admin_notes text;
ALTER TABLE public.travel_enquiries ADD COLUMN IF NOT EXISTS updated_at  timestamptz NOT NULL DEFAULT now();
ALTER TABLE public.travel_enquiries ADD COLUMN IF NOT EXISTS handled_by  uuid;      -- the staff member who last changed the row

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.travel_enquiries'::regclass AND conname = 'travel_enquiries_status_chk') THEN
    ALTER TABLE public.travel_enquiries
      ADD CONSTRAINT travel_enquiries_status_chk CHECK (status IN ('new', 'contacted', 'quoted', 'booked', 'cancelled'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.travel_enquiries'::regclass AND conname = 'travel_enquiries_admin_notes_len') THEN
    ALTER TABLE public.travel_enquiries
      ADD CONSTRAINT travel_enquiries_admin_notes_len CHECK (admin_notes IS NULL OR char_length(admin_notes) <= 2000);
  END IF;
END $$;

DROP TRIGGER IF EXISTS update_travel_enquiries_updated_at ON public.travel_enquiries;
CREATE TRIGGER update_travel_enquiries_updated_at
  BEFORE UPDATE ON public.travel_enquiries
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ---- 2. Row level security -----------------------------------------------------------------------------------------------------
ALTER TABLE public.travel_enquiries ENABLE ROW LEVEL SECURITY;
-- (The INSERT policy "anyone can send a travel enquiry" is NOT touched: the website form keeps working exactly as before.)

-- SELECT: own rows (the customer's "My travel enquiries" list), admin, travel_admin. ONE policy (two permissive SELECT policies would
-- both be evaluated for every row).
DROP POLICY IF EXISTS "own or admin can read travel enquiries"                  ON public.travel_enquiries;
DROP POLICY IF EXISTS "own, admin or travel_admin can read travel enquiries"    ON public.travel_enquiries;
CREATE POLICY "own, admin or travel_admin can read travel enquiries"
  ON public.travel_enquiries FOR SELECT
  TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR (SELECT public.has_role((SELECT auth.uid()), 'admin'))
    OR (SELECT public.has_role((SELECT auth.uid()), 'travel_admin'))
  );

-- UPDATE: admin + travel_admin. The new row may only name the person doing the change as its handler.
DROP POLICY IF EXISTS "admins update travel enquiries"                          ON public.travel_enquiries;
DROP POLICY IF EXISTS "admin or travel_admin update travel enquiries"           ON public.travel_enquiries;
CREATE POLICY "admin or travel_admin update travel enquiries"
  ON public.travel_enquiries FOR UPDATE
  TO authenticated
  USING (
    (SELECT public.has_role((SELECT auth.uid()), 'admin'))
    OR (SELECT public.has_role((SELECT auth.uid()), 'travel_admin'))
  )
  WITH CHECK (
    (
      (SELECT public.has_role((SELECT auth.uid()), 'admin'))
      OR (SELECT public.has_role((SELECT auth.uid()), 'travel_admin'))
    )
    AND (handled_by IS NULL OR handled_by = (SELECT auth.uid()))
  );

-- DELETE: admin only (same rule as before, re-created so this file is complete on its own).
DROP POLICY IF EXISTS "admins delete travel enquiries" ON public.travel_enquiries;
CREATE POLICY "admins delete travel enquiries"
  ON public.travel_enquiries FOR DELETE
  TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin')));

-- Column privileges: a signed-in session may change ONLY status, admin_notes and handled_by (the row policy cannot limit columns).
-- Nobody can edit a customer's name, mobile, trip or date through the API. updated_at is set by the trigger, not by the caller.
REVOKE UPDATE ON public.travel_enquiries FROM authenticated;
GRANT  UPDATE (status, admin_notes, handled_by) ON public.travel_enquiries TO authenticated;

COMMIT;

-- ============================================================================
-- 3. GIVE THE PARTNER THE ROLE (do this after you created their user in Supabase > Authentication > Users with email + password).
--    Un-comment, put their login email in, run it. Safe to repeat.
-- ============================================================================
-- INSERT INTO public.user_roles (user_id, role)
-- SELECT id, 'travel_admin' FROM auth.users WHERE email = 'PARTNER_EMAIL_HERE'
-- ON CONFLICT (user_id, role) DO NOTHING;

-- ============================================================================
-- VERIFY (read-only). Run after the block above. Every row must say ok = true.
-- ============================================================================
SELECT 'role travel_admin exists in app_role' AS check,
       EXISTS (SELECT 1 FROM pg_enum WHERE enumtypid = 'public.app_role'::regtype AND enumlabel = 'travel_admin') AS ok
UNION ALL
SELECT 'travel_enquiries has status, admin_notes, updated_at, handled_by',
       (SELECT count(*) FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'travel_enquiries'
           AND column_name IN ('status', 'admin_notes', 'updated_at', 'handled_by')) = 4
UNION ALL
SELECT 'updated_at trigger is on',
       EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.travel_enquiries'::regclass AND NOT tgisinternal
                AND tgname = 'update_travel_enquiries_updated_at' AND tgenabled = 'O')
UNION ALL
SELECT 'INSERT policy still there for anon + authenticated (website form)',
       EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'travel_enquiries' AND cmd = 'INSERT'
                AND roles @> ARRAY['anon', 'authenticated']::name[])
UNION ALL
SELECT 'exactly 1 INSERT, 1 SELECT, 1 UPDATE, 1 DELETE policy and no ALL policy',
       (SELECT count(*) FILTER (WHERE cmd = 'INSERT') FROM pg_policies WHERE schemaname = 'public' AND tablename = 'travel_enquiries') = 1
       AND (SELECT count(*) FILTER (WHERE cmd = 'SELECT') FROM pg_policies WHERE schemaname = 'public' AND tablename = 'travel_enquiries') = 1
       AND (SELECT count(*) FILTER (WHERE cmd = 'UPDATE') FROM pg_policies WHERE schemaname = 'public' AND tablename = 'travel_enquiries') = 1
       AND (SELECT count(*) FILTER (WHERE cmd = 'DELETE') FROM pg_policies WHERE schemaname = 'public' AND tablename = 'travel_enquiries') = 1
       AND NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'travel_enquiries' AND cmd = 'ALL')
UNION ALL
SELECT 'SELECT / UPDATE policies mention travel_admin; DELETE does not',
       (SELECT bool_and(qual LIKE '%travel_admin%') FROM pg_policies WHERE schemaname = 'public' AND tablename = 'travel_enquiries' AND cmd IN ('SELECT', 'UPDATE'))
       AND NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'travel_enquiries' AND cmd = 'DELETE' AND qual LIKE '%travel_admin%')
UNION ALL
SELECT 'anon still cannot SELECT / UPDATE / DELETE',
       has_table_privilege('anon', 'public.travel_enquiries', 'INSERT')
       AND NOT has_table_privilege('anon', 'public.travel_enquiries', 'SELECT')
       AND NOT has_table_privilege('anon', 'public.travel_enquiries', 'UPDATE')
       AND NOT has_table_privilege('anon', 'public.travel_enquiries', 'DELETE')
UNION ALL
SELECT 'a signed-in session can UPDATE only status / admin_notes / handled_by',
       has_column_privilege('authenticated', 'public.travel_enquiries', 'status', 'UPDATE')
       AND has_column_privilege('authenticated', 'public.travel_enquiries', 'admin_notes', 'UPDATE')
       AND has_column_privilege('authenticated', 'public.travel_enquiries', 'handled_by', 'UPDATE')
       AND NOT has_column_privilege('authenticated', 'public.travel_enquiries', 'name', 'UPDATE')
       AND NOT has_column_privilege('authenticated', 'public.travel_enquiries', 'mobile', 'UPDATE')
       AND NOT has_column_privilege('authenticated', 'public.travel_enquiries', 'user_id', 'UPDATE')
UNION ALL
SELECT 'NO policy on any other table mentions travel_admin (the role reaches travel_enquiries only)',
       NOT EXISTS (SELECT 1 FROM pg_policies
                    WHERE NOT (schemaname = 'public' AND tablename = 'travel_enquiries')
                      AND (COALESCE(qual, '') ILIKE '%travel_admin%' OR COALESCE(with_check, '') ILIKE '%travel_admin%'));

-- Who has the role right now (should be empty until you run the INSERT above):
-- SELECT u.email, ur.created_at FROM public.user_roles ur JOIN auth.users u ON u.id = ur.user_id WHERE ur.role = 'travel_admin';

-- ============================================================================
-- REVERT (restores the previous access rules; the enum value stays, see file 01):
--   BEGIN;
--   DELETE FROM public.user_roles WHERE role = 'travel_admin';
--   DROP POLICY IF EXISTS "own, admin or travel_admin can read travel enquiries" ON public.travel_enquiries;
--   CREATE POLICY "own or admin can read travel enquiries" ON public.travel_enquiries FOR SELECT TO authenticated
--     USING (user_id = (SELECT auth.uid()) OR (SELECT public.has_role((SELECT auth.uid()), 'admin')));
--   DROP POLICY IF EXISTS "admin or travel_admin update travel enquiries" ON public.travel_enquiries;
--   CREATE POLICY "admins update travel enquiries" ON public.travel_enquiries FOR UPDATE TO authenticated
--     USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'))) WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin')));
--   GRANT UPDATE ON public.travel_enquiries TO authenticated;
--   COMMIT;
-- ============================================================================
