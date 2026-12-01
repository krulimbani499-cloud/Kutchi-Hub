# Option B: close listing on `business-photos` with a scoped read policy

The site keeps working as it does today (links signed in the browser; `/photo/...` for the business page and link previews). The
database decides what may be signed: only files a **published** business shows. Nobody can list the bucket except owners (their own
folders) and admins. **No code deploy is needed for this**, and no service-role key.

Run `../storage-admin-only/` first (urgent). **Do not run** `../storage-lockdown/` (option A, not chosen).

## Order

From the project folder:

1. **Supabase SQL editor: `00_inspect.sql`** (read only). Every "needed function / column" must say `present`. Keep the result.
2. **`node supabase/pending/storage-lockdown-b/03_verify_api.mjs --snapshot`** (read only). Saves the names of today's non-public
   files to `nonpublic-files.json`, which is only possible while listing still works. Do not commit that file.
3. **SQL editor: `01_policies.sql`**. It changes nothing unless every check passes.
4. **SQL editor: `02_verify.sql`**: every row `ok = true`.
5. **`node supabase/pending/storage-lockdown-b/03_verify_api.mjs --site https://www.kutchihub.com`**: all checks pass. This is the
   proof that the real storage API names its operations as the policy expects.
6. Signed **out**, in a private window: home, search, business pages, photo viewer, products, "View catalog". Signed in as an owner:
   upload, delete, replace a catalog.

If step 5 or 6 shows anything wrong: **`99_rollback.sql`**. It restores the previous policies at once.

## What stays possible

- Anyone can get and save the files of published businesses (they are on public pages, and their names are in the public database
  API).
- Whoever signs a link chooses how long it lasts (the API accepts years). A link made while a file was public keeps working after the
  business is unpublished or archived, until the **file is deleted**. Links made before step 3 behave the same way.
- Only delete from `storage` through the app or the storage API; to cut off a file's links, delete the file.

`banner-images` and `category-icons` are not touched.
