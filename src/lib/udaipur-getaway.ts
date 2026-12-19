// ============================================================================
// UDAIPUR GETAWAY: a TEMPORARY trip on /travel. Everything about it is here: the settings (right below), the rules of the form
// (the same checks run in the browser and on the server), the row that is saved and how the staff screens read it back.
// To remove the feature, set `enabled: false` (or give `ends_on` a last day): the card, the tile, ?service=udaipur and the server all
// switch off together; enquiries that were already received stay where they are.
// ============================================================================
import { z } from "zod";
import { todayInIndia } from "./india-date";
import { PHONE_ERROR, normalizeIndianMobile } from "./phone";

// ---- THE SETTINGS ---------------------------------------------------------------------------------------------------------------
export const UDAIPUR_GETAWAY = {
  /** false = the whole feature is off. */
  enabled: true,
  /** "YYYY-MM-DD": the last day it is shown (India date); from the next day it hides by itself. null = no end date. */
  ends_on: null as string | null,
  /** Rupees per person ("starts from"). Not shown in the iOS app. */
  price_from: 7000,
  /** Only said in the text of the card ("Sirf 50 seats"): no seat counting is done. */
  total_seats: 50,
} as const;
// ---------------------------------------------------------------------------------------------------------------------------------

/** The trip itself (fixed): 2 nights / 3 days, from Ahmedabad to Udaipur. */
export const UDAIPUR_TRIP = { nights: 2, days: 3, fromCity: "Ahmedabad", toCity: "Udaipur", packageSlug: "udaipur-getaway", title: "Udaipur Getaway" } as const;

/** Is it on the site `today` (India date)? */
export const isUdaipurLive = (today: string = todayInIndia()): boolean => UDAIPUR_GETAWAY.enabled && (UDAIPUR_GETAWAY.ends_on === null || today <= UDAIPUR_GETAWAY.ends_on);

export const UDAIPUR_CLOSED_MESSAGE = "Udaipur Getaway abhi bookings ke liye band hai. Kisi aur trip ke liye /travel se enquiry bhejein ya WhatsApp karein.";

/** "₹7,000 per person se shuru". */
export const udaipurPriceLine = (): string => {
  const digits = String(UDAIPUR_GETAWAY.price_from);
  const last3 = digits.slice(-3);
  const rest = digits.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `₹${rest ? `${rest},` : ""}${last3} per person se shuru`;
};

export const TRIP_TYPES = ["stranger", "group", "couple"] as const;
export type TripType = (typeof TRIP_TYPES)[number];
export const isTripType = (v: unknown): v is TripType => typeof v === "string" && (TRIP_TYPES as readonly string[]).includes(v);

export const TRIP_TYPE_LABEL: Record<TripType, { en: string; gu: string; hint: string; hintGu: string }> = {
  stranger: { en: "Stranger", gu: "અજાણ્યા સાથે", hint: "Akele, naye logon ke saath", hintGu: "એકલા, નવા લોકો સાથે" },
  group: { en: "Group", gu: "ગ્રુપ", hint: "Friends / family ka group", hintGu: "મિત્રો / પરિવારનું ગ્રુપ" },
  couple: { en: "Couple", gu: "કપલ", hint: "Couple ya couples", hintGu: "કપલ અથવા કપલ્સ" },
};

export const FOOD_OPTIONS = ["veg", "jain"] as const;
export const FOOD_LABEL: Record<(typeof FOOD_OPTIONS)[number], { en: string; gu: string }> = {
  veg: { en: "Regular Veg", gu: "રેગ્યુલર શાકાહારી" },
  jain: { en: "Jain", gu: "જૈન" },
};
export const OCCUPATIONS = ["student", "job", "business"] as const;
export const OCCUPATION_LABEL: Record<(typeof OCCUPATIONS)[number], { en: string; gu: string }> = {
  student: { en: "Student", gu: "વિદ્યાર્થી" },
  job: { en: "Job", gu: "નોકરી" },
  business: { en: "Business", gu: "ધંધો" },
};
export const OCCASIONS = ["none", "honeymoon", "anniversary", "birthday"] as const;
export const OCCASION_LABEL: Record<(typeof OCCASIONS)[number], { en: string; gu: string }> = {
  none: { en: "None", gu: "કોઈ નહીં" },
  honeymoon: { en: "Honeymoon", gu: "હનીમૂન" },
  anniversary: { en: "Anniversary", gu: "એનિવર્સરી" },
  birthday: { en: "Birthday", gu: "જન્મદિવસ" },
};

export const STRANGER_MIN_AGE = 18;
export const STRANGER_UNDER_AGE_MESSAGE = "Stranger trip sirf 18+ ke liye hai";
export const MAX_ADULTS = 50;
/** The table allows 0 to 10 children (travel_enquiries_children_range). */
export const MAX_CHILDREN = 10;

/** The form as typed: every box is a string; the boxes of the other trip types are simply empty. */
export type UdaipurInput = {
  tripType: string;
  name: string;
  mobile: string;
  food: string;
  notes: string;
  website: string; // hidden trap field for bots
  // stranger
  age: string;
  gender: string;
  occupation: string;
  emergencyContact: string;
  // group
  leaderName: string;
  gents: string;
  ladies: string;
  seniors: string;
  rooms: string;
  // group + couple
  children: string;
  // couple
  partnerName: string;
  couples: string;
  occasion: string;
};

export const emptyUdaipurInput = (): UdaipurInput => ({
  tripType: "", name: "", mobile: "", food: "", notes: "", website: "",
  age: "", gender: "", occupation: "", emergencyContact: "",
  leaderName: "", gents: "", ladies: "", seniors: "", rooms: "",
  children: "0", partnerName: "", couples: "1", occasion: "",
});

export type UdaipurErrors = Partial<Record<keyof UdaipurInput | "adults", string>>;

/** The answers saved in travel_enquiries.details (plain JSON values, so they also travel through server functions). */
export type DetailsJson = Record<string, string | number | boolean | null>;

/** A checked request: what the row needs. `details` is the JSON saved in travel_enquiries.details. */
export type UdaipurData = {
  tripType: TripType;
  name: string;
  mobile: string;
  food: (typeof FOOD_OPTIONS)[number];
  notes: string;
  adults: number;
  children: number;
  details: DetailsJson;
};

const collapse = (s: string) => s.replace(/\s+/g, " ").trim();

const text = (min: number, max: number, message: string) =>
  z.string().transform(collapse).refine((v) => v.length >= min && v.length <= max, message);

const count = (min: number, max: number, message: string) =>
  z
    .string()
    .trim()
    .refine((v) => /^\d{1,3}$/.test(v) && Number(v) >= min && Number(v) <= max, message)
    .transform(Number);

const optionalCount = (min: number, max: number, message: string) =>
  z
    .string()
    .trim()
    .refine((v) => v === "" || (/^\d{1,3}$/.test(v) && Number(v) >= min && Number(v) <= max), message)
    .transform((v) => (v === "" ? null : Number(v)));

const mobileOf = (message: string) =>
  z
    .string()
    .max(30, message)
    .refine((v) => normalizeIndianMobile(v) !== null, message)
    .transform((v) => normalizeIndianMobile(v)!);

/** The boxes every trip type has. */
const commonSchema = z.object({
  name: text(2, 80, "Naam daalo (2 se 80 letters)"),
  mobile: mobileOf(PHONE_ERROR),
  food: z.enum(FOOD_OPTIONS, { message: "Khana chuno: Regular Veg ya Jain" }),
  notes: z.string().trim().max(500, "Notes 500 letters se zyada nahi"),
});

const strangerSchema = z.object({
  age: z
    .string()
    .trim()
    .superRefine((v, ctx) => {
      if (!/^\d{1,3}$/.test(v)) return void ctx.addIssue({ code: "custom", message: "Umar daalo (number)" });
      const n = Number(v);
      if (n < STRANGER_MIN_AGE) ctx.addIssue({ code: "custom", message: STRANGER_UNDER_AGE_MESSAGE });
      else if (n > 100) ctx.addIssue({ code: "custom", message: "Sahi umar daalo" });
    })
    .transform(Number),
  gender: z.enum(["male", "female"], { message: "Gender chuno (Male / Female)" }),
  occupation: z.enum(["", ...OCCUPATIONS], { message: "Kaam chuno" }),
  emergencyContact: mobileOf("Emergency contact number zaroori hai (10 digit)"),
});

const groupSchema = z.object({
  leaderName: text(2, 80, "Group leader ka naam daalo (2 se 80 letters)"),
  gents: count(0, MAX_ADULTS, `Gents: 0 se ${MAX_ADULTS} ke beech`),
  ladies: count(0, MAX_ADULTS, `Ladies: 0 se ${MAX_ADULTS} ke beech`),
  children: count(0, MAX_CHILDREN, `Bachche: 0 se ${MAX_CHILDREN} (5-12 saal)`),
  seniors: z.enum(["yes", "no"], { message: "Senior citizen: Haan ya Nahi chuno" }),
  rooms: optionalCount(1, MAX_ADULTS, `Rooms: 1 se ${MAX_ADULTS} ke beech`),
});

const coupleSchema = z.object({
  partnerName: text(2, 80, "Partner ka naam daalo (2 se 80 letters)"),
  couples: count(1, 10, "Kitne couples: 1 se 10"),
  children: count(0, MAX_CHILDREN, `Bachche: 0 se ${MAX_CHILDREN}`),
  occasion: z.enum(["", ...OCCASIONS], { message: "Occasion chuno" }),
});

/**
 * Checks the form with the schema of the chosen trip type. `errors` is empty when it is fine and `data` is then the checked request.
 * The browser and the server both call exactly this.
 */
export function validateUdaipurForm(input: UdaipurInput): { errors: UdaipurErrors; data: UdaipurData | null } {
  const errors: UdaipurErrors = {};
  const addIssues = (issues: readonly { path: readonly PropertyKey[]; message: string }[]) => {
    for (const issue of issues) {
      const key = (issue.path[0] as keyof UdaipurInput | undefined) ?? "tripType";
      if (!errors[key]) errors[key] = issue.message;
    }
  };

  if (!isTripType(input.tripType)) return { errors: { tripType: "Pehle trip type chuno: Stranger, Group ya Couple" }, data: null };
  const tripType = input.tripType;

  const common = commonSchema.safeParse(input);
  if (!common.success) addIssues(common.error.issues);

  let adults = 0;
  let children = 0;
  let details: UdaipurData["details"] = {};

  if (tripType === "stranger") {
    const r = strangerSchema.safeParse(input);
    if (!r.success) addIssues(r.error.issues);
    else if (common.success) {
      if (r.data.emergencyContact === common.data.mobile) errors.emergencyContact = "Emergency contact apne number se alag hona chahiye";
      adults = 1;
      details = { age: r.data.age, gender: r.data.gender, occupation: r.data.occupation || null, emergency_contact: r.data.emergencyContact };
    }
  } else if (tripType === "group") {
    // The leader defaults to the name above.
    const r = groupSchema.safeParse({ ...input, leaderName: collapse(input.leaderName) || collapse(input.name) });
    if (!r.success) addIssues(r.error.issues);
    else {
      adults = r.data.gents + r.data.ladies;
      children = r.data.children;
      if (adults < 1) errors.gents = "Kam se kam 1 gent ya 1 lady chahiye";
      else if (adults > MAX_ADULTS) errors.gents = `Ek booking mein ${MAX_ADULTS} se zyada adults nahi (abhi ${adults})`;
      details = { leader_name: r.data.leaderName, gents: r.data.gents, ladies: r.data.ladies, children_5_12: r.data.children, seniors: r.data.seniors === "yes", rooms: r.data.rooms };
    }
  } else {
    const r = coupleSchema.safeParse(input);
    if (!r.success) addIssues(r.error.issues);
    else {
      adults = r.data.couples * 2;
      children = r.data.children;
      details = { partner_name: r.data.partnerName, couples: r.data.couples, children: r.data.children, occasion: r.data.occasion || null };
    }
  }

  if (Object.keys(errors).length > 0 || !common.success) return { errors, data: null };
  return {
    errors,
    data: {
      tripType,
      name: common.data.name,
      mobile: common.data.mobile,
      food: common.data.food,
      notes: common.data.notes,
      adults,
      children,
      details: { program: UDAIPUR_TRIP.packageSlug, food: common.data.food, ...details },
    },
  };
}

/** The first complaint as one sentence (the server uses it as its error message). */
export const firstUdaipurError = (errors: UdaipurErrors): string => Object.values(errors)[0] ?? "Please check the form";

// ---- The row that is saved --------------------------------------------------------------------------------------------------------

export type UdaipurRowOptions = {
  userId: string | null;
  refCode: string;
  /** The id of the published "udaipur-getaway" package, when there is one. */
  packageId: string | null;
  /** false = the columns trip_type / details do not exist yet (SQL not run): the answers go into the notes as a short text. */
  tripColumns: boolean;
  /** true = the table still needs a travel date: put today's date (India) there instead of leaving it empty. */
  datePlaceholder: string | null;
  /** true = the old limit of 20 adults is still in the table: save 20 and say the real number in the notes. */
  capAdults: boolean;
};

const joinText = (parts: (string | null | undefined | false)[]) => parts.filter(Boolean).join(" | ");

/** The answers as one short line (used when the columns do not exist yet). Never longer than ~300 letters. */
export function udaipurSummaryLine(d: UdaipurData): string {
  const x = d.details as Record<string, string | number | boolean | null>;
  const food = FOOD_LABEL[d.food].en;
  if (d.tripType === "stranger") {
    return joinText(["Udaipur Getaway", "Stranger", `Age ${x.age}, ${x.gender === "female" ? "Female" : "Male"}${x.occupation ? `, ${OCCUPATION_LABEL[x.occupation as (typeof OCCUPATIONS)[number]].en}` : ""}`, food, `Emergency ${x.emergency_contact}`]);
  }
  if (d.tripType === "group") {
    return joinText(["Udaipur Getaway", "Group", `Leader ${x.leader_name}`, `${x.gents} gents + ${x.ladies} ladies = ${d.adults} adults, ${d.children} kids (5-12)`, `Seniors: ${x.seniors ? "yes" : "no"}`, x.rooms ? `Rooms ~${x.rooms}` : null, food]);
  }
  return joinText(["Udaipur Getaway", "Couple", `Partner ${x.partner_name}`, `${x.couples} couple(s) = ${d.adults} adults, ${d.children} kids`, x.occasion ? OCCASION_LABEL[x.occasion as (typeof OCCASIONS)[number]].en : null, food]);
}

/**
 * The notes column (500 letters at most). Normally just what the visitor wrote. Without the new columns the short summary of the
 * answers goes in front; with only a placeholder date or a capped adult count a short remark does.
 */
export function udaipurNotes(d: UdaipurData, summary: boolean, remark?: string): string | null {
  const head = (summary ? joinText([udaipurSummaryLine(d), remark]) : (remark ?? "")).slice(0, 330);
  if (!head) return d.notes || null;
  const room = 500 - head.length - 3;
  return `${head}${d.notes && room > 0 ? ` | ${d.notes.slice(0, room)}` : ""}`.slice(0, 500);
}

/** The travel_enquiries row of a checked Udaipur request. */
export function toUdaipurDbRow(d: UdaipurData, o: UdaipurRowOptions) {
  const remark = [o.capAdults ? `REAL ADULTS: ${d.adults}` : null, o.datePlaceholder ? "Date not fixed yet" : null].filter(Boolean).join(" | ") || undefined;
  return {
    ref_code: o.refCode,
    user_id: o.userId,
    name: d.name,
    mobile: d.mobile,
    service: "holiday" as const,
    from_city: UDAIPUR_TRIP.fromCity,
    to_city: UDAIPUR_TRIP.toCity,
    travel_date: o.datePlaceholder,
    return_date: null,
    adults: o.capAdults ? Math.min(d.adults, 20) : d.adults,
    children: d.children,
    travel_class: null,
    notes: udaipurNotes(d, !o.tripColumns, remark),
    ...(o.tripColumns ? { trip_type: d.tripType, details: d.details } : {}),
    ...(o.packageId ? { package_id: o.packageId } : {}),
  };
}

// ---- Reading it back (staff screens, CSV) ---------------------------------------------------------------------------------------------

export type DetailLine = { label: string; value: string };

const FOOD_TEXT = (v: unknown) => (v === "veg" || v === "jain" ? FOOD_LABEL[v].en : String(v ?? ""));

/** The saved JSON as a clean list "Label: value" (unknown / missing answers are left out). */
export function udaipurDetailLines(tripType: TripType | null, details: Record<string, unknown> | null | undefined): DetailLine[] {
  if (!tripType || !details) return [];
  const d = details;
  const lines: DetailLine[] = [];
  const add = (label: string, value: unknown) => {
    if (value === null || value === undefined || value === "") return;
    lines.push({ label, value: String(value) });
  };
  if (tripType === "stranger") {
    add("Age", d.age);
    add("Gender", d.gender === "female" ? "Female" : d.gender === "male" ? "Male" : d.gender);
    add("Work", typeof d.occupation === "string" && d.occupation in OCCUPATION_LABEL ? OCCUPATION_LABEL[d.occupation as (typeof OCCUPATIONS)[number]].en : d.occupation);
    add("Emergency contact", d.emergency_contact);
  } else if (tripType === "group") {
    add("Group leader", d.leader_name);
    add("Gents", d.gents);
    add("Ladies", d.ladies);
    add("Children (5-12)", d.children_5_12);
    add("Senior citizens", d.seniors === true ? "Yes" : d.seniors === false ? "No" : d.seniors);
    add("Rooms (approx)", d.rooms);
  } else {
    add("Partner", d.partner_name);
    add("Couples", d.couples);
    add("Children", d.children);
    add("Occasion", typeof d.occasion === "string" && d.occasion in OCCASION_LABEL ? OCCASION_LABEL[d.occasion as (typeof OCCASIONS)[number]].en : d.occasion);
  }
  add("Food", FOOD_TEXT(d.food));
  return lines;
}

/** One cell for the CSV: "Age: 24; Gender: Male; ...". */
export const udaipurDetailsCsv = (tripType: TripType | null, details: Record<string, unknown> | null | undefined): string =>
  udaipurDetailLines(tripType, details).map((l) => `${l.label}: ${l.value}`).join("; ");

/** The message of the success screen's "WhatsApp us now" button. */
export function udaipurWhatsappText(d: UdaipurData, ref: string): string {
  return [
    `Hi Kutchi Hub, I just sent a seat request for Udaipur Getaway (Ref ${ref}).`,
    `Trip: ${TRIP_TYPE_LABEL[d.tripType].en}`,
    `Name: ${d.name}`,
    `Mobile: ${d.mobile}`,
    `Adults: ${d.adults}, Children: ${d.children}`,
  ].join("\n");
}
