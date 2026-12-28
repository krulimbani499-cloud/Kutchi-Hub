// The Worker's entry (wrangler.jsonc "main"). Wraps TanStack Start's own handler with what the site needs around it:
//   1. bare domain -> www (301), the two Lovable proxy rewrites that vercel.json had             (lib/site-routing.ts)
//   2. a 10 s limit on the server's calls to Supabase                                              (lib/fetch-timeout.ts)
//   3. the edge cache of the public pages: s-maxage / stale-while-revalidate with the Cache API   (lib/edge-cache.ts, cache-policy.ts)
//   4. the x-build header, and a plain error page when the page code itself fails.
import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";
import { cacheControl, hasAuthCookie, mayEdgeCache } from "./lib/cache-policy";
import { serveWithEdgeCache, serveWithResponseCache, type CacheLike } from "./lib/edge-cache";
import { installSupabaseTimeout } from "./lib/fetch-timeout";
import { apexRedirect, proxyRequest, proxyTarget } from "./lib/site-routing";

/** The commit this server was built from (vite.config.ts). */
declare const __BUILD_ID__: string;

// Every Supabase call this server makes (also from the generated Supabase files) gets a 10 s limit. SUPABASE_URL is read when a call is
// made, because the settings are not there yet while the file loads.
installSupabaseTimeout(() => process.env.SUPABASE_URL);

/**
 * Names the build that MADE a page, in the x-build header. A copy kept by the cache keeps the header it was made with, so an old
 * page can be told apart from a new one: curl -sI https://www.kutchihub.com/categories
 */
const SECURITY_HEADERS: Record<string, string> = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "x-frame-options": "SAMEORIGIN",
  "permissions-policy": "camera=(self), microphone=(self), geolocation=(self)",
};

/** The Travel partner panel is private: never indexed, never kept by a cache (the page also has a noindex meta tag). */
const isPrivatePanel = (pathname: string) => /^\/travel-admin(\/|$)/.test(pathname);

function stampBuild(response: Response): Response {
  if (!(response.headers.get("content-type") ?? "").toLowerCase().includes("text/html")) return response;
  const headers = new Headers(response.headers);
  headers.set("x-build", __BUILD_ID__);
  // HTML is never kept long: a page without a Cache-Control of its own (login, dashboard, ...) says no-cache = "ask the server every time",
  // so a new deploy reaches users at once. The public pages keep their short CDN profile (cache-policy.ts: max-age=0, s-maxage 60-120 s).
  // The hashed files under /assets/ are the opposite: immutable (public/_headers), because their name changes with their content.
  if (!headers.has("cache-control")) headers.set("cache-control", "no-cache");
  // Basic security headers on every HTML page (also the copies the edge cache keeps). No Content-Security-Policy for now.
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) headers.set(name, value);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

// A page handler that throws can come back as a normal 500 Response with body {"unhandled":true,"message":"HTTPError"}
// (try/catch alone never fires for those): swap it for the plain error page.
async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!body.includes('"unhandled":true') || !body.includes('"message":"HTTPError"')) {
    return response;
  }

  console.error(consumeLastCapturedError() ?? new Error(`SSR error swallowed: ${body}`));
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });
}

// Public pages (home, business, category, city ...) get the cache header of their profile (cache-policy.ts); edge-cache.ts then keeps
// them. A request with a login cookie / Authorization header is never stored for others, whatever the page.
function withEdgeCacheHeader(request: Request, response: Response): Response {
  let pathname: string;
  try {
    pathname = new URL(request.url).pathname;
  } catch {
    return response;
  }
  const loggedInCookie = hasAuthCookie(request.headers.get("cookie"));
  const profile = mayEdgeCache({
    method: request.method,
    pathname,
    hasAuthorization: request.headers.has("authorization"),
    hasAuthCookie: loggedInCookie,
    status: response.status,
    contentType: response.headers.get("content-type") ?? "",
    setsCookie: response.headers.has("set-cookie"),
    cacheControl: response.headers.get("cache-control"),
  });
  if (!profile) {
    if ((loggedInCookie || request.headers.has("authorization")) && (response.headers.get("content-type") ?? "").toLowerCase().includes("text/html")) {
      const privateHeaders = new Headers(response.headers);
      privateHeaders.set("cache-control", "private, no-store");
      return new Response(response.body, { status: response.status, statusText: response.statusText, headers: privateHeaders });
    }
    return response;
  }
  const headers = new Headers(response.headers);
  headers.set("cache-control", cacheControl(profile));
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

/** The Workers cache of this data centre, or null where there is none (local node, tests). */
function workersCache(): CacheLike | null {
  const storage = (globalThis as { caches?: { default?: CacheLike } }).caches;
  return storage?.default ?? null;
}

type WorkerContext = { waitUntil: (p: Promise<unknown>) => void; passThroughOnException?: () => void };

export default {
  // Cron Trigger (wrangler.jsonc): shrinks big stored pictures so Supabase Storage stays inside the Free plan (lib/photo-compress.server.ts).
  async scheduled(_event: unknown, env: { IMAGES?: unknown }, ctx: WorkerContext) {
    const { compressStoredPhotos } = await import("./lib/photo-compress.server");
    ctx.waitUntil(compressStoredPhotos(env?.IMAGES as Parameters<typeof compressStoredPhotos>[0]).catch(() => console.error("[compress] run failed")));
  },

  async fetch(request: Request, env: unknown, ctx: WorkerContext) {
    try {
      const url = new URL(request.url);

      // What vercel.json / the Vercel domain settings did.
      const redirect = apexRedirect(url);
      if (redirect) return redirect;
      const target = proxyTarget(url);
      if (target) return await proxyRequest(request, target);

      const handler = await getServerEntry();
      const produce = async (req: Request) => {
        const page = stampBuild(withEdgeCacheHeader(req, await normalizeCatastrophicSsrResponse(await handler.fetch(req, env, ctx))));
        if (!isPrivatePanel(new URL(req.url).pathname)) return page;
        const headers = new Headers(page.headers);
        headers.set("x-robots-tag", "noindex, nofollow");
        headers.set("cache-control", "private, no-store");
        return new Response(page.body, { status: page.status, statusText: page.statusText, headers });
      };
      const waitUntil = (p: Promise<unknown>) => ctx.waitUntil(p);
      // Listing pictures keep what their own answer says (a day); pages follow the profiles of cache-policy.ts.
      // Stored pictures scaled down by Cloudflare (lib/image-proxy.server.ts), kept by the cache for a week.
      if (url.pathname.startsWith("/img/")) {
        const { serveResizedImage } = await import("./lib/image-proxy.server");
        return await serveWithResponseCache({ request, cache: workersCache(), produce: (req) => serveResizedImage(req), waitUntil });
      }
      if (url.pathname.startsWith("/photo/")) {
        return await serveWithResponseCache({ request, cache: workersCache(), produce: async (req) => handler.fetch(req, env, ctx), waitUntil });
      }
      return await serveWithEdgeCache({ request, cache: workersCache(), buildId: __BUILD_ID__, produce, waitUntil });
    } catch (error) {
      console.error(error);
      return new Response(renderErrorPage(), {
        status: 500,
        headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
      });
    }
  },
};
