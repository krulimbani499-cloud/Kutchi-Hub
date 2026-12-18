// Sends the real error of a "This page didn't load" screen to the Worker (POST /api/client-error), where it is written to the
// Cloudflare logs as "[client-error]". Browser only. No personal data: the address is sent WITHOUT its query string and #fragment
// (a password-reset link carries its token there), and nothing from the signed-in user is attached.

export const CLIENT_ERROR_LIMIT = 5;
const COUNT_KEY = "kh:client-errors";

export type ClientErrorPayload = { message: string; stack: string; url: string; userAgent: string };

export function buildClientErrorPayload(error: unknown, location: { origin: string; pathname: string }, userAgent: string): ClientErrorPayload {
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : (() => { try { return JSON.stringify(error) ?? String(error); } catch { return String(error); } })();
  const stack = error instanceof Error && error.stack ? error.stack : "";
  return {
    message: message.slice(0, 500),
    stack: stack.slice(0, 1000),
    url: `${location.origin}${location.pathname}`,
    userAgent: userAgent.slice(0, 300),
  };
}

/** True while this browser session has not used up its 5 reports; counts the call. */
function takeSlot(): boolean {
  try {
    const used = Number(window.sessionStorage.getItem(COUNT_KEY)) || 0;
    if (used >= CLIENT_ERROR_LIMIT) return false;
    window.sessionStorage.setItem(COUNT_KEY, String(used + 1));
    return true;
  } catch {
    return false; // no storage = no way to count = do not send
  }
}

// The same error object reaches this from two places (the router's onCatch and the error screen): send it once.
const alreadySent = new WeakSet<object>();

export function reportClientError(error: unknown): void {
  if (typeof window === "undefined") return;
  try {
    if (error !== null && typeof error === "object") {
      if (alreadySent.has(error)) return;
      alreadySent.add(error);
    }
    if (!takeSlot()) return;
    const body = JSON.stringify(buildClientErrorPayload(error, window.location, navigator.userAgent));
    // keepalive: the request may still be in flight when the page reloads straight after.
    void fetch("/api/client-error", { method: "POST", headers: { "content-type": "application/json" }, body, keepalive: true }).catch(() => undefined);
  } catch {
    /* reporting must never throw */
  }
}
