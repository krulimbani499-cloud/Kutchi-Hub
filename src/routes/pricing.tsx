import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery, queryOptions } from "@tanstack/react-query";
import { listActivePlans, listAdSlots } from "@/lib/plans.functions";
import { PlanCard } from "@/components/pricing/PlanCard";
import { DigitalMarketingCard } from "@/components/pricing/DigitalMarketingCard";
import { ContactToActivate } from "@/components/ContactToActivate";
import { BASE_URL } from "@/lib/seo";
import { SHOW_PUBLIC_PRICING } from "@/lib/features";
import { usePricingVisible } from "@/hooks/usePricingVisible";
import { useIsIosApp } from "@/hooks/useIsIosApp";
import { CONTACT_WHATSAPP, CONTACT_PHONE } from "@/lib/contact";
import { telHref } from "@/lib/phone";
import { Megaphone } from "lucide-react";

const plansQueryOptions = queryOptions({
  queryKey: ["public-plans"],
  queryFn: () => listActivePlans(),
});
const adSlotsQueryOptions = queryOptions({
  queryKey: ["public-ad-slots"],
  queryFn: () => listAdSlots(),
});

export const Route = createFileRoute("/pricing")({
  head: () => ({
    meta: SHOW_PUBLIC_PRICING
      ? [
          { title: "Pricing — Grow your business on Kutchi Hub" },
          { name: "description", content: "Simple, transparent pricing for Kutchi businesses. Choose Silver, Gold, Platinum, Diamond (All India) or Enterprise and get more customers on Kutchi Hub." },
          { property: "og:title", content: "Pricing — Kutchi Hub" },
          { property: "og:description", content: "Simple, transparent pricing for Kutchi businesses." },
          { property: "og:url", content: `${BASE_URL}/pricing` },
          { property: "og:type", content: "website" },
          { name: "twitter:card", content: "summary_large_image" },
        ]
      : [
          // Prices are hidden for now (src/lib/features.ts): nothing about pricing in the page's own description, and not for search engines.
          { title: "Plans — Kutchi Hub" },
          { name: "description", content: "Contact the Kutchi Hub team for plans." },
          { name: "robots", content: "noindex,follow" },
        ],
    links: SHOW_PUBLIC_PRICING ? [{ rel: "canonical", href: `${BASE_URL}/pricing` }] : [],
  }),
  // Plans and prices are only fetched for the people who may see them: with the switch off, the public page never asks for them.
  loader: async ({ context }) => {
    if (!SHOW_PUBLIC_PRICING) return;
    await Promise.all([
      context.queryClient.ensureQueryData(plansQueryOptions),
      context.queryClient.ensureQueryData(adSlotsQueryOptions),
    ]);
  },
  component: PricingPage,
  errorComponent: ({ error }) => (
    <div className="mx-auto max-w-3xl px-4 py-12 text-center">
      <p className="text-sm text-destructive">Failed to load this page: {error instanceof Error ? error.message : String(error)}</p>
    </div>
  ),
  notFoundComponent: () => <div className="p-8 text-center">Not found</div>,
});

function PricingPage() {
  // Admins (and everyone, once SHOW_PUBLIC_PRICING is on, except in the iOS app: Apple 3.1.1) get the plans; the rest get "contact us".
  const visible = usePricingVisible();
  const isIosApp = useIsIosApp();
  if (visible) return <PricingPlans />;
  // iOS app (Apple 3.1.1): one neutral line, no buttons, no links, no way to buy or to ask about buying.
  if (isIosApp) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center" data-pricing-ios>
        <p className="text-lg text-muted-foreground">Listings are activated by the Kutchi Hub team.</p>
      </div>
    );
  }
  return <PricingContact />;
}

/** What the public sees while prices are hidden: no plans, no amounts, just how to reach the team. */
function PricingContact() {
  return (
    <div className="mx-auto max-w-xl px-4 py-16 text-center" data-pricing-contact>
      <h1 className="text-3xl font-bold text-foreground sm:text-4xl">Contact the Kutchi Hub team for plans</h1>
      <p className="mt-3 text-lg text-muted-foreground">
        Tell us about your business and we will help you pick the right option and activate your listing.
      </p>
      <ContactToActivate
        className="mt-8 text-center [&>div]:justify-center"
        label={null}
        size="lg"
        message="Hi, I'd like to know about plans for my business on Kutchi Hub."
      />
      <p className="mt-8 text-sm">
        <Link to="/" className="text-primary underline">Back to home</Link>
      </p>
    </div>
  );
}

/** Diamond and Enterprise always come last, in that order, whatever their tier_order; every other plan goes by tier_order. */
const LAST_PLANS = ["diamond", "enterprise"];

function PricingPlans() {
  // useSuspenseQuery (like the events page), not useQuery: the loader fetched these on the server and the HTML already shows the plans,
  // but the browser's query cache starts empty. useQuery would render a "loading" skeleton on the first client render = a hydration
  // mismatch ("Hydration failed ..."). Suspending keeps the server HTML until the data is there.
  const { data: plans } = useSuspenseQuery(plansQueryOptions);
  const { data: adSlots } = useSuspenseQuery(adSlotsQueryOptions);

  const handleSelect = (planName: string) => {
    window.open(
      `https://wa.me/${CONTACT_WHATSAPP}?text=${encodeURIComponent(`Hi, I want to upgrade to the ${planName} plan on Kutchi Hub.`)}`,
      "_blank",
    );
  };

  const firstPlans = plans.filter((p) => !LAST_PLANS.includes(p.slug)).sort((a, b) => a.tier_order - b.tier_order);
  const diamond = plans.find((p) => p.slug === "diamond");
  const enterprise = plans.find((p) => p.slug === "enterprise");
  // One list in the order the cards are shown; the number in the corner of each card ("01", "02", ...) follows it.
  const ordered = [...firstPlans, ...(diamond ? [diamond] : []), ...(enterprise ? [enterprise] : [])];
  const numberOf = (id: string) => ordered.findIndex((p) => p.id === id) + 1;

  // Each card sits in its own grid cell. lg: a 6-column grid with 2-column cells gives 3 + 2, the last row centred (the 4th card
  // starts in column 2). xl: 5 cells of one column in a single row.
  const card = (p: (typeof plans)[number]) => {
    const isFree = Number(p.price_yearly) === 0;
    return (
      <div key={p.id} className="grid min-w-0 lg:col-span-2 lg:[&:nth-child(4)]:col-start-2 xl:col-span-1 xl:[&:nth-child(4)]:col-start-auto">
        {isFree ? (
          // The free plan has no price to pay: the card leads to the listing form.
          <Link to="/business/new" className="block h-full">
            <PlanCard plan={p} number={numberOf(p.id)} />
          </Link>
        ) : (
          <PlanCard plan={p} number={numberOf(p.id)} onSelect={() => handleSelect(p.name)} />
        )}
      </div>
    );
  };

  return (
    <div className="relative isolate overflow-hidden bg-[#fffaf6]" data-pricing-plans>
      {/* Background: three big blurred colour blobs and a faint 60px grid that fades out at the edges. CSS only. */}
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute -right-24 -top-24 h-[28rem] w-[28rem] rounded-full bg-[#ff6a00]/30 blur-3xl" />
        <div className="absolute -left-32 top-1/3 h-[24rem] w-[24rem] rounded-full bg-[#e5202a]/[0.18] blur-3xl" />
        <div className="absolute -bottom-24 right-1/4 h-[26rem] w-[26rem] rounded-full bg-[#ffc41a]/30 blur-3xl" />
        <div
          className="absolute inset-0"
          style={{
            backgroundImage:
              "linear-gradient(rgba(31,23,20,.05) 1px, transparent 1px), linear-gradient(90deg, rgba(31,23,20,.05) 1px, transparent 1px)",
            backgroundSize: "60px 60px",
            maskImage: "radial-gradient(ellipse 80% 70% at 50% 45%, #000 40%, transparent 100%)",
            WebkitMaskImage: "radial-gradient(ellipse 80% 70% at 50% 45%, #000 40%, transparent 100%)",
          }}
        />
      </div>

      <div className="mx-auto max-w-[1440px] px-4 py-14 sm:py-16">
        <div className="text-center">
          <span className="inline-flex items-center gap-2 rounded-full border border-[#ff6a00]/35 bg-white/70 px-3.5 py-1 text-xs font-bold uppercase tracking-[0.18em] text-[#ff6a00]">
            <span aria-hidden>•</span> Packages
          </span>
          <h1 className="mt-5 text-3xl font-extrabold tracking-tight text-[#1f1714] sm:text-5xl">
            Grow your business with the right{" "}
            <em className="bg-gradient-to-r from-[#e5202a] via-[#ff6a00] to-[#ffc41a] bg-clip-text pr-1 italic text-transparent">plan</em>
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-base text-[#1f1714]/65 sm:text-lg">
            Verified listing, more customers and promotion, for every size of business
          </p>
        </div>

        <div className="mt-12 space-y-8">
          {/* All plans in one row on xl (Silver, Gold, Platinum, Diamond, Enterprise); 3 + 2 on lg; 2 columns on md; 1 on mobile. */}
          {ordered.length > 0 && (
            <div className="grid grid-cols-1 items-stretch gap-x-5 gap-y-8 md:grid-cols-2 lg:grid-cols-6 xl:grid-cols-5 xl:gap-4">{ordered.map(card)}</div>
          )}

          {/* Digital Marketing (not a plan: no price), full width below the row */}
          <DigitalMarketingCard number={ordered.length + 1} />
        </div>

        {adSlots.length > 0 && (
          <div className="mx-auto mt-16 max-w-6xl">
            <div className="text-center">
              <div className="inline-flex items-center gap-2 rounded-full bg-[#ff6a00]/10 px-4 py-1.5 text-sm font-medium text-[#ff6a00]">
                <Megaphone className="h-4 w-4" /> Advertise with us
              </div>
              <h2 className="mt-3 text-2xl font-bold text-[#1f1714] sm:text-3xl">Reach thousands of Kutchi customers</h2>
              <p className="mt-2 text-[#1f1714]/65">Sponsor banner slots, category pages, events, and popular searches.</p>
            </div>

            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {adSlots.map((slot) => (
                <div key={slot.id} className="rounded-3xl border border-white/90 bg-white/60 p-5 shadow-[0_12px_40px_-14px_rgba(140,70,20,0.22)] backdrop-blur-xl">
                  <h3 className="font-semibold text-[#1f1714]">{slot.name}</h3>
                  {slot.description && <p className="mt-1 text-sm text-[#1f1714]/60">{slot.description}</p>}
                  <div className="mt-4 space-y-1">
                    <div className="text-lg font-bold text-[#ff6a00]">
                      ₹{Number(slot.price_monthly).toLocaleString("en-IN")}
                      <span className="ml-1 text-xs font-normal text-[#1f1714]/55">/ month</span>
                    </div>
                    <div className="text-xs text-[#1f1714]/55">or ₹{Number(slot.price_yearly).toLocaleString("en-IN")} / year</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <p className="mt-12 text-center text-sm text-[#1f1714]/60">
          Prices are for the full term shown · Call / WhatsApp{" "}
          <a href={telHref(CONTACT_PHONE)} className="font-semibold text-[#ff6a00] hover:underline">
            {CONTACT_PHONE}
          </a>
        </p>
      </div>
    </div>
  );
}
