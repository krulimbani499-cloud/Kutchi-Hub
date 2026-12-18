// Reading the enquiries for the staff screens (the /admin Travel tab, the Travel Desk): each row with the NAME of its holiday package.
// The package columns exist only after supabase/pending/travel-packages/ has run; until then the same read is done without them,
// so these screens keep working before and after.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { TravelDbRow } from "./travel";

export const ENQUIRY_LIST_COLUMNS =
  "id, ref_code, created_at, name, mobile, service, from_city, to_city, travel_date, return_date, adults, children, travel_class, notes, status, admin_notes";
export const ENQUIRY_PACKAGE_COLUMNS = "package_id, travel_packages(title)";

type Failure = { code?: string; message?: string };

/** Newest first, with package names when the package link exists. Returns the rows or the error of the plain read. */
export async function fetchEnquiryRows(client: SupabaseClient, limit = 5000): Promise<{ rows: TravelDbRow[]; error: Failure | null }> {
  const read = (columns: string) => client.from("travel_enquiries").select(columns).order("created_at", { ascending: false }).limit(limit);
  const withPackages = await read(`${ENQUIRY_LIST_COLUMNS}, ${ENQUIRY_PACKAGE_COLUMNS}`);
  if (!withPackages.error) return { rows: (withPackages.data ?? []) as unknown as TravelDbRow[], error: null };
  // The package link is not there yet (or the table itself is missing): the plain read tells which.
  const plain = await read(ENQUIRY_LIST_COLUMNS);
  if (plain.error) return { rows: [], error: plain.error };
  return { rows: (plain.data ?? []) as unknown as TravelDbRow[], error: null };
}
