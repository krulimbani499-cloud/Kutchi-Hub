// Recovery from "stale chunk" errors: a tab opened BEFORE a deploy asks for a hashed file (/assets/xyz-AbC123.js) that the new deploy no
// longer has, so the import fails and the page shows "This page didn't load". One hard reload fetches the new HTML and the new files.
//
// Safety: at most ONE automatic reload per 30 seconds (a timestamp in sessionStorage), so a real, lasting failure can never loop.
// If sessionStorage is not usable the guard cannot be kept, so no automatic reload happens at all (the error screen shows instead).

export const RELOAD_FLAG_KEY = "kh:chunk-reload-at";
export const RELOAD_WINDOW_MS = 30_000;

/** What the browsers say when a hashed file is gone: Chrome / Edge, Safari, Firefox, webpack-style. */
export const CHUNK_ERROR_SOURCE =
  "Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|ChunkLoadError";
export const CHUNK_ERROR_RE = new RegExp(CHUNK_ERROR_SOURCE, "i");

export function isChunkLoadError(error: unknown): boolean {
  if (error == null) return false;
  const name = typeof error === "object" && "name" in error ? String((error as { name?: unknown }).name) : "";
  const message = typeof error === "string" ? error : error instanceof Error ? error.message : typeof error === "object" && "message" in error ? String((error as { message?: unknown }).message) : "";
  return CHUNK_ERROR_RE.test(message) || CHUNK_ERROR_RE.test(name);
}

function readFlag(): number | null {
  try {
    const raw = window.sessionStorage.getItem(RELOAD_FLAG_KEY);
    return raw ? Number(raw) || 0 : 0;
  } catch {
    return null; // storage unusable: the guard cannot be kept
  }
}

/** True when an automatic reload is still allowed right now (none in the last 30 s, and the guard can be kept). */
export function canAutoReload(now: number = Date.now()): boolean {
  if (typeof window === "undefined") return false;
  const last = readFlag();
  if (last === null) return false;
  return now - last >= RELOAD_WINDOW_MS;
}

/** True when the page is already reloading for this reason (the flag was set a moment ago): the error screen should not flash meanwhile. */
export function reloadJustStarted(now: number = Date.now()): boolean {
  if (typeof window === "undefined") return false;
  const last = readFlag();
  return last !== null && last > 0 && now - last < 5_000;
}

/** Does ONE hard reload when allowed. Returns true when the reload was started, false when the guard said no. */
export function reloadOnceForChunkError(): boolean {
  if (!canAutoReload()) return false;
  try {
    window.sessionStorage.setItem(RELOAD_FLAG_KEY, String(Date.now()));
  } catch {
    return false;
  }
  window.location.reload();
  return true;
}

/**
 * The same logic as a plain script for the <head> (src/routes/__root.tsx): it runs BEFORE the app, so it also catches the case where
 * the app's own files cannot load at all. Hand-written (not Function.toString) so a bundler can never rewrite it. Listens to:
 *   - vite:preloadError (Vite fires it when a dynamic import's file or CSS cannot be fetched)
 *   - window "error" events with a matching message, and failed <script src=".../assets/..."> loads (capture phase)
 *   - unhandled promise rejections with a matching message
 */
export const CHUNK_RELOAD_HEAD_SCRIPT =
  "(function(){if(window.__khChunk)return;window.__khChunk=1;" +
  `var K=${JSON.stringify(RELOAD_FLAG_KEY)},W=${RELOAD_WINDOW_MS},RE=new RegExp(${JSON.stringify(CHUNK_ERROR_SOURCE)},'i');` +
  "function go(){try{var t=Number(sessionStorage.getItem(K))||0;if(Date.now()-t<W)return false;sessionStorage.setItem(K,String(Date.now()))}catch(e){return false}location.reload();return true}" +
  "function msg(x){return x&&(x.message||(typeof x==='string'?x:''))||''}" +
  "window.addEventListener('vite:preloadError',function(e){if(go())e.preventDefault()});" +
  "window.addEventListener('error',function(e){var t=e&&e.target;" +
  "if(t&&t.tagName==='SCRIPT'&&t.src&&t.src.indexOf(location.origin+'/assets/')===0){go();return}" +
  "if(RE.test(msg(e)||msg(e&&e.error)))go()},true);" +
  "window.addEventListener('unhandledrejection',function(e){if(RE.test(msg(e&&e.reason)))go()})" +
  "})();";
