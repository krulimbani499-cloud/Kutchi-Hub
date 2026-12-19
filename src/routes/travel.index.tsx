import { createFileRoute, Link } from "@tanstack/react-router";
import { ClipboardList, MessageCircle, PhoneCall, Ticket } from "lucide-react";
import { PackagesSection } from "@/components/travel/PackagesSection";
import { UdaipurGetawayCard } from "@/components/travel/UdaipurGetawayCard";
import { TravelEnquiryForm } from "@/components/travel/TravelEnquiryForm";
import { ServiceIcon } from "@/components/travel/ServiceIcon";
import { siteWhatsappHref } from "@/lib/contact";
import { BASE_URL, breadcrumbLd, canonical, ldScript } from "@/lib/seo";
import { SERVICE_LABEL, TRAVEL_SERVICES, chatNowText, isTravelService, type TravelService } from "@/lib/travel";
import { getLivePackage, listLivePackages } from "@/lib/travel-packages.functions";
import { PACKAGE_SLUG_RE } from "@/lib/travel-packages";
import { UDAIPUR_TRIP, isUdaipurLive } from "@/lib/udaipur-getaway";

const TITLE = "Train, Flight & Bus Booking | Kutchi Hub";
const DESCRIPTION =
  "Book train, flight and bus tickets, hotels and holiday packages through Kutchi Hub. Send an enquiry in a minute: our team books it for you and calls you back soon (9 AM - 9 PM).";

export const Route = createFileRoute("/travel/")({
  // ?service=train|flight|bus|hotel|holiday preselects a service (links from reels and banners). Anything else is ignored.
  // ?package=<slug> is the "Enquire now" button of a package page: the form is filled in for that package.
  validateSearch: (search: Record<string, unknown>): { service?: TravelService | "udaipur"; package?: string } => ({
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
    links: [{ rel: "canonical", href: canonical("/travel") }],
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
  const { service } = Route.useSearch();
  const { packages, selected } = Route.useLoaderData();
  return (
    <div className="bg-muted/30 pb-10">
      <section className="bg-gradient-to-br from-[#ff6a00] to-[#ff8a3d] px-4 pb-16 pt-8 text-white sm:pb-20 sm:pt-12">
        <div className="mx-auto max-w-2xl text-center">
          <h1 className="text-2xl font-extrabold leading-tight sm:text-4xl">Travel Booking - હવે Kutchi Hub પર!</h1>
          <p className="mt-2 text-base font-semibold text-white/95 sm:text-lg">Train • Flight • Bus • Hotel • Holiday Package</p>
          <a
            data-travel-chat
            href={siteWhatsappHref(service === "udaipur" ? `Hi Kutchi Hub, I want to book the ${UDAIPUR_TRIP.title}. Please help me.` : chatNowText(service ?? null))}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-bold text-[#128c4a] shadow-md transition-colors hover:bg-white/90"
          >
            <MessageCircle className="h-5 w-5 text-[#25D366]" aria-hidden /> Prefer WhatsApp? Chat now
          </a>
        </div>
      </section>

      <div className="mx-auto -mt-10 max-w-2xl px-3 sm:-mt-12 sm:px-4">
        <UdaipurGetawayCard />

        <PackagesSection packages={packages} />

        <div id="travel-form" className="scroll-mt-20 rounded-2xl border border-border bg-background p-4 shadow-lg sm:p-6">
          <TravelEnquiryForm initialService={selected ? "holiday" : (service ?? null)} packagePrefill={selected} />
        </div>

        <section aria-labelledby="travel-how" className="mt-8">
          <h2 id="travel-how" className="text-lg font-extrabold text-foreground">How it works</h2>
          <ol className="mt-3 grid gap-3 sm:grid-cols-3">
            {STEPS.map(({ Icon, title, gu, text }, i) => (
              <li key={title} className="rounded-2xl border border-border bg-background p-4">
                <div className="flex items-center gap-2">
                  <span className="grid h-9 w-9 place-items-center rounded-full bg-[#fff4ea] text-[#ff6a00]"><Icon className="h-5 w-5" aria-hidden /></span>
                  <span className="text-xs font-bold text-muted-foreground">Step {i + 1}</span>
                </div>
                <h3 className="mt-2 text-sm font-bold text-foreground">{title} <span className="font-normal text-muted-foreground">/ {gu}</span></h3>
                <p className="mt-1 text-sm text-muted-foreground">{text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="travel-about" className="mt-8 rounded-2xl border border-border bg-background p-4 sm:p-5">
          <h2 id="travel-about" className="text-base font-extrabold text-foreground">Train, flight, bus, hotel and holiday booking by Kutchi Hub</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            Kutchi Hub is the business directory of the Kutch Kadva Patidar Samaj. Now our own team also books your travel: train tickets, flight tickets, bus
            tickets, hotels and holiday packages. You do not need to search many apps. Send one enquiry, we check the options, tell you the price on a call and
            book it for you. There is no payment on this website.
          </p>
          <ul className="mt-3 flex flex-wrap gap-2">
            {TRAVEL_SERVICES.map((s) => (
              <li key={s}>
                <Link to="/travel" search={{ service: s }} className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-xs font-semibold text-foreground hover:border-[#ff6a00] hover:text-[#ff6a00]">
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
