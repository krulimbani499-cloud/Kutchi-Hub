import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  useRouterState,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";
import { Capacitor } from "@capacitor/core";
import { IOS_VIEWPORT, isIosApp, markIosDocument } from "@/lib/native";
import { Header } from "@/components/layout/Header";
import { DiwaliToran } from "@/components/diwali/DiwaliToran";
import { MobileBottomNav } from "@/components/layout/MobileBottomNav";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { supabase } from "@/integrations/supabase/client";
import { applyReferralCode } from "@/lib/referrals.functions";

import appCss from "../styles.css?url";
import logoIcon from "@/assets/kutchi-hub-logo.png";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { TRAVEL_ADMIN_ARRIVAL_SCRIPT } from "@/lib/travel-admin";
import { CHUNK_RELOAD_HEAD_SCRIPT, canAutoReload, isChunkLoadError, reloadJustStarted, reloadOnceForChunkError } from "@/lib/chunk-reload";
import { reportClientError } from "@/lib/client-error";
import { SITE_NAME } from "@/lib/seo";
import { APP_STORE_ID } from "@/lib/contact";
import { ComingSoonGate } from "@/components/ComingSoonGate";
import { NativeBackButton } from "@/components/NativeBackButton";
import { FloatingWhatsApp } from "@/components/FloatingWhatsApp";
import { PostAuthRedirect } from "@/components/auth/PostAuthRedirect";
import { CityPushSync } from "@/components/CityPushSync";
import { OfflineScreen } from "@/components/OfflineScreen";
import { Toaster } from "@/components/ui/sonner";
import { WelcomeScreen } from "@/components/WelcomeScreen";
// Cloudflare Web Analytics token (public, set at build time from CF_WEB_ANALYTICS_TOKEN in vite.config.ts). "" = no analytics.
declare const __CF_WA_TOKEN__: string;
import { LanguageProvider } from "@/lib/i18n";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error }: { error: unknown; reset: () => void }) {
  console.error(error);
  // A stale chunk (this tab is older than the deploy): one automatic hard reload instead of the error screen. The screen stays hidden
  // while that reload is allowed / already starting; if it was used up in the last 30 s the screen shows (no reload loop).
  const staleChunk = isChunkLoadError(error);
  const reloading = staleChunk && (canAutoReload() || reloadJustStarted());
  useEffect(() => {
    reportClientError(error);
    if (staleChunk) {
      if (reloadOnceForChunkError()) return;
      if (reloadJustStarted()) return;
    }
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error, staleChunk]);

  if (reloading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4">
        <p className="text-sm text-muted-foreground">Updating to the latest version…</p>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            // A full reload, not just a router re-render: it also fetches fresh HTML and the current files.
            onClick={() => window.location.reload()}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Kutchi Hub — Kutchi Patel Samaj Business Directory" },
      { name: "description", content: "Kutchi Hub — Kutchi Patel Samaj's business directory. Find trusted local businesses in Dahegam, Naroda, Kapadvanj and across India." },
      { name: "author", content: "Kutchi Hub" },
      { name: "google-site-verification", content: "MQzK7pzfxlreZYVwzU_wgDRGwj70BJ1xBgc6O2aOHds" },
      { property: "og:site_name", content: SITE_NAME },
      { property: "og:locale", content: "en_IN" },
      { property: "og:title", content: "Kutchi Hub — Kutchi Patel Samaj Business Directory" },
      { property: "og:description", content: "Kutchi Hub — Kutchi Patel Samaj's business directory. Find trusted local businesses in Dahegam, Naroda, Kapadvanj and across India." },
      { property: "og:type", content: "website" },
      // No og:url here: every page that has a canonical address sets its own (a shared one would point other pages at the home page).
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:site", content: "@kutchihub" },
      // Safari on iPhone / iPad shows its own "open in the App Store" banner for this. Only Safari draws it: an app's web view does not.
      { name: "apple-itunes-app", content: `app-id=${APP_STORE_ID}` },
      { name: "theme-color", content: "#ff6a00" },
      { name: "mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-status-bar-style", content: "default" },
      { name: "apple-mobile-web-app-title", content: "Kutchi Hub" },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      // Fonts: a normal (blocking) stylesheet on purpose. A late swap from the system font re-wraps text and moves the page (CLS 0.26
      // was measured when it was loaded without blocking). Only what the pages use: Open Sans in 5 weights, Baloo 2 800 for the logo.
      // (Gujarati / Hindi text has no web font here: it always comes from the phone's own Noto font, so nothing for it can be missing.)
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Open+Sans:wght@400;500;600;700;800&family=Baloo+2:wght@800&display=swap",
      },
      { rel: "icon", type: "image/png", href: "/favicon.png" },
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "apple-touch-icon", href: "/favicon.png" },
    ],
    scripts: [
      // Stale-chunk recovery (src/lib/chunk-reload.ts): runs before the app, so it works even when the app's own files are gone after a
      // deploy. One hard reload at most every 30 s.
      { children: CHUNK_RELOAD_HEAD_SCRIPT },
      // /travel-admin: note at once that a password-reset link was opened (the Supabase client strips its #fragment early).
      { children: TRAVEL_ADMIN_ARRIVAL_SCRIPT },
      // Inside the iOS app: mark <html> before the page paints, so payment-related parts marked data-ios-hide never flash.
      // Inside either app (data-native): the app-like touch rules in styles.css (no text selection on buttons, no edge bounce).
      // iOS app also gets its viewport-fit=cover tag here (same as markIosDocument), so nothing jumps after the first paint.
      // This script can run again on page changes, so the tag is added only once.
      {
        children:
          "try{var w=window,c=w.Capacitor,d=document.documentElement,ios=(c&&c.getPlatform&&c.getPlatform()==='ios')||!!(w.webkit&&w.webkit.messageHandlers&&w.webkit.messageHandlers.bridge);if(ios){d.setAttribute('data-native-ios','1');if(!document.querySelector('meta[data-ios-viewport]')){var m=document.createElement('meta');m.name='viewport';m.content='" +
          IOS_VIEWPORT +
          "';m.setAttribute('data-ios-viewport','1');document.head.appendChild(m)}}if(ios||(c&&c.isNativePlatform&&c.isNativePlatform()))d.setAttribute('data-native','1');var u=navigator.userAgent;if(/iPhone|iPad|iPod/i.test(u)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1))d.setAttribute('data-os','ios')}catch(e){}",
      },
    ],
    styles: [
      { children: "html[data-native-ios] [data-ios-hide]{display:none!important}" },
      // Download buttons, before the first paint: none inside our apps, and the App Store first on an iPhone / iPad.
      { children: "html[data-native] [data-download-app]{display:none!important}html[data-os=ios] [data-store=apple]{order:-1}" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
        {/* Google AdSense: site verification / ownership snippet (public publisher id). No ad units on the site yet. */}
        <script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-9506020482044432" crossOrigin="anonymous" />
      </head>
      <body>
        {children}
        <Scripts />
        {__CF_WA_TOKEN__ ? <script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon={JSON.stringify({ token: __CF_WA_TOKEN__ })} /> : null}
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const router = useRouter();
  // The Travel partner panel (/travel-admin) is a separate little app for an outside partner: none of the site's header, menus, footer,
  // WhatsApp button, welcome screen or push registration around it.
  const bare = useRouterState({ select: (s) => /^\/travel-admin(\/|$)/.test(s.location.pathname) });

  // Inside the apps: the app-like touch rules (styles.css, html[data-native]). The head script sets this before the first paint when the
  // native bridge is already there; this makes sure of it either way.
  useEffect(() => {
    try {
      if (Capacitor.isNativePlatform()) document.documentElement.setAttribute("data-native", "1");
      if (isIosApp()) markIosDocument();
    } catch {
      /* noop */
    }
  }, []);

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED") {
        router.invalidate();
        if (event !== "SIGNED_OUT") {
          queryClient.invalidateQueries();
        }
        if (event === "SIGNED_IN") {
          try {
            const pending = typeof window !== "undefined" ? localStorage.getItem("kh:pending_referral") : null;
            if (pending) {
              applyReferralCode({ data: { code: pending } })
                .then(() => {
                  try { localStorage.removeItem("kh:pending_referral"); } catch { /* ignore */ }
                  queryClient.invalidateQueries({ queryKey: ["referral"] });
                  queryClient.invalidateQueries({ queryKey: ["gamification"] });
                })
                .catch(() => { /* silent — user can still redeem from dashboard */ });
            }
          } catch { /* ignore */ }
        }
      }
    });
    return () => {
      data.subscription.unsubscribe();
    };
  }, [queryClient, router]);

  if (bare) {
    return (
      <QueryClientProvider client={queryClient}>
        <LanguageProvider>
          <Outlet />
          <Toaster position="top-center" />
        </LanguageProvider>
      </QueryClientProvider>
    );
  }

  return (
    <QueryClientProvider client={queryClient}>
      <LanguageProvider>
        <ComingSoonGate>
        <div className="flex min-h-screen flex-col">
          <Header />
          {/* The Diwali toran hangs under the header but is NOT part of it: it scrolls away with the page (draws nothing outside the Diwali days). */}
          <DiwaliToran />
          <main data-site-main className="min-h-[70vh] flex-1 pb-16 sm:pb-0">
            {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
            <Outlet />
          </main>
          <MobileBottomNav />
          <SiteFooter />
          <FloatingWhatsApp />
          <PostAuthRedirect />
          <NativeBackButton />
          <CityPushSync />
          <OfflineScreen />
          <Toaster position="top-center" />
          <WelcomeScreen />
        </div>
        </ComingSoonGate>
      </LanguageProvider>
    </QueryClientProvider>
  );
}
