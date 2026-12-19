-- ============================================================================
-- UDAIPUR GETAWAY (temporary trip on kutchihub.com/travel) - the database part
--
-- The Udaipur Getaway form saves into the normal travel_enquiries table (service = 'holiday', from Ahmedabad to Udaipur), with:
--   trip_type   'stranger' | 'group' | 'couple'
--   details     every extra answer of the form (food, age, gender, emergency contact, number of gents / ladies, ...) as JSON
-- and NO travel date (the batch date is not fixed yet).
--
-- WHAT THIS FILE CHANGES (and nothing else)
--   1. travel_enquiries.trip_type text, nullable, CHECK in ('stranger','group','couple')
--   2. travel_enquiries.details  jsonb, nullable, CHECK: a JSON object, smaller than 4000 bytes
--   3. adults limit 20 -> 50 (travel_enquiries_adults_range): a group can be big
--   4. travel_date may be empty (it was NOT NULL). NEEDED: this trip has no date. Nothing else changes about it: the "no date in
--      the past" rule of the BEFORE INSERT trigger only looks at a date that is there, and return_date >= travel_date passes when
--      there is no date.
--   5. the admin notification trigger function is re-created so a missing date no longer makes the notification text NULL
--      (a NULL text would make the INSERT of the enquiry itself fail). It also says "Udaipur Getaway (Group)" for these enquiries.
--   NOT touched: the INSERT policy (anon + signed-in visitors can still send the form, exactly as before), the SELECT / DELETE
--   policies, and the staff's UPDATE rights (still ONLY status, admin_notes, handled_by: the two new columns get no UPDATE grant).
--
-- Needs public.travel_enquiries (supabase/sql/travel_enquiries.sql). IDEMPOTENT: safe to run more than once. STATUS: NOT APPLIED.
-- Until this runs the app still works: the form saves the enquiry WITHOUT trip_type / details (the answers go into the notes as a
-- short text), with today's date as a placeholder, and with at most 20 adults. So it is safe to deploy the code first.
-- ============================================================================
BEGIN;

DO $$
BEGIN
  IF to_regclass('public.travel_enquiries') IS NULL THEN
    RAISE EXCEPTION 'public.travel_enquiries does not exist: run supabase/sql/travel_enquiries.sql first';
  END IF;
END $$;

-- ---- 1 + 2. new columns ---------------------------------------------------------------------------------------------------------
ALTER TABLE public.travel_enquiries ADD COLUMN IF NOT EXISTS trip_type text;
ALTER TABLE public.travel_enquiries ADD COLUMN IF NOT EXISTS details   jsonb;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.travel_enquiries'::regclass AND conname = 'travel_enquiries_trip_type_chk') THEN
    ALTER TABLE public.travel_enquiries
      ADD CONSTRAINT travel_enquiries_trip_type_chk CHECK (trip_type IS NULL OR trip_type IN ('stranger', 'group', 'couple'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.travel_enquiries'::regclass AND conname = 'travel_enquiries_details_chk') THEN
    ALTER TABLE public.travel_enquiries
      ADD CONSTRAINT travel_enquiries_details_chk CHECK (details IS NULL OR (jsonb_typeof(details) = 'object' AND pg_column_size(details) < 4000));
  END IF;
END $$;

COMMENT ON COLUMN public.travel_enquiries.trip_type IS 'Udaipur Getaway: stranger | group | couple (null for every other enquiry).';
COMMENT ON COLUMN public.travel_enquiries.details   IS 'Udaipur Getaway: the extra answers of the form as a JSON object (food, age, gender, emergency contact, gents / ladies, ...).';

-- ---- 3. adults: 1 to 50 ---------------------------------------------------------------------------------------------------------
ALTER TABLE public.travel_enquiries DROP CONSTRAINT IF EXISTS travel_enquiries_adults_range;
ALTER TABLE public.travel_enquiries ADD CONSTRAINT travel_enquiries_adults_range CHECK (adults BETWEEN 1 AND 50);

-- ---- 4. no travel date for this trip --------------------------------------------------------------------------------------------
ALTER TABLE public.travel_enquiries ALTER COLUMN travel_date DROP NOT NULL;

-- ---- 5. notification text must survive an empty date ------------------------------------------------------------------------------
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
         CASE WHEN NEW.trip_type IS NOT NULL THEN 'Udaipur Getaway (' || initcap(NEW.trip_type) || ')' ELSE initcap(NEW.service) END
           || ': ' || COALESCE(NEW.from_city || ' to ', '') || NEW.to_city
           || COALESCE(' on ' || to_char(NEW.travel_date, 'DD Mon YYYY'), '')
           || ' - ' || NEW.name || ' (' || NEW.mobile || ')',
         '/admin',
         'travel_enquiry',
         NEW.id
    FROM public.user_roles ur
   WHERE ur.role = 'admin';
  RETURN NEW;
END
$$;

REVOKE ALL ON FUNCTION public.notify_admins_on_travel_enquiry() FROM PUBLIC, anon, authenticated;

COMMIT;
