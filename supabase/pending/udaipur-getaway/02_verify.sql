-- ============================================================================
-- UDAIPUR GETAWAY - VERIFY (read-only). Run after 01_udaipur_getaway.sql. Every row must say ok = true.
-- ============================================================================
SELECT 'trip_type (text, nullable) and details (jsonb, nullable) exist' AS check,
       (SELECT count(*) FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'travel_enquiries' AND is_nullable = 'YES'
           AND ((column_name = 'trip_type' AND data_type = 'text') OR (column_name = 'details' AND data_type = 'jsonb'))) = 2 AS ok
UNION ALL
SELECT 'trip_type is limited to stranger / group / couple',
       EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.travel_enquiries'::regclass AND conname = 'travel_enquiries_trip_type_chk'
                AND pg_get_constraintdef(oid) LIKE '%stranger%' AND pg_get_constraintdef(oid) LIKE '%group%' AND pg_get_constraintdef(oid) LIKE '%couple%')
UNION ALL
SELECT 'details must be a JSON object under 4000 bytes',
       EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.travel_enquiries'::regclass AND conname = 'travel_enquiries_details_chk'
                AND pg_get_constraintdef(oid) LIKE '%pg_column_size%4000%')
UNION ALL
SELECT 'adults limit is now 1 to 50',
       EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.travel_enquiries'::regclass AND conname = 'travel_enquiries_adults_range'
                AND pg_get_constraintdef(oid) LIKE '%50%' AND pg_get_constraintdef(oid) NOT LIKE '%20%')
UNION ALL
SELECT 'travel_date may be empty',
       (SELECT is_nullable = 'YES' FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'travel_enquiries' AND column_name = 'travel_date')
UNION ALL
SELECT 'the admin notification function handles an empty date',
       (SELECT prosrc LIKE '%COALESCE(%to_char(NEW.travel_date%' FROM pg_proc WHERE proname = 'notify_admins_on_travel_enquiry' AND pronamespace = 'public'::regnamespace)
UNION ALL
SELECT 'the website form still works: INSERT policy unchanged for anon + authenticated',
       EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'travel_enquiries' AND cmd = 'INSERT'
                AND roles @> ARRAY['anon', 'authenticated']::name[])
       AND has_table_privilege('anon', 'public.travel_enquiries', 'INSERT')
UNION ALL
SELECT 'anon still cannot SELECT / UPDATE / DELETE',
       NOT has_table_privilege('anon', 'public.travel_enquiries', 'SELECT')
       AND NOT has_table_privilege('anon', 'public.travel_enquiries', 'UPDATE')
       AND NOT has_table_privilege('anon', 'public.travel_enquiries', 'DELETE')
UNION ALL
SELECT 'staff / signed-in sessions can still UPDATE only status, admin_notes, handled_by (trip_type, details, adults, travel_date are NOT editable)',
       has_column_privilege('authenticated', 'public.travel_enquiries', 'status', 'UPDATE')
       AND has_column_privilege('authenticated', 'public.travel_enquiries', 'admin_notes', 'UPDATE')
       AND NOT has_column_privilege('authenticated', 'public.travel_enquiries', 'trip_type', 'UPDATE')
       AND NOT has_column_privilege('authenticated', 'public.travel_enquiries', 'details', 'UPDATE')
       AND NOT has_column_privilege('authenticated', 'public.travel_enquiries', 'adults', 'UPDATE')
       AND NOT has_column_privilege('authenticated', 'public.travel_enquiries', 'travel_date', 'UPDATE');

-- Manual checks (delete the test rows afterwards, as an admin):
--   * INSERT a row with trip_type = 'family'                       -> must fail (travel_enquiries_trip_type_chk)
--   * INSERT a row with adults = 51                                -> must fail (travel_enquiries_adults_range)
--   * INSERT a row with details = '"text"'::jsonb                  -> must fail (travel_enquiries_details_chk)
--   * INSERT a valid Udaipur row with travel_date NULL             -> works, and every admin gets one notification
--   * SELECT count(*) FROM public.notifications WHERE type = 'travel_enquiry' ORDER BY created_at DESC;
