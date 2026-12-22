// The rules of the /travel search card (the tabs, the boxes, the little "chips" under them) as plain functions: no React, no database.
// The card keeps one `SearchState`; `validateSearch` is step 1 ("Inquiry Now"), `buildEnquiryInput` turns the search plus the name /
// mobile of step 2 into the SAME input the server checks again (lib/travel.ts), and `summaryParts` writes the "AMD → BOM · 24 Dec · 2 Adults"
// line. Everything extra goes into travel_enquiries.details (a JSON column), so no new database column is needed.
import { todayInIndia } from "./india-date";
import { type TravelEnquiryInput, type TravelService } from "./travel";
import { cityCode, findCity, findCityByCode, type CityMode, type CityOption } from "./travel-cities";

export type SearchTab = TravelService | "udaipur";

/** The tabs in the order they are shown. */
export const TAB_ORDER: readonly SearchTab[] = ["flight", "hotel", "train", "bus", "holiday", "udaipur"];

export const TAB_LABEL: Record<SearchTab, string> = {
  flight: "Flights",
  hotel: "Hotels",
  train: "Trains",
  bus: "Bus",
  holiday: "Holidays",
  udaipur: "Udaipur Getaway",
};

/** A chosen place: from the list (with codes) or typed by the visitor (codes empty). */
export type CityPick = { name: string; code: string; station: string; state: string };

export const pickFromOption = (c: CityOption): CityPick => ({ name: c.name, code: c.code, station: c.station, state: c.state });
export const pickFromText = (text: string): CityPick | null => {
  const name = text.replace(/\s+/g, " ").trim();
  if (name.length < 2) return null;
  const known = findCity(name);
  return known ? pickFromOption(known) : { name, code: "", station: "", state: "" };
};

export type TripWay = "one-way" | "round-trip";
export type ChipKey = "special" | "quota" | "preference" | "budget" | "tripFor";

export type SearchState = {
  tripWay: TripWay;
  from: CityPick | null;
  to: CityPick | null;
  date: string;
  returnDate: string;
  adults: number;
  children: number;
  infants: number;
  rooms: number;
  /** Flight class or train class. */
  cls: string;
  /** Holidays: "" = flexible, otherwise "2027-01". */
  month: string;
  special: string;
  quota: string;
  preference: string;
  budget: string;
  tripFor: string;
};

export const FLIGHT_CLASSES = ["Economy", "Premium Economy", "Business"] as const;
export const TRAIN_CLASSES: readonly { value: string; label: string }[] = [
  { value: "SL", label: "Sleeper (SL)" },
  { value: "3A", label: "AC 3 Tier (3A)" },
  { value: "2A", label: "AC 2 Tier (2A)" },
  { value: "1A", label: "First AC (1A)" },
  { value: "CC", label: "Chair Car (CC)" },
  { value: "2S", label: "Second Sitting (2S)" },
];
export const trainClassLabel = (v: string) => TRAIN_CLASSES.find((c) => c.value === v)?.label ?? v;

export type ChipGroup = {
  key: ChipKey;
  title: string;
  /** The choice that is on when nothing was picked ("" = none: tapping the chosen chip again clears it). */
  defaultValue: string;
  options: readonly { value: string; label: string }[];
};

/** The little chips under the search boxes of each tab. */
export const CHIP_GROUPS: Partial<Record<TravelService, ChipGroup>> = {
  flight: {
    key: "special",
    title: "Special fares",
    defaultValue: "Regular",
    options: ["Regular", "Student", "Senior Citizen", "Armed Forces", "Doctors & Nurses"].map((v) => ({ value: v, label: v })),
  },
  train: {
    key: "quota",
    title: "Quota",
    defaultValue: "General",
    options: ["General", "Tatkal", "Senior Citizen"].map((v) => ({ value: v, label: v })),
  },
  bus: {
    key: "preference",
    title: "Preference",
    defaultValue: "",
    options: ["AC", "Non-AC", "Sleeper", "Seater"].map((v) => ({ value: v, label: v })),
  },
  hotel: {
    key: "budget",
    title: "Budget",
    defaultValue: "Any",
    options: [
      { value: "Any", label: "Any" },
      { value: "Budget", label: "₹ Budget" },
      { value: "Mid-range", label: "₹₹ Mid-range" },
      { value: "Luxury", label: "₹₹₹ Luxury" },
    ],
  },
  holiday: {
    key: "tripFor",
    title: "Trip for",
    defaultValue: "",
    options: ["Family", "Couple", "Friends", "Group"].map((v) => ({ value: v, label: v })),
  },
};

export const initialSearchState = (): SearchState => ({
  tripWay: "one-way",
  from: pickFromText("Ahmedabad"),
  to: null,
  date: "",
  returnDate: "",
  adults: 1,
  children: 0,
  infants: 0,
  rooms: 1,
  cls: "Economy",
  month: "",
  special: "Regular",
  quota: "General",
  preference: "",
  budget: "Any",
  tripFor: "",
});

/** The class box of a tab: flights and trains have one, with its own list; moving to another tab resets a class it does not know. */
export function classForTab(tab: SearchTab, cls: string): string {
  if (tab === "flight") return (FLIGHT_CLASSES as readonly string[]).includes(cls) ? cls : "Economy";
  if (tab === "train") return TRAIN_CLASSES.some((c) => c.value === cls) ? cls : "SL";
  return cls;
}

export const cityModeOf = (tab: SearchTab): CityMode => (tab === "udaipur" ? "bus" : tab);

// ---- Limits of the traveller boxes ----------------------------------------------------------------------------------------------

export const MAX_ADULTS_SEARCH = 9;
export const MAX_CHILDREN_SEARCH = 6;
export const MAX_ROOMS_SEARCH = 5;

/** "1 Adult", "2 Adults, 1 Child, 1 Infant". */
export function travellersText(s: Pick<SearchState, "adults" | "children" | "infants">, withInfants: boolean): string {
  const parts = [`${s.adults} Adult${s.adults === 1 ? "" : "s"}`];
  if (s.children > 0) parts.push(`${s.children} ${s.children === 1 ? "Child" : "Children"}`);
  if (withInfants && s.infants > 0) parts.push(`${s.infants} Infant${s.infants === 1 ? "" : "s"}`);
  return parts.join(", ");
}

// ---- Dates ----------------------------------------------------------------------------------------------------------------------

const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const isIso = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);

/** "2026-12-24" -> { big: "24 Dec'26", day: "Thursday", short: "24 Dec" }. Calendar maths only (no time zones), so server and browser agree. */
export function dateParts(v: string): { big: string; day: string; short: string } | null {
  if (!isIso(v)) return null;
  const [y, m, d] = v.split("-").map(Number);
  if (m < 1 || m > 12) return null;
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return { big: `${d} ${MONTH_SHORT[m - 1]}'${String(y).slice(2)}`, day: DAY_NAMES[dow], short: `${d} ${MONTH_SHORT[m - 1]}` };
}

/** The next 12 months starting this month, for the Holidays "Month" box. */
export function nextMonths(today: string = todayInIndia(), count = 12): { value: string; label: string }[] {
  const [y, m] = today.split("-").map(Number);
  return Array.from({ length: count }, (_, i) => {
    const idx = m - 1 + i;
    const year = y + Math.floor(idx / 12);
    const month = idx % 12;
    return { value: `${year}-${String(month + 1).padStart(2, "0")}`, label: `${MONTH_SHORT[month]} ${year}` };
  });
}

export const monthLabel = (value: string): string => {
  if (!value) return "Flexible";
  const [y, m] = value.split("-").map(Number);
  return m >= 1 && m <= 12 ? `${MONTH_SHORT[m - 1]} ${y}` : "Flexible";
};

// ---- Step 1: the checks -----------------------------------------------------------------------------------------------------------

export type SearchField = "from" | "to" | "date" | "returnDate" | "pax";
export type SearchErrors = Partial<Record<SearchField, string>>;

/** The checks of "Inquiry Now": from ≠ to, date today or later, return ≥ departure, check-out after check-in. Empty object = fine. */
export function validateSearch(tab: TravelService, s: SearchState, today: string = todayInIndia()): SearchErrors {
  const e: SearchErrors = {};
  const dated = tab !== "holiday";
  if (tab === "flight" || tab === "train" || tab === "bus") {
    if (!s.from) e.from = "Choose where you are travelling from";
    if (!s.to) e.to = "Choose where you are going";
    if (s.from && s.to && s.from.name.toLowerCase() === s.to.name.toLowerCase()) e.to = "From and To cannot be the same city";
  } else if (tab === "hotel") {
    if (!s.to) e.to = "Choose the city or hotel";
  } else if (!s.to) {
    e.to = "Choose a destination";
  }

  if (dated) {
    const label = tab === "hotel" ? "check-in" : tab === "flight" ? "departure" : "travel";
    if (!isIso(s.date)) e.date = `Choose the ${label} date`;
    else if (s.date < today) e.date = "This date has passed. Choose today or a later date";

    if (tab === "flight" && s.tripWay === "round-trip") {
      if (!isIso(s.returnDate)) e.returnDate = "Choose the return date";
      else if (isIso(s.date) && s.returnDate < s.date) e.returnDate = "Return cannot be before departure";
    }
    if (tab === "hotel") {
      if (!isIso(s.returnDate)) e.returnDate = "Choose the check-out date";
      else if (isIso(s.date) && s.returnDate <= s.date) e.returnDate = "Check-out must be after check-in";
    }
  }

  if (s.adults < 1) e.pax = "At least 1 adult";
  else if (tab === "flight" && s.infants > s.adults) e.pax = "Infants cannot be more than adults";
  return e;
}

/** The order the problems are shown in (the first one is scrolled to). */
export const SEARCH_FIELD_ORDER: readonly SearchField[] = ["from", "to", "date", "returnDate", "pax"];

// ---- Step 2: the enquiry the server checks -----------------------------------------------------------------------------------------

export type EnquiryExtras = { name: string; mobile: string; notes: string; website: string; packageId: string; fromText: string };

const clean = <T extends Record<string, unknown>>(o: T): T => {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== "" && v !== null) out[k] = v;
  return out as T;
};

/** The search + the person's details as the input of validateTravelForm / submitTravelEnquiry (details = the extra answers). */
export function buildEnquiryInput(tab: TravelService, s: SearchState, x: EnquiryExtras): TravelEnquiryInput {
  const chips = CHIP_GROUPS[tab];
  const chip = chips ? (s[chips.key] || "") : "";
  const common = { name: x.name, mobile: x.mobile, notes: x.notes, website: x.website, packageId: x.packageId, service: tab };
  const codes = (mode: CityMode) => ({ from_code: cityCode(s.from, mode), to_code: cityCode(s.to, mode) });

  if (tab === "flight") {
    const round = s.tripWay === "round-trip";
    return {
      ...common,
      fromCity: s.from?.name ?? "",
      toCity: s.to?.name ?? "",
      travelDate: s.date,
      returnDate: round ? s.returnDate : "",
      adults: s.adults,
      children: s.children,
      travelClass: s.cls,
      details: clean({ trip_way: s.tripWay, infants: s.infants, special_fare: chip, ...codes("flight") }),
    } as unknown as TravelEnquiryInput;
  }
  if (tab === "train") {
    return {
      ...common,
      fromCity: s.from?.name ?? "",
      toCity: s.to?.name ?? "",
      travelDate: s.date,
      returnDate: "",
      adults: s.adults,
      children: s.children,
      travelClass: s.cls,
      details: clean({ quota: chip, ...codes("train") }),
    } as unknown as TravelEnquiryInput;
  }
  if (tab === "bus") {
    return {
      ...common,
      fromCity: s.from?.name ?? "",
      toCity: s.to?.name ?? "",
      travelDate: s.date,
      returnDate: "",
      adults: s.adults,
      children: 0,
      travelClass: "",
      details: clean({ preference: chip }),
    } as unknown as TravelEnquiryInput;
  }
  if (tab === "hotel") {
    return {
      ...common,
      fromCity: "",
      toCity: s.to?.name ?? "",
      travelDate: s.date,
      returnDate: s.returnDate,
      adults: s.adults,
      children: s.children,
      travelClass: "",
      details: clean({ rooms: s.rooms, budget: chip }),
    } as unknown as TravelEnquiryInput;
  }
  // Holidays: no fixed date, a month (or "Flexible"). A starting city is optional (asked on step 2).
  return {
    ...common,
    fromCity: x.fromText.trim(),
    toCity: s.to?.name ?? "",
    travelDate: "",
    returnDate: "",
    adults: s.adults,
    children: s.children,
    travelClass: "",
    details: clean({ month: monthLabel(s.month), trip_for: chip }),
  } as unknown as TravelEnquiryInput;
}

// ---- The one-line summary: "AMD → BOM · 24 Dec · 2 Adults · Economy" ------------------------------------------------------------------

export function routeSummary(tab: TravelService, s: SearchState): string {
  if (tab === "flight") {
    const f = s.from ? s.from.code || s.from.name : "";
    const t = s.to ? s.to.code || s.to.name : "";
    return `${f} → ${t}`;
  }
  if (tab === "train" || tab === "bus") return `${s.from?.name ?? ""} → ${s.to?.name ?? ""}`;
  return s.to?.name ?? "";
}

export function summaryParts(tab: TravelService, s: SearchState): string[] {
  const parts: string[] = [routeSummary(tab, s)];
  const d1 = dateParts(s.date)?.short;
  const d2 = dateParts(s.returnDate)?.short;
  if (tab === "holiday") parts.push(s.month ? monthLabel(s.month) : "Flexible dates");
  else if (d1) {
    if (tab === "hotel") parts.push(d2 ? `${d1} – ${d2}` : d1);
    else parts.push(tab === "flight" && s.tripWay === "round-trip" && d2 ? `${d1} – ${d2}` : d1);
  }
  if (tab === "bus") parts.push(`${s.adults} Seat${s.adults === 1 ? "" : "s"}`);
  else if (tab === "hotel") {
    const guests = s.adults + s.children;
    parts.push(`${s.rooms} Room${s.rooms === 1 ? "" : "s"}`, `${guests} Guest${guests === 1 ? "" : "s"}`);
  } else parts.push(travellersText(s, tab === "flight"));
  if (tab === "flight" || tab === "train") parts.push(s.cls);
  // The chip only when the visitor moved it off its starting choice ("Regular", "General", "Any").
  const group = CHIP_GROUPS[tab];
  const chip = group ? s[group.key] : "";
  if (group && chip && chip !== group.defaultValue) parts.push(chip);
  return parts.filter(Boolean);
}

// ---- Popular routes -------------------------------------------------------------------------------------------------------------

export type PopularRoute = { tab: "flight" | "train" | "bus"; from: string; to: string };

export const POPULAR_ROUTES: readonly PopularRoute[] = [
  { tab: "flight", from: "Ahmedabad", to: "Mumbai" },
  { tab: "flight", from: "Ahmedabad", to: "Delhi" },
  { tab: "flight", from: "Bhuj", to: "Mumbai" },
  { tab: "flight", from: "Ahmedabad", to: "Goa" },
  { tab: "train", from: "Mumbai", to: "Bhuj" },
  { tab: "train", from: "Ahmedabad", to: "Bhuj" },
  { tab: "bus", from: "Ahmedabad", to: "Udaipur" },
  { tab: "bus", from: "Bhuj", to: "Ahmedabad" },
];

// ---- Links into the search card (?service=flight&from=AMD&to=BOM&date=2026-12-24) -----------------------------------------------------
// The home page's little search sends its answers to /travel in the address; /travel reads them here and fills the card. Nothing is
// trusted: every value is cut down to what the card could have produced itself, anything else is dropped.

/** What the address may carry besides ?service= / ?package=. All optional. */
export type TravelPrefill = {
  /** A place name ("Ahmedabad") or an airport / station code ("AMD"). */
  from?: string;
  to?: string;
  /** Travel date / check-in, "2026-12-24". */
  date?: string;
  /** Return date / check-out. */
  return?: string;
  /** Holidays: "2027-01". */
  month?: string;
  adults?: number;
  children?: number;
};

const PREFILL_KEYS = ["from", "to", "date", "return", "month", "adults", "children"] as const;

const textParam = (v: unknown): string | undefined => {
  if (typeof v !== "string" && typeof v !== "number") return undefined;
  const t = String(v).replace(/\s+/g, " ").trim();
  return t.length >= 2 && t.length <= 80 ? t : undefined;
};
const isoParam = (v: unknown): string | undefined => {
  if (typeof v !== "string" || !isIso(v)) return undefined;
  const [y, m, d] = v.split("-").map(Number);
  const back = new Date(Date.UTC(y, m - 1, d));
  return back.getUTCFullYear() === y && back.getUTCMonth() === m - 1 && back.getUTCDate() === d ? v : undefined;
};
const countParam = (v: unknown, min: number, max: number): number | undefined => {
  const n = typeof v === "number" ? v : typeof v === "string" && /^\d{1,2}$/.test(v) ? Number(v) : NaN;
  return Number.isInteger(n) && n >= min && n <= max ? n : undefined;
};

/** The valid prefill values of an address' search part (unknown keys and bad values are dropped; {} when there is nothing). */
export function cleanPrefill(search: Record<string, unknown>): TravelPrefill {
  const out: TravelPrefill = {};
  const from = textParam(search.from);
  const to = textParam(search.to);
  const date = isoParam(search.date);
  const ret = isoParam(search.return);
  const month = typeof search.month === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(search.month) ? search.month : undefined;
  const adults = countParam(search.adults, 1, MAX_ADULTS_SEARCH);
  const children = countParam(search.children, 0, MAX_CHILDREN_SEARCH);
  if (from) out.from = from;
  if (to) out.to = to;
  if (date) out.date = date;
  if (ret) out.return = ret;
  if (month) out.month = month;
  if (adults !== undefined) out.adults = adults;
  if (children !== undefined) out.children = children;
  return out;
}

/** A place from the address: a listed name, else an airport / station code, else the text as typed (any town is fine). */
export function pickFromParam(text: string, tab: SearchTab): CityPick | null {
  const byName = findCity(text);
  if (byName) return pickFromOption(byName);
  const byCode = findCityByCode(text, cityModeOf(tab));
  return byCode ? pickFromOption(byCode) : pickFromText(text);
}

/** The prefill as a patch for the card's state: dates in the past and other values the card would refuse are left out. */
export function prefillPatch(tab: SearchTab, p: TravelPrefill, today: string = todayInIndia()): Partial<SearchState> {
  const patch: Partial<SearchState> = {};
  if (tab === "udaipur") return patch;
  if (p.from && tab !== "hotel" && tab !== "holiday") patch.from = pickFromParam(p.from, tab);
  if (p.to) patch.to = pickFromParam(p.to, tab);
  if (p.date && p.date >= today && tab !== "holiday") patch.date = p.date;
  const checkIn = patch.date ?? "";
  if (p.return && (tab === "flight" || tab === "hotel") && p.return >= (checkIn || today) && !(tab === "hotel" && p.return <= checkIn)) {
    patch.returnDate = p.return;
    if (tab === "flight") patch.tripWay = "round-trip";
  }
  if (p.month && tab === "holiday") patch.month = p.month;
  if (p.adults !== undefined) patch.adults = p.adults;
  if (p.children !== undefined) patch.children = p.children;
  return patch;
}

/** The address' search part for the card's current boxes (what the home page's search sends to /travel). */
export function prefillFromState(tab: SearchTab, s: Pick<SearchState, "from" | "to" | "date" | "month" | "adults">): TravelPrefill {
  const mode = cityModeOf(tab);
  const place = (c: CityPick | null) => (c ? cityCode(c, mode) || c.name : "");
  const out: TravelPrefill = {};
  if (tab !== "hotel" && tab !== "holiday" && s.from) out.from = place(s.from);
  if (s.to) out.to = place(s.to);
  if (s.date && tab !== "holiday") out.date = s.date;
  if (tab === "holiday" && s.month) out.month = s.month;
  if (s.adults > 1) out.adults = s.adults;
  return out;
}
