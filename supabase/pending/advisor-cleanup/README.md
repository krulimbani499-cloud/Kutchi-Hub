# Supabase advisor cleanup

**Status: not run.** No row becomes more or less visible or editable. No code deploy is needed.

## Order (Supabase SQL editor, at a quiet time)

1. `01_security.sql`: function grants and `search_path`. Ends with a table of who may call what.
2. `02_performance.sql`: policy rewrite and merge, foreign key indexes. Ends with the list of merged policies.
3. `03_verify.sql`: every row must show `ok = true` (the `summary` row comes first). It compares access before and after on the
   live data, then tests triggers and owner upload/edit on a throw-away business. It keeps nothing. It locks tables for a second or
   two; if it stops with a lock timeout, run it again.
4. Signed out: home, a business page with products, photos and catalog. Signed in as an owner: dashboard, edit, upload.

Undo at any time: `99_rollback.sql` (also fine if only 01 was run).

Each of 01 and 02 is one transaction: if a check inside it fails, nothing changes. Send the error text.

## Functions

| Function | Visitor (anon) | Signed in | Why |
| --- | --- | --- | --- |
| 8 trigger functions | revoked | revoked | Triggers fire without it |
| `business_has_active_plan` | revoked | kept | Owner dashboard calls it; no policy uses it |
| `business_owner_can_edit` | revoked (end of 02) | kept | Owner policies and edit screens; after the merge no visitor policy uses it |
| `get_business_plan` | revoked | kept | Nothing in the app or in a policy calls it |
| `business_can_use_catalog` | kept | kept | The public business page calls it as a visitor |
| `business_file_is_public` | kept | kept | Storage policy for signing public files |
| `business_visible_to_caller` | kept | kept | Public read policies on photos, products, services, reviews |
| `review_visible_to_caller` | kept | kept | Public read policy on reviews |
| `get_leaderboard` | revoked | revoked | No screen uses it: the home page section is commented out |
| `apply_referral_code` | already closed | kept | Referral card and sign-up |

If the live database has a visitor policy that uses `business_has_active_plan`, `business_owner_can_edit` or
`get_business_plan`, that one stays open to visitors.

The advisor will still list the kept functions as "SECURITY DEFINER function can be executed". That is intended
(visitor list: 16 -> 4, signed-in list: 17 -> 8).

## If the leaderboard comes back

Before the section is switched on again, run:

```sql
GRANT EXECUTE ON FUNCTION public.get_leaderboard(integer) TO anon, authenticated;
```

## Left as they are

- **`pg_net` in schema `public`**: moving it can break the pg_cron jobs that call it.
- **Leaked password protection** (advisor warning): a dashboard setting under Authentication, not SQL.
- **`policy_backup.advisor_*` tables** hold the originals for rollback. The advisor may list them as "RLS enabled, no policy"
  (information only: nobody but the database owner can read them).
- **"Unused" indexes, not dropped** (the app is young; check again after a few months of traffic). The 12 new indexes may show up
  there too at first.

  `idx_businesses_search`, `idx_review_reports_status`, `idx_businesses_name_trgm`, `idx_businesses_city_trgm`,
  `idx_business_products_name_trgm`, `idx_business_services_name_trgm`, `idx_events_type_time`, `search_leads_created_idx`,
  `search_leads_ip_idx`, `search_leads_phone_idx`, `idx_reports_entity`, `idx_reports_status`, `audit_logs_actor_idx`,
  `idx_categories_popular_featured`, `idx_businesses_current_plan`, `idx_businesses_plan_featured`

## Careful later

Older files in `supabase/pending` drop and create policies by their **old** names. Running one of them again after 02 adds a policy
next to the merged one, so a rule made stricter there has no effect. Change the `<table>_<action>_<role>` policy instead.
