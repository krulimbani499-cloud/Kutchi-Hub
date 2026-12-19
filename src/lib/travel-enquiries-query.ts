// Reading the enquiries for the staff screens (the /admin Travel tab, the Travel Desk): each row with the NAME of its holiday package
// and, for the Udaipur Getaway, its trip type and answers. Those columns exist only after supabase/pending/travel-packages/ (package
// link) and supabase/pending/udaipur-getaway/ (trip_type, details) have run, each on its own schedule; until then the same read is
// done without them, so these screens keep working before, between and after.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { TravelDbRow } from "./travel";

export const ENQUIRY_LIST_COLUMNS =
  "id, ref_code, created_at, name, mobile, service, from_city, to_city, travel_date, return_date, adults, children, travel_class, notes, status, admin_notes";
export const ENQUIRY_PACKAGE_COLUMNS = "package_id, travel_packages(title)";
export const ENQUIRY_TRIP_COLUMNS = "trip_type, details";

type Failure = { code?: string; message?: string };

// The richest read first, then the ones with fewer columns. The one that worked last is remembered (per page load), so a
// database that is fully set up pays for a single request.
const LADDER = [
  [ENQUIRY_LIST_COLUMNS, ENQUIRY_PACKAGE_COLUMNS, ENQUIRY_TRIP_COLUMNS],
  [ENQUIRY_LIST_COLUMNS, ENQUIRY_PACKAGE_COLUMNS],
  [ENQUIRY_LIST_COLUMNS, ENQUIRY_TRIP_COLUMNS],
  [ENQUIRY_LIST_COLUMNS],
].map((parts) => parts.join(", "));
let start = 0;

/** Newest first, with every extra column the database has. Returns the rows or the error of the plain read. */
export async function fetchEnquiryRows(client: SupabaseClient, limit = 5000): Promise<{ rows: TravelDbRow[]; error: Failure | null }> {
  const read = (columns: string) => client.from("travel_enquiries").select(columns).order("created_at", { ascending: false }).limit(limit);
  let last: Failure | null = null;
  for (let level = start; level < LADDER.length; level++) {
    const { data, error } = await read(LADDER[level]);
    if (!error) {
      start = level;
      return { rows: (data ?? []) as unknown as TravelDbRow[], error: null };
    }
    last = error;
    // The plain read failing too means the table itself is missing or access is refused: nothing more to try.
    if (level === LADDER.length - 1) break;
  }
  start = 0;
  return { rows: [], error: last };
}
