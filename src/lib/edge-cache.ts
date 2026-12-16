// The edge cache of the public pages, on Cloudflare Workers.
//
// On Vercel the CDN read "Cache-Control: s-maxage=..., stale-while-revalidate=..." from the page and did the caching itself. A Worker's
// answers are NOT cached by Cloudflare on their own, so this does it with the Workers Cache API, with the same numbers
// (cache-policy.ts: which addresses, how long fresh, how long stale):
//   fresh  (age < s-maxage)                       -> the saved copy, the page code does not run          x-edge-cache: HIT
//   stale  (age < s-maxage + stale-while-revalidate) -> the saved copy now, a new one is made in the background  x-edge-cache: STALE
//   else                                          -> the page runs and its answer is saved                  x-edge-cache: MISS
// Notes:
//   * Only addresses whitelisted in cache-policy.ts, only plain GET page views without a login header or cookie, only 200 HTML.
//   * The Cache API does nothing on *.workers.dev (it needs a domain on a Cloudflare zone): there every page is a MISS. That is
//     expected: the test URL just never shows HIT.
//   * The build id is part of the key: after a deploy the old pages (which point at the old JavaScript files) are never served.
//   * The saved copy keeps the headers it was made with (also x-build), like the CDN copy on Vercel did.
import { EDGE, cacheControl, edgeProfileFor, hasAuthCookie, type EdgeProfile } from "./cache-policy";

export type CacheLike = {
  match(request: Request): Promise<Response | undefined>;
  put(request: Request, response: Response): Promise<void>;
};

const SAVED_AT = "x-edge-saved-at";

export function cacheKey(url: URL, buildId: string): Request {
  const sep = url.search ? "&" : "?";
  return new Request(`${url.origin}${url.pathname}${url.search}${sep}__build=${encodeURIComponent(buildId)}`, { method: "GET" });
}

/** The edge profile of this request, or null when it must never come from / go to the cache. */
export function cacheableProfile(request: Request): EdgeProfile | null {
  if (request.method !== "GET") return null;
  if (request.headers.has("authorization") || request.headers.has("range")) return null;
  if (hasAuthCookie(request.headers.get("cookie"))) return null;
  return edgeProfileFor(new URL(request.url).pathname);
}

/** Is this answer one the cache may keep? (cache-policy's `mayEdgeCache` already ran: it is public, 200, HTML and has no cookie.) */
function storable(response: Response, minSMaxAge = 1): boolean {
  const cc = response.headers.get("cache-control") ?? "";
  const s = /s-maxage=(\d+)/.exec(cc);
  return response.status === 200 && !!s && Number(s[1]) >= minSMaxAge && !/(no-store|private)/i.test(cc) && !response.headers.has("set-cookie");
}

function served(saved: Response, profile: EdgeProfile, state: "HIT" | "STALE", ageS: number): Response {
  const headers = new Headers(saved.headers);
  headers.delete(SAVED_AT);
  headers.set("cache-control", cacheControl(profile)); // for browsers and other caches, as on Vercel
  headers.set("x-edge-cache", state);
  headers.set("age", String(Math.max(0, Math.floor(ageS))));
  return new Response(saved.body, { status: saved.status, statusText: saved.statusText, headers });
}

export type EdgeCacheArgs = {
  request: Request;
  cache: CacheLike | null;
  buildId: string;
  /** Makes the real answer (the page code). Called with the request to answer. */
  produce: (request: Request) => Promise<Response>;
  waitUntil: (p: Promise<unknown>) => void;
  now?: () => number;
};

export async function serveWithEdgeCache({ request, cache, buildId, produce, waitUntil, now = Date.now }: EdgeCacheArgs): Promise<Response> {
  const profile = cache ? cacheableProfile(request) : null;
  if (!cache || !profile) return produce(request);

  const key = cacheKey(new URL(request.url), buildId);
  const { sMaxAge, swr } = EDGE[profile];

  const make = async (req: Request): Promise<Response> => {
    const fresh = await produce(req);
    // minSMaxAge: an answer that asks for less (the sitemap while it is incomplete asks for 60 s) is not kept for the profile's longer time.
    if (!storable(fresh, sMaxAge)) return fresh;
    const copy = new Response(fresh.clone().body, { status: fresh.status, statusText: fresh.statusText, headers: fresh.headers });
    copy.headers.set(SAVED_AT, String(now()));
    // How long the Cache API keeps it: fresh + stale time (the age logic below decides what is fresh).
    copy.headers.set("cache-control", `public, max-age=${sMaxAge + swr}`);
    waitUntil(cache.put(key, copy).catch(() => undefined));
    const out = new Response(fresh.body, { status: fresh.status, statusText: fresh.statusText, headers: fresh.headers });
    out.headers.set("x-edge-cache", "MISS");
    return out;
  };

  let saved: Response | undefined;
  try {
    saved = await cache.match(key);
  } catch {
    saved = undefined;
  }
  if (saved) {
    const savedAt = Number(saved.headers.get(SAVED_AT));
    const ageS = Number.isFinite(savedAt) && savedAt > 0 ? (now() - savedAt) / 1000 : Infinity;
    if (ageS < sMaxAge) return served(saved, profile, "HIT", ageS);
    if (ageS < sMaxAge + swr) {
      // Served as it is; a new copy is made in the background (a clean copy of the request: no cookies, no conditional headers).
      waitUntil(make(new Request(request.url, { method: "GET", headers: { "user-agent": request.headers.get("user-agent") ?? "" } })).then((r) => r.body?.cancel()).catch(() => undefined));
      return served(saved, profile, "STALE", ageS);
    }
  }
  return make(request);
}

/**
 * Pictures (/photo/...): their answer says "public, max-age=86400, s-maxage=86400" (public-photo.server.ts) and a file name is never
 * reused, so the plain rule is enough: keep a 200 answer that asks to be kept, serve it from the cache until it expires. Not for a
 * Range request, a login header or an error (a 404 / 503 must be looked at again at once). Without this every picture on a page would
 * run the Worker, the database lookups and the storage call again.
 */
export async function serveWithResponseCache({ request, cache, produce, waitUntil }: Pick<EdgeCacheArgs, "request" | "cache" | "produce" | "waitUntil">): Promise<Response> {
  if (!cache || request.method !== "GET" || request.headers.has("range") || request.headers.has("authorization")) return produce(request);
  let saved: Response | undefined;
  try {
    saved = await cache.match(request);
  } catch {
    saved = undefined;
  }
  if (saved) {
    const headers = new Headers(saved.headers);
    headers.set("x-edge-cache", "HIT");
    return new Response(saved.body, { status: saved.status, statusText: saved.statusText, headers });
  }
  const fresh = await produce(request);
  if (!storable(fresh)) return fresh;
  waitUntil(cache.put(request, fresh.clone()).catch(() => undefined));
  const out = new Response(fresh.body, { status: fresh.status, statusText: fresh.statusText, headers: fresh.headers });
  out.headers.set("x-edge-cache", "MISS");
  return out;
}
