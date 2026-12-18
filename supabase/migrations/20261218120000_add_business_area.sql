-- Business area (locality), e.g. "Vastral", "Naroda", "Maninagar".
-- Shown on the business page and used in its SEO title / description / structured data.
-- Nullable text, no default, NO backfill: every existing business keeps area = NULL until an owner or admin fills it in.
-- Safe to run more than once. Existing row-level security on public.businesses covers the new column.
--
-- Revert (manual): ALTER TABLE public.businesses DROP COLUMN IF EXISTS area;
ALTER TABLE public.businesses ADD COLUMN IF NOT EXISTS area text;
