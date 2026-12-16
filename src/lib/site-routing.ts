// What Vercel did for us before the page code runs, now done by the Worker (src/server.ts). Pure functions, easy to test.

/** The canonical host (see seo.ts): kutchihub.com without "www" is sent here, same path and query. */
export const CANONICAL_HOST = "www.kutchihub.com";
const APEX_HOST = "kutchihub.com";

/** A 301 to the www address when the request came to the bare domain, else null. Only runs if the bare domain is routed to the Worker. */
export function apexRedirect(url: URL): Response | null {
  if (url.hostname.toLowerCase() !== APEX_HOST) return null;
  return new Response(null, { status: 301, headers: { location: `https://${CANONICAL_HOST}${url.pathname}${url.search}`, "cache-control": "public, max-age=3600" } });
}

// The two rewrites that were in vercel.json: Lovable's sign-in broker and Lovable-hosted uploads are served from the Lovable app.
export const LOVABLE_ORIGIN = "https://kutchi-hub.lovable.app";
const PROXY_PREFIXES = ["/__l5e/", "/~oauth/"];

/** The Lovable address a path is passed on to ("/__l5e/x?y" -> https://kutchi-hub.lovable.app/__l5e/x?y), or null for every other path. */
export function proxyTarget(url: URL): string | null {
  return PROXY_PREFIXES.some((p) => url.pathname.startsWith(p)) ? `${LOVABLE_ORIGIN}${url.pathname}${url.search}` : null;
}

/** Passes the request on as it is (method, headers, body; redirects are handed back to the browser, not followed). */
export async function proxyRequest(request: Request, target: string, doFetch: typeof fetch = fetch): Promise<Response> {
  try {
    return await doFetch(new Request(target, { method: request.method, headers: request.headers, body: request.body, redirect: "manual", ...(request.body ? { duplex: "half" } : {}) } as RequestInit));
  } catch {
    return new Response("Bad gateway", { status: 502, headers: { "cache-control": "no-store" } });
  }
}
