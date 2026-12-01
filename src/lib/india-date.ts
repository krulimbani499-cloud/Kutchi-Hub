// The businesses are in India: dates shown and compared on the pages use India time on the server (which runs in UTC) and in every
// browser alike, so the server-rendered page and the browser always say the same.

export const INDIA_TIME_ZONE = "Asia/Kolkata";

const PARTS = new Intl.DateTimeFormat("en-IN", { timeZone: INDIA_TIME_ZONE, day: "2-digit", month: "2-digit", year: "numeric" });
const parts = (value: Date) => {
  const found = Object.fromEntries(PARTS.formatToParts(value).map((p) => [p.type, p.value]));
  return { day: found.day, month: found.month, year: found.year };
};

/** "31/12/2026". Built from the parts, so it reads the same whatever date style the server's or browser's language data prefers. */
export function formatIndiaDate(value: string | Date): string {
  const { day, month, year } = parts(new Date(value));
  return `${day}/${month}/${year}`;
}

/** Today's date in India as "2026-12-31" (the form dates are stored in). */
export function todayInIndia(now: Date = new Date()): string {
  const { day, month, year } = parts(now);
  return `${year}-${month}-${day}`;
}

/** An app discount that still counts today: a percentage above 0 and no end date, or an end date that is today or later (in India). */
export function isDiscountActive(percent: number | null | undefined, validUntil: string | null | undefined, now: Date = new Date()): boolean {
  return typeof percent === "number" && percent > 0 && (!validUntil || validUntil.slice(0, 10) >= todayInIndia(now));
}
