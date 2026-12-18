// The Travel partner panel (/travel-admin): the pure rules shared by the page and its tests. No database, no React.
// A travel partner signs in with their own email + password and has the role 'travel_admin' (supabase/pending/travel-admin/). The
// panel talks to Supabase with the SIGNED-IN USER'S session only (row level security decides what comes back); no service key is
// anywhere near this page.
import { buildTravelCsv, type TravelEnquiryRow } from "./travel";

/** Who may open the panel: the travel partner, and the site admins. */
export const TRAVEL_PANEL_ROLES = ["travel_admin", "admin"] as const;

export function hasTravelPanelAccess(roles: readonly string[]): boolean {
  return roles.some((r) => (TRAVEL_PANEL_ROLES as readonly string[]).includes(r));
}

/** The columns the panel reads (the same list the /admin Travel tab uses, plus the internal notes). */
export const TRAVEL_ADMIN_COLUMNS =
  "id, ref_code, created_at, name, mobile, service, from_city, to_city, travel_date, return_date, adults, children, travel_class, notes, status, admin_notes";

export const TRAVEL_DENIED_MESSAGE = "Access nahi hai. Is account ko Travel panel ka access nahi diya gaya hai.";

/** What went wrong with a database call, in the three words the page needs. */
export function travelDbProblem(e: { code?: string | null; message?: string | null }): "missing" | "denied" | "other" {
  const message = e.message ?? "";
  if (e.code === "42P01" || e.code === "PGRST205" || (/travel_enquiries/i.test(message) && /does not exist|schema cache|not find/i.test(message))) return "missing";
  if (e.code === "42501" || e.code === "PGRST301" || /permission denied|row-level security|jwt/i.test(message)) return "denied";
  return "other";
}

/** The CSV file's text: a UTF-8 byte order mark first, so Excel shows Gujarati names correctly. */
export const travelCsvFile = (rows: readonly TravelEnquiryRow[]): string => "\uFEFF" + buildTravelCsv(rows);

export const travelCsvFileName = (now: Date = new Date()): string => `kutchi-hub-travel-enquiries-${now.toISOString().slice(0, 10)}.csv`;

// ---- Password reset ("Pehli baar login / Password bhool gaye?") ---------------------------------------------------------------
// The same two Supabase calls the site's /reset-password flow uses (resetPasswordForEmail, then updateUser({ password }) after the
// emailed link brings the person back with #...type=recovery), but the link returns to /travel-admin itself.

/** Where the emailed link brings the partner back. Must be in Supabase > Authentication > URL Configuration > Redirect URLs. */
export const TRAVEL_ADMIN_RESET_REDIRECT = "https://www.kutchihub.com/travel-admin";

/** Always the same words, whether or not the email is registered (the page must never say which emails exist). */
export const RESET_SENT_MESSAGE = "Agar yeh email registered hai to link bhej diya gaya hai.";
export const RESET_INVALID_EMAIL_MESSAGE = "Sahi email address daalo.";
export const RESET_RATE_LIMIT_MESSAGE = "Bahut baar try ho gaya. Thodi der baad dobara try karo.";
export const RESET_FAILED_MESSAGE = "Kuch gadbad hui. Thodi der baad dobara try karo.";
export const RESET_LINK_PROBLEM_MESSAGE = "Yeh link expire ho gaya hai ya galat hai. Neeche se naya link mangao.";

export const MIN_NEW_PASSWORD = 8;

export const isPlausibleEmail = (v: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim());

/** What the address fragment (#...) says: a password-recovery link, a failed link (expired / used), or nothing. */
export function parseAuthHash(hash: string): "recovery" | "link-error" | null {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  if (params.get("error") || params.get("error_code")) return "link-error";
  if (params.get("type") === "recovery") return "recovery";
  return null;
}

/** The new-password form's check: null = fine, otherwise the sentence to show. */
export function validateNewPassword(password: string, confirm: string): string | null {
  if (password.length < MIN_NEW_PASSWORD) return `Password kam se kam ${MIN_NEW_PASSWORD} characters ka hona chahiye.`;
  if (password !== confirm) return "Dono passwords same nahi hain.";
  return null;
}

/** A failed reset request as the sentence to show. Never mentions whether the email exists (Supabase does not say either). */
export function resetFailureMessage(e: { status?: number; code?: string; message?: string }): string {
  if (e.status === 429 || /rate.?limit/i.test(`${e.code ?? ""} ${e.message ?? ""}`)) return RESET_RATE_LIMIT_MESSAGE;
  return RESET_FAILED_MESSAGE;
}

/** sessionStorage keys shared by the head script below and the session hook. */
export const TRAVEL_RECOVERY_KEY = "kh:travel-admin-recovery";
export const TRAVEL_LINKERROR_KEY = "kh:travel-admin-linkerror";

/**
 * A tiny script for <head> (src/routes/__root.tsx). The emailed reset link brings the partner back to
 * /travel-admin#access_token=...&type=recovery, and the Supabase client removes that #fragment as soon as it has used it, which can
 * be BEFORE this page's code has loaded. This runs at once, while the page is still being read, and notes "a reset link was opened"
 * (or "the link failed") so the panel can never open before the new password is set.
 */
export const TRAVEL_ADMIN_ARRIVAL_SCRIPT =
  "try{if(/^\\/travel-admin(\\/|$)/.test(location.pathname)){var h=location.hash;" +
  `if(/[#&]type=recovery(&|$)/.test(h))sessionStorage.setItem(${JSON.stringify(TRAVEL_RECOVERY_KEY)},'1');` +
  `else if(/[#&]error(_code)?=/.test(h))sessionStorage.setItem(${JSON.stringify(TRAVEL_LINKERROR_KEY)},'1')}}catch(e){}`;
