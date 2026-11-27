// Helpers for the Capacitor app (iOS and Android). In a normal browser everything here says "not native" and does nothing.
// The app is a native shell around the website, so the plugins are looked up with isPluginAvailable: an older installed
// app may not contain a plugin that this web code knows about, and must keep working.
import { Capacitor } from "@capacitor/core";

export function isNativeApp(): boolean {
  return typeof window !== "undefined" && Capacitor.isNativePlatform();
}

/** True only inside the iOS app (not Safari, not the Android app). */
export function isIosApp(): boolean {
  return typeof window !== "undefined" && Capacitor.getPlatform() === "ios";
}

/**
 * iOS app only: viewport-fit=cover makes env(safe-area-inset-*) report the real status bar / Dynamic Island / home bar
 * sizes (the padding rules are in styles.css, html[data-native-ios]). NOT in the page's normal viewport tag on purpose:
 * in the Android app it switches Capacitor's own inset handling (the header would then go under the Android status bar),
 * and in browsers it changes the landscape layout.
 */
export const IOS_VIEWPORT = "width=device-width, initial-scale=1, viewport-fit=cover";

/**
 * Marks <html> as the iOS app and adds IOS_VIEWPORT as its own, extra tag (the last viewport tag wins). The page's own tag
 * is left untouched, so React still recognises it. The head script in __root.tsx does the same before the first paint;
 * calling this again changes nothing.
 */
export function markIosDocument(): void {
  document.documentElement.setAttribute("data-native-ios", "1");
  if (document.querySelector("meta[data-ios-viewport]")) return;
  const meta = document.createElement("meta");
  meta.name = "viewport";
  meta.content = IOS_VIEWPORT;
  meta.setAttribute("data-ios-viewport", "1");
  document.head.appendChild(meta);
}

/**
 * Is this native plugin usable right now? iOS app only, on purpose: the Android app is left exactly as it is (it has no
 * push / Firebase setup, and its installed versions do not contain these plugins).
 */
export function nativePluginAvailable(name: string): boolean {
  return isIosApp() && Capacitor.isPluginAvailable(name);
}

// Sharing a business lives in src/lib/share.ts (works in the iOS app, the Android app, browsers).

export type NativeFix = { latitude: number; longitude: number; accuracy: number };

/**
 * One GPS fix through the native location plugin (a single, real iOS permission prompt, and the usage text from
 * Info.plist). Returns null when the plugin is not there; throws an error with `denied` when permission is refused.
 */
export async function nativeCurrentPosition(): Promise<NativeFix | null> {
  if (!nativePluginAvailable("Geolocation")) return null;
  const { Geolocation } = await import("@capacitor/geolocation");
  let perm = await Geolocation.checkPermissions();
  if (perm.location !== "granted") perm = await Geolocation.requestPermissions({ permissions: ["location"] });
  if (perm.location !== "granted") {
    const err = new Error("Location permission denied. Enable it in Settings > Kutchi Hub > Location.") as Error & { denied?: boolean };
    err.denied = true;
    throw err;
  }
  const pos = await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 12000, maximumAge: 0 });
  return { latitude: pos.coords.latitude, longitude: pos.coords.longitude, accuracy: pos.coords.accuracy ?? Infinity };
}
