import { ArrowRight, Bus, Castle, CreditCard, ListChecks, MessageCircle, Phone, PhoneCall, Plane, TrainFront, Users, type LucideIcon } from "lucide-react";
import { PackageCard } from "@/components/travel/PackageCard";
import type { TravelCommand } from "@/components/travel/TravelSearchCard";
import { useIsIosApp } from "@/hooks/useIsIosApp";
import { siteWhatsappHref } from "@/lib/contact";
import { indianGrouping, type TravelPackage } from "@/lib/travel-packages";
import { POPULAR_ROUTES } from "@/lib/travel-search";
import { UDAIPUR_GETAWAY, UDAIPUR_TRIP, isUdaipurLive } from "@/lib/udaipur-getaway";

/** What a section can ask the search card to do (the page numbers the requests, so asking twice for the same tab still works). */
export type CommandInput = Omit<TravelCommand, "id">;

const PHONES = [
  { shown: "93270 97185", tel: "+919327097185" },
  { shown: "96875 58755", tel: "+919687558755" },
] as const;

const WRAP = "mx-auto w-full max-w-[1200px] px-4";

function SectionTitle({ id, children, action }: { id: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex items-end justify-between gap-3">
      <div>
        <h2 id={id} className="text-xl font-bold text-[#0B3A6E] sm:text-2xl">
          {children}
        </h2>
        <span aria-hidden className="mt-1.5 block h-[3px] w-11 rounded-full bg-[#F07A12]" />
      </div>
      {action}
    </div>
  );
}

const CARD = "flex h-full flex-col overflow-hidden rounded-[18px] border border-[#DCE2EC] bg-white shadow-[0_4px_16px_rgba(11,58,110,0.08)]";

// ---- Offers & Packages ----------------------------------------------------------------------------------------------------------------

function UdaipurOffer({ cover, onCommand }: { cover: string | null; onCommand: (c: CommandInput) => void }) {
  const ios = useIsIosApp();
  return (
    <article data-udaipur-card className={CARD}>
      <div className="relative aspect-[16/10] w-full overflow-hidden bg-gradient-to-br from-[#0B3A6E] via-[#134C8C] to-[#F07A12]">
        {cover ? (
          <img src={cover} alt={`${UDAIPUR_TRIP.title} holiday`} loading="lazy" decoding="async" width={1600} height={1000} className="h-full w-full object-cover" />
        ) : (
          <div className="grid h-full w-full place-items-center text-white/90">
            <Castle className="h-16 w-16" strokeWidth={1.5} aria-hidden />
          </div>
        )}
        <span className="absolute left-3 top-3 rounded-md bg-[#E5202A] px-2.5 py-1 text-xs font-extrabold uppercase tracking-wide text-white shadow">Only {UDAIPUR_GETAWAY.total_seats} seats</span>
      </div>
      <div className="flex flex-1 flex-col p-4">
        <h3 className="text-lg font-bold text-[#0B3A6E]">{UDAIPUR_TRIP.title}</h3>
        <p className="mt-1 text-sm leading-relaxed text-[#5A6578]">
          {UDAIPUR_TRIP.nights} Nights / {UDAIPUR_TRIP.days} Days · Ex {UDAIPUR_TRIP.fromCity} · 4-Star Resort · DJ Night
        </p>
        {!ios && (
          <p data-ios-hide data-udaipur-price className="mt-2 text-sm text-[#5A6578]">
            Starting from <span className="text-lg font-extrabold text-[#0B3A6E]">₹{indianGrouping(UDAIPUR_GETAWAY.price_from)}</span> /person
          </p>
        )}
        <div className="mt-auto pt-4">
          <button
            type="button"
            data-udaipur-book
            onClick={() => onCommand({ tab: "udaipur" })}
            className="inline-flex min-h-12 w-full items-center justify-center rounded-full bg-[#0B3A6E] px-6 text-base font-bold text-white transition-colors hover:bg-[#134C8C] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#134C8C]/30"
          >
            Book now
          </button>
        </div>
      </div>
    </article>
  );
}

function GroupOffer({ onCommand }: { onCommand: (c: CommandInput) => void }) {
  return (
    <article data-group-card className="flex h-full flex-col rounded-[18px] border border-[#F7D9B8] bg-gradient-to-br from-[#FFF1E3] via-[#FFF8F0] to-[#FFE3C7] p-5 shadow-[0_4px_16px_rgba(240,122,18,0.12)]">
      <span className="inline-flex w-fit items-center gap-1.5 rounded-md bg-[#F07A12] px-2.5 py-1 text-xs font-extrabold uppercase tracking-wide text-[#3A1D00]">
        <Users className="h-3.5 w-3.5" aria-hidden /> Group trips
      </span>
      <h3 className="mt-3 text-xl font-bold leading-snug text-[#0B3A6E]">Family, samaj or office group?</h3>
      <p className="mt-2 text-sm leading-relaxed text-[#5A6578]">
        Tell us where and how many. We plan the whole trip for the group: travel, stay and sightseeing. Our team calls you back with the best price.
      </p>
      <button
        type="button"
        onClick={() => onCommand({ tab: "holiday", tripFor: "Group" })}
        className="mt-auto inline-flex min-h-11 items-center gap-1.5 pt-4 text-base font-bold text-[#B35207] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F07A12]/60"
      >
        Plan a group trip <ArrowRight className="h-4 w-4" aria-hidden />
      </button>
    </article>
  );
}

function ComingSoon() {
  return (
    <article data-packages-soon className="flex h-full flex-col justify-center rounded-[18px] border border-[#BBD6F2] bg-[#E8F2FC] p-5">
      <span className="grid h-11 w-11 place-items-center rounded-xl bg-white text-[#134C8C]">
        <Plane className="h-5 w-5" aria-hidden />
      </span>
      <h3 className="mt-3 text-lg font-bold text-[#0B3A6E]">More packages coming soon</h3>
      <p className="mt-1 text-sm leading-relaxed text-[#134C8C]">New holiday packages are on the way. Tell us what you want and we will plan it for you.</p>
    </article>
  );
}

export function OffersSection({ packages, onCommand }: { packages: TravelPackage[]; onCommand: (c: CommandInput) => void }) {
  const udaipur = isUdaipurLive();
  // The Udaipur Getaway has its own card; if it is also published as a package its picture is used for that card.
  const udaipurPackage = packages.find((p) => p.slug === UDAIPUR_TRIP.packageSlug) ?? null;
  const others = packages.filter((p) => p.slug !== UDAIPUR_TRIP.packageSlug);
  const slot = "w-[82%] shrink-0 snap-start sm:w-[46%] md:w-auto";
  return (
    <section id="offers" aria-labelledby="travel-offers" data-packages-section className={`${WRAP} scroll-mt-20 pt-10`}>
      <SectionTitle
        id="travel-offers"
        action={
          <a
            href={siteWhatsappHref("Hi Kutchi Hub, please share all your current travel offers and holiday packages.")}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 shrink-0 items-center gap-1 text-sm font-bold text-[#B35207] hover:underline"
          >
            View all <ArrowRight className="h-4 w-4" aria-hidden />
          </a>
        }
      >
        Offers &amp; Packages
      </SectionTitle>
      <ul className="-mx-4 mt-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-3 [scrollbar-width:none] md:mx-0 md:grid md:grid-cols-3 md:gap-4 md:overflow-visible md:px-0 md:pb-0 [&::-webkit-scrollbar]:hidden">
        {udaipur && (
          <li className={slot}>
            <UdaipurOffer cover={udaipurPackage?.coverImageUrl ?? null} onCommand={onCommand} />
          </li>
        )}
        <li className={slot}>
          <GroupOffer onCommand={onCommand} />
        </li>
        {others.map((p) => (
          <li key={p.id} className={slot}>
            <PackageCard p={p} />
          </li>
        ))}
        {others.length === 0 && (
          <li className={slot}>
            <ComingSoon />
          </li>
        )}
      </ul>
    </section>
  );
}

// ---- Popular routes ---------------------------------------------------------------------------------------------------------------------

const ROUTE_ICON: Record<"flight" | "train" | "bus", LucideIcon> = { flight: Plane, train: TrainFront, bus: Bus };
const ROUTE_WORD: Record<"flight" | "train" | "bus", string> = { flight: "flight", train: "train", bus: "bus" };

export function PopularRoutes({ onCommand }: { onCommand: (c: CommandInput) => void }) {
  return (
    <section aria-labelledby="travel-routes" className={`${WRAP} pt-10`}>
      <SectionTitle id="travel-routes">Popular routes</SectionTitle>
      <ul className="mt-4 flex flex-wrap gap-2.5">
        {POPULAR_ROUTES.map((r) => {
          const Icon = ROUTE_ICON[r.tab];
          return (
            <li key={`${r.tab}-${r.from}-${r.to}`}>
              <button
                type="button"
                data-route={`${r.tab}:${r.from}:${r.to}`}
                aria-label={`${r.from} to ${r.to} ${ROUTE_WORD[r.tab]}`}
                onClick={() => onCommand({ tab: r.tab, from: r.from, to: r.to })}
                className="inline-flex min-h-11 items-center gap-2 rounded-full border border-[#DCE2EC] bg-white px-4 text-sm font-semibold text-[#0B3A6E] shadow-sm transition-colors hover:border-[#F07A12] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F07A12]/60"
              >
                <Icon className="h-4 w-4 text-[#F07A12]" aria-hidden />
                <span>
                  {r.from} <span aria-hidden>→</span> {r.to}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

// ---- Why book with Kutchi Hub -----------------------------------------------------------------------------------------------------------

const WHY: { Icon: LucideIcon; title: string; text: string }[] = [
  { Icon: CreditCard, title: "No payment online", text: "Nothing is paid on this website. You pay only after we confirm the price with you on a call." },
  { Icon: PhoneCall, title: "We call you back", text: "Send one enquiry. Our team phones you with the best options and the price." },
  { Icon: Users, title: "Samaj ka bharosa", text: "Run by Kutchi Hub together with SkySafar Holidays, for our own samaj." },
  { Icon: ListChecks, title: "One enquiry, all options", text: "No need to search many apps. We check flights, trains, buses, hotels and packages for you." },
];

export function WhySection() {
  return (
    <section aria-labelledby="travel-why" className={`${WRAP} pt-10`}>
      <SectionTitle id="travel-why">Why book with Kutchi Hub?</SectionTitle>
      <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:gap-4">
        {WHY.map(({ Icon, title, text }) => (
          <li key={title} className="rounded-[18px] border border-[#DCE2EC] bg-white p-5 shadow-[0_4px_16px_rgba(11,58,110,0.06)]">
            <span className="grid h-12 w-12 place-items-center rounded-xl bg-[#FFF1E3] text-[#F07A12]">
              <Icon className="h-6 w-6" aria-hidden />
            </span>
            <h3 className="mt-3 text-base font-bold text-[#0B3A6E]">{title}</h3>
            <p className="mt-1 text-sm leading-relaxed text-[#5A6578]">{text}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ---- "Prefer to talk?" ----------------------------------------------------------------------------------------------------------------

export function CallBanner({ whatsappText }: { whatsappText: string }) {
  return (
    <section aria-labelledby="travel-talk" className={`${WRAP} pt-10`}>
      <div className="flex flex-col gap-5 rounded-[20px] bg-gradient-to-r from-[#0B3A6E] to-[#134C8C] p-6 text-white sm:p-8 md:flex-row md:items-center md:justify-between">
        <div className="min-w-0">
          <h2 id="travel-talk" className="text-xl font-bold sm:text-2xl">
            Prefer to talk? We&apos;re here 24 Hours
          </h2>
          <p className="mt-2 flex flex-wrap items-center gap-x-2 text-base text-white/90">
            <Phone className="h-4 w-4 shrink-0 text-[#FFB066]" aria-hidden />
            <span>Call or WhatsApp:</span>
            {PHONES.map((p, i) => (
              <span key={p.tel} className="inline-flex items-center gap-2">
                <a href={`tel:${p.tel}`} className="inline-flex min-h-11 items-center font-bold text-white underline-offset-4 hover:underline">
                  {p.shown}
                </a>
                {i < PHONES.length - 1 ? <span aria-hidden>·</span> : null}
              </span>
            ))}
          </p>
        </div>
        <a
          data-travel-chat
          href={siteWhatsappHref(whatsappText)}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-14 w-full shrink-0 items-center justify-center gap-2 rounded-full bg-[#25D366] px-8 text-base font-bold text-[#06361B] shadow-lg transition-colors hover:bg-[#3BE07B] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-white/40 md:w-auto"
        >
          <MessageCircle className="h-5 w-5" aria-hidden /> Chat on WhatsApp
        </a>
      </div>
    </section>
  );
}
