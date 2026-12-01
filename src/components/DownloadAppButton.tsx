import { APP_STORE_URL, PLAY_STORE_URL } from "@/lib/contact";
import { useDownloadAppMode } from "@/hooks/useDownloadApp";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
// Apple's own artwork (black, US English), unchanged: https://developer.apple.com/assets/elements/badges/download-on-the-app-store.svg
import appStoreBadge from "@/assets/app-store-badge.svg";

/** The Google Play mark: four coloured facets of the play triangle. */
function PlayMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 26" className={className} aria-hidden="true">
      <polygon points="2,1 2,25 12.5,13" fill="#00c3ff" />
      <polygon points="2,1 12.5,13 17.6,10.4" fill="#00e676" />
      <polygon points="2,25 12.5,13 17.6,15.6" fill="#ff3d57" />
      <polygon points="17.6,10.4 22,13 17.6,15.6 12.5,13" fill="#ffd600" />
    </svg>
  );
}

/**
 * The two "Download App" buttons: Google Play and Apple's official "Download on the App Store" badge, side by side wherever the
 * apps are offered. An iPhone / iPad browser gets the App Store first, everything else Google Play first; on a computer they open a
 * new tab, on a phone the link is followed in the same tab, which hands it to the store app. Nothing is drawn inside our own apps
 * (see useDownloadApp). The addresses are in lib/contact.ts.
 */
export function DownloadAppButton({ className }: { className?: string }) {
  const mode = useDownloadAppMode();
  const t = useT();
  if (mode === "hide") return null;
  const label = t("home.downloadApp");
  const newTab = mode === "show" ? { target: "_blank", rel: "noopener noreferrer" } : {};
  const focus = "rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ff6a00] focus-visible:ring-offset-2";
  const play = (
    <a
      key="play"
      href={PLAY_STORE_URL}
      {...newTab}
      data-download-app
      data-store="play"
      aria-label={`${label} - Google Play`}
      className={cn(
        "inline-flex h-11 shrink-0 items-center gap-2.5 border border-white/20 bg-black px-3.5 text-white shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md",
        focus,
      )}
    >
      <PlayMark className="h-6 w-auto shrink-0" />
      <span className="flex flex-col items-start leading-none">
        <span className="text-[10px] font-medium uppercase tracking-wide text-white/75">Google Play</span>
        <span className="mt-1 whitespace-nowrap text-sm font-semibold">{label}</span>
      </span>
    </a>
  );
  // Apple's rules for the badge: not altered or animated, at least 40px high, clear space around it (the gap).
  const apple = (
    <a key="apple" href={APP_STORE_URL} {...newTab} data-download-app data-store="apple" className={cn("inline-flex shrink-0", focus)}>
      <img src={appStoreBadge} alt="Download on the App Store" width={132} height={44} className="h-11 w-auto" />
    </a>
  );
  return <div className={cn("flex max-w-full flex-wrap items-center gap-3", className)}>{mode === "ios" ? [apple, play] : [play, apple]}</div>;
}
