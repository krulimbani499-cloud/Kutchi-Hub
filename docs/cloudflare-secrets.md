# Cloudflare Workers: environment variables and secrets

Names only. **Never** write a value in this file, in git, in chat or in a log.

The Worker is called `kutchi-hub` (wrangler.jsonc). There are two kinds of settings:

* **Runtime settings** (read by the server while it answers a request): `process.env.NAME`. Added to the Worker, once, with
  `npx wrangler secret put NAME` (the value is typed or pasted when wrangler asks; it is never in the command line).
* **Build settings** (`VITE_*`): read when the site is **built** and written into the browser code. They must exist in the
  environment of the machine that runs `npm run build` (your `.env` file locally, or "Build variables" if you later use Workers Builds).
  They are public by design (they ship to every browser), so they are not secrets, and `wrangler secret put` does nothing for them.

## 1. Runtime settings of the Worker

| Name | Used by | Secret? | How to add |
|---|---|---|---|
| `SUPABASE_URL` | every server query (`client.server.ts`, `businesses.server.ts`, `travel.server.ts`, the timeout wrapper in `server.ts`) | no: it is the public address of the database | secret **or** var (see below) |
| `SUPABASE_PUBLISHABLE_KEY` | public (row-level-security) queries, `/photo`, travel enquiries | no: the "anon / publishable" key is public by design | secret **or** var |
| `SUPABASE_SERVICE_ROLE_KEY` | admin / server-only queries (`client.server.ts`) | **YES. Bypasses row-level security** | `npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY` |
| `CRON_SECRET` | `/api/push/dispatch` (Bearer check) | **YES** | `npx wrangler secret put CRON_SECRET` |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | sending push notifications (`fcm.server.ts`) | **YES** (JSON text or the same JSON in base64) | `npx wrangler secret put FIREBASE_SERVICE_ACCOUNT_JSON` |
| `GOOGLE_MAPS_API_KEY` | place search / geocoding / maps (`places.functions.ts`, `maps.functions.ts`, `businesses.functions.ts`) | **YES** (a server key with billing) | `npx wrangler secret put GOOGLE_MAPS_API_KEY` |
| `LOVABLE_API_KEY` | the maps fallback in `maps.functions.ts`. Optional: only needed while that fallback is used | **YES** | `npx wrangler secret put LOVABLE_API_KEY` (skip if you never used it) |

`SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` are not confidential, but adding them with `wrangler secret put` is simplest and
safe. If you prefer to keep them visible in the dashboard, put them under `"vars"` in `wrangler.jsonc` instead (they are public values),
never both places.

Without a setting, the matching feature switches itself off: no `FIREBASE_SERVICE_ACCOUNT_JSON` = no push (the dispatch answers
`skipped: not_configured`), no `CRON_SECRET` = `/api/push/dispatch` answers 503.

### Order of work (first deploy to the test address)

```
npx wrangler login
npx wrangler secret put SUPABASE_URL
npx wrangler secret put SUPABASE_PUBLISHABLE_KEY
npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
npx wrangler secret put CRON_SECRET
npx wrangler secret put FIREBASE_SERVICE_ACCOUNT_JSON
npx wrangler secret put GOOGLE_MAPS_API_KEY
npx wrangler secret put LOVABLE_API_KEY        # optional
```

`wrangler secret put` before the very first deploy asks to create the Worker: answer yes. Check afterwards with
`npx wrangler secret list` (it shows names, never values).

Use the **same** `CRON_SECRET` as the one stored in Supabase Vault for the push scheduler
(`supabase/pending/city-push/04_schedule_pg_cron.sql`). Supabase calls `https://www.kutchihub.com/api/push/dispatch` with
`Authorization: Bearer <CRON_SECRET>`; the address does not change with the move, so nothing changes in Supabase.

## 2. Build settings (public, not secrets)

| Name | Used by |
|---|---|
| `VITE_SUPABASE_URL` | the browser Supabase client (`integrations/supabase/client.ts`) |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | the browser Supabase client |
| `CF_WEB_ANALYTICS_TOKEN` | the Cloudflare Web Analytics beacon in `__root.tsx` (public). Unset = no beacon. Dashboard: Cloudflare > Analytics & Logs > Web Analytics > Add a site (kutchihub.com) > the "token" in the JS snippet (`data-cf-beacon='{"token": "..."}'`) |
| `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`, `VITE_FIREBASE_VAPID_KEY` | browser push notifications (`web-push.ts`). Without them the notification card stays hidden |

Put them in `.env` (already ignored by git) before `npm run build`.

## 3. Local development

* `.dev.vars` (ignored by git) holds the runtime settings for `npx wrangler dev`, in `NAME=value` lines. Use **fake** values or a
  test project, never the production service-role key on a laptop.
* `npm run build` copies `.dev.vars` (or `.env` when there is no `.dev.vars`) into `dist/server/.dev.vars` for local runs. That copy is
  never uploaded by `wrangler deploy`; `dist/` is ignored by git.
* After `wrangler deploy`, settings added with `wrangler secret put` stay. Settings typed in the dashboard are replaced by a deploy
  unless `"keep_vars": true` is set, so prefer `wrangler secret put` (as above).
