-- ============================================================================
-- TRAVEL BOOKING ENQUIRIES  (kutchihub.com/travel)
-- A visitor sends an enquiry (train / flight / bus / hotel / holiday package); the Kutchi Hub team books it by hand and calls back.
-- Nothing is paid or booked through the site.
--
--   public.travel_enquiries   one row per enquiry.
--   RLS                       anon + signed-in visitors can INSERT only (the row must be a fresh "new" one, owned by nobody or by themselves).
--                             A signed-in user can SELECT their own rows (the "My travel enquiries" list). Admins can SELECT / UPDATE / DELETE all.
--                             Nobody else can read, change or delete anything. Signed-out visitors can read NOTHING.
--   rate limit                BEFORE INSERT trigger: at most 3 enquiries per mobile number per hour (the app has the same limit in memory;
--                             this one also covers direct API calls and holds across servers). It also refuses a travel date in the past (India time).
--   admin notification        AFTER INSERT trigger: one row in public.notifications for every admin ("New travel enquiry ...", opens /admin).
--   updated_at                kept by the existing public.update_updated_at_column() trigger function.
--
-- IDEMPOTENT: safe to run more than once (IF NOT EXISTS / DROP ... IF EXISTS / CREATE OR REPLACE).
-- STATUS: NOT APPLIED. Run it in the Supabase SQL editor, then run the verify query at the very end (every row must say ok = true).
-- Needs the existing public.has_role(uuid, app_role), public.update_updated_at_column() and public.notifications / public.user_roles.
--
-- Until this runs the app still works: the form tells the visitor to WhatsApp or call, and the admin tab says the table is not set up.
-- So it is safe to deploy the code first.
-- ============================================================================
BEGIN;

CREATE TABLE IF NOT EXISTS public.travel_enquiries (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  ref_code      text        NOT NULL UNIQUE,                       -- "TRV-4821", made by the app (visitors cannot read rows back)
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  user_id       uuid        REFERENCES auth.users(id) ON DELETE SET NULL,   -- null = sent without signing in
  name          text        NOT NULL,
  mobile        text        NOT NULL,                              -- bare 10 digits
  service       text        NOT NULL,
  from_city     text,                                              -- null for a hotel (or a holiday with no starting city)
  to_city       text        NOT NULL,                              -- for a hotel: the hotel city
  travel_date   date        NOT NULL,                              -- hotel: check-in
  return_date   date,                                              -- hotel: check-out
  adults        integer     NOT NULL DEFAULT 1,
  children      integer     NOT NULL DEFAULT 0,
  travel_class  text,
  notes         text,
  status        text        NOT NULL DEFAULT 'new',
  admin_notes   text,
  handled_by    uuid,                                              -- the admin who last changed it

  CONSTRAINT travel_enquiries_ref_fmt        CHECK (ref_code ~ '^TRV-[0-9]{4,6}$'),
  CONSTRAINT travel_enquiries_name_len       CHECK (char_length(btrim(name)) BETWEEN 2 AND 80),
  CONSTRAINT travel_enquiries_mobile_fmt     CHECK (mobile ~ '^[6-9][0-9]{9}$'),
  CONSTRAINT travel_enquiries_service_chk    CHECK (service IN ('train', 'flight', 'bus', 'hotel', 'holiday')),
  CONSTRAINT travel_enquiries_from_len       CHECK (from_city IS NULL OR char_length(btrim(from_city)) BETWEEN 2 AND 80),
  CONSTRAINT travel_enquiries_to_len         CHECK (char_length(btrim(to_city)) BETWEEN 2 AND 80),
  CONSTRAINT travel_enquiries_cities_chk     CHECK (service IN ('hotel','holiday') OR from_city IS NOT NULL),   -- flight / train / bus need a from city; a hotel or holiday may leave it NULL
  CONSTRAINT travel_enquiries_return_chk     CHECK (return_date IS NULL OR return_date >= travel_date),
  CONSTRAINT travel_enquiries_adults_range   CHECK (adults BETWEEN 1 AND 20),
  CONSTRAINT travel_enquiries_children_range CHECK (children BETWEEN 0 AND 10),
  CONSTRAINT travel_enquiries_class_len      CHECK (travel_class IS NULL OR char_length(travel_class) <= 40),
  CONSTRAINT travel_enquiries_notes_len      CHECK (notes IS NULL OR char_length(notes) <= 500),
  CONSTRAINT travel_enquiries_status_chk     CHECK (status IN ('new', 'contacted', 'quoted', 'booked', 'cancelled')),
  CONSTRAINT travel_enquiries_admin_notes_len CHECK (admin_notes IS NULL OR char_length(admin_notes) <= 2000)
);

-- A table made by an earlier run keeps its old rule, so the cities rule is replaced here too (a holiday may have no from city).
ALTER TABLE public.travel_enquiries DROP CONSTRAINT IF EXISTS travel_enquiries_cities_chk;
ALTER TABLE public.travel_enquiries ADD CONSTRAINT travel_enquiries_cities_chk
  CHECK (service IN ('hotel','holiday') OR from_city IS NOT NULL);

COMMENT ON TABLE public.travel_enquiries IS
  'Travel booking enquiries from kutchihub.com/travel. The team books by hand and calls the customer back. No payments.';

-- ---- Indexes -----------------------------------------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS travel_enquiries_status_created_idx ON public.travel_enquiries (status, created_at DESC);
CREATE INDEX IF NOT EXISTS travel_enquiries_mobile_created_idx ON public.travel_enquiries (mobile, created_at DESC);
CREATE INDEX IF NOT EXISTS travel_enquiries_user_idx           ON public.travel_enquiries (user_id);
-- (ref_code already has a unique index from its UNIQUE constraint.)

-- ---- updated_at ---------------------------------------------------------------------------------------------------------
DROP TRIGGER IF EXISTS update_travel_enquiries_updated_at ON public.travel_enquiries;
CREATE TRIGGER update_travel_enquiries_updated_at
  BEFORE UPDATE ON public.travel_enquiries
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ---- Row level security -------------------------------------------------------------------------------------------------
ALTER TABLE public.travel_enquiries ENABLE ROW LEVEL SECURITY;

-- Table privileges (RLS then narrows them): signed-out visitors may only INSERT; signed-in users may INSERT and SELECT (their own rows /
-- all rows for an admin); UPDATE and DELETE are granted to signed-in sessions but the policies below give them to admins only.
REVOKE ALL ON public.travel_enquiries FROM PUBLIC, anon, authenticated;
GRANT INSERT                  ON public.travel_enquiries TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.travel_enquiries TO authenticated;
GRANT ALL                     ON public.travel_enquiries TO service_role;

-- Anyone (also signed out) may send an enquiry. The row must be a brand-new one: nobody can plant a status, admin notes or a handler,
-- and a signed-in user can only attach the enquiry to their own account.
DROP POLICY IF EXISTS "anyone can send a travel enquiry" ON public.travel_enquiries;
CREATE POLICY "anyone can send a travel enquiry"
  ON public.travel_enquiries FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    (user_id IS NULL OR user_id = (SELECT auth.uid()))
    AND status = 'new'
    AND admin_notes IS NULL
    AND handled_by IS NULL
  );

-- Read: the owner sees their own rows, an admin sees all. ONE policy (two permissive SELECT policies would run both for every row).
DROP POLICY IF EXISTS "own or admin can read travel enquiries" ON public.travel_enquiries;
CREATE POLICY "own or admin can read travel enquiries"
  ON public.travel_enquiries FOR SELECT
  TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR (SELECT public.has_role((SELECT auth.uid()), 'admin'))
  );

DROP POLICY IF EXISTS "admins update travel enquiries" ON public.travel_enquiries;
CREATE POLICY "admins update travel enquiries"
  ON public.travel_enquiries FOR UPDATE
  TO authenticated
  USING      ((SELECT public.has_role((SELECT auth.uid()), 'admin')))
  WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin')));

DROP POLICY IF EXISTS "admins delete travel enquiries" ON public.travel_enquiries;
CREATE POLICY "admins delete travel enquiries"
  ON public.travel_enquiries FOR DELETE
  TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin')));

-- ---- BEFORE INSERT: rate limit per mobile + no travel date in the past ----------------------------------------------------
CREATE OR REPLACE FUNCTION public.travel_enquiries_before_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER                       -- visitors cannot SELECT the table, but the trigger must count its rows
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.travel_date < (now() AT TIME ZONE 'Asia/Kolkata')::date THEN
    RAISE EXCEPTION 'travel_enquiry_date_in_past' USING ERRCODE = 'P0001';
  END IF;

  IF (
    SELECT count(*) FROM public.travel_enquiries t
     WHERE t.mobile = NEW.mobile AND t.created_at > now() - interval '1 hour'
  ) >= 3 THEN
    RAISE EXCEPTION 'travel_enquiry_rate_limited' USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END
$$;

REVOKE ALL ON FUNCTION public.travel_enquiries_before_insert() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS travel_enquiries_before_insert ON public.travel_enquiries;
CREATE TRIGGER travel_enquiries_before_insert
  BEFORE INSERT ON public.travel_enquiries
  FOR EACH ROW EXECUTE FUNCTION public.travel_enquiries_before_insert();

-- ---- AFTER INSERT: tell every admin (bell icon in the header) ----------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.notify_admins_on_travel_enquiry()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  INSERT INTO public.notifications (user_id, type, title, body, link_url, entity_type, entity_id)
  SELECT ur.user_id,
         'travel_enquiry',
         'New travel enquiry ' || NEW.ref_code,
         initcap(NEW.service) || ': ' || COALESCE(NEW.from_city || ' to ', '') || NEW.to_city
           || ' on ' || to_char(NEW.travel_date, 'DD Mon YYYY') || ' - ' || NEW.name || ' (' || NEW.mobile || ')',
         '/admin',
         'travel_enquiry',
         NEW.id
    FROM public.user_roles ur
   WHERE ur.role = 'admin';
  RETURN NEW;
END
$$;

REVOKE ALL ON FUNCTION public.notify_admins_on_travel_enquiry() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_notify_admins_on_travel_enquiry ON public.travel_enquiries;
CREATE TRIGGER trg_notify_admins_on_travel_enquiry
  AFTER INSERT ON public.travel_enquiries
  FOR EACH ROW EXECUTE FUNCTION public.notify_admins_on_travel_enquiry();

COMMIT;

-- ============================================================================
-- VERIFY (read-only). Run this after the block above. Every row must say ok = true.
-- ============================================================================
SELECT 'table travel_enquiries exists' AS check,
       to_regclass('public.travel_enquiries') IS NOT NULL AS ok
UNION ALL
SELECT 'row level security is ON',
       COALESCE((SELECT relrowsecurity FROM pg_class WHERE oid = to_regclass('public.travel_enquiries')), false)
UNION ALL
SELECT 'policies: 1 INSERT (anon + authenticated), 1 SELECT, 1 UPDATE, 1 DELETE, nothing else',
       (SELECT count(*) FROM pg_policies WHERE schemaname = 'public' AND tablename = 'travel_enquiries' AND cmd = 'INSERT') = 1
       AND (SELECT count(*) FROM pg_policies WHERE schemaname = 'public' AND tablename = 'travel_enquiries' AND cmd = 'SELECT') = 1
       AND (SELECT count(*) FROM pg_policies WHERE schemaname = 'public' AND tablename = 'travel_enquiries' AND cmd = 'UPDATE') = 1
       AND (SELECT count(*) FROM pg_policies WHERE schemaname = 'public' AND tablename = 'travel_enquiries' AND cmd = 'DELETE') = 1
       AND NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'travel_enquiries' AND cmd = 'ALL')
UNION ALL
SELECT 'the INSERT policy covers anon and authenticated',
       EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'travel_enquiries' AND cmd = 'INSERT'
                AND roles @> ARRAY['anon', 'authenticated']::name[])
UNION ALL
SELECT 'the SELECT / UPDATE / DELETE policies are for authenticated only and check has_role(..., admin) (SELECT also allows own rows)',
       (SELECT bool_and(roles = ARRAY['authenticated']::name[]) FROM pg_policies WHERE schemaname = 'public' AND tablename = 'travel_enquiries' AND cmd IN ('SELECT', 'UPDATE', 'DELETE'))
       AND (SELECT bool_and(qual LIKE '%has_role%' AND qual LIKE '%admin%') FROM pg_policies WHERE schemaname = 'public' AND tablename = 'travel_enquiries' AND cmd IN ('SELECT', 'UPDATE', 'DELETE'))
UNION ALL
SELECT 'anon can INSERT but cannot SELECT / UPDATE / DELETE',
       has_table_privilege('anon', 'public.travel_enquiries', 'INSERT')
       AND NOT has_table_privilege('anon', 'public.travel_enquiries', 'SELECT')
       AND NOT has_table_privilege('anon', 'public.travel_enquiries', 'UPDATE')
       AND NOT has_table_privilege('anon', 'public.travel_enquiries', 'DELETE')
UNION ALL
SELECT 'authenticated has INSERT / SELECT / UPDATE / DELETE privileges (narrowed to own rows / admins by the policies)',
       has_table_privilege('authenticated', 'public.travel_enquiries', 'INSERT')
       AND has_table_privilege('authenticated', 'public.travel_enquiries', 'SELECT')
       AND has_table_privilege('authenticated', 'public.travel_enquiries', 'UPDATE')
       AND has_table_privilege('authenticated', 'public.travel_enquiries', 'DELETE')
UNION ALL
SELECT 'the 3 indexes exist (status+created_at, mobile+created_at, user_id)',
       (SELECT count(*) FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'travel_enquiries'
          AND indexname IN ('travel_enquiries_status_created_idx', 'travel_enquiries_mobile_created_idx', 'travel_enquiries_user_idx')) = 3
UNION ALL
SELECT 'check constraints present (at least 14)',
       (SELECT count(*) FROM pg_constraint WHERE conrelid = 'public.travel_enquiries'::regclass AND contype = 'c') >= 14
UNION ALL
SELECT 'triggers enabled: updated_at, before insert (rate limit), after insert (admin notification)',
       (SELECT count(*) FROM pg_trigger WHERE tgrelid = 'public.travel_enquiries'::regclass AND NOT tgisinternal AND tgenabled = 'O'
          AND tgname IN ('update_travel_enquiries_updated_at', 'travel_enquiries_before_insert', 'trg_notify_admins_on_travel_enquiry')) = 3
UNION ALL
SELECT 'trigger functions are not callable by anon / authenticated',
       NOT has_function_privilege('anon', 'public.travel_enquiries_before_insert()', 'EXECUTE')
       AND NOT has_function_privilege('authenticated', 'public.travel_enquiries_before_insert()', 'EXECUTE')
       AND NOT has_function_privilege('anon', 'public.notify_admins_on_travel_enquiry()', 'EXECUTE')
       AND NOT has_function_privilege('authenticated', 'public.notify_admins_on_travel_enquiry()', 'EXECUTE')
UNION ALL
SELECT 'trigger functions are SECURITY DEFINER with a fixed search_path',
       (SELECT bool_and(p.prosecdef AND p.proconfig IS NOT NULL AND p.proconfig::text LIKE '%search_path%')
          FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
         WHERE n.nspname = 'public' AND p.proname IN ('travel_enquiries_before_insert', 'notify_admins_on_travel_enquiry'));

-- Manual checks (not part of the automatic ones above; delete the test rows afterwards, as an admin):
--   * four INSERTs for the same mobile inside an hour: the fourth must fail with 'travel_enquiry_rate_limited'.
--   * an INSERT with a travel_date of yesterday must fail with 'travel_enquiry_date_in_past'.
--   * as anon (e.g. the API with only the publishable key): INSERT works, SELECT returns no rows / permission denied.
--   * a new enquiry makes one notification per admin:  SELECT count(*) FROM public.notifications WHERE type = 'travel_enquiry';

-- ============================================================================
-- REVERT (only if you ever need to undo this; EXPORT THE ENQUIRIES FIRST - admin panel > Travel enquiries > Export CSV):
--   BEGIN;
--   DROP TRIGGER IF EXISTS trg_notify_admins_on_travel_enquiry ON public.travel_enquiries;
--   DROP TRIGGER IF EXISTS travel_enquiries_before_insert       ON public.travel_enquiries;
--   DROP TABLE    IF EXISTS public.travel_enquiries;
--   DROP FUNCTION IF EXISTS public.notify_admins_on_travel_enquiry();
--   DROP FUNCTION IF EXISTS public.travel_enquiries_before_insert();
--   COMMIT;
-- ============================================================================
