// Business hours like "9:00 AM - 6:00 PM", "09:00-18:00", "9am-6pm", or several shifts "9:00 AM - 1:00 PM, 3:00 PM - 8:00 PM".
// ONE parser for everything that reads them: the "Open now" badge and the open-now filter (here), the page's opening-hours text and
// its structured data (business-seo.ts, seo-landing.ts). Opening hours are the shop's own clock: always India time (Asia/Kolkata),
// whatever the time zone of the phone or of the server.

/** "9:00 AM", "9am", "21:00", "9" -> minutes after midnight; null when it is not a time. */
export function toMinutes(raw: string): number | null {
  const m = raw.trim().toLowerCase().replace(/\s+/g, "").match(/^(\d{1,2})(?::(\d{2}))?(am|pm)?$/);
  if (!m) return null;
  let h = parseInt(m[1], 10);
  const min = m[2] ? parseInt(m[2], 10) : 0;
  if (m[3] === "am" && h === 12) h = 0;
  if (m[3] === "pm" && h !== 12) h += 12;
  return h > 23 || min > 59 ? null : h * 60 + min;
}

/**
 * Opening and closing minute of one shift. "9:00 - 8:00" (no AM / PM, a morning start, an end that is not after the start) is
 * 9 AM to 8 PM, as a shop that opens in the morning closes in the evening; every other range is read as written (an end before the
 * start, with AM / PM or a 24-hour start, is an overnight shift).
 */
export function shiftMinutes(startRaw: string, endRaw: string): [number, number] | null {
  const a = toMinutes(startRaw);
  const b = toMinutes(endRaw);
  if (a === null || b === null) return null;
  const marked = (t: string) => /(am|pm)\s*$/i.test(t.trim());
  if (!marked(startRaw) && !marked(endRaw) && a <= 12 * 60 && b <= a && b < 12 * 60) return [a, b + 12 * 60];
  return [a, b];
}

/** The two ends of a shift text such as "9am - 8pm" ("-", "–", "—" or "to" between them). */
export function splitShift(shift: string): [string, string] | null {
  const parts = shift.split(/\s*(?:-|–|—|\bto\b)\s*/i).filter(Boolean);
  return parts.length === 2 ? [parts[0], parts[1]] : null;
}

const INDIA_TIME_ZONE = "Asia/Kolkata";
const DAY_KEYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;

/** The day ("mon" ... "sun", the keys of the hours object) and the minute of the day in India at the moment `at`. */
export function indiaClock(at: Date = new Date()): { day: (typeof DAY_KEYS)[number]; minutes: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: INDIA_TIME_ZONE,
    weekday: "short",
    hour: "numeric",
    minute: "numeric",
    hourCycle: "h23",
  }).formatToParts(at);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const day = get("weekday").slice(0, 3).toLowerCase() as (typeof DAY_KEYS)[number];
  return { day: DAY_KEYS.includes(day) ? day : "mon", minutes: (Number(get("hour")) % 24) * 60 + Number(get("minute")) };
}

/**
 * True / false when today's hours (in India) say the shop is open / closed at the moment `at` (now by default); null when there are no
 * hours for today. Hours that cannot be read are not taken as "closed".
 */
export function isOpenNow(hours: unknown, at: Date = new Date()): boolean | null {
  if (!hours || typeof hours !== "object" || Array.isArray(hours)) return null;
  const { day, minutes: nowMin } = indiaClock(at);
  const raw = (hours as Record<string, unknown>)[day];
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^closed$/i.test(trimmed)) return false;
  if (/^(24\s*hours?|24\/7|open\s*24)/i.test(trimmed)) return true;

  let sawRange = false;
  for (const shift of trimmed.split(",")) {
    const ends = splitShift(shift);
    const range = ends ? shiftMinutes(ends[0], ends[1]) : null;
    if (!range) continue;
    sawRange = true;
    const [start, end] = range;
    if (end > start) {
      if (nowMin >= start && nowMin < end) return true;
    } else if (nowMin >= start || nowMin < end) {
      return true; // overnight: e.g. 8 PM - 2 AM
    }
  }
  // If we couldn't parse any range, fall back to "not closed" = open
  return !sawRange;
}

export function hasAnyHours(hours: unknown): boolean {
  return (
    !!hours &&
    typeof hours === "object" &&
    !Array.isArray(hours) &&
    Object.keys(hours as object).length > 0
  );
}
