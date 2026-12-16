-- ============================================================================
-- DIAMOND ALL INDIA plan + Enterprise becomes a 5-year plan + banner limits (Gold / Platinum / Diamond = 1 banner each).
--
-- STATUS: NOT APPLIED. Write-only: nothing here has been run. Run it once in the Supabase SQL editor (it is idempotent: a
-- second run changes nothing). One transaction: if any check fails, nothing is applied.
-- The app works before AND after this file: until the Diamond row exists there are simply no Diamond businesses.
--
-- WHERE THE PRICE LIVES (same rule as supabase/pending/pricing-3yr): plans.price_yearly = the TOTAL price for the whole
-- billing period, plans.billing_period_months = how long that covers, plans.price_monthly = the approximate per-month figure.
--
-- WHAT CHANGES
--   enterprise  billing_period_months 12 -> 60, price_monthly -> 417 (= 25,000 / 60). price_yearly (25,000), banner_ad_slots,
--               features and everything else are NOT touched.
--   gold        banner_ad_slots = 1; features rewritten ("1 category banner ad").
--   platinum    banner_ad_slots = 1; features rewritten ("1 homepage banner ad").
--   diamond     NEW plan "Diamond All India", tier_order 6, Rs 15,000 for 5 years (= 250 / month), 1 All India banner.
--
-- NOTE: banner_ad_slots IS enforced by the database for business owners (trigger enforce_banner_ad_limit on banner_ads;
-- admins are exempt). Banners that already exist are not deleted, but an owner (not an admin) who has more active banners
-- than the new limit cannot activate / add another one until they are under it.
--
-- DB-function check (tier 6): sync_business_current_plan, get_business_plan and guard_business_admin_columns do NOT assume a
-- maximum tier. They copy / return plans.tier_order as it is (businesses.plan_tier_order is a plain INT with no CHECK), so
-- tier 6 needs no function change. guard_business_admin_columns only resets plan_tier_order to 0 for a new business and
-- blocks non-admin edits of it. (sync picks the subscription that STARTED last, not the highest tier: unchanged behaviour.)
--
-- UNDO (by hand): set the three plans back to their previous values (see pricing-3yr/01_migration.sql for the 3-year ones),
-- Enterprise billing_period_months = 12 / price_monthly = 25000, and DELETE FROM public.plans WHERE slug = 'diamond'
-- (only if no subscription uses it).
-- ============================================================================
BEGIN;

-- Same columns the earlier migrations add. IF NOT EXISTS: a no-op when they are already there.
ALTER TABLE public.plans ADD COLUMN IF NOT EXISTS billing_period_months integer NOT NULL DEFAULT 12;
ALTER TABLE public.plans ADD COLUMN IF NOT EXISTS allow_catalog boolean NOT NULL DEFAULT true;

DO $$
DECLARE n integer;
BEGIN
  -- 1) ENTERPRISE: 5 years, about Rs 417 a month. Nothing else.
  UPDATE public.plans SET
    billing_period_months = 60,
    price_monthly         = 417
  WHERE slug = 'enterprise';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'Expected to update exactly 1 Enterprise plan row, updated % - nothing applied', n; END IF;

  -- 2) GOLD: one category banner.
  UPDATE public.plans SET
    banner_ad_slots = 1,
    features        = '["Everything in Silver","Featured listing","Top ranking in category","Up to 20 photos","10 products & services","1 category banner ad","Product catalog (PDF)"]'::jsonb
  WHERE slug = 'gold';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'Expected to update exactly 1 Gold plan row, updated % - nothing applied', n; END IF;

  -- 3) PLATINUM: one homepage banner.
  UPDATE public.plans SET
    banner_ad_slots = 1,
    features        = '["Everything in Gold","Homepage Spotlight in your city","Up to 40 photos","Unlimited products & services","1 homepage banner ad","3 event/offer promotions","Custom promotions","Product catalog (PDF)"]'::jsonb
  WHERE slug = 'platinum';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'Expected to update exactly 1 Platinum plan row, updated % - nothing applied', n; END IF;
END
$$;

-- 4) DIAMOND ALL INDIA (slug is UNIQUE, so a second run just rewrites the same values).
--    -1 = unlimited (max_products / max_services / max_events), the same convention Enterprise uses.
INSERT INTO public.plans (
  name, slug, tier_order, price_monthly, price_yearly, billing_period_months, description, features, color, icon,
  is_active, is_popular, max_photos, max_products, max_services, max_events,
  featured_listing, verified_badge, top_ranking, unlimited_leads, priority_support, analytics_access,
  banner_ad_slots, allow_catalog
) VALUES (
  'Diamond All India', 'diamond', 6, 250, 15000, 60,
  'Special National Package — All India visibility',
  '["Everything in Platinum","All India business visibility","Premium Diamond verified badge","Priority business listing","National-level business promotion","Up to 100 business photos","Unlimited products & services","1 All India banner (shows in every city)","6 special offer / event promotions","Featured business promotion","Priority customer enquiry support","Advanced business analytics","All India business discovery","Priority promotional support","Custom website not included"]'::jsonb,
  '#c9a227', 'gem',
  true, false, 100, -1, -1, -1,
  true, true, true, true, true, true,
  1, true
)
ON CONFLICT (slug) DO UPDATE SET
  name                  = EXCLUDED.name,
  tier_order            = EXCLUDED.tier_order,
  price_monthly         = EXCLUDED.price_monthly,
  price_yearly          = EXCLUDED.price_yearly,
  billing_period_months = EXCLUDED.billing_period_months,
  description           = EXCLUDED.description,
  features              = EXCLUDED.features,
  color                 = EXCLUDED.color,
  icon                  = EXCLUDED.icon,
  is_active             = EXCLUDED.is_active,
  is_popular            = EXCLUDED.is_popular,
  max_photos            = EXCLUDED.max_photos,
  max_products          = EXCLUDED.max_products,
  max_services          = EXCLUDED.max_services,
  max_events            = EXCLUDED.max_events,
  featured_listing      = EXCLUDED.featured_listing,
  verified_badge        = EXCLUDED.verified_badge,
  top_ranking           = EXCLUDED.top_ranking,
  unlimited_leads       = EXCLUDED.unlimited_leads,
  priority_support      = EXCLUDED.priority_support,
  analytics_access      = EXCLUDED.analytics_access,
  banner_ad_slots       = EXCLUDED.banner_ad_slots,
  allow_catalog         = EXCLUDED.allow_catalog;

COMMIT;

-- 5) Check (read-only).
SELECT slug, tier_order, price_yearly, price_monthly, billing_period_months, banner_ad_slots, features
  FROM public.plans
 ORDER BY tier_order;
