// Travel Booking enquiries: the rules shared by the public form (browser), the server function and the admin screen.
// Pure functions (no database, no React), so the browser and the server always apply exactly the same checks.
//
// How it works: nothing is sold or paid on the site. A visitor sends an enquiry, the Kutchi Hub team books the ticket by hand
// and calls back. The rows live in public.travel_enquiries (supabase/sql/travel_enquiries.sql).
import { z } from "zod";
import { csvCell } from "./quick-add";
import { todayInIndia } from "./india-date";
import { normalizeIndianMobile, PHONE_ERROR } from "./phone";
import { isTripType, TRIP_TYPE_LABEL, udaipurDetailLines, type DetailLine, type DetailsJson, type TripType } from "./udaipur-getaway";

export const TRAVEL_SERVICES = ["train", "flight", "bus", "hotel", "holiday"] as const;
export type TravelService = (typeof TRAVEL_SERVICES)[number];

export const TRAVEL_STATUSES = ["new", "contacted", "quoted", "booked", "cancelled"] as const;
export type TravelStatus = (typeof TRAVEL_STATUSES)[number];

export const isTravelService = (v: unknown): v is TravelService => typeof v === "string" && (TRAVEL_SERVICES as readonly string[]).includes(v);

/** English + Gujarati names of the services (the page shows both). */
export const SERVICE_LABEL: Record<TravelService, { en: string; gu: string }> = {
  train: { en: "Train", gu: "ટ્રેન" },
  flight: { en: "Flight", gu: "ફ્લાઇટ" },
  bus: { en: "Bus", gu: "બસ" },
  hotel: { en: "Hotel", gu: "હોટેલ" },
  holiday: { en: "Holiday Package", gu: "હોલિડે પેકેજ" },
};

/** The choices of the optional "Class / preference" box. A service that is not listed gets a free-text box. */
export const CLASS_OPTIONS: Partial<Record<TravelService, readonly string[]>> = {
  train: ["Sleeper", "3AC", "2AC", "1AC"],
  flight: ["Economy", "Business"],
  bus: ["Seater", "Sleeper", "AC"],
};

export const STATUS_LABEL: Record<TravelStatus, string> = {
  new: "New",
  contacted: "Contacted",
  quoted: "Quoted",
  booked: "Booked",
  cancelled: "Cancelled",
};

/** What the customer sees in "My travel enquiries" (plain words, no internal jargon). */
export const STATUS_LABEL_CUSTOMER: Record<TravelStatus, string> = {
  new: "Received",
  contacted: "We called you",
  quoted: "Quote shared",
  booked: "Booked",
  cancelled: "Cancelled",
};

export const TRAVEL_NOT_READY_MESSAGE = "We could not take your enquiry right now. Please WhatsApp or call us and we will book it for you.";
export const TRAVEL_RATE_LIMIT_MESSAGE = "You have sent several enquiries already. Our team will call you soon; to add more, please WhatsApp us.";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
/** A real calendar date written as YYYY-MM-DD ("2026-02-31" is not one). */
export function isRealDate(v: string): boolean {
  if (!DATE_RE.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

/** Flights, trains and buses are from + to. A hotel has one city only (saved as "to"); a holiday has a destination (and, if the visitor says, a starting city). */
export const needsFromCity = (service: TravelService) => service === "flight" || service === "train" || service === "bus";

/**
 * The table wants a from city for everything but a hotel (travel_enquiries_cities_chk), and a holiday search has only a destination:
 * when the visitor did not say where they start, this is saved instead (the staff screens show "Holiday in Goa").
 */
export const NO_FROM_CITY = "Not given";

const collapse = (s: string) => s.replace(/\s+/g, " ").trim();

const shortText = (max: number) => z.string().transform(collapse).pipe(z.string().max(max, "Too long")).optional();

/**
 * The extra answers of the new search card, saved in travel_enquiries.details (jsonb). Only these keys are kept (anything else a
 * browser or a bot sends is dropped), each one short, so the 4000-byte limit of the column can never be reached.
 */
export const TRIP_WAYS = ["one-way", "round-trip"] as const;
export const travelDetailsSchema = z.object({
  trip_way: z.enum(TRIP_WAYS).optional(),
  infants: z.number().int().min(0).max(9).optional(),
  rooms: z.number().int().min(1).max(9).optional(),
  special_fare: shortText(40),
  quota: shortText(40),
  preference: shortText(40),
  budget: shortText(40),
  month: shortText(20),
  trip_for: shortText(40),
  from_code: shortText(8),
  to_code: shortText(8),
});
export type TravelDetails = z.infer<typeof travelDetailsSchema>;

/**
 * One schema for the browser form and the server. `today` is passed in so tests (and the form at midnight) are exact;
 * it defaults to today's date in India.
 */
export function travelEnquirySchema(today: string = todayInIndia()) {
  return z
    .object({
      name: z.string().transform(collapse).pipe(z.string().min(2, "Please enter your name").max(80, "Name is too long")),
      mobile: z
        .string()
        .max(30, PHONE_ERROR)
        .refine((v) => normalizeIndianMobile(v) !== null, PHONE_ERROR),
      service: z.enum(TRAVEL_SERVICES, { message: "Please choose a service" }),
      fromCity: z.string().transform(collapse).pipe(z.string().max(80, "City name is too long")).default(""),
      toCity: z.string().transform(collapse).pipe(z.string().max(80, "City name is too long")).default(""),
      // Only a holiday may have no date at all (the visitor picks a month, or "flexible"): see superRefine.
      travelDate: z.string().default(""),
      returnDate: z.string().default("").refine((v) => v === "" || isRealDate(v), "Please choose a valid return date"),
      adults: z.coerce.number({ message: "Adults: 1 to 20" }).int("Adults: 1 to 20").min(1, "Adults: 1 to 20").max(20, "Adults: 1 to 20"),
      children: z.coerce.number({ message: "Children: 0 to 10" }).int("Children: 0 to 10").min(0, "Children: 0 to 10").max(10, "Children: 0 to 10"),
      travelClass: z.string().transform(collapse).pipe(z.string().max(40, "Too long (40 letters at most)")).default(""),
      notes: z.string().trim().max(500, "Notes can be 500 letters at most").default(""),
      // The holiday package the enquiry is about (the "Enquire now" button of a package page). Empty = none. The server checks it.
      details: travelDetailsSchema.default({}),
      packageId: z.string().default("").refine((v) => v === "" || /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v), "Invalid package"),
      // A hidden box real visitors never see: a bot that fills every field fills this one too.
      website: z.string().max(200).default(""),
    })
    .superRefine((v, ctx) => {
      const need = (path: "fromCity" | "toCity", message: string) => {
        if (v[path].length < 2) ctx.addIssue({ code: "custom", path: [path], message });
      };
      if (v.service === "hotel") need("toCity", "Please enter the hotel city");
      else if (v.service === "holiday") need("toCity", "Please enter the holiday destination");
      else {
        need("fromCity", "Please enter the city you travel from");
        need("toCity", "Please enter the city you travel to");
        if (v.fromCity.length >= 2 && v.fromCity.toLowerCase() === v.toCity.toLowerCase()) {
          ctx.addIssue({ code: "custom", path: ["toCity"], message: "From and To cannot be the same city" });
        }
      }
      const dateOptional = v.service === "holiday" && v.travelDate === "";
      if (!dateOptional && !isRealDate(v.travelDate)) {
        ctx.addIssue({ code: "custom", path: ["travelDate"], message: "Please choose the travel date" });
      }
      if (isRealDate(v.travelDate) && v.travelDate < today) {
        ctx.addIssue({ code: "custom", path: ["travelDate"], message: "The travel date cannot be in the past" });
      }
      if (v.returnDate && isRealDate(v.returnDate) && isRealDate(v.travelDate) && v.returnDate < v.travelDate) {
        ctx.addIssue({ code: "custom", path: ["returnDate"], message: "The return date cannot be before the travel date" });
      }
      if (v.service === "hotel" && v.returnDate && isRealDate(v.returnDate) && isRealDate(v.travelDate) && v.returnDate <= v.travelDate) {
        ctx.addIssue({ code: "custom", path: ["returnDate"], message: "Check-out must be after check-in" });
      }
      if (v.service === "flight" && v.details.trip_way === "round-trip" && !v.returnDate) {
        ctx.addIssue({ code: "custom", path: ["returnDate"], message: "Please choose the return date" });
      }
      if (v.details.infants !== undefined && v.details.infants > v.adults) {
        ctx.addIssue({ code: "custom", path: ["adults"], message: "Infants cannot be more than adults" });
      }
    });
}

export type TravelEnquiryInput = z.input<ReturnType<typeof travelEnquirySchema>>;
export type TravelEnquiryParsed = z.output<ReturnType<typeof travelEnquirySchema>>;
export type TravelFieldErrors = Partial<Record<keyof TravelEnquiryInput, string>>;

/** Checks the form: `errors` is empty when it is fine, and `data` is then the cleaned enquiry (mobile = bare 10 digits). */
export function validateTravelForm(
  input: TravelEnquiryInput,
  today?: string,
): { errors: TravelFieldErrors; data: TravelEnquiryParsed | null } {
  const r = travelEnquirySchema(today).safeParse(input);
  if (r.success) return { errors: {}, data: { ...r.data, mobile: normalizeIndianMobile(r.data.mobile)! } };
  const errors: TravelFieldErrors = {};
  for (const issue of r.error.issues) {
    const key = issue.path[0] as keyof TravelEnquiryInput | undefined;
    if (key && !errors[key]) errors[key] = issue.message;
  }
  return { errors, data: null };
}

/** The first complaint as one sentence (the server uses it as its error message). */
export function firstTravelError(input: unknown, today?: string): string | null {
  const r = travelEnquirySchema(today).safeParse(input);
  return r.success ? null : (r.error.issues[0]?.message ?? "Please check the form");
}

/** The database row for a checked enquiry (a hotel keeps its city in to_city and has no from_city). */
export function toDbRow(d: TravelEnquiryParsed, refCode: string, userId: string | null, packageId: string | null = null) {
  return {
    // package_id is only sent when there is one (and the server has checked it), so the form also works before the column exists.
    ...(packageId ? { package_id: packageId } : {}),
    ref_code: refCode,
    user_id: userId,
    name: d.name,
    mobile: d.mobile,
    service: d.service,
    from_city: d.service === "hotel" ? null : d.fromCity || (d.service === "holiday" ? NO_FROM_CITY : d.fromCity),
    to_city: d.toCity,
    travel_date: d.travelDate || null,
    return_date: d.returnDate || null,
    adults: d.adults,
    children: d.children,
    travel_class: d.travelClass || null,
    notes: d.notes || null,
    // The extra answers (trip way, infants, quota, ...). Only sent when there are some, so the row is the same as before for a plain enquiry.
    ...(compactDetails(d.details) ? { details: compactDetails(d.details) } : {}),
  };
}

/** The details without empty answers, or null when nothing is left. */
export function compactDetails(d: TravelDetails | DetailsJson | null | undefined): DetailsJson | null {
  if (!d) return null;
  const out: DetailsJson = {};
  for (const [k, v] of Object.entries(d)) {
    if (v === undefined || v === "" || v === null) continue;
    out[k] = v as string | number | boolean;
  }
  return Object.keys(out).length ? out : null;
}

/** "TRV-4821". Four digits first; a longer one on a retry after a clash (the column is unique). */
export function makeRefCode(attempt = 0): string {
  const digits = 4 + Math.min(Math.max(attempt, 0), 2);
  const min = 10 ** (digits - 1);
  const span = 9 * min;
  const buf = new Uint32Array(1);
  globalThis.crypto.getRandomValues(buf);
  return `TRV-${min + (buf[0] % span)}`;
}

/** The fields the messages and the CSV need, whether the enquiry just came from the form or from the database. */
export type TravelSummary = {
  name: string;
  mobile: string;
  service: TravelService;
  fromCity: string | null;
  toCity: string | null;
  /** Empty for the Udaipur Getaway (its batch date is not fixed). */
  travelDate: string | null;
  returnDate: string | null;
  adults: number;
  children: number;
  travelClass: string | null;
  notes: string | null;
  /** The extra answers of the search card (trip way, infants, quota, ...), when there are some. */
  details?: DetailsJson | null;
};

export type TravelEnquiryRow = TravelSummary & {
  id: string;
  refCode: string;
  createdAt: string;
  status: TravelStatus;
  adminNotes: string | null;
  /** The name of the holiday package the enquiry is about (staff screens only); null / missing for a normal enquiry. */
  packageTitle?: string | null;
  /** Udaipur Getaway only (needs supabase/pending/udaipur-getaway/): which kind of trip, and the extra answers of the form. */
  tripType?: TripType | null;
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2026-12-24" -> "24 Dec 2026". */
export function prettyDate(v: string | null | undefined): string {
  if (!v || !isRealDate(v.slice(0, 10))) return v ?? "";
  const [y, m, d] = v.slice(0, 10).split("-").map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

/** "Ahmedabad → Mumbai", or "Hotel in Goa". */
export function routeText(s: Pick<TravelSummary, "service" | "fromCity" | "toCity">): string {
  if (s.service === "hotel") return `Hotel in ${s.toCity ?? "-"}`;
  if (s.service === "holiday" && (!s.fromCity || s.fromCity === NO_FROM_CITY)) return `Holiday in ${s.toCity ?? "-"}`;
  return `${s.fromCity ?? "-"} → ${s.toCity ?? "-"}`;
}

export function paxText(adults: number, children: number): string {
  const a = `${adults} adult${adults === 1 ? "" : "s"}`;
  return children > 0 ? `${a}, ${children} child${children === 1 ? "" : "ren"}` : a;
}

/** The dates line: "24 Dec 2026 → 28 Dec 2026" (a hotel says check-in / check-out). */
export function datesText(s: Pick<TravelSummary, "service" | "travelDate" | "returnDate">): string {
  if (!s.travelDate) return "Date: to be fixed";
  const out = prettyDate(s.travelDate);
  if (!s.returnDate) return out;
  return s.service === "hotel" ? `${out} to ${prettyDate(s.returnDate)}` : `${out} → ${prettyDate(s.returnDate)}`;
}

// ---- The extra answers of the search card (details jsonb), as clean "Label: value" lines ----------------------------------------------

const DETAIL_VALUE: Record<string, (v: unknown) => string> = {
  trip_way: (v) => (v === "round-trip" ? "Round-trip" : v === "one-way" ? "One-way" : String(v)),
};
const EXTRA_DETAIL_LABELS: readonly (readonly [string, string])[] = [
  ["trip_way", "Trip"],
  ["infants", "Infants"],
  ["special_fare", "Special fare"],
  ["quota", "Quota"],
  ["rooms", "Rooms"],
  ["preference", "Preference"],
  ["budget", "Budget"],
  ["month", "Month"],
  ["trip_for", "Trip for"],
];

/** The saved details of a normal (non-Udaipur) enquiry as a list: "Trip: Round-trip", "Infants: 1", "Quota: Tatkal" ... Empty answers are left out. */
export function extraDetailLines(details: Record<string, unknown> | null | undefined): DetailLine[] {
  if (!details) return [];
  const lines: DetailLine[] = [];
  for (const [key, label] of EXTRA_DETAIL_LABELS) {
    const v = details[key];
    if (v === null || v === undefined || v === "" || (key === "infants" && v === 0)) continue;
    lines.push({ label, value: (DETAIL_VALUE[key] ?? String)(v) });
  }
  const from = details.from_code;
  const to = details.to_code;
  if (typeof from === "string" && from && typeof to === "string" && to) lines.push({ label: "Codes", value: `${from} → ${to}` });
  return lines;
}

/** The details list of any enquiry: the Udaipur answers for an Udaipur request, the search-card answers for every other. */
export const enquiryDetailLines = (r: { tripType?: TripType | null; details?: Record<string, unknown> | null }): DetailLine[] =>
  r.tripType ? udaipurDetailLines(r.tripType, r.details) : extraDetailLines(r.details);

export const enquiryDetailsCsv = (r: { tripType?: TripType | null; details?: Record<string, unknown> | null }): string =>
  enquiryDetailLines(r).map((l) => `${l.label}: ${l.value}`).join("; ");

function detailLines(s: TravelSummary): string[] {
  const extra = extraDetailLines(s.details);
  const hasMonth = extra.some((l) => l.label === "Month");
  return [
    `Service: ${SERVICE_LABEL[s.service].en}`,
    s.service === "hotel" ? `Hotel city: ${s.toCity ?? "-"}` : `Route: ${routeText(s)}`,
    ...(s.travelDate ? [`${s.service === "hotel" ? "Check-in / out" : "Date"}: ${datesText(s)}`] : hasMonth ? [] : ["Date: to be fixed"]),
    `Passengers: ${paxText(s.adults, s.children)}`,
    ...(s.travelClass ? [`Class: ${s.travelClass}`] : []),
    ...extra.map((l) => `${l.label}: ${l.value}`),
    ...(s.notes ? [`Notes: ${s.notes}`] : []),
    `Name: ${s.name}`,
    `Mobile: ${s.mobile}`,
  ];
}

/** The message the customer sends from the success screen ("WhatsApp us now"), with the enquiry in it. */
export function customerWhatsappText(s: TravelSummary, ref: string): string {
  return [`Hi Kutchi Hub, I just sent a travel enquiry (Ref ${ref}).`, ...detailLines(s)].join("\n");
}

/** The short message of the "Prefer WhatsApp? Chat now" button at the top (no form filled yet). */
export function chatNowText(service: TravelService | null): string {
  return service
    ? `Hi Kutchi Hub, I want to book a ${SERVICE_LABEL[service].en.toLowerCase()}. Please help me.`
    : "Hi Kutchi Hub, I want to book a ticket / hotel / holiday package. Please help me.";
}

/** The polite first reply the admin sends to a customer from the admin screen. */
export function adminReplyText(r: TravelEnquiryRow): string {
  const what = r.tripType ? `Udaipur Getaway (${TRIP_TYPE_LABEL[r.tripType].en}) seat request` : `${SERVICE_LABEL[r.service].en.toLowerCase()} enquiry`;
  return [
    `Hello ${r.name}, this is Kutchi Hub Travel. Thank you for your ${what} (Ref ${r.refCode}).`,
    `${routeText(r)}, ${datesText(r)}, ${paxText(r.adults, r.children)}.`,
    "We are checking the best options for you and will share them shortly. Please tell us if you want to change anything.",
  ].join("\n");
}

/** Everything about one enquiry as plain text (the admin "Copy details" button). */
export function copyDetailsText(r: TravelEnquiryRow): string {
  return [
    `Ref: ${r.refCode}`,
    `Received: ${new Date(r.createdAt).toISOString().slice(0, 16).replace("T", " ")} UTC`,
    ...(r.packageTitle ? [`Package: ${r.packageTitle}`] : []),
    ...(r.tripType ? [`Trip: Udaipur Getaway (${TRIP_TYPE_LABEL[r.tripType].en})`, ...udaipurDetailLines(r.tripType, r.details).map((l) => `${l.label}: ${l.value}`)] : []),
    // A normal enquiry: its search-card answers come with detailLines below.
    ...detailLines(r.tripType ? { ...r, details: null } : r),
    `Status: ${STATUS_LABEL[r.status]}`,
    ...(r.adminNotes ? [`Admin notes: ${r.adminNotes}`] : []),
  ].join("\n");
}

/** "5 min ago", "3 h ago", "2 days ago". */
export function timeAgo(iso: string, now: number = Date.now()): string {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 60) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.floor(h / 24);
  return d < 30 ? `${d} day${d === 1 ? "" : "s"} ago` : prettyDate(iso.slice(0, 10));
}

export const TRAVEL_CSV_HEADER = ["Ref", "Received (UTC)", "Name", "Mobile", "Service", "From", "To", "Travel date", "Return date", "Adults", "Children", "Class", "Notes", "Status", "Admin notes", "Package", "Trip type", "Details"];

/** The enquiries as CSV text (UTF-8 BOM is added by the download code), newest first: ready to import into a CRM. */
export function buildTravelCsv(rows: readonly TravelEnquiryRow[]): string {
  const sorted = [...rows].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const lines = sorted.map((r) =>
    [
      r.refCode,
      r.createdAt.slice(0, 19).replace("T", " "),
      r.name,
      r.mobile,
      SERVICE_LABEL[r.service].en,
      r.fromCity,
      r.toCity,
      r.travelDate,
      r.returnDate,
      String(r.adults),
      String(r.children),
      r.travelClass,
      r.notes,
      STATUS_LABEL[r.status],
      r.adminNotes,
      r.packageTitle ?? null,
      r.tripType ? TRIP_TYPE_LABEL[r.tripType].en : null,
      enquiryDetailsCsv(r) || null,
    ]
      .map(csvCell)
      .join(","),
  );
  return [TRAVEL_CSV_HEADER.join(","), ...lines].join("\r\n") + "\r\n";
}

/** A database row (snake_case) as the app's row type. */
export type TravelDbRow = {
  id: string;
  ref_code: string;
  created_at: string;
  name: string;
  mobile: string;
  service: TravelService;
  from_city: string | null;
  to_city: string | null;
  travel_date: string | null;
  return_date: string | null;
  adults: number;
  children: number;
  travel_class: string | null;
  notes: string | null;
  status: TravelStatus;
  admin_notes?: string | null;
  /** Staff reads only (needs supabase/pending/travel-packages/03): the package link and its name (PostgREST embed). */
  package_id?: string | null;
  travel_packages?: { title: string } | { title: string }[] | null;
  /** Staff reads only (needs supabase/pending/udaipur-getaway/): the Udaipur Getaway trip type and answers. */
  trip_type?: string | null;
  details?: DetailsJson | null;
};

export const fromDbRow = (r: TravelDbRow): TravelEnquiryRow => ({
  id: r.id,
  refCode: r.ref_code,
  createdAt: r.created_at,
  name: r.name,
  mobile: r.mobile,
  service: r.service,
  fromCity: r.from_city,
  toCity: r.to_city,
  travelDate: r.travel_date,
  returnDate: r.return_date,
  adults: r.adults,
  children: r.children,
  travelClass: r.travel_class,
  notes: r.notes,
  status: r.status,
  adminNotes: r.admin_notes ?? null,
  packageTitle: (Array.isArray(r.travel_packages) ? r.travel_packages[0]?.title : r.travel_packages?.title) ?? null,
  tripType: isTripType(r.trip_type) ? r.trip_type : null,
  details: r.details && typeof r.details === "object" ? r.details : null,
});
