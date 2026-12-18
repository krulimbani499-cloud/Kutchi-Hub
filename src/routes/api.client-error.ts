import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";

// Receives the real error of a "This page didn't load" screen from the browser (src/lib/client-error.ts) and writes it to the Worker
// log, so it shows up in Cloudflare's logs:  [client-error] {...}.  Never cached. Answers 204; nothing is stored.
// The browser sends at most 5 per session; this server also caps what one instance accepts per minute, so the address cannot be used
// to flood the logs.

const MAX_BODY_BYTES = 4096;
const MAX_PER_MINUTE = 60;
let windowStart = 0;
let inWindow = 0;

function underLimit(now: number): boolean {
  if (now - windowStart >= 60_000) {
    windowStart = now;
    inWindow = 0;
  }
  inWindow += 1;
  return inWindow <= MAX_PER_MINUTE;
}

const reply = (status: number) => new Response(null, { status, headers: { "cache-control": "no-store" } });

const clip = (value: unknown, max: number): string => (typeof value === "string" ? value.slice(0, max) : "");

async function handle(request: Request): Promise<Response> {
  if (!underLimit(Date.now())) return reply(429);
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > MAX_BODY_BYTES) return reply(413);
  let data: unknown;
  try {
    data = JSON.parse((await request.text()).slice(0, MAX_BODY_BYTES));
  } catch {
    return reply(400);
  }
  if (!data || typeof data !== "object") return reply(400);
  const d = data as Record<string, unknown>;
  // Only these four fields, each cut to a fixed length. The address loses any query / fragment even if a client sent one.
  const url = clip(d.url, 300).split(/[?#]/)[0];
  console.error("[client-error]", {
    message: clip(d.message, 500),
    stack: clip(d.stack, 1000),
    url,
    userAgent: clip(d.userAgent, 300),
  });
  return reply(204);
}

export const Route = createFileRoute("/api/client-error")({
  server: {
    handlers: {
      // Anything but POST is answered 405 here (without a handler the address would fall through to the page shell with a 200).
      GET: async () => reply(405),
      POST: async ({ request }) => handle(request),
    },
  },
});
