-- ============================================================================
-- TRAVEL PACKAGES - STEP 3 of 3: which package an enquiry is about
--
-- Adds travel_enquiries.package_id (nullable, FK to travel_packages, ON DELETE SET NULL: deleting a package keeps its enquiries).
-- The "Enquire now" button of a package opens the /travel form with this id; the website form keeps working without it.
-- The INSERT policy of travel_enquiries is NOT touched (anon + signed-in visitors can still send the form, exactly as before): the
-- table-level INSERT privilege already covers a new column, and the policy checks only the status / notes / owner of the new row.
-- The SELECT / UPDATE rules are not touched either (the staff's UPDATE stays limited to status, admin_notes, handled_by).
-- Needs public.travel_enquiries and public.travel_packages (file 01). IDEMPOTENT. STATUS: NOT APPLIED.
-- Until this runs the app still works: it only leaves package_id out (the enquiry then still names the package in its notes).
-- ============================================================================
BEGIN;

DO $$
BEGIN
  IF to_regclass('public.travel_enquiries') IS NULL THEN
    RAISE EXCEPTION 'public.travel_enquiries does not exist: run supabase/sql/travel_enquiries.sql first';
  END IF;
  IF to_regclass('public.travel_packages') IS NULL THEN
    RAISE EXCEPTION 'public.travel_packages does not exist: run 01_travel_packages.sql first';
  END IF;
END $$;

ALTER TABLE public.travel_enquiries
  ADD COLUMN IF NOT EXISTS package_id uuid REFERENCES public.travel_packages(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS travel_enquiries_package_idx ON public.travel_enquiries (package_id) WHERE package_id IS NOT NULL;

COMMIT;
