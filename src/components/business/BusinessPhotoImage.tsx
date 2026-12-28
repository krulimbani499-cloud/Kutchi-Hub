import { ReactNode, useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { BUSINESS_PHOTOS_BUCKET, SIGNED_BUSINESS_PHOTO_TTL_SECONDS, getBusinessPhotoStorageKey, imgPath } from "@/lib/business-photos";

// ---- Signed URLs for stored photos ------------------------------------------------------------------------------------
// One signed URL per stored photo, shared by every <img> on the page, and:
//   - BATCHED: full-size photos asked for within a few milliseconds are signed by ONE request (createSignedUrls).
//   - REMEMBERED on the device (localStorage) for half the URL's life, so the next page / visit needs no signing call at all
//     and the browser can reuse the picture it already downloaded (the URL stays the same).
//   - RESIZED on request: a card only needs ~640 px, not the 1-4 MB original from a phone camera. Supabase bakes the size into
//     the signed token, so a resized picture is signed one by one with { transform: { width, resize: "contain" } }
//     ("contain" = scaled down in proportion, NEVER cropped; width alone would keep the original height and crop the sides).
type Cached = { url: string; expires: number };

const STORE_KEY = "kh:signed-photos:v2"; // v2: resized pictures come from /img (Cloudflare), not Supabase
const MAX_STORED = 400;
const FLUSH_MS = 15;
const REUSE_MS = SIGNED_BUSINESS_PHOTO_TTL_SECONDS * 1000 * 0.5;

const memory = new Map<string, Cached>();
const pending = new Map<string, Promise<string>>();
let queue: Array<{ key: string; resolve: (url: string) => void }> = [];
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let storeLoaded = false;
let saveTimer: ReturnType<typeof setTimeout> | null = null;
// If the resized pictures ever fail to load (image resizing switched off in Supabase), everything falls back to the originals.
let resizeBroken = false;

function loadStore() {
  if (storeLoaded || typeof window === "undefined") return;
  storeLoaded = true;
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    if (!raw) return;
    const now = Date.now();
    for (const [key, v] of Object.entries(JSON.parse(raw) as Record<string, Cached>)) {
      if (v && typeof v.url === "string" && v.expires > now) memory.set(key, v);
    }
  } catch {
    /* storage unavailable or corrupt: just sign again */
  }
}

function saveStoreSoon() {
  if (typeof window === "undefined" || saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      const now = Date.now();
      const entries = [...memory.entries()].filter(([, v]) => v.expires > now).slice(-MAX_STORED);
      window.localStorage.setItem(STORE_KEY, JSON.stringify(Object.fromEntries(entries)));
    } catch {
      /* quota / private mode: ignore */
    }
  }, 1000);
}

async function flush() {
  flushTimer = null;
  const batch = queue;
  queue = [];
  if (batch.length === 0) return;
  const keys = [...new Set(batch.map((b) => b.key))];
  const urls = new Map<string, string>();
  try {
    const { data, error } = await supabase.storage.from(BUSINESS_PHOTOS_BUCKET).createSignedUrls(keys, SIGNED_BUSINESS_PHOTO_TTL_SECONDS);
    if (!error) for (const row of data ?? []) if (row.path && row.signedUrl) urls.set(row.path, row.signedUrl);
  } catch {
    /* every waiter below gets "" and the picture simply does not show (as when one signing call failed before) */
  }
  for (const { key, resolve } of batch) {
    const url = urls.get(key) ?? "";
    if (url) memory.set(key, { url, expires: Date.now() + REUSE_MS });
    pending.delete(key);
    resolve(url);
  }
  saveStoreSoon();
}

function cachedUrl(key: string): string | null {
  loadStore();
  const hit = memory.get(key);
  return hit && hit.expires > Date.now() ? hit.url : null;
}

const cacheKey = (key: string, width?: number) => (width ? `${key}@${Math.round(width)}` : key);

function signedUrlFor(key: string, width?: number): Promise<string> {
  const id = cacheKey(key, width);
  const hit = cachedUrl(id);
  if (hit) return Promise.resolve(hit);
  const inFlight = pending.get(id);
  if (inFlight) return inFlight;
  let promise: Promise<string>;
  if (width && !resizeBroken) {
    // Resized by Cloudflare (/img, lib/image-proxy.server.ts): a fixed address, no signing call. It serves files of published
    // businesses only; for anything else the <img> fails and the caller falls back to the signed original (fallBackToOriginal).
    promise = Promise.resolve(imgPath(BUSINESS_PHOTOS_BUCKET, key, width));
    memory.set(id, { url: imgPath(BUSINESS_PHOTOS_BUCKET, key, width), expires: Date.now() + REUSE_MS });
  } else {
    promise = new Promise<string>((resolve) => {
      queue.push({ key, resolve });
      if (!flushTimer) flushTimer = setTimeout(() => void flush(), FLUSH_MS);
    });
  }
  pending.set(id, promise);
  return promise;
}

/** A public (non-signed) storage picture as a resized one (banners, category icons), scaled down by Cloudflare (/img). */
export function resizedPublicUrl(url: string, width: number): string {
  if (resizeBroken) return url;
  const m = /\/storage\/v1\/object\/public\/([a-z-]+)\/([^?#]+)/.exec(url);
  if (!m) return url;
  let key: string;
  try {
    key = decodeURIComponent(m[2]);
  } catch {
    return url;
  }
  return imgPath(m[1], key, width);
}

/**
 * Called when a resized picture failed to load. The caller then shows its own original; other pictures keep using the resized
 * ones (one picture that cannot be served, e.g. of an unpublished listing, must not make every picture full size).
 */
export function markResizeBroken() {
  /* nothing global on purpose */
}

/**
 * A stored photo (storage key or full URL) as a URL an <img> can load; "" while a signed URL is being fetched.
 * `width` asks for a resized picture (about twice the size it is shown at). `fallBackToOriginal()` lets the caller fall back to the
 * full-size file when the resized one fails.
 */
export function useBusinessPhotoSrc(src: string | null | undefined, width?: number): { src: string; fallBackToOriginal: () => boolean } {
  const [resolvedSrc, setResolvedSrc] = useState(() => {
    const key = getBusinessPhotoStorageKey(src);
    return key ? "" : src ?? "";
  });
  const [original, setOriginal] = useState(false);
  const wanted = original || resizeBroken ? undefined : width;

  useEffect(() => {
    let cancelled = false;
    const key = getBusinessPhotoStorageKey(src);

    if (!src) {
      setResolvedSrc("");
      return;
    }

    if (!key) {
      setResolvedSrc(src);
      return;
    }

    // Already signed on this device: no waiting, no request.
    const known = cachedUrl(cacheKey(key, wanted));
    if (known) {
      setResolvedSrc(known);
      return;
    }
    setResolvedSrc("");
    void signedUrlFor(key, wanted).then(async (url) => {
      // Could not sign the resized one: use the full-size file instead (never an empty picture).
      const final = url || (wanted ? await signedUrlFor(key) : "");
      if (!cancelled) setResolvedSrc(final);
    });

    return () => {
      cancelled = true;
    };
  }, [src, wanted]);

  const fallBackToOriginal = useCallback(() => {
    if (original || !width) return false;
    setOriginal(true);
    return true;
  }, [original, width]);

  return { src: resolvedSrc, fallBackToOriginal };
}

/** Same as useBusinessPhotoSrc, for callers that only need the URL. */
export function useResolvedBusinessPhotoSrc(src: string | null | undefined, width?: number): string {
  return useBusinessPhotoSrc(src, width).src;
}

interface BusinessPhotoImageProps {
  src: string | null | undefined;
  alt: string;
  className?: string;
  loading?: "eager" | "lazy";
  fallback?: ReactNode;
  /** Ask for a resized picture of about this width (2x the displayed width is a good value). */
  width?: number;
}

export function BusinessPhotoImage({ src, alt, className, loading, fallback, width }: BusinessPhotoImageProps) {
  const { src: resolvedSrc, fallBackToOriginal } = useBusinessPhotoSrc(src, width);

  if (!resolvedSrc) return <>{fallback ?? null}</>;

  return <img src={resolvedSrc} alt={alt} className={className} loading={loading} decoding="async" onError={() => void fallBackToOriginal()} />;
}
