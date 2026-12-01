# URGENT: only admins may change banners and category icons

Today six storage policies check only the bucket, so **any signed-in user** can upload, overwrite or delete files in
`banner-images` and `category-icons`. `01_policies.sql` adds the admin check to those six.

**No code change or deploy is needed. Run it first, before the other storage work.**

## Order (Supabase SQL editor)

1. **`00_inspect.sql`** (read only). Keep the result. Look at the rows "file to look at": `NOT AN ADMIN` means somebody already
   used the open policies; `updated` later than `created` means a file was overwritten. Check any such banner or icon on the site.
2. **`01_policies.sql`**. It changes nothing unless it finds exactly six such policies and, afterwards, neither a visitor nor a
   signed-in stranger can write (it tries, and undoes the attempts). On an error, send the message and the result of `00`.
3. **`02_verify.sql`**: every row that has an `ok` value must show `true`. The two `info` rows say how many files an admin can
   list; if that number is 0 for `category-icons`, replacing an icon leaves the old file behind (this was already so before).
4. Signed in as admin: Categories → Edit → upload an icon, and replace it. Banner Ads → upload a desktop and a phone picture.
5. Home page signed out: banners and category icons still show.

## Undo

`99_rollback.sql` restores the six policies exactly (saved by step 2 in `policy_backup.storage_admin_only`). **It reopens the
hole**, so use it only if admin uploads stop working.

Reading is not changed: both buckets stay public.
