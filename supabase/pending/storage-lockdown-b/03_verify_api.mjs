// Option B checked through the real storage API, with the PUBLIC key only (it reads; it changes nothing).
//   BEFORE 01_policies.sql:  node supabase/pending/storage-lockdown-b/03_verify_api.mjs --snapshot
//        saves the names of the files that are NOT public (possible only while listing still works) to nonpublic-files.json
//   AFTER  01_policies.sql:  node supabase/pending/storage-lockdown-b/03_verify_api.mjs [--site https://www.kutchihub.com]
// Reads SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY from the environment, else from .env in the current folder.
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const env = { ...(existsSync(".env") ? Object.fromEntries(readFileSync(".env", "utf8").split(/\r?\n/).map((l) => /^([A-Z_]+)=(.*)$/.exec(l)).filter(Boolean).map((m) => [m[1], m[2].replace(/^["']|["']$/g, "")])) : {}), ...process.env };
const base = env.SUPABASE_URL, key = env.SUPABASE_PUBLISHABLE_KEY;
if (!base || !key) throw new Error("SUPABASE_URL / SUPABASE_PUBLISHABLE_KEY not found");
const SNAPSHOT = new URL("./nonpublic-files.json", import.meta.url);
const site = process.argv.includes("--site") ? process.argv[process.argv.indexOf("--site") + 1].replace(/\/$/, "") : null;
const BUCKET = "business-photos";
const auth = { apikey: key, Authorization: `Bearer ${key}` };
const post = (path, body) => fetch(`${base}/storage/v1${path}`, { method: "POST", headers: { ...auth, "content-type": "application/json" }, body: JSON.stringify(body) });

async function rows(query) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const r = await fetch(`${base}/rest/v1/${query}`, { headers: { ...auth, Range: `${from}-${from + 999}` } });
    if (!r.ok) throw new Error(`${query}: ${r.status} ${await r.text()}`);
    const page = await r.json();
    out.push(...page);
    if (page.length < 1000) return out;
  }
}

/** The files the published pages show, by the same rules as the policy. */
async function publicFiles() {
  const businesses = (await rows("businesses?select=id,status,featured_image,catalog_url,show_products,current_plan_id&status=eq.published&order=id")).filter((b) => b.status === "published");
  const byId = new Map(businesses.map((b) => [b.id, b]));
  const photos = (await rows("business_photos?select=business_id,url&order=id")).filter((p) => byId.has(p.business_id));
  const products = (await rows("business_products?select=business_id,image_urls,active&order=id")).filter((p) => byId.has(p.business_id));
  const plans = new Map((await rows("plans?select=id,max_products,is_active&order=id")).filter((p) => p.is_active).map((p) => [p.id, p]));
  const own = (business_id, name) => !!name && name.startsWith(`${business_id}/`);
  const catalogs = [];
  for (const b of businesses.filter((b) => own(b.id, b.catalog_url))) {
    const r = await fetch(`${base}/rest/v1/rpc/business_can_use_catalog`, { method: "POST", headers: { ...auth, "content-type": "application/json" }, body: JSON.stringify({ _business_id: b.id }) });
    if (r.ok && (await r.json()) === true) catalogs.push(b.catalog_url);
  }
  const shows = (b) => b.show_products !== false && plans.get(b.current_plan_id)?.max_products !== 0;
  const shown = [], hidden = [];
  for (const p of products) for (const name of p.image_urls ?? []) if (own(p.business_id, name)) (p.active && shows(byId.get(p.business_id)) ? shown : hidden).push(name);
  return {
    photo: photos.filter((p) => own(p.business_id, p.url)).map((p) => p.url),
    cover: businesses.filter((b) => own(b.id, b.featured_image)).map((b) => b.featured_image),
    product: shown,
    catalog: catalogs,
    hiddenProduct: hidden,
  };
}

async function listAll(prefix = "") {
  const out = [];
  for (let offset = 0; ; offset += 1000) {
    const r = await post(`/object/list/${BUCKET}`, { prefix, limit: 1000, offset });
    if (!r.ok) throw new Error(`list ${r.status} ${await r.text()}`);
    const page = await r.json();
    for (const e of page) {
      const path = prefix ? `${prefix}/${e.name}` : e.name;
      if (e.id) out.push(path);
      else out.push(...(await listAll(path)));
    }
    if (page.length < 1000) return out;
  }
}

const files = await publicFiles();
const allPublic = new Set([...files.photo, ...files.cover, ...files.product, ...files.catalog]);

if (process.argv.includes("--snapshot")) {
  const stored = await listAll();
  const nonPublic = stored.filter((name) => !allPublic.has(name));
  if (stored.length === 0) throw new Error("Listing returned nothing: the lockdown seems to be applied already. Run --snapshot before 01_policies.sql.");
  writeFileSync(SNAPSHOT, JSON.stringify(nonPublic, null, 1));
  console.log(`${stored.length} files stored, ${allPublic.size} public, ${nonPublic.length} not public -> saved to nonpublic-files.json`);
  process.exit(0);
}

let failed = 0;
const check = (name, ok, detail = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
};

// ---- nothing can be listed
const root = await (await post(`/object/list/${BUCKET}`, { prefix: "", limit: 1000 })).json();
check("list of the bucket root is empty", Array.isArray(root) && root.length === 0, JSON.stringify(root).slice(0, 80));
const folder = files.cover[0]?.split("/")[0];
const inFolder = await (await post(`/object/list/${BUCKET}`, { prefix: folder, limit: 100 })).json();
check("list of a published business's folder is empty", Array.isArray(inFolder) && inFolder.length === 0, JSON.stringify(inFolder).slice(0, 80));
const v2 = await post(`/object/list-v2/${BUCKET}`, { prefix: "", with_delimiter: true, limit: 100 });
const v2body = await v2.json().catch(() => ({}));
check("list-v2 returns no files or folders", !v2.ok || ((v2body.objects ?? []).length === 0 && (v2body.folders ?? []).length === 0), `${v2.status}`);

// ---- published files can be signed and fetched, as the site does it
const sample = (a, n) => a.filter((_, i) => i % Math.max(1, Math.floor(a.length / n)) === 0).slice(0, n);
for (const [kind, names] of [["gallery photo", sample(files.photo, 15)], ["cover", sample(files.cover, 10)], ["product picture", sample(files.product, 8)], ["catalog", files.catalog]]) {
  let ok = 0;
  const bad = [];
  for (const name of names) {
    const picture = !name.endsWith(".pdf");
    let good = true;
    for (const body of [{ expiresIn: 60 }, ...(picture ? [{ expiresIn: 60, transform: { width: 480, resize: "contain", quality: 72 } }] : [])]) {
      const signed = await post(`/object/sign/${BUCKET}/${name}`, body);
      const url = signed.ok ? (await signed.json()).signedURL : null;
      const got = url ? await fetch(`${base}/storage/v1${url}`) : null;
      await got?.arrayBuffer();
      if (!got?.ok) good = false;
    }
    good ? ok++ : bad.push(name);
  }
  check(`${kind}: sign and fetch`, bad.length === 0, `${ok}/${names.length}${bad.length ? ` failed e.g. ${bad[0]}` : ""}`);
}
const batch = sample(files.photo, 20);
const many = await (await post(`/object/sign/${BUCKET}`, { expiresIn: 60, paths: batch })).json();
check("batch signing (createSignedUrls) of published photos", Array.isArray(many) && many.length === batch.length && many.every((r) => r.signedURL), `${many.filter?.((r) => r.signedURL).length}/${batch.length}`);

// ---- but not read any other way
const one = files.photo[0];
const download = await fetch(`${base}/storage/v1/object/authenticated/${BUCKET}/${one}`, { headers: auth });
await download.arrayBuffer();
check("direct download with the public key is refused", !download.ok, `${download.status}`);
const info = await fetch(`${base}/storage/v1/object/info/${BUCKET}/${one}`, { headers: auth });
await info.arrayBuffer();
check("file info with the public key is refused", !info.ok, `${info.status}`);

// ---- files that are not public
const snapshot = existsSync(SNAPSHOT) ? JSON.parse(readFileSync(SNAPSHOT, "utf8")) : [];
const refused = [...new Set([...snapshot.filter((n) => !allPublic.has(n)), ...files.hiddenProduct])];
if (refused.length === 0) console.log("SKIP  non-public files: no nonpublic-files.json (run --snapshot before 01_policies.sql)");
else {
  const leaked = [];
  for (const name of refused) {
    const r = await post(`/object/sign/${BUCKET}/${name}`, { expiresIn: 60 });
    await r.arrayBuffer();
    if (r.ok) leaked.push(name);
  }
  check("non-public files cannot be signed", leaked.length === 0, `${refused.length - leaked.length}/${refused.length} refused${leaked.length ? ` e.g. ${leaked[0]}` : ""}`);
  const mixed = await (await post(`/object/sign/${BUCKET}`, { expiresIn: 60, paths: refused.slice(0, 50) })).json();
  check("...nor in a batch", Array.isArray(mixed) && mixed.every((r) => !r.signedURL));
}

if (site) {
  const r = await fetch(`${site}/photo/${files.cover[0]}?w=1200`);
  await r.arrayBuffer();
  check("site /photo serves a published cover", r.ok, `${r.status}`);
}
console.log(failed ? `\n${failed} check(s) FAILED` : "\nall checks passed");
process.exit(failed ? 1 : 0);
