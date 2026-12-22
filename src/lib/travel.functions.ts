import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { RateLimiter } from "./rate-limit";
import {
  TRAVEL_NOT_READY_MESSAGE,
  TRAVEL_RATE_LIMIT_MESSAGE,
  TRAVEL_STATUSES,
  firstTravelError,
  fromDbRow,
  makeRefCode,
  toDbRow,
  travelEnquirySchema,
  type TravelDbRow,
  type TravelEnquiryRow,
} from "./travel";
import { normalizeIndianMobile } from "./phone";
import { fetchEnquiryRows } from "./travel-enquiries-query";
import { todayInIndia } from "./india-date";
import {
  UDAIPUR_CLOSED_MESSAGE,
  UDAIPUR_TRIP,
  emptyUdaipurInput,
  firstUdaipurError,
  isUdaipurLive,
  toUdaipurDbRow,
  validateUdaipurForm,
  type UdaipurData,
  type UdaipurInput,
} from "./udaipur-getaway";

// A first guard in this server's memory: 3 enquiries per mobile number and 20 per IP in an hour (the IP number is high on purpose:
// many phones share one mobile-network address). The database trigger in supabase/sql/travel_enquiries.sql is the real limit
// for the mobile number: it holds across servers and also covers direct API calls.
const HOUR = 60 * 60_000;
const travelPhoneLimiter = new RateLimiter(3, HOUR);
const travelIpLimiter = new RateLimiter(20, HOUR);

type DbError = { code?: string; message?: string } | null;

/**
 * The public enquiry form. Anyone may send it (no sign-in needed); a signed-in visitor's enquiry is linked to their account so
 * it shows in "My travel enquiries". Saves one row in travel_enquiries (the database lets everyone INSERT and only admins read,
 * so the reference number is made here and not read back). Returns the reference number ("TRV-4821").
 */
export const submitTravelEnquiry = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => {
    const problem = firstTravelError(input);
    if (problem) throw new Error(problem);
    return travelEnquirySchema().parse(input);
  })
  .handler(async ({ data }): Promise<{ ok: true; ref: string }> => {
    // A bot filled the hidden field: say "thanks" and save nothing.
    if (data.website.trim()) return { ok: true, ref: makeRefCode() };

    const { clientIp, createTravelClient, optionalUser, isMissingTravelTable } = await import("./travel.server");
    const mobile = normalizeIndianMobile(data.mobile)!;
    if (!travelIpLimiter.take(clientIp()) || !travelPhoneLimiter.take(mobile)) throw new Error(TRAVEL_RATE_LIMIT_MESSAGE);

    const user = await optionalUser();
    const supabase = createTravelClient(user?.token);

    // A holiday package: only a package that is on the public site now may be linked (anything else is simply left out; the enquiry
    // itself is never refused for it).
    let packageId: string | null = null;
    if (data.packageId) {
      const { data: found } = await createTravelClient().from("travel_packages").select("id").eq("id", data.packageId).maybeSingle();
      packageId = (found as { id?: string } | null)?.id ?? null;
    }

    // An older database is never a reason to refuse: take away what it does not know yet and send the row again.
    //   package_id  (supabase/pending/travel-packages/03 not run)      -> without the link
    //   details     (supabase/pending/udaipur-getaway/ not run)        -> without the extra answers
    //   travel_date NOT NULL (same SQL; a holiday has no fixed date)   -> today's date as a placeholder
    const compat = { withDetails: true, datePlaceholder: false };
    let refAttempt = 0;
    let lastError: DbError = null;
    for (let attempt = 0; attempt < 8; attempt++) {
      const ref = makeRefCode(refAttempt);
      const row: Record<string, unknown> = { ...toDbRow({ ...data, mobile }, ref, user?.userId ?? null, packageId) };
      if (!compat.withDetails) delete row.details;
      if (compat.datePlaceholder && !row.travel_date) row.travel_date = todayInIndia();
      // Not .select(): visitors may not read rows back (and the insert asks for no answer body).
      const { error } = await supabase.from("travel_enquiries").insert(row);
      if (!error) return { ok: true, ref };
      lastError = error;
      const message = error.message ?? "";
      if (/travel_enquiry_rate_limited/.test(message)) throw new Error(TRAVEL_RATE_LIMIT_MESSAGE);
      // The reference number was already taken: try another one.
      if (error.code === "23505" && /ref_code/.test(`${message} ${(error as { details?: string }).details ?? ""}`)) {
        refAttempt++;
        continue;
      }
      if (packageId && /package_id/.test(message)) packageId = null;
      else if (compat.withDetails && row.details !== undefined && /details/.test(message) && error.code !== "23514") compat.withDetails = false;
      else if (!compat.datePlaceholder && error.code === "23502" && /travel_date/.test(message)) compat.datePlaceholder = true;
      else break;
    }
    // Table missing (SQL not run yet) or any other refusal: the visitor is sent to WhatsApp / call instead of a database error.
    // Only the error code is logged: never the enquiry itself.
    console.error("[travel] enquiry not saved:", lastError?.code ?? "unknown", isMissingTravelTable(lastError ?? {}) ? "(table missing)" : "");
    throw new Error(TRAVEL_NOT_READY_MESSAGE);
  });

/**
 * The Udaipur Getaway form (the temporary trip on /travel). Same door as the normal enquiry: anybody may send it, a signed-in visitor's
 * request is linked to their account, the same limits apply (3 per mobile number and 20 per IP an hour). The checks are the SAME
 * function the browser runs (validateUdaipurForm, one schema per trip type). Saved as a holiday enquiry Ahmedabad -> Udaipur without
 * a date; when the "udaipur-getaway" package is published it is linked too.
 *
 * Works before the SQL of supabase/pending/udaipur-getaway/ has run: if a column or rule is not there yet the row is saved again in
 * the older shape (answers as a short text in the notes, today's date as the date, at most 20 adults), never refused for that.
 */
export const submitUdaipurEnquiry = createServerFn({ method: "POST" })
  .inputValidator((input: unknown): { data: UdaipurData; trap: boolean } => {
    // Every box is text; anything else is treated as empty.
    const raw = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
    const form = Object.fromEntries(Object.keys(emptyUdaipurInput()).map((k) => [k, typeof raw[k] === "string" ? (raw[k] as string) : ""])) as UdaipurInput;
    const checked = validateUdaipurForm(form);
    if (!checked.data) throw new Error(firstUdaipurError(checked.errors));
    return { data: checked.data, trap: form.website.trim() !== "" };
  })
  .handler(async ({ data: { data, trap } }): Promise<{ ok: true; ref: string }> => {
    if (!isUdaipurLive()) throw new Error(UDAIPUR_CLOSED_MESSAGE);
    // A bot filled the hidden field: say "thanks" and save nothing.
    if (trap) return { ok: true, ref: makeRefCode() };

    const { clientIp, createTravelClient, optionalUser } = await import("./travel.server");
    if (!travelIpLimiter.take(clientIp()) || !travelPhoneLimiter.take(data.mobile)) throw new Error(TRAVEL_RATE_LIMIT_MESSAGE);

    const user = await optionalUser();
    const supabase = createTravelClient(user?.token);

    // The package, only when it exists and is published (the public read rule says so); a missing table just means "no package".
    const { data: found } = await createTravelClient().from("travel_packages").select("id").eq("slug", UDAIPUR_TRIP.packageSlug).maybeSingle();
    const packageId = (found as { id?: string } | null)?.id ?? null;

    const compat = { packageColumn: packageId !== null, tripColumns: true, datePlaceholder: false, capAdults: false };
    let refAttempt = 0;
    let lastError: DbError = null;
    for (let attempt = 0; attempt < 8; attempt++) {
      const ref = makeRefCode(refAttempt);
      const row = toUdaipurDbRow(data, {
        userId: user?.userId ?? null,
        refCode: ref,
        packageId: compat.packageColumn ? packageId : null,
        tripColumns: compat.tripColumns,
        datePlaceholder: compat.datePlaceholder ? todayInIndia() : null,
        capAdults: compat.capAdults,
      });
      const { error } = await supabase.from("travel_enquiries").insert(row);
      if (!error) return { ok: true, ref };
      lastError = error;
      const message = error.message ?? "";
      if (/travel_enquiry_rate_limited/.test(message)) throw new Error(TRAVEL_RATE_LIMIT_MESSAGE);
      // The reference number was already taken: try another one.
      if (error.code === "23505" && /ref_code/.test(`${message} ${(error as { details?: string }).details ?? ""}`)) {
        refAttempt++;
        continue;
      }
      // An older database: take away what it does not know yet and send the row again.
      if (compat.packageColumn && /package_id/.test(message)) compat.packageColumn = false;
      else if (compat.tripColumns && /trip_type|details/.test(message)) compat.tripColumns = false;
      else if (!compat.datePlaceholder && error.code === "23502" && /travel_date/.test(message)) compat.datePlaceholder = true;
      else if (!compat.capAdults && /adults_range/.test(message)) compat.capAdults = true;
      else break;
    }
    console.error("[travel] udaipur enquiry not saved:", lastError?.code ?? "unknown");
    throw new Error(TRAVEL_NOT_READY_MESSAGE);
  });

const LIST_COLUMNS = "id, ref_code, created_at, name, mobile, service, from_city, to_city, travel_date, return_date, adults, children, travel_class, notes, status";

/** The signed-in user's own enquiries, newest first (their rows only: the database rule and the filter both say so). */
export const listMyTravelEnquiries = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<TravelEnquiryRow[]> => {
    const supabase = context.supabase as unknown as SupabaseClient;
    const { data, error } = await supabase
      .from("travel_enquiries")
      .select(LIST_COLUMNS) // admin_notes is internal: never sent to the customer
      .eq("user_id", context.userId)
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) {
      const { isMissingTravelTable } = await import("./travel.server");
      if (isMissingTravelTable(error)) return [];
      throw new Error(error.message);
    }
    return ((data ?? []) as unknown as TravelDbRow[]).map(fromDbRow);
  });

async function requireAdmin(context: { supabase: unknown; userId: string }) {
  const { data: isAdmin } = await (context.supabase as SupabaseClient).rpc("has_role", { _user_id: context.userId, _role: "admin" });
  if (!isAdmin) throw new Error("Unauthorized");
}

/** Admin: the latest enquiries (newest first). `ready: false` while the table does not exist yet. */
export const adminListTravelEnquiries = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ ready: boolean; rows: TravelEnquiryRow[] }> => {
    await requireAdmin(context);
    const supabase = context.supabase as unknown as SupabaseClient;
    // With the name of each enquiry's holiday package (when the package link exists).
    const { rows, error } = await fetchEnquiryRows(supabase);
    if (error) {
      const { isMissingTravelTable } = await import("./travel.server");
      if (isMissingTravelTable(error)) return { ready: false, rows: [] };
      throw new Error(error.message);
    }
    return { ready: true, rows: rows.map(fromDbRow) };
  });

/** Admin: how many enquiries are still "new" (the badge on the tab). 0 when the table does not exist yet. */
export const adminTravelNewCount = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<number> => {
    await requireAdmin(context);
    const supabase = context.supabase as unknown as SupabaseClient;
    const { count, error } = await supabase.from("travel_enquiries").select("id", { count: "exact", head: true }).eq("status", "new");
    if (error) return 0;
    return count ?? 0;
  });

const updateSchema = z.object({
  id: z.string().uuid(),
  status: z.enum(TRAVEL_STATUSES).optional(),
  adminNotes: z.string().trim().max(2000).optional(),
});

/** Admin: change the status and / or the internal notes of one enquiry. */
export const adminUpdateTravelEnquiry = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => updateSchema.parse(input))
  .handler(async ({ data, context }) => {
    await requireAdmin(context);
    const patch: Record<string, unknown> = { handled_by: context.userId };
    if (data.status !== undefined) patch.status = data.status;
    if (data.adminNotes !== undefined) patch.admin_notes = data.adminNotes || null;
    const supabase = context.supabase as unknown as SupabaseClient;
    // .select() so that a row the database rule did not let us change (0 rows) is reported, not ignored.
    const { data: changed, error } = await supabase.from("travel_enquiries").update(patch).eq("id", data.id).select("id");
    if (error) throw new Error(error.message);
    if (!changed || changed.length === 0) throw new Error("Could not update (not allowed or not found)");
    return { ok: true as const };
  });
