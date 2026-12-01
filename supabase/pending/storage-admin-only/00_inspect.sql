-- READ ONLY. Run first and keep the result:
--   1. every policy that lets anyone write to storage;
--   2. every file in banner-images / category-icons that was NOT put there by an admin, was changed after upload, or is used by
--      nothing: signs that somebody already used the open policies.
SELECT section, name, detail
FROM (
  SELECT 1 AS sort, 'write policy' AS section, p.policyname::text AS name,
         format('%s | %s | roles=%s | USING: %s | WITH CHECK: %s',
                p.permissive, p.cmd, array_to_string(p.roles, ','), coalesce(p.qual, '-'), coalesce(p.with_check, '-')) AS detail
  FROM pg_policies p
  WHERE p.schemaname = 'storage' AND p.tablename = 'objects' AND p.cmd <> 'SELECT'

  UNION ALL
  SELECT 2, 'bucket', b.id::text, format('public=%s  files=%s', b.public, (SELECT count(*) FROM storage.objects o WHERE o.bucket_id = b.id))
  FROM storage.buckets b
  WHERE b.id IN ('banner-images', 'category-icons')

  UNION ALL
  SELECT 3, 'file to look at', f.bucket_id || '/' || f.name,
         format('uploader=%s | created=%s | updated=%s | %s',
                CASE
                  WHEN f.uploader IS NULL THEN 'not recorded'
                  WHEN f.by_admin THEN 'admin'
                  ELSE 'NOT AN ADMIN: user ' || f.uploader
                END,
                f.created_at, f.updated_at,
                CASE WHEN f.in_use THEN 'IN USE on the site' ELSE 'not used by any banner or category' END)
  FROM (
    SELECT o.bucket_id, o.name, o.created_at, o.updated_at,
           coalesce(o.owner_id, o.owner::text) AS uploader,
           EXISTS (SELECT 1 FROM public.user_roles r WHERE r.role = 'admin' AND r.user_id::text = coalesce(o.owner_id, o.owner::text)) AS by_admin,
           CASE o.bucket_id
             WHEN 'banner-images' THEN EXISTS (
               SELECT 1 FROM public.banner_ads a
                WHERE strpos(a.image_url, '/banner-images/' || o.name) > 0 OR strpos(coalesce(a.mobile_image_url, ''), '/banner-images/' || o.name) > 0)
             ELSE EXISTS (SELECT 1 FROM public.categories c WHERE strpos(to_jsonb(c)::text, '/category-icons/' || o.name) > 0)
           END AS in_use
    FROM storage.objects o
    WHERE o.bucket_id IN ('banner-images', 'category-icons')
  ) f
  WHERE (f.uploader IS NOT NULL AND NOT f.by_admin)
     OR f.updated_at > f.created_at + interval '1 minute'
     OR NOT f.in_use
) rows
ORDER BY sort, section, name;
