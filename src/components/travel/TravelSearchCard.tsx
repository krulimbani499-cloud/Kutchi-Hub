import { useEffect, useMemo, useState } from "react";
import { ArrowLeftRight, BedDouble, Bus, Castle, Palmtree, Plane, Search, TrainFront, type LucideIcon } from "lucide-react";
import { CTA_CLASS, EnquiryDone, EnquiryStep, type PackagePrefill } from "@/components/travel/EnquirySteps";
import { CityField, DateField, OptionList, PanelDone, PanelField, Stepper } from "@/components/travel/search-fields";
import { UdaipurGetawayForm } from "@/components/travel/UdaipurGetawayForm";
import { todayInIndia } from "@/lib/india-date";
import type { TravelService, TravelSummary } from "@/lib/travel";
import {
  CHIP_GROUPS,
  FLIGHT_CLASSES,
  MAX_ADULTS_SEARCH,
  MAX_CHILDREN_SEARCH,
  MAX_ROOMS_SEARCH,
  SEARCH_FIELD_ORDER,
  TAB_LABEL,
  TAB_ORDER,
  TRAIN_CLASSES,
  classForTab,
  cityModeOf,
  initialSearchState,
  monthLabel,
  nextMonths,
  pickFromText,
  prefillPatch,
  trainClassLabel,
  travellersText,
  validateSearch,
  type CityPick,
  type SearchErrors,
  type SearchField,
  type SearchState,
  type SearchTab,
  type TravelPrefill,
} from "@/lib/travel-search";
import { isUdaipurLive } from "@/lib/udaipur-getaway";

/** A request from the sections below the card ("Popular routes", "Book now", "Plan a group trip"): open this tab, with these answers. */
export type TravelCommand = { id: number; tab: SearchTab; from?: string; to?: string; tripFor?: string };

const TAB_ICON: Record<SearchTab, LucideIcon> = { flight: Plane, hotel: BedDouble, train: TrainFront, bus: Bus, holiday: Palmtree, udaipur: Castle };

const FIELD_DOM_ID: Record<SearchField, string> = { from: "tr-from", to: "tr-to", date: "tr-date", returnDate: "tr-return", pax: "tr-pax" };

type Step = { kind: "search" } | { kind: "details" } | { kind: "done"; ref: string; summary: TravelSummary };

/**
 * The white search card of /travel: the tabs, the boxes of the chosen tab, the little chips under them and the big button. "Inquiry Now"
 * checks the search (lib/travel-search.ts), then the "Almost done!" step asks for name + mobile and sends the enquiry (the same server
 * function as before: nothing is paid or priced on the site).
 */
export function TravelSearchCard({
  service,
  command,
  packagePrefill,
  prefill = null,
}: {
  service: SearchTab | null;
  command: TravelCommand | null;
  packagePrefill: PackagePrefill | null;
  /** Boxes filled in by the address (?from=AMD&to=BOM&date=...), e.g. from the home page's search. */
  prefill?: TravelPrefill | null;
}) {
  const udaipurOn = isUdaipurLive();
  const [tab, setTab] = useState<SearchTab>(service ?? "flight");
  const [s, setS] = useState<SearchState>(() => {
    const base = initialSearchState();
    return { ...base, cls: classForTab(service ?? "flight", base.cls) };
  });
  const [errors, setErrors] = useState<SearchErrors>({});
  const [open, setOpen] = useState<string | null>(null);
  const [step, setStep] = useState<Step>({ kind: "search" });
  const [pkg, setPkg] = useState<PackagePrefill | null>(packagePrefill);

  const today = todayInIndia();
  const months = useMemo(() => [{ value: "", label: "Flexible" }, ...nextMonths(today)], [today]);

  const switchTab = (t: SearchTab) => {
    setTab(t);
    setStep({ kind: "search" });
    setErrors({});
    setOpen(null);
    setS((p) => ({ ...p, cls: classForTab(t, p.cls) }));
  };

  // A link such as /travel?service=train (reels, banners) moves the tab even when the page is already open.
  useEffect(() => {
    if (service) switchTab(service);
  }, [service]);

  // ?from= ?to= ?date= ... in the address: fill the boxes of the (already chosen) tab. Past dates and anything the boxes would refuse are skipped.
  const prefillKey = prefill ? JSON.stringify(prefill) : "";
  useEffect(() => {
    if (!prefill) return;
    const patch = prefillPatch(service ?? "flight", prefill, today);
    if (Object.keys(patch).length) setS((p) => ({ ...p, ...patch }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefillKey, service]);

  // "Enquire now" on a package page: a holiday search for that package's destination.
  useEffect(() => {
    setPkg(packagePrefill);
    if (!packagePrefill) return;
    switchTab("holiday");
    setS((p) => ({ ...p, to: pickFromText(packagePrefill.destination) }));
  }, [packagePrefill]);

  // The sections below the card ask for a tab / a route.
  useEffect(() => {
    if (!command) return;
    switchTab(command.tab);
    setS((p) => ({
      ...p,
      from: command.from ? pickFromText(command.from) : p.from,
      to: command.to ? pickFromText(command.to) : p.to,
      tripFor: command.tripFor ?? p.tripFor,
      cls: classForTab(command.tab, p.cls),
    }));
    document.getElementById("travel-form")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [command]);

  const set = <K extends keyof SearchState>(key: K, value: SearchState[K], clears: SearchField[] = []) => {
    setS((p) => ({ ...p, [key]: value }));
    if (clears.length) setErrors((e) => ({ ...e, ...Object.fromEntries(clears.map((k) => [k, undefined])) }));
  };

  const setDate = (v: string) => {
    setS((p) => {
      // A return / check-out that is now too early is cleared, so the box asks for it again.
      const bad = p.returnDate && (tab === "hotel" ? p.returnDate <= v : p.returnDate < v);
      return { ...p, date: v, returnDate: bad ? "" : p.returnDate };
    });
    setErrors((e) => ({ ...e, date: undefined, returnDate: undefined }));
  };

  const swap = () => {
    setS((p) => ({ ...p, from: p.to, to: p.from }));
    setErrors((e) => ({ ...e, from: undefined, to: undefined }));
  };

  const inquire = () => {
    if (tab === "udaipur") return;
    setOpen(null);
    const found = validateSearch(tab, s, today);
    setErrors(found);
    const first = SEARCH_FIELD_ORDER.find((k) => found[k]);
    if (first) {
      const el = document.querySelector<HTMLElement>(`[data-field="${FIELD_DOM_ID[first]}"]`);
      el?.scrollIntoView({ block: "center", behavior: "smooth" });
      el?.querySelector<HTMLElement>("button, input")?.focus({ preventScroll: true });
      return;
    }
    setStep({ kind: "details" });
  };

  const chips = tab !== "udaipur" ? CHIP_GROUPS[tab] : undefined;
  const flight = tab === "flight";

  // ---- the boxes ----------------------------------------------------------------------------------------------------------------

  const cityBox = (id: "from" | "to", label: string, value: CityPick | null, placeholder: string, emptySub: string, grow?: number) => (
    <CityField
      id={FIELD_DOM_ID[id]}
      label={label}
      mode={cityModeOf(tab)}
      value={value}
      onPick={(c) => set(id, c, [id])}
      open={open === id}
      onOpenChange={(v) => setOpen(v ? id : open === id ? null : open)}
      error={errors[id]}
      placeholder={placeholder}
      emptySub={emptySub}
      style={grow ? ({ "--grow": grow } as React.CSSProperties) : undefined}
    />
  );

  const fromTo = (
    <div className="relative flex min-w-0 flex-col gap-2 lg:flex-row lg:gap-0 lg:[flex:var(--grow,1)_1_0%]" style={{ "--grow": 2.6 } as React.CSSProperties} data-pair>
      {cityBox("from", "From", s.from, "From", flight ? "Select city or airport" : "Select city")}
      <div className="pointer-events-none absolute right-3 top-1/2 z-20 -translate-y-1/2 lg:left-1/2 lg:right-auto lg:-translate-x-1/2">
        <button
          type="button"
          onClick={swap}
          aria-label="Swap From and To"
          data-swap
          className="pointer-events-auto grid h-11 w-11 place-items-center rounded-full border border-[#DCE2EC] bg-white text-[#134C8C] shadow-md transition-colors hover:border-[#F07A12] hover:text-[#B35207] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F07A12]/60"
        >
          <ArrowLeftRight className="h-4 w-4 rotate-90 lg:rotate-0" aria-hidden />
        </button>
      </div>
      {cityBox("to", "To", s.to, "To", flight ? "Select city or airport" : "Select city")}
    </div>
  );

  const dateBox = (label: string) => <DateField id="tr-date" label={label} value={s.date} min={today} onChange={setDate} error={errors.date} />;

  const paxCount = s.adults + s.children + (flight ? s.infants : 0);
  const closePax = () => setOpen(null);

  const adultsRow = (
    <Stepper label="Adults" hint="12+ years" value={s.adults} min={1} max={MAX_ADULTS_SEARCH} onChange={(n) => setS((p) => ({ ...p, adults: n, infants: Math.min(p.infants, n) }))} />
  );
  const childrenRow = <Stepper label="Children" hint="2–12 years" value={s.children} min={0} max={MAX_CHILDREN_SEARCH} onChange={(n) => set("children", n)} />;

  const paxBox = () => {
    const base = { id: "tr-pax", open: open === "pax", onOpenChange: (v: boolean) => setOpen(v ? "pax" : null), align: "right" as const, error: errors.pax, style: { "--grow": 1.3 } as React.CSSProperties };
    if (tab === "flight") {
      return (
        <PanelField {...base} label="Travellers & Class" panelLabel="Travellers and class" value={`${paxCount} Traveller${paxCount === 1 ? "" : "s"}`} sub={s.cls}>
          {adultsRow}
          {childrenRow}
          <Stepper label="Infants" hint="Under 2 years" value={s.infants} min={0} max={Math.min(s.adults, 4)} onChange={(n) => set("infants", n, ["pax"])} />
          <p className="mb-1 mt-3 text-xs font-semibold uppercase tracking-wide text-[#5A6578]">Class</p>
          <OptionList options={FLIGHT_CLASSES.map((c) => ({ value: c, label: c }))} value={s.cls} onPick={(v) => set("cls", v)} />
          <PanelDone onClick={closePax} />
        </PanelField>
      );
    }
    if (tab === "bus") {
      return (
        <PanelField {...base} label="Seats" panelLabel="Seats" value={`${s.adults} Seat${s.adults === 1 ? "" : "s"}`} sub="Tap to change">
          <Stepper label="Seats" hint="Number of passengers" value={s.adults} min={1} max={MAX_ADULTS_SEARCH} onChange={(n) => set("adults", n)} />
          <PanelDone onClick={closePax} />
        </PanelField>
      );
    }
    if (tab === "hotel") {
      const guests = s.adults + s.children;
      return (
        <PanelField {...base} label="Rooms & Guests" panelLabel="Rooms and guests" value={`${s.rooms} Room${s.rooms === 1 ? "" : "s"}, ${guests} Guest${guests === 1 ? "" : "s"}`} sub={travellersText(s, false)}>
          <Stepper label="Rooms" value={s.rooms} min={1} max={MAX_ROOMS_SEARCH} onChange={(n) => set("rooms", n)} />
          {adultsRow}
          {childrenRow}
          <PanelDone onClick={closePax} />
        </PanelField>
      );
    }
    // trains and holidays
    return (
      <PanelField {...base} label="Travellers" panelLabel="Travellers" value={`${paxCount} Traveller${paxCount === 1 ? "" : "s"}`} sub={travellersText(s, false)}>
        {adultsRow}
        {childrenRow}
        <PanelDone onClick={closePax} />
      </PanelField>
    );
  };

  let fields: React.ReactNode = null;
  if (tab === "flight") {
    const round = s.tripWay === "round-trip";
    fields = (
      <>
        {fromTo}
        {dateBox("Departure")}
        <DateField
          id="tr-return"
          label="Return"
          value={round ? s.returnDate : ""}
          min={s.date || today}
          onChange={(v) => set("returnDate", v, ["returnDate"])}
          onBeforeOpen={() => set("tripWay", "round-trip")}
          emptyValue="—"
          emptySub="Tap to add"
          error={errors.returnDate}
        />
        {paxBox()}
      </>
    );
  } else if (tab === "train") {
    fields = (
      <>
        {fromTo}
        {dateBox("Travel date")}
        <PanelField
          id="tr-class"
          label="Class"
          panelLabel="Train class"
          open={open === "class"}
          onOpenChange={(v) => setOpen(v ? "class" : null)}
          value={trainClassLabel(s.cls)}
          sub="Tap to change"
        >
          <OptionList
            options={TRAIN_CLASSES}
            value={s.cls}
            onPick={(v) => {
              set("cls", v);
              setOpen(null);
            }}
          />
        </PanelField>
        {paxBox()}
      </>
    );
  } else if (tab === "bus") {
    fields = (
      <>
        {fromTo}
        {dateBox("Travel date")}
        {paxBox()}
      </>
    );
  } else if (tab === "hotel") {
    fields = (
      <>
        {cityBox("to", "City / Hotel", s.to, "Where to?", "Enter city, area or hotel name", 1.6)}
        {dateBox("Check-in")}
        <DateField id="tr-return" label="Check-out" value={s.returnDate} min={s.date || today} onChange={(v) => set("returnDate", v, ["returnDate"])} error={errors.returnDate} />
        {paxBox()}
      </>
    );
  } else if (tab === "holiday") {
    fields = (
      <>
        {cityBox("to", "Destination", s.to, "Where to?", "City, state or country", 1.6)}
        <PanelField
          id="tr-month"
          label="Month"
          panelLabel="Travel month"
          open={open === "month"}
          onOpenChange={(v) => setOpen(v ? "month" : null)}
          value={monthLabel(s.month)}
          sub={s.month ? "Tap to change" : "Any month works"}
        >
          <div className="max-h-72 overflow-y-auto">
            <OptionList
              options={months}
              value={s.month}
              columns={2}
              onPick={(v) => {
                set("month", v);
                setOpen(null);
              }}
            />
          </div>
        </PanelField>
        {paxBox()}
      </>
    );
  }

  // ---- the card -----------------------------------------------------------------------------------------------------------------

  const tabs = TAB_ORDER.filter((t) => t !== "udaipur" || udaipurOn);
  const searchTab = tab !== "udaipur" ? tab : null;

  return (
    <section
      id="travel-form"
      aria-label="Travel search"
      className="scroll-mt-20 rounded-[20px] border border-[#DCE2EC]/70 bg-white shadow-[0_14px_44px_rgba(11,58,110,0.2)]"
    >
      <div role="tablist" aria-label="What do you want to book?" className="flex overflow-x-auto overflow-y-hidden border-b border-[#DCE2EC] px-1 [scrollbar-width:none] sm:px-3 [&::-webkit-scrollbar]:hidden">
        {tabs.map((t) => {
          const on = tab === t;
          const Icon = TAB_ICON[t];
          return (
            <button
              key={t}
              type="button"
              role="tab"
              id={`tab-${t}`}
              data-service={t}
              aria-selected={on}
              aria-controls="travel-panel"
              onClick={() => switchTab(t)}
              className={`relative flex min-h-[64px] min-w-[88px] shrink-0 flex-col items-center justify-center gap-1 border-b-[3px] px-3.5 pb-2 pt-2.5 text-[13px] font-semibold transition-colors sm:min-h-14 sm:min-w-0 sm:flex-row sm:gap-2 sm:px-5 sm:text-sm ${
                on ? "border-[#F07A12] text-[#B35207]" : "border-transparent text-[#5A6578] hover:text-[#0B3A6E]"
              }`}
            >
              <Icon className={`h-[22px] w-[22px] sm:h-5 sm:w-5 ${on ? "text-[#F07A12]" : ""}`} aria-hidden />
              <span className="whitespace-nowrap">{TAB_LABEL[t]}</span>
              {t === "udaipur" && (
                <span data-udaipur-limited className="absolute right-0.5 top-1 rounded bg-[#E5202A] px-1.5 py-px text-[9px] font-extrabold uppercase leading-tight tracking-wide text-white sm:-right-0.5 sm:top-0.5">
                  Limited
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div id="travel-panel" role="tabpanel" aria-labelledby={`tab-${tab}`} className="p-3.5 sm:p-5">
        {tab === "udaipur" && udaipurOn ? (
          <UdaipurGetawayForm />
        ) : step.kind === "details" && searchTab ? (
          <EnquiryStep
            tab={searchTab}
            search={s}
            pkg={pkg}
            onRemovePackage={() => setPkg(null)}
            onEdit={() => setStep({ kind: "search" })}
            onSent={(d) => setStep({ kind: "done", ref: d.ref, summary: d.summary })}
          />
        ) : step.kind === "done" ? (
          <EnquiryDone
            refCode={step.ref}
            summary={step.summary}
            onAnother={() => {
              setStep({ kind: "search" });
              setPkg(null);
            }}
          />
        ) : (
          <div data-step="search">
            {pkg && searchTab === "holiday" && (
              <p data-travel-package-banner className="mb-3 flex items-center gap-2 rounded-xl border border-[#F07A12]/40 bg-[#FFF1E3] px-3 py-2 text-sm text-[#0B3A6E]">
                <span className="min-w-0 flex-1">
                  Enquiry for package: <span className="font-bold">{pkg.title}</span>
                </span>
                <button type="button" aria-label="Remove package" onClick={() => setPkg(null)} className="inline-flex min-h-11 items-center px-2 text-sm font-bold text-[#B35207] hover:underline">
                  Remove
                </button>
              </p>
            )}

            {flight && (
              <div role="radiogroup" aria-label="Trip way" className="mb-3 flex flex-wrap gap-2">
                {(["one-way", "round-trip"] as const).map((w) => {
                  const on = s.tripWay === w;
                  return (
                    <button
                      key={w}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => set("tripWay", w, w === "one-way" ? ["returnDate"] : [])}
                      className={`min-h-11 rounded-full border px-4 text-sm font-semibold transition-colors ${
                        on ? "border-[#F07A12] bg-[#FFF1E3] text-[#B35207]" : "border-[#DCE2EC] bg-white text-[#0B3A6E] hover:border-[#F07A12]/60"
                      }`}
                    >
                      {w === "one-way" ? "One-way" : "Round-trip"}
                    </button>
                  );
                })}
              </div>
            )}

            <div data-search-row className="flex flex-col gap-2 lg:flex-row lg:rounded-xl lg:border lg:border-[#DCE2EC] lg:gap-0">{fields}</div>

            <div className="mt-4 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between lg:gap-6">
              <div className="min-w-0">
                {chips && searchTab && (
                  <div role="group" aria-label={chips.title} data-chips className="flex flex-wrap items-center gap-2">
                    <span className="mr-1 w-full text-sm font-bold text-[#0B3A6E] sm:w-auto">{chips.title}:</span>
                    {chips.options.map((o) => {
                      const on = s[chips.key] === o.value;
                      return (
                        <button
                          key={o.value}
                          type="button"
                          aria-pressed={on}
                          onClick={() => set(chips.key, on && o.value !== chips.defaultValue ? chips.defaultValue : o.value)}
                          className={`min-h-11 rounded-full border px-3.5 text-sm font-semibold transition-colors sm:min-h-10 ${
                            on ? "border-[#F07A12] bg-[#FFF1E3] text-[#B35207]" : "border-[#DCE2EC] bg-white text-[#0B3A6E] hover:border-[#F07A12]/60"
                          }`}
                        >
                          {o.label}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
              <button type="button" data-inquire onClick={inquire} className={`${CTA_CLASS} shrink-0`}>
                <Search className="h-5 w-5" aria-hidden /> Inquiry Now
              </button>
            </div>
            <p className="mt-3 text-center text-xs text-[#5A6578] lg:text-left">No payment on this website. Our team calls you back with the best price.</p>
          </div>
        )}
      </div>
    </section>
  );
}
