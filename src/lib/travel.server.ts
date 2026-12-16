// Server-only helpers for the Travel Booking enquiries (never bundled into the browser).
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getRequest } from "@tanstack/react-start/server";

/** The IP of the visitor (only used to count requests in memory; it is never stored). */
export function clientIp(): string {
  try {
    const headers = getRequest().headers;
    return headers.get("x-forwarded-for")?.split(",")[0].trim() || headers.get("x-real-ip") || "unknown";
  } catch {
    return "unknown";
  }
}

// New-style Supabase keys (sb_publishable_...) are opaque strings, not bearer JWTs: the same fetch wrapper as the generated
// auth middleware, so the key is not sent as a (rejected) Authorization header.
function supabaseFetch(key: string): typeof fetch {
  return (input, init) => {
    const headers = new Headers(typeof Request !== "undefined" && input instanceof Request ? input.headers : undefined);
    if (init?.headers) new Headers(init.headers).forEach((value, k) => headers.set(k, value));
    if ((key.startsWith("sb_publishable_") || key.startsWith("sb_secret_")) && headers.get("Authorization") === `Bearer ${key}`) {
      headers.delete("Authorization");
    }
    headers.set("apikey", key);
    return fetch(input, { ...init, headers });
  };
}

/** A client with the public (publishable) key; when `token` is given the requests run as that signed-in user (so row level security applies to them). */
export function createTravelClient(token?: string): SupabaseClient {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("Server is not configured");
  return createClient(url, key, {
    global: { fetch: supabaseFetch(key), headers: token ? { Authorization: `Bearer ${token}` } : {} },
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
  });
}

/**
 * The signed-in user of this request, if there is a valid one. The enquiry form is public: a missing, expired or bad token
 * simply means "anonymous" (it never fails the request).
 */
export async function optionalUser(): Promise<{ token: string; userId: string } | null> {
  try {
    const auth = getRequest().headers.get("authorization");
    if (!auth?.startsWith("Bearer ")) return null;
    const token = auth.slice(7).trim();
    if (token.split(".").length !== 3) return null;
    const { data, error } = await createTravelClient(token).auth.getClaims(token);
    if (error || !data?.claims?.sub) return null;
    return { token, userId: data.claims.sub };
  } catch {
    return null;
  }
}

/** The table is not there yet (supabase/sql/travel_enquiries.sql not run). */
export const isMissingTravelTable = (e: { code?: string; message?: string }) =>
  e.code === "42P01" || e.code === "PGRST205" || (/travel_enquiries/i.test(e.message ?? "") && /does not exist|schema cache|not find/i.test(e.message ?? ""));
