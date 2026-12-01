-- READ ONLY. Run first and keep the result: the live buckets, storage policies and the functions option B relies on.
SELECT section, name, detail
FROM (
  SELECT 1 AS sort, 'bucket' AS section, b.id::text AS name,
         format('public=%s  files=%s', b.public, (SELECT count(*) FROM storage.objects o WHERE o.bucket_id = b.id)) AS detail
  FROM storage.buckets b

  UNION ALL
  SELECT 2, 'needed function', f.name, CASE WHEN to_regprocedure(f.name) IS NULL THEN 'MISSING' ELSE 'present' END
  FROM (VALUES ('storage.operation()'), ('storage.allow_any_operation(text[])'), ('public.business_can_use_catalog(uuid)'),
               ('public.has_role(uuid, public.app_role)')) AS f(name)

  UNION ALL
  SELECT 3, 'needed column', 'businesses.show_products',
         CASE WHEN EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'businesses' AND column_name = 'show_products')
              THEN 'present' ELSE 'MISSING' END

  UNION ALL
  SELECT 4, 'policy on storage.' || p.tablename, p.policyname,
         format('%s | %s | roles=%s | USING: %s | WITH CHECK: %s',
                p.permissive, p.cmd, array_to_string(p.roles, ','), coalesce(p.qual, '-'), coalesce(p.with_check, '-'))
  FROM pg_policies p
  WHERE p.schemaname = 'storage'
) rows
ORDER BY sort, section, name;
