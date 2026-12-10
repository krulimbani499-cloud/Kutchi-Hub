-- Puts the four old addresses back (undo of 01_rename.sql).

UPDATE public.businesses AS b
SET slug = v.old_slug
FROM (VALUES
  ('aryan-patel',     'shree-krishna-ro-sales-and-service'),
  ('meet-patel-kano', 'shree-dipeswari-electric-work'),
  ('dipu-rudani',     'raj-uma-enterprise'),
  ('dhaval-bhojani',  'd-vision-dhaval-bhojani')
) AS v(old_slug, new_slug)
WHERE b.slug = v.new_slug
  AND NOT EXISTS (SELECT 1 FROM public.businesses x WHERE x.slug = v.old_slug)
RETURNING b.name, b.slug AS restored_slug;
