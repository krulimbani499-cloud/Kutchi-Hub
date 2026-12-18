// A tiny in-memory cache for PUBLIC, read-mostly server data (category counts, category list, city list, search results ...).
// Each server instance keeps its own copy for `ttlMs`; at most one request per key is in flight at a time, and a failed
// call is never cached. Never use it for anything per-user or for admin screens.
// The cache is bounded (MAX_ENTRIES): when it is full the expired entries go first, then the oldest ones, so a crawler asking for
// thousands of different searches can not grow the memory of the instance without limit.
type Entry<T> = { value: T; expires: number };

const MAX_ENTRIES = 400;
const entries = new Map<string, Entry<unknown>>();
const inFlight = new Map<string, Promise<unknown>>();

function makeRoom(now: number): void {
  if (entries.size < MAX_ENTRIES) return;
  for (const [key, entry] of entries) if (entry.expires <= now) entries.delete(key);
  // Map keeps insertion order: the first keys are the oldest.
  for (const key of entries.keys()) {
    if (entries.size < MAX_ENTRIES) break;
    entries.delete(key);
  }
}

/**
 * Cloudflare Workers: a promise can only settle inside the request that created it. When that request ends first (the visitor left, or a
 * sibling call of its Promise.all failed and the handler returned), the promise can never settle: everybody who awaits it gets this error,
 * and its .finally never runs, so the dead promise would stay in `inFlight` and fail EVERY later request for the same key ("This page
 * didn't load") until the instance is recycled.
 */
const DEAD_PROMISE = /promise was created by a request that has since ended/i;
const isDeadPromise = (error: unknown) => DEAD_PROMISE.test(error instanceof Error ? error.message : String(error));

export async function cachedFor<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const hit = entries.get(key) as Entry<T> | undefined;
  if (hit && hit.expires > Date.now()) return hit.value;
  const running = inFlight.get(key) as Promise<T> | undefined;
  if (running) {
    try {
      return await running;
    } catch (error) {
      if (!isDeadPromise(error)) throw error;
      // The request that started this load is gone: forget its promise and load it again in THIS request.
      if (inFlight.get(key) === running) inFlight.delete(key);
      return cachedFor(key, ttlMs, load);
    }
  }
  const promise = load()
    .then((value) => {
      const now = Date.now();
      entries.delete(key); // a refreshed key goes to the back of the line
      makeRoom(now);
      entries.set(key, { value, expires: now + ttlMs });
      return value;
    })
    .finally(() => {
      inFlight.delete(key);
    });
  inFlight.set(key, promise);
  return promise;
}

/** Forget cached values whose key starts with `prefix` (for the rare write that should show up at once). */
export function clearCached(prefix = ""): void {
  for (const key of [...entries.keys()]) if (key.startsWith(prefix)) entries.delete(key);
}

/** Forget every cached PUBLIC answer of this instance. Called after an admin / owner changes a business or a category. */
export function clearPublicCaches(): void {
  clearCached("search:");
  clearCached("allbiz:");
  clearCached("home:");
  clearCached("directory");
  clearCached("banners:");
  clearCached("biz:");
  clearCached("sitemap");
}
