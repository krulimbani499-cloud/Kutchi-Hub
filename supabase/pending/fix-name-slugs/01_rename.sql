-- Four listings have a web address made from the contact person's name (/business/aryan-patel for
-- "Shree Krishna RO Sales and Service"), so a shared link shows the person instead of the business.
-- This renames those addresses. Deploy the site code first (src/lib/renamed-slugs.ts): it sends the old links to the new ones.
-- Changes only `slug` (and updated_at). Safe to run twice. Undo: 02_revert.sql.

UPDATE public.businesses AS b
SET slug = v.new_slug
FROM (VALUES
  ('aryan-patel',     'shree-krishna-ro-sales-and-service'),
  ('meet-patel-kano', 'shree-dipeswari-electric-work'),
  ('dipu-rudani',     'raj-uma-enterprise'),
  ('dhaval-bhojani',  'd-vision-dhaval-bhojani')
) AS v(old_slug, new_slug)
WHERE b.slug = v.old_slug
  -- never take an address another business already has
  AND NOT EXISTS (SELECT 1 FROM public.businesses x WHERE x.slug = v.new_slug)
RETURNING b.name, v.old_slug, b.slug AS new_slug;
-- Expected: 4 rows.
