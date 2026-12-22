import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, BedDouble, Bus, Castle, Check, ChevronRight, Palmtree, Plane, Search, TrainFront, type LucideIcon } from "lucide-react";
import { CityField, DateField, OptionList, PanelDone, PanelField, Stepper } from "@/components/travel/search-fields";
import { useIsIosApp } from "@/hooks/useIsIosApp";
import { todayInIndia } from "@/lib/india-date";
import { getLivePackage } from "@/lib/travel-packages.functions";
import { indianGrouping } from "@/lib/travel-packages";
import {
  MAX_ADULTS_SEARCH,
  TAB_LABEL,
  monthLabel,
  nextMonths,
  pickFromText,
  prefillFromState,
  type CityPick,
  type SearchTab,
} from "@/lib/travel-search";
import { UDAIPUR_GETAWAY, UDAIPUR_TRIP, isUdaipurLive } from "@/lib/udaipur-getaway";

// The travel block of the home page (it replaces the old orange "Travel Booking" banner). A little search (tabs + three boxes + "Inquiry Now")
// that hands what was filled in to /travel in the address (?service=flight&from=AMD&to=BOM&date=2026-12-24: /travel checks it and fills its
// own card), and the Udaipur Getaway card (hidden when the trip is switched off in lib/udaipur-getaway.ts). Nothing is saved or checked here.
// Colours: navy #0B3A6E / #134C8C / #1B5FA8, accent #F07A12, orange text on white #B35207, button #C2570A (hover #A94A08).

type HomeTab = Exclude<SearchTab, "udaipur">;

/** The order of the tabs in this block (the /travel card has its own order). */
const TABS: readonly HomeTab[] = ["flight", "train", "bus", "hotel", "holiday"];
const TAB_ICON: Record<HomeTab, LucideIcon> = { flight: Plane, train: TrainFront, bus: Bus, hotel: BedDouble, holiday: Palmtree };

const POINTS = ["No payment online", "Team calls you back", "Samaj ka bharosa"] as const;

const FONT_HREF = "https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700;800&family=Noto+Sans+Gujarati:wght@400;600;700&display=swap";

/** Poppins + Noto Sans Gujarati for this block only, added after the page is up (it never holds the first paint back). */
function useTravelFonts() {
  useEffect(() => {
    if (document.getElementById("travel-fonts")) return;
    const link = document.createElement("link");
    link.id = "travel-fonts";
    link.rel = "stylesheet";
    link.href = FONT_HREF;
    document.head.appendChild(link);
  }, []);
}

/** The cover picture of the published "udaipur-getaway" package (null: none published, or the read failed: the gradient shows instead). */
function useUdaipurCover(enabled: boolean): string | null {
  const { data } = useQuery({
    queryKey: ["travel", "udaipur-cover"],
    queryFn: () => getLivePackage({ data: { slug: UDAIPUR_TRIP.packageSlug } }),
    enabled,
    staleTime: 10 * 60_000,
    retry: false,
  });
  return data?.coverImageUrl ?? null;
}

const UDAIPUR_HREF = { to: "/travel", search: { service: "udaipur" } } as const;

/** The big Udaipur Getaway card (desktop, right column). The whole card is one link; the "Book seat" look-alike is not a second button. */
function UdaipurFeature({ cover }: { cover: string | null }) {
  const ios = useIsIosApp();
  return (
    <Link
      {...UDAIPUR_HREF}
      data-udaipur-home="feature"
      aria-label={`${UDAIPUR_TRIP.title}: book your seat`}
      className="group hidden w-[340px] shrink-0 flex-col overflow-hidden rounded-[18px] bg-white shadow-[0_10px_30px_rgba(5,25,52,0.35)] transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#F07A12]/60 lg:flex"
    >
      <div className="relative h-[200px] w-full overflow-hidden bg-gradient-to-br from-[#0B3A6E] via-[#134C8C] to-[#F07A12]">
        {cover ? (
          <img src={cover} alt="" loading="lazy" decoding="async" width={680} height={400} className="h-full w-full object-cover" />
        ) : (
          <div className="grid h-full w-full place-items-center text-white/90">
            <Castle className="h-16 w-16" strokeWidth={1.5} aria-hidden />
          </div>
        )}
        <span className="absolute left-3 top-3 rounded-md bg-[#E5202A] px-2.5 py-1 text-xs font-extrabold uppercase tracking-wide text-white shadow">Only {UDAIPUR_GETAWAY.total_seats} seats</span>
        <span className="absolute right-3 top-3 rounded-md bg-[#0B3A6E] px-2.5 py-1 text-xs font-bold text-white shadow">Ex {UDAIPUR_TRIP.fromCity}</span>
      </div>
      <div className="flex flex-1 flex-col p-4">
        <p className="text-xs font-extrabold uppercase tracking-wider text-[#B35207]">Featured trip</p>
        <h3 className="mt-0.5 text-xl font-bold leading-snug text-[#0B3A6E]">{UDAIPUR_TRIP.title}</h3>
        <p className="mt-1 text-sm text-[#5A6578]">
          {UDAIPUR_TRIP.nights} Nights / {UDAIPUR_TRIP.days} Days · 4-Star Resort · DJ Night
        </p>
        <div className="mt-auto flex items-end justify-between gap-3 pt-4">
          {!ios && (
            <p data-ios-hide data-udaipur-price className="min-w-0">
              <span className="block text-xs text-[#5A6578]">Starting from</span>
              <span className="block text-2xl font-bold leading-tight text-[#B35207]">
                ₹{indianGrouping(UDAIPUR_GETAWAY.price_from)} <span className="text-sm font-semibold text-[#5A6578]">/person</span>
              </span>
            </p>
          )}
          <span className="ml-auto inline-flex min-h-11 shrink-0 items-center rounded-full bg-[#0B3A6E] px-5 text-sm font-bold text-white transition-colors group-hover:bg-[#134C8C]">Book seat</span>
        </div>
      </div>
    </Link>
  );
}

/** The small Udaipur Getaway row (phones and tablets, under the search). */
function UdaipurRow({ cover }: { cover: string | null }) {
  const ios = useIsIosApp();
  return (
    <Link
      {...UDAIPUR_HREF}
      data-udaipur-home="row"
      aria-label={`${UDAIPUR_TRIP.title}: book your seat`}
      className="mt-3 flex min-h-[86px] items-center gap-3 rounded-2xl bg-white p-2 shadow-[0_6px_18px_rgba(5,25,52,0.3)] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#F07A12]/60 lg:hidden"
    >
      <div className="relative h-[86px] w-24 shrink-0 overflow-hidden rounded-xl bg-gradient-to-br from-[#0B3A6E] via-[#134C8C] to-[#F07A12]">
        {cover ? (
          <img src={cover} alt="" loading="lazy" decoding="async" width={192} height={172} className="h-full w-full object-cover" />
        ) : (
          <div className="grid h-full w-full place-items-center text-white/90">
            <Castle className="h-9 w-9" strokeWidth={1.5} aria-hidden />
          </div>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <span className="rounded bg-[#E5202A] px-1.5 py-0.5 text-[10px] font-extrabold uppercase leading-none tracking-wide text-white">{UDAIPUR_GETAWAY.total_seats} seats</span>
          <span className="text-[10px] font-extrabold uppercase leading-none tracking-wider text-[#B35207]">Featured</span>
        </p>
        <h3 className="mt-1 truncate text-base font-bold leading-tight text-[#0B3A6E]">{UDAIPUR_TRIP.title}</h3>
        <p className="truncate text-xs text-[#5A6578]">
          {UDAIPUR_TRIP.nights}N / {UDAIPUR_TRIP.days}D · Ex {UDAIPUR_TRIP.fromCity}
        </p>
        {!ios && (
          <p data-ios-hide data-udaipur-price className="text-sm font-bold text-[#B35207]">
            ₹{indianGrouping(UDAIPUR_GETAWAY.price_from)}
            <span className="text-xs font-semibold text-[#5A6578]">/person</span>
          </p>
        )}
      </div>
      <ChevronRight className="mr-1 h-5 w-5 shrink-0 text-[#134C8C]" aria-hidden />
    </Link>
  );
}

export function TravelHomeSection() {
  useTravelFonts();
  const navigate = useNavigate();
  const udaipurOn = isUdaipurLive();
  const cover = useUdaipurCover(udaipurOn);

  const today = todayInIndia();
  const months = useMemo(() => [{ value: "", label: "Flexible" }, ...nextMonths(today)], [today]);

  const [tab, setTab] = useState<HomeTab>("flight");
  const [from, setFrom] = useState<CityPick | null>(() => pickFromText("Ahmedabad"));
  const [to, setTo] = useState<CityPick | null>(null);
  const [date, setDate] = useState("");
  const [month, setMonth] = useState("");
  const [adults, setAdults] = useState(1);
  const [open, setOpen] = useState<string | null>(null);

  const toggle = (id: string) => (v: boolean) => setOpen(v ? id : open === id ? null : open);

  const switchTab = (t: HomeTab) => {
    setTab(t);
    setOpen(null);
  };

  // Opens /travel with the right tab and what was filled in. /travel checks everything again (dates, same city, ...).
  const inquire = () => {
    setOpen(null);
    const filled = prefillFromState(tab, { from, to, date, month, adults });
    void navigate({ to: "/travel", search: { service: tab, ...filled } });
  };

  const route = tab === "flight" || tab === "train" || tab === "bus";
  const cityMode = tab;
  const emptySub = tab === "flight" ? "City or airport" : "Select city";

  const cityBox = (id: "from" | "to", label: string, value: CityPick | null, set: (c: CityPick) => void, placeholder: string, sub: string, align: "left" | "right") => (
    <CityField
      id={`hm-${id}`}
      label={label}
      mode={cityMode}
      value={value}
      onPick={set}
      open={open === id}
      onOpenChange={toggle(id)}
      placeholder={placeholder}
      emptySub={sub}
      align={align}
    />
  );

  const guestsBox = (label: string, noun: string, panel: string) => (
    <PanelField
      id="hm-pax"
      label={label}
      panelLabel={panel}
      open={open === "pax"}
      onOpenChange={toggle("pax")}
      align="right"
      value={`${adults} ${noun}${adults === 1 ? "" : "s"}`}
      sub="Tap to change"
    >
      <Stepper label={`${noun}s`} value={adults} min={1} max={MAX_ADULTS_SEARCH} onChange={setAdults} />
      <PanelDone onClick={() => setOpen(null)} />
    </PanelField>
  );

  const dateBox = (label: string) => <DateField id="hm-date" label={label} value={date} min={today} onChange={setDate} />;

  let fields: React.ReactNode;
  if (route) {
    fields = (
      <>
        {cityBox("from", "From", from, setFrom, "From", emptySub, "left")}
        {cityBox("to", "To", to, setTo, "To", emptySub, "right")}
        {dateBox("Date")}
      </>
    );
  } else if (tab === "hotel") {
    fields = (
      <>
        {cityBox("to", "City", to, setTo, "Where to?", "City, area or hotel", "left")}
        {dateBox("Check-in")}
        {guestsBox("Guests", "Guest", "Guests")}
      </>
    );
  } else {
    fields = (
      <>
        {cityBox("to", "Destination", to, setTo, "Where to?", "City, state or country", "left")}
        <PanelField
          id="hm-month"
          label="Month"
          panelLabel="Travel month"
          open={open === "month"}
          onOpenChange={toggle("month")}
          value={monthLabel(month)}
          sub={month ? "Tap to change" : "Any month works"}
        >
          <div className="max-h-72 overflow-y-auto">
            <OptionList
              options={months}
              value={month}
              columns={2}
              onPick={(v) => {
                setMonth(v);
                setOpen(null);
              }}
            />
          </div>
        </PanelField>
        {guestsBox("Travellers", "Traveller", "Travellers")}
      </>
    );
  }

  return (
    <section aria-label="Travel Booking" data-home-travel className="travel-v2 mx-auto w-full max-w-7xl px-4 py-4 sm:py-6">
      <div className="rounded-[22px] bg-[linear-gradient(150deg,#0B3A6E_0%,#134C8C_55%,#1B5FA8_100%)] px-3.5 py-[18px] text-white shadow-[0_14px_40px_rgba(11,58,110,0.28)] sm:rounded-3xl sm:p-7 lg:bg-[linear-gradient(120deg,#0B3A6E_0%,#134C8C_55%,#1B5FA8_100%)]">
        <div className="flex flex-col gap-4 lg:flex-row lg:gap-6">
          <div className="min-w-0 flex-1">
            <span className="inline-flex items-center rounded-full bg-white/[0.14] px-3 py-1 text-xs font-bold uppercase tracking-wider text-[#FFB066]">New · Kutchi Hub Travel</span>
            <h2 className="mt-3 text-[22px] font-bold leading-tight sm:text-[30px]">
              Travel Booking <span className="text-[#FFB066]">હવે Kutchi Hub પર!</span>
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-[#C9D6EA] sm:text-base">
              <span className="sm:hidden">Ek enquiry bhejo, best price hum call karke batayenge.</span>
              <span className="hidden sm:inline">Flight, train, bus, hotel ya holiday — ek enquiry bhejo, best price hum call karke batayenge.</span>
            </p>

            <div className="mt-4 sm:rounded-[18px] sm:bg-white sm:text-[#0B3A6E]">
              <div role="tablist" aria-label="What do you want to book?" className="grid grid-cols-5 gap-1.5 sm:flex sm:gap-0 sm:overflow-x-auto sm:border-b sm:border-[#DCE2EC] sm:px-2 sm:[scrollbar-width:none]">
                {TABS.map((t) => {
                  const on = tab === t;
                  const Icon = TAB_ICON[t];
                  return (
                    <button
                      key={t}
                      type="button"
                      role="tab"
                      id={`home-tab-${t}`}
                      data-service={t}
                      aria-selected={on}
                      aria-controls="home-travel-panel"
                      onClick={() => switchTab(t)}
                      className={`flex min-h-[60px] min-w-0 flex-col items-center justify-center gap-1 rounded-xl px-1 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F07A12] sm:min-h-[52px] sm:flex-none sm:flex-row sm:gap-2 sm:rounded-none sm:border-b-[3px] sm:px-4 sm:text-sm ${
                        on
                          ? "bg-white text-[#B35207] sm:border-[#F07A12] sm:bg-transparent"
                          : "bg-white/12 text-white sm:border-transparent sm:bg-transparent sm:text-[#5A6578] sm:hover:text-[#0B3A6E]"
                      }`}
                    >
                      <Icon className={`h-[22px] w-[22px] sm:h-5 sm:w-5 ${on ? "text-[#F07A12]" : ""}`} aria-hidden />
                      <span className="whitespace-nowrap">{TAB_LABEL[t]}</span>
                    </button>
                  );
                })}
              </div>

              <div
                id="home-travel-panel"
                role="tabpanel"
                aria-labelledby={`home-tab-${tab}`}
                className="mt-2.5 rounded-[18px] bg-white p-3 text-[#0B3A6E] sm:mt-0 sm:rounded-none sm:bg-transparent sm:p-4"
              >
                <div className="flex flex-col gap-3 lg:flex-row lg:items-stretch">
                  <div
                    data-search-row
                    className="grid grid-cols-2 gap-2 max-sm:[&>*:nth-child(3)]:hidden sm:grid-cols-3 lg:flex lg:flex-1 lg:gap-0 lg:rounded-xl lg:border lg:border-[#DCE2EC]"
                  >
                    {fields}
                  </div>
                  <button
                    type="button"
                    data-home-inquire
                    onClick={inquire}
                    className="inline-flex h-14 w-full shrink-0 items-center justify-center gap-2 rounded-[14px] bg-[#C2570A] px-8 text-lg font-bold text-white shadow-[0_8px_20px_rgba(194,87,10,0.35)] transition-colors hover:bg-[#A94A08] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#F07A12]/40 lg:h-auto lg:w-auto"
                  >
                    <Search className="h-5 w-5" aria-hidden /> Inquiry Now
                  </button>
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                  <ul className="flex flex-wrap gap-x-4 gap-y-1">
                    {POINTS.map((p) => (
                      <li key={p} className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0B3A6E] sm:text-sm">
                        <Check className="h-4 w-4 shrink-0 text-[#F07A12]" strokeWidth={3} aria-hidden /> {p}
                      </li>
                    ))}
                  </ul>
                  <Link to="/travel" className="inline-flex min-h-11 items-center gap-1 text-sm font-bold text-[#B35207] hover:underline">
                    All travel options <ArrowRight className="h-4 w-4" aria-hidden />
                  </Link>
                </div>
              </div>
            </div>
          </div>

          {udaipurOn && <UdaipurFeature cover={cover} />}
        </div>
        {udaipurOn && <UdaipurRow cover={cover} />}
      </div>
    </section>
  );
}
