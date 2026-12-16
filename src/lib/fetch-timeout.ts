// A time limit for the server's calls to Supabase, so a slow database can never hold a request open for minutes
// (on Vercel some requests ran into the 300 s limit). Installed once by src/server.ts.
//
// It covers EVERY server-side Supabase client without touching them (some are generated files that must not be edited): they all call
// the global fetch, and this wraps it for requests to the Supabase address only. Other calls (Firebase, Google Maps, the photo
// proxy's signed storage URLs on the same host included) are judged by the same rule: only the host in SUPABASE_URL.
//
// The limit is on getting the ANSWER (the response headers). Once they arrive the timer is off, so a big picture that is still
// streaming from storage is never cut after 10 s.

export const SUPABASE_TIMEOUT_MS = 10_000;

export class SupabaseTimeoutError extends Error {
  constructor(ms: number) {
    super(`Supabase did not answer within ${Math.round(ms / 1000)} s`);
    // Named "AbortError" on purpose: the Supabase client retries a failed GET 3 more times (1 s, 2 s, 4 s apart) but never retries an
    // aborted one. Without this a dead database cost 4 x 10 s per query; now it is one 10 s wait, then the page fails.
    this.name = "AbortError";
  }
}

const urlOf = (input: RequestInfo | URL): string => (typeof input === "string" ? input : input instanceof URL ? input.href : input.url);

/** `fetch`, but a request to `host` that gets no answer within `ms` is aborted with a TimeoutError. */
export function withSupabaseTimeout(base: typeof fetch, hostOf: () => string | null, ms: number = SUPABASE_TIMEOUT_MS): typeof fetch {
  return (input, init) => {
    let host: string | null = null;
    try {
      host = hostOf();
    } catch {
      host = null;
    }
    let target: string | null = null;
    try {
      target = new URL(urlOf(input)).host;
    } catch {
      target = null;
    }
    if (!host || target !== host) return base(input, init);

    const controller = new AbortController();
    const caller = init?.signal ?? (input instanceof Request ? input.signal : undefined);
    if (caller) {
      if (caller.aborted) controller.abort(caller.reason);
      else caller.addEventListener("abort", () => controller.abort(caller.reason), { once: true });
    }
    const timer = setTimeout(() => controller.abort(new SupabaseTimeoutError(ms)), ms);
    return base(input, { ...init, signal: controller.signal }).finally(() => clearTimeout(timer));
  };
}

const MARK = Symbol.for("kutchihub.supabaseTimeoutInstalled");

/** Wraps the global fetch once per isolate. `supabaseUrl` is read at call time (the settings are not there yet at start-up). */
export function installSupabaseTimeout(supabaseUrl: () => string | undefined, ms: number = SUPABASE_TIMEOUT_MS): void {
  const g = globalThis as typeof globalThis & { [MARK]?: boolean };
  if (g[MARK]) return;
  g[MARK] = true;
  g.fetch = withSupabaseTimeout(g.fetch.bind(g), () => {
    const u = supabaseUrl();
    return u ? new URL(u).host : null;
  }, ms);
}
