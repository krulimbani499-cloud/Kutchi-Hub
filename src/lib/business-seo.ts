// Everything the business page (/business/$slug) says about itself to search engines AND to visitors, built from the listing's own
// data: the <title> and meta description, the JSON-LD (LocalBusiness + BreadcrumbList + FAQPage), the intro paragraph, the FAQ and the
// phone / hours formatting. The page head (server-rendered) and the visible content both call these, so the two always agree.
// Nothing here is specific to one business: a missing field simply drops its sentence, question or property.
import { SITE_NAME, breadcrumbLd, faqLd } from "./seo";
import { citySlug, comboPath, fitTitle, openingHoursSpecs } from "./seo-landing";
import { shiftMinutes, splitShift } from "./business-hours";
import { parseRichText } from "./rich-text";
import { indianE164, indianNumberDigits, telHref } from "./phone";

export type SeoBusiness = {
  name: string;
  slug?: string | null;
  description?: string | null;
  address?: string | null;
  area?: string | null;
  city?: string | null;
  state?: string | null;
  pincode?: string | null;
  phone?: string | null;
  phone_secondary?: string | null;
  email?: string | null;
  website?: string | null;
  instagram_url?: string | null;
  facebook_url?: string | null;
  youtube_url?: string | null;
  google_maps_url?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  hours?: unknown;
  price_range?: string | null;
  verified?: boolean | null;
  categories?: { name?: string | null; slug?: string | null } | null;
};

const clean = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();

// ---------------------------------------------------------------- phone

/** "9825020630", "+91 98250-20630", "098250 20630" -> "+91 98250 20630". Anything that is not an Indian number is shown as typed. */
export function formatPhone(raw: string | null | undefined): string {
  const value = clean(raw);
  const n = indianNumberDigits(value);
  return n ? `+91 ${n.slice(2, 7)} ${n.slice(7)}` : value;
}

/** "+919825020630" (for structured data); null when the number is not an Indian number. */
export function phoneE164(raw: string | null | undefined): string | null {
  return indianE164(clean(raw));
}

/** tel: link with the +91 country code ("tel:+919825020630"). */
export function phoneHref(raw: string | null | undefined): string {
  return telHref(clean(raw));
}

// ---------------------------------------------------------------- opening hours

const DAY_KEYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
const DAY_NAMES: Record<(typeof DAY_KEYS)[number], string> = {
  mon: "Monday",
  tue: "Tuesday",
  wed: "Wednesday",
  thu: "Thursday",
  fri: "Friday",
  sat: "Saturday",
  sun: "Sunday",
};

const time12 = (mins: number) => {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};

/** "09:00-20:00" / "9am - 8pm" -> "9:00 AM – 8:00 PM"; several shifts stay separate ("9:00 AM – 1:00 PM, 4:00 PM – 8:00 PM"). */
export function formatHours(text: string | null | undefined): string {
  const value = clean(text);
  if (!value) return "";
  if (/^closed$/i.test(value)) return "Closed";
  if (/^(24\s*hours?|24\/7|open\s*24)/i.test(value)) return "Open 24 hours";
  const shifts: string[] = [];
  for (const shift of value.split(",")) {
    const ends = splitShift(shift);
    const range = ends ? shiftMinutes(ends[0], ends[1]) : null;
    if (!range) return value; // not a time range: shown as the owner typed it
    shifts.push(`${time12(range[0])} – ${time12(range[1] % 1440)}`);
  }
  return shifts.join(", ");
}

/** True when the listing has opening hours for at least one day. */
export function hasHours(hours: unknown): boolean {
  if (!hours || typeof hours !== "object" || Array.isArray(hours)) return false;
  return Object.values(hours as Record<string, unknown>).some((v) => typeof v === "string" && v.trim() !== "");
}

/** "Monday to Saturday: 9:00 AM – 8:00 PM; Sunday: Closed" (days in a row with the same hours are joined). */
export function hoursSummary(hours: unknown): string {
  if (!hasHours(hours)) return "";
  const map = hours as Record<string, unknown>;
  const perDay = DAY_KEYS.map((k) => {
    const raw = typeof map[k] === "string" ? (map[k] as string) : "";
    return { key: k, text: raw.trim() ? formatHours(raw) : "Closed" };
  });
  const runs: Array<{ days: (typeof DAY_KEYS)[number][]; text: string }> = [];
  for (const d of perDay) {
    const last = runs[runs.length - 1];
    if (last && last.text === d.text) last.days.push(d.key);
    else runs.push({ days: [d.key], text: d.text });
  }
  return runs
    .map((r) => {
      const first = DAY_NAMES[r.days[0]];
      const last = DAY_NAMES[r.days[r.days.length - 1]];
      const label = r.days.length === 1 ? first : r.days.length === 2 ? `${first} and ${last}` : `${first} to ${last}`;
      return `${label}: ${r.text}`;
    })
    .join("; ");
}

// ---------------------------------------------------------------- words

const sayList = (items: string[]) => {
  if (items.length <= 1) return items[0] ?? "";
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  // An item can hold a comma of its own ("door handles, locks & fittings"): then the items are separated by semicolons.
  const sep = items.some((i) => i.includes(",")) ? "; " : ", ";
  return `${items.slice(0, -1).join(sep)}${sep === "; " ? "; and " : " and "}${items[items.length - 1]}`;
};

const wordCount = (s: string) => s.split(/\s+/).filter(Boolean).length;

/** "Hotels" -> "hotel", "Pharmacies" -> "pharmacy", "Building Materials" -> "building material business"; singular names stay as they are. */
function categoryPhrase(category: string): string {
  const c = clean(category);
  if (!c) return "";
  let s = c;
  if (/ies$/i.test(s)) s = s.replace(/ies$/i, "y");
  else if (/(ss|us|is)$/i.test(s)) { /* already singular: "Business", "Bus" */ }
  else if (/(ches|shes|xes|sses)$/i.test(s)) s = s.replace(/es$/i, "");
  else if (/s$/i.test(s) && c.split(" ").length <= 4) s = s.slice(0, -1);
  const wasPlural = s !== c;
  s = s.toLowerCase();
  // "a plywood & hardware", "a building material" read wrongly: a name that was not a plural of a shop / person ("Restaurants" -> "a
  // restaurant") or that ends in a mass noun gets "business" ("a plywood & hardware business", "a real estate business").
  if (!wasPlural || /(materials?|products?|supplies|supply|goods|items?|parts|services?|equipment)$/.test(s)) {
    if (!/\b(business|store|shop|agency|centre|center|clinic|hospital|school|hotel|bank)$/.test(s)) s = `${s} business`;
  }
  return s;
}

const withArticle = (phrase: string) => `${/^[aeiou]/i.test(phrase) ? "an" : "a"} ${phrase}`;

/** The place line: "Vastral, Ahmedabad" (the area when there is one, then the city). */
export function placeLine(b: Pick<SeoBusiness, "area" | "city">): string {
  return [clean(b.area), clean(b.city)].filter(Boolean).join(", ");
}

// ---------------------------------------------------------------- what the business sells (from the listing, never invented)

const stripMarks = (s: string) =>
  s
    .replace(/\p{Extended_Pictographic}|\u200d|\ufe0f|\u20e3/gu, "")
    .replace(/^[\s\-–—•*·:;,.]+|[\s\-–—•*·:;,.]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();

// Sales words in front of the real product ("Premium Quality Plywood & Laminates", "Wide Range of Hardware Products").
const FLUFF_PREFIX = /^(?:premium quality|premium|high[- ]quality|best quality|top quality|good quality|quality|finest|best|top|stylish|designer|wide range of|wide variety of|huge range of|large range of|big range of|variety of|range of|large collection of|huge collection of|collection of|all types of|all kinds of|we (?:deal|sell|trade) in|we offer)\s+/i;
const FLUFF_SUFFIX = /\s+(?:products?|items?|solutions?|materials?)$/i;
// Lines that are a promise, an audience or a slogan, not something to buy ("Products for Furniture, Modular Kitchens", "A Trusted Destination ...").
const NOT_A_PRODUCT = /\b(?:for|trusted|destination|since|years?|experience|customers?|satisfaction|delivery|price|prices|offers?|free|open|call|contact|visit|welcome|best in|number one|no\.? ?1|guarantee|warranty|service|services)\b/i;

/** "Premium Quality Plywood & Laminates" -> "plywood & laminates"; a Title Case item is written in lower case (acronyms stay). */
function tidyItem(raw: string): string {
  let item = stripMarks(raw);
  for (let i = 0; i < 3; i++) item = item.replace(FLUFF_PREFIX, "");
  const trimmed = item.replace(FLUFF_SUFFIX, "");
  if (trimmed) item = trimmed;
  const words = item.split(" ");
  const titleCase = words.length > 0 && words.every((w) => /^[A-Z&]/.test(w) || /^(?:and|of|&|&amp;)$/i.test(w));
  return titleCase ? words.map((w) => (/^[A-Z]{2,}\b/.test(w) ? w : w.toLowerCase())).join(" ") : item;
}

/**
 * Items of the description that look like products: bullet / numbered lines, lines that start with an emoji (the usual "bullet" in
 * Indian shop listings), else a short comma list ("We deal in: plywood, laminates, hardware"). Emojis and sales words are removed; lines
 * that are slogans or promises ("Trusted destination for ...", "Products for furniture ...") are left out. Never invented.
 */
export function descriptionItems(description: string | null | undefined, max = 8): string[] {
  const blocks = parseRichText(description);
  const raw: string[] = [];
  const EMOJI_LED = /^\p{Extended_Pictographic}/u;
  for (const b of blocks) {
    if (b.type === "ul" || b.type === "ol") raw.push(...b.items);
    else for (const line of b.lines) if (EMOJI_LED.test(line.trim())) raw.push(line);
  }
  if (raw.length === 0) {
    for (const b of blocks) {
      if (b.type !== "p") continue;
      for (const line of b.lines) {
        const list = line.includes(":") ? line.slice(line.indexOf(":") + 1) : line;
        const parts = list.split(/,|;|\s&\s|\band\b/i).map(stripMarks);
        if (parts.length >= 3 && parts.every((p) => p && p.split(" ").length <= 4)) raw.push(...parts);
      }
      if (raw.length > 0) break;
    }
  }
  const seen = new Set<string>();
  const out: string[] = [];
  for (const line of raw) {
    if (NOT_A_PRODUCT.test(stripMarks(line))) continue;
    const item = tidyItem(line);
    const words = item.split(" ").length;
    if (item.length < 3 || item.length > 60 || words > 7 || /[.!?]$/.test(item) || seen.has(item.toLowerCase())) continue;
    seen.add(item.toLowerCase());
    out.push(item);
    if (out.length >= max) break;
  }
  return out;
}

/** Product names to talk about: the business's product list first, else the items of its description. */
export function offeredItems(productNames: string[] | undefined, description: string | null | undefined, max = 8): string[] {
  const seen = new Set<string>();
  const fromProducts = (productNames ?? []).map(stripMarks).filter((n) => {
    const k = n.toLowerCase();
    if (!n || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  return (fromProducts.length > 0 ? fromProducts : descriptionItems(description, max)).slice(0, max);
}

// ---------------------------------------------------------------- <title> and meta description

/**
 * "Chandan Ply & Hardware, Vastral, Ahmedabad – Plywood & Hardware | Kutchi Hub". The brand always stays. Over 70 characters the
 * category goes ("Name, Area, City | Kutchi Hub"), then the area ("Name, City | Kutchi Hub").
 */
export function businessPageTitle(b: Pick<SeoBusiness, "name" | "area" | "city" | "categories">): string {
  const name = clean(b.name);
  const cat = clean(b.categories?.name);
  const place = (parts: string[]) => [name, ...parts.filter(Boolean)].join(", ");
  const withArea = place([clean(b.area), clean(b.city)]);
  const cityOnly = place([clean(b.city)]);
  const candidates = [
    ...(cat ? [`${withArea} – ${cat} | ${SITE_NAME}`] : []),
    `${withArea} | ${SITE_NAME}`,
    `${cityOnly} | ${SITE_NAME}`,
  ];
  // The first that fits 70 characters; a name so long that none fits gets the shortest (still with the brand).
  return fitTitle(candidates, 70);
}

const CTA = `Call, WhatsApp, directions & reviews on ${SITE_NAME}.`;

/** 150-160 characters when the listing has enough to say: name, category, place, the top 2-3 products, then the call to action. */
export function businessMetaDescription(b: Pick<SeoBusiness, "name" | "area" | "city" | "categories" | "description">, productNames?: string[]): string {
  const name = clean(b.name);
  const cat = clean(b.categories?.name);
  const place = placeLine(b);
  const lead = `${name}${cat ? ` – ${cat}` : ""}${place ? ` in ${place}` : ""}.`;
  // Short items first (no commas of their own): the meta description has little room.
  const all = offeredItems(productNames, b.description, 8);
  const short = all.filter((i) => !i.includes(","));
  const items = (short.length > 0 ? short : all).slice(0, 3);
  const fillers = ["", "Find the address, timings and contact details.", "Address, timings and contact details.", "Timings and contact details."];
  // Score: at least 2 products (or all there are) first, then inside 150-160 characters, then more products, then longer.
  let best = "";
  let bestScore = -1;
  for (let n = items.length; n >= 0; n--) {
    const products = n > 0 ? `Offers ${sayList(items.slice(0, n))}.` : "";
    for (const filler of fillers) {
      const text = [lead, products, filler, CTA].filter(Boolean).join(" ");
      if (text.length > 160) continue;
      const score = (n >= Math.min(2, items.length) ? 10000 : 0) + (text.length >= 150 ? 1000 : 0) + n * 100 + text.length;
      if (score > bestScore) {
        best = text;
        bestScore = score;
      }
    }
  }
  if (best) return best;
  // A very long name: cut the lead at a word boundary so the call to action stays.
  const room = 160 - CTA.length - 2;
  const cut = lead.slice(0, room).replace(/\s+\S*$/, "").replace(/[\s,–-]+$/, "");
  return `${cut}… ${CTA}`;
}

// ---------------------------------------------------------------- visible content: intro + FAQ

export type BusinessFacts = { avgRating?: number; reviewCount?: number; productNames?: string[] };

/** 60-100 word paragraph: what it is, where, what it offers (from the listing), how to reach it. Sentences without data are left out. */
export function businessIntro(b: SeoBusiness, facts: BusinessFacts = {}): string {
  const name = clean(b.name);
  const cat = categoryPhrase(clean(b.categories?.name));
  const place = placeLine(b);
  const items = offeredItems(facts.productNames, b.description, 4);
  const phone = b.phone ? formatPhone(b.phone) : "";
  const reviewCount = facts.reviewCount ?? 0;

  const lead = `${name} is ${withArticle(cat || "local business")}${place ? ` in ${place}` : ""}${b.state ? `, ${clean(b.state)}` : ""}.`;
  const sentences = [lead];
  if (items.length > 0) sentences.push(`It offers ${sayList(items)}.`);
  const address = clean(b.address);
  if (address) sentences.push(`You can find it at ${address}${b.pincode ? ` – ${clean(b.pincode)}` : ""}.`);
  if (reviewCount > 0 && (facts.avgRating ?? 0) > 0) {
    sentences.push(`Customers have rated it ${facts.avgRating!.toFixed(1)} out of 5 across ${reviewCount} ${reviewCount === 1 ? "review" : "reviews"} on ${SITE_NAME}.`);
  }
  if (b.verified) sentences.push(`The listing is verified by the ${SITE_NAME} team.`);
  sentences.push(
    `${phone ? `Call ${phone} or use` : "Use"} the Call, WhatsApp and Directions buttons on this page to contact ${name} or plan your visit, and see opening hours, photos and customer reviews below.`,
  );
  // Short listings get factual lines about the directory so the paragraph is not thin; never more than about 100 words.
  const more = [
    `${SITE_NAME} is a directory of trusted local businesses run by the Kutch Kadva Patidar Samaj${b.city ? `, including ${clean(b.categories?.name).toLowerCase() || "shops and services"} in ${clean(b.city)}` : ""}.`,
    `Check this listing for the address, timings, phone number and reviews, and tell ${name} that you found them on ${SITE_NAME}.`,
  ];
  for (const extra of more) {
    if (wordCount(sentences.join(" ")) >= 60) break;
    sentences.splice(sentences.length - 1, 0, extra);
  }
  let out = sentences.join(" ");
  // Over 100 words: drop the optional sentences from the middle, last first.
  for (let i = sentences.length - 2; i >= 1 && wordCount(out) > 100; i--) {
    sentences.splice(i, 1);
    out = sentences.join(" ");
  }
  return out;
}

/** 3-4 questions, each answered from the listing's real data; a question without data is skipped. */
export function businessFaqs(b: SeoBusiness, facts: BusinessFacts = {}): Array<{ q: string; a: string }> {
  const name = clean(b.name);
  const faqs: Array<{ q: string; a: string }> = [];

  const where = [clean(b.address), clean(b.area), clean(b.city)].filter(Boolean);
  // The area is not repeated when the address already says it.
  const addressText = where.filter((p, i) => i === 0 || !where[0].toLowerCase().includes(p.toLowerCase())).join(", ");
  const region = [clean(b.state), clean(b.pincode)].filter(Boolean).join(" ");
  if (addressText) {
    faqs.push({ q: `Where is ${name} located?`, a: `${name} is located at ${addressText}${region ? `, ${region}` : ""}.` });
  }

  if (hasHours(b.hours)) {
    faqs.push({ q: `What are the timings of ${name}?`, a: `The opening hours of ${name} are: ${hoursSummary(b.hours)}.` });
  }

  const phones = [b.phone, b.phone_secondary].filter((p): p is string => !!clean(p)).map(formatPhone);
  const email = clean(b.email);
  if (phones.length > 0 || email) {
    const parts: string[] = [];
    if (phones.length === 1) {
      // One number: it is the one to call and to WhatsApp (the page's WhatsApp button uses the main number only).
      parts.push(`${b.phone ? "Call or WhatsApp" : "Call"} ${name} on ${phones[0]}`);
    } else if (phones.length >= 2) {
      parts.push(`You can call ${name} on ${phones.join(" or ")}${b.phone ? ", or send a WhatsApp message to the first number" : ""}`);
    }
    if (email) parts.push(`${phones.length > 0 ? "You can also email" : "You can email"} ${email}`);
    faqs.push({ q: `How to contact ${name}?`, a: `${parts.join(". ")}.` });
  }

  const items = offeredItems(facts.productNames, b.description, 4);
  if (items.length > 0) faqs.push({ q: `What products does ${name} offer?`, a: `${name} offers ${sayList(items)}.` });

  return faqs.slice(0, 4);
}

// ---------------------------------------------------------------- JSON-LD

// More specific schema.org types by category (then by the business's own name). The first rule that matches wins.
const TYPE_RULES: Array<[RegExp, string]> = [
  [/\b(plywood|ply|hardware|sanitary|sanitaryware|paints?|electricals?|tools)\b/, "HardwareStore"],
  [/\b(building materials?|construction|cement|timber)\b/, "HomeAndConstructionBusiness"],
  [/\b(dentists?|dental)\b/, "Dentist"],
  [/\b(hospitals?)\b/, "Hospital"],
  [/\b(pharmac(?:y|ies)|chemists?|medical stores?)\b/, "Pharmacy"],
  [/\b(doctors?|clinics?|physicians?)\b/, "MedicalClinic"],
  [/\b(restaurants?|dhaba|caterers?|catering|food)\b/, "Restaurant"],
  [/\b(cafes?|coffee)\b/, "CafeOrCoffeeShop"],
  [/\b(bakery|bakeries|sweets?|mithai)\b/, "Bakery"],
  [/\b(hotels?|resorts?|lodging|guest ?houses?)\b/, "Hotel"],
  [/\b(schools?)\b/, "School"],
  [/\b(colleges?|coaching|tuition|classes|education|institute)\b/, "EducationalOrganization"],
  [/\b(grocery|groceries|kirana|supermarkets?|provision)\b/, "GroceryStore"],
  [/\b(salons?|beauty|parlou?rs?|spa)\b/, "BeautySalon"],
  [/\b(banks?)\b/, "BankOrCreditUnion"],
  [/\b(insurance)\b/, "InsuranceAgency"],
  [/\b(accountants?|chartered|tax)\b/, "AccountingService"],
  [/\b(lawyers?|advocates?|legal)\b/, "LegalService"],
  [/\b(automobiles?|garage|mechanic|car repair|auto repair)\b/, "AutoRepair"],
  [/\b(car dealers?|showrooms?|two wheelers?|motors?)\b/, "AutoDealer"],
  [/\b(real estate|property|properties|estate agents?)\b/, "RealEstateAgent"],
  [/\b(gyms?|fitness|yoga)\b/, "ExerciseGym"],
  [/\b(jewell?ers?|jewell?ery|jewels)\b/, "JewelryStore"],
  [/\b(clothing|clothes|garments?|fashion|sarees?|textiles?|boutique)\b/, "ClothingStore"],
  [/\b(furniture)\b/, "FurnitureStore"],
  [/\b(electronics?|mobiles?|computers?|laptops?)\b/, "ElectronicsStore"],
  [/\b(books?|stationery)\b/, "BookStore"],
  [/\b(florists?|flowers?)\b/, "Florist"],
  [/\b(travels?|tours?)\b/, "TravelAgency"],
  [/\b(electricians?)\b/, "Electrician"],
  [/\b(plumbers?)\b/, "Plumber"],
  [/\b(pets?)\b/, "PetStore"],
  [/\b(opticians?|optical|eyewear)\b/, "Optician"],
];

/** The schema.org type for a business: a specific one when the category (or, failing that, the name) says what it is, else LocalBusiness. */
export function schemaTypeFor(b: Pick<SeoBusiness, "name" | "categories">): string {
  const byCategory = `${b.categories?.name ?? ""} ${(b.categories?.slug ?? "").replace(/-/g, " ")}`.toLowerCase();
  for (const [re, type] of TYPE_RULES) if (re.test(byCategory)) return type;
  const byName = (b.name ?? "").toLowerCase();
  for (const [re, type] of TYPE_RULES) if (re.test(byName)) return type;
  return "LocalBusiness";
}

export type BusinessLdInput = {
  business: SeoBusiness;
  /** Canonical address of the page. */
  url: string;
  /** Full address of the cover photo (never the site's own picture). */
  image?: string;
  description: string;
  avgRating?: number;
  reviewCount?: number;
  reviews?: Array<{ rating: number; review: string | null; created_at: string; profiles?: { display_name: string | null } | null }>;
};

/** LocalBusiness (or the more specific type) with address, geo, hours, sameAs and - only when real reviews exist - the rating. */
export function businessLd({ business: b, url, image, description, avgRating = 0, reviewCount = 0, reviews = [] }: BusinessLdInput): Record<string, unknown> {
  const phones = [b.phone, b.phone_secondary].map((p) => (clean(p) ? formatPhone(p) : "")).filter(Boolean);
  const street = [clean(b.address), clean(b.area)].filter((p, i, all) => p && (i === 0 || !all[0].toLowerCase().includes(p.toLowerCase()))).join(", ");
  const ld: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": schemaTypeFor(b),
    "@id": `${url}#business`,
    name: clean(b.name),
    description,
    url,
    image,
    telephone: phones.length === 0 ? undefined : phones.length === 1 ? phones[0] : phones,
    email: clean(b.email) || undefined,
    address:
      street || b.city
        ? {
            "@type": "PostalAddress",
            streetAddress: street || undefined,
            addressLocality: clean(b.city) || undefined,
            addressRegion: clean(b.state) || "Gujarat",
            postalCode: clean(b.pincode) || undefined,
            addressCountry: "IN",
          }
        : undefined,
  };
  if (typeof b.latitude === "number" && typeof b.longitude === "number") {
    ld.geo = { "@type": "GeoCoordinates", latitude: b.latitude, longitude: b.longitude };
  }
  if (b.price_range) ld.priceRange = b.price_range;
  const specs = openingHoursSpecs(b.hours);
  if (specs.length > 0) ld.openingHoursSpecification = specs;
  const sameAs = [b.website, b.instagram_url, b.facebook_url, b.youtube_url, b.google_maps_url].filter((u): u is string => typeof u === "string" && u.trim().length > 0);
  if (sameAs.length > 0) ld.sameAs = [...new Set(sameAs)];
  // Only real reviews: a business with none carries no rating at all.
  if (reviewCount > 0 && avgRating > 0) {
    ld.aggregateRating = { "@type": "AggregateRating", ratingValue: avgRating, bestRating: 5, worstRating: 1, reviewCount };
  }
  const top = reviews.filter((r) => r.review?.trim()).slice(0, 5);
  if (top.length > 0) {
    ld.review = top.map((r) => ({
      "@type": "Review",
      reviewRating: { "@type": "Rating", ratingValue: r.rating, bestRating: 5 },
      author: { "@type": "Person", name: r.profiles?.display_name ?? "Customer" },
      reviewBody: r.review,
      datePublished: r.created_at,
    }));
  }
  return ld;
}

/** Home > Category > City > Business: the same trail as the visible breadcrumb on the page. */
export function businessBreadcrumbLd(b: Pick<SeoBusiness, "name" | "city" | "categories">, path: string) {
  const cat = clean(b.categories?.name);
  const catSlug = b.categories?.slug ?? "";
  const city = clean(b.city);
  return breadcrumbLd([
    { name: "Home", url: "/" },
    ...(cat && catSlug ? [{ name: cat, url: `/category/${catSlug}` }] : []),
    ...(city ? [{ name: city, url: catSlug ? comboPath(city, catSlug) : `/city/${citySlug(city)}` }] : []),
    { name: clean(b.name), url: path },
  ]);
}

/** FAQPage for the visible FAQ block; null when there is no question to ask. */
export function businessFaqLd(faqs: Array<{ q: string; a: string }>) {
  return faqs.length > 0 ? faqLd(faqs) : null;
}

