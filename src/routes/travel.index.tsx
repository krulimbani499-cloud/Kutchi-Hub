import { useCallback, useMemo, useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ClipboardList, PhoneCall, Ticket } from "lucide-react";
import { ServiceIcon } from "@/components/travel/ServiceIcon";
import { TravelSearchCard, type TravelCommand } from "@/components/travel/TravelSearchCard";
import { CallBanner, OffersSection, PopularRoutes, WhySection, type CommandInput } from "@/components/travel/TravelSections";
import { BASE_URL, breadcrumbLd, canonical, ldScript } from "@/lib/seo";
import { SERVICE_LABEL, TRAVEL_SERVICES, chatNowText, isTravelService, type TravelService } from "@/lib/travel";
import { getLivePackage, listLivePackages } from "@/lib/travel-packages.functions";
import { PACKAGE_SLUG_RE } from "@/lib/travel-packages";
import { cleanPrefill, type TravelPrefill } from "@/lib/travel-search";
import { UDAIPUR_TRIP, isUdaipurLive } from "@/lib/udaipur-getaway";

const TITLE = "Train, Flight & Bus Booking | Kutchi Hub";
const DESCRIPTION =
  "Book train, flight and bus tickets, hotels and holiday packages through Kutchi Hub. Send an enquiry in a minute: our team books it for you and calls you back soon (9 AM - 9 PM).";

export const Route = createFileRoute("/travel/")({
  // ?service=train|flight|bus|hotel|holiday preselects a service (links from reels and banners). Anything else is ignored.
  // ?package=<slug> is the "Enquire now" button of a package page: the form is filled in for that package.
  // ?from= ?to= ?date= ?return= ?month= ?adults= ?children= fill the search boxes (the home page's search sends them): see cleanPrefill.
  validateSearch: (search: Record<string, unknown>): { service?: TravelService | "udaipur"; package?: string } & TravelPrefill => ({
    ...cleanPrefill(search),
    // ?service=udaipur (the link shared on Instagram / WhatsApp) opens the Udaipur Getaway form, but only while that feature is on.
    ...(isTravelService(search.service) ? { service: search.service } : search.service === "udaipur" && isUdaipurLive() ? { service: "udaipur" as const } : {}),
    ...(typeof search.package === "string" && PACKAGE_SLUG_RE.test(search.package) && search.package.length <= 100 ? { package: search.package } : {}),
  }),
  loaderDeps: ({ search }) => ({ pkg: search.package ?? null }),
  // The published holiday packages (the section above the form) and, for ?package=, the one the form is for. Both are public reads
  // that answer "nothing" instead of failing (no table yet, no such package).
  loader: async ({ deps }) => {
    const [packages, selected] = await Promise.all([listLivePackages(), deps.pkg ? getLivePackage({ data: { slug: deps.pkg } }) : Promise.resolve(null)]);
    return { packages, selected: selected ? { id: selected.id, title: selected.title, destination: selected.destination } : null };
  },
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { property: "og:url", content: canonical("/travel") },
      { name: "twitter:title", content: TITLE },
      { name: "twitter:description", content: DESCRIPTION },
    ],
    // One canonical address, whatever ?service= says.
    links: [
      { rel: "canonical", href: canonical("/travel") },
      // This page only: Poppins (and Noto Sans Gujarati for the Gujarati words). Fonts are already preconnected in the root.
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700;800&family=Noto+Sans+Gujarati:wght@400;600;700&display=swap",
      },
    ],
    scripts: [
      ldScript(
        breadcrumbLd([
          { name: "Home", url: `${BASE_URL}/` },
          { name: "Travel Booking", url: canonical("/travel") },
        ]),
      ),
      ldScript({
        "@context": "https://schema.org",
        "@type": "Service",
        name: "Travel booking: train, flight, bus, hotel and holiday packages",
        serviceType: "Travel booking assistance",
        provider: { "@type": "Organization", name: "Kutchi Hub", url: BASE_URL },
        areaServed: { "@type": "Country", name: "India" },
        url: canonical("/travel"),
      }),
    ],
  }),
  component: TravelPage,
});

const STEPS = [
  { Icon: ClipboardList, title: "Send your enquiry", gu: "enquiry મોકલો", text: "Tell us where and when you want to travel." },
  { Icon: PhoneCall, title: "We call you back", gu: "અમે call કરીશું", text: "Our team calls you soon (9 AM - 9 PM) with the best options and price." },
  { Icon: Ticket, title: "We book it for you", gu: "અમે બુક કરીશું", text: "Once you say yes, we book it and send you the ticket." },
];

function TravelPage() {
  const search = Route.useSearch();
  // The router can hand over the address' ?service= as it was typed, so it is checked again here: anything else is ignored.
  const service = isTravelService(search.service) || (search.service === "udaipur" && isUdaipurLive()) ? search.service : undefined;
  const { packages, selected } = Route.useLoaderData();
  // The boxes the address asks to be filled in (null when it asks for none). Rebuilt only when a value changes.
  const { from, to, date, return: returnDate, month, adults, children } = search;
  const prefill = useMemo<TravelPrefill | null>(() => {
    const p: TravelPrefill = { from, to, date, return: returnDate, month, adults, children };
    return Object.values(p).some((v) => v !== undefined) ? p : null;
  }, [from, to, date, returnDate, month, adults, children]);
  // "Popular routes", "Book now" and "Plan a group trip" ask the search card to open a tab (and fill it in). Each request has a new number,
  // so asking for the same tab twice still works.
  const [command, setCommand] = useState<TravelCommand | null>(null);
  const counter = useRef(0);
  const send = useCallback((c: CommandInput) => setCommand({ id: ++counter.current, ...c }), []);

  return (
    <div className="travel-v2 bg-[#F4F6FA] pb-14 text-[#0B3A6E]">
      <section className="relative bg-gradient-to-br from-[#0B3A6E] to-[#134C8C] px-4 pb-28 pt-8 text-white sm:pb-32 sm:pt-12">
        <div className="mx-auto max-w-[1200px]">
          <h1 className="max-w-3xl text-[28px] font-bold leading-[1.25] sm:text-4xl lg:text-[42px]">
            Book Flights, Trains, Bus &amp; Holidays <span className="text-[#FFB066]">— હવે Kutchi Hub પર!</span>
          </h1>
          <p className="mt-3 max-w-2xl text-base leading-relaxed text-white/85 sm:text-lg">
            One enquiry, best options. Our team calls you back with the best price — no payment on the website.
          </p>
        </div>
        {/* The band fades into the page colour underneath. */}
        <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-b from-transparent to-[#F4F6FA]" />
      </section>

      <div className="relative z-10 mx-auto -mt-[4.5rem] max-w-[1200px] px-3 sm:-mt-24 sm:px-4">
        <TravelSearchCard service={selected ? "holiday" : (service ?? null)} command={command} packagePrefill={selected} prefill={prefill} />
      </div>

      <OffersSection packages={packages} onCommand={send} />
      <PopularRoutes onCommand={send} />
      <WhySection />
      <CallBanner whatsappText={service === "udaipur" && isUdaipurLive() ? `Hi Kutchi Hub, I want to book the ${UDAIPUR_TRIP.title}. Please help me.` : chatNowText(service && service !== "udaipur" ? service : null)} />

      <div className="mx-auto max-w-[1200px] px-4">
        <section aria-labelledby="travel-how" className="mt-10">
          <h2 id="travel-how" className="text-xl font-bold text-[#0B3A6E] sm:text-2xl">How it works</h2>
          <span aria-hidden className="mt-1.5 block h-[3px] w-11 rounded-full bg-[#F07A12]" />
          <ol className="mt-4 grid gap-3 sm:grid-cols-3 sm:gap-4">
            {STEPS.map(({ Icon, title, gu, text }, i) => (
              <li key={title} className="rounded-[18px] border border-[#DCE2EC] bg-white p-5 shadow-[0_4px_16px_rgba(11,58,110,0.06)]">
                <div className="flex items-center gap-2">
                  <span className="grid h-10 w-10 place-items-center rounded-full bg-[#FFF1E3] text-[#F07A12]"><Icon className="h-5 w-5" aria-hidden /></span>
                  <span className="text-xs font-bold text-[#5A6578]">Step {i + 1}</span>
                </div>
                <h3 className="mt-2 text-sm font-bold text-[#0B3A6E]">{title} <span className="font-normal text-[#5A6578]">/ {gu}</span></h3>
                <p className="mt-1 text-sm text-[#5A6578]">{text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="travel-about" className="mt-10 rounded-[18px] border border-[#DCE2EC] bg-white p-5 sm:p-6">
          <h2 id="travel-about" className="text-base font-bold text-[#0B3A6E]">Train, flight, bus, hotel and holiday booking by Kutchi Hub</h2>
          <p className="mt-2 text-sm leading-relaxed text-[#5A6578]">
            Kutchi Hub is the business directory of the Kutch Kadva Patidar Samaj. Now our own team also books your travel: train tickets, flight tickets, bus
            tickets, hotels and holiday packages. You do not need to search many apps. Send one enquiry, we check the options, tell you the price on a call and
            book it for you. There is no payment on this website.
          </p>
          <ul className="mt-3 flex flex-wrap gap-2">
            {TRAVEL_SERVICES.map((s) => (
              <li key={s}>
                <Link to="/travel" search={{ service: s }} className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[#DCE2EC] px-3.5 text-xs font-semibold text-[#0B3A6E] hover:border-[#F07A12] hover:text-[#B35207]">
                  <ServiceIcon service={s} className="h-4 w-4" /> {SERVICE_LABEL[s].en} booking
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
