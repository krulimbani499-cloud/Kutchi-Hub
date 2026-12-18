-- Revert of 01_migration.sql. The saved areas are lost (they are stored nowhere else).
ALTER TABLE public.businesses DROP COLUMN IF EXISTS area;
