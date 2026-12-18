-- ============================================================================
-- TRAVEL PARTNER PANEL (/travel-admin) - STEP 1 of 2: the new role
--
-- Adds the value 'travel_admin' to the enum public.app_role (it is 'user' | 'business_owner' | 'admin' today).
--
-- RUN THIS FILE ALONE, FIRST, and let it finish. A new enum value cannot be used in the same transaction that adds it, so the policies
-- that mention 'travel_admin' are in 02_travel_admin_access.sql (run that one second, as a separate run).
--
-- IDEMPOTENT: safe to run more than once. STATUS: NOT APPLIED.
-- ============================================================================

ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'travel_admin';

-- VERIFY (read-only). The list must now end with travel_admin:
SELECT enumsortorder, enumlabel
  FROM pg_enum
 WHERE enumtypid = 'public.app_role'::regtype
 ORDER BY enumsortorder;

-- REVERT: Postgres cannot drop one value from an enum. Leaving it is harmless: nobody has the role until you assign it (step 2).
