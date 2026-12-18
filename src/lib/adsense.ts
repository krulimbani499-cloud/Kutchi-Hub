// Google AdSense (site ownership only: there are no ad units on the site yet).
//
// Why it is NOT a <script async> in <head>: that script can run before React has hydrated the page, and it adds an
// <ins class="adsbygoogle"> element to <body>. React then finds a node the server never rendered and throws
// "Hydration failed because the server rendered HTML didn't match the client" (only sometimes: it is a race). So:
//   - ownership is shown with the google-adsense-account <meta> tag in <head> (see __root.tsx) and /ads.txt, both in the server HTML;
//   - the script itself is added here, a moment after the page has loaded and hydrated.

export const ADSENSE_CLIENT = "ca-pub-9506020482044432";
const SRC = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE_CLIENT}`;

function inject(): void {
  if (document.querySelector(`script[src="${SRC}"]`)) return;
  const script = document.createElement("script");
  script.async = true;
  script.src = SRC;
  script.crossOrigin = "anonymous";
  document.head.appendChild(script);
}

/** Adds the AdSense script after window "load" + 2 s (long after hydration). Returns a function that cancels it. */
export function loadAdSenseAfterHydration(): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const schedule = () => {
    timer = setTimeout(inject, 2000);
  };
  if (document.readyState === "complete") schedule();
  else window.addEventListener("load", schedule, { once: true });
  return () => {
    window.removeEventListener("load", schedule);
    if (timer) clearTimeout(timer);
  };
}
