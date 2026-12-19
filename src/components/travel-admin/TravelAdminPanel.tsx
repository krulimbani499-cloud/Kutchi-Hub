import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Download, LogOut, Package, RefreshCw, Ticket } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ListSearchInput } from "@/components/ListSearchInput";
import { PACKAGES_KEY, PackagesAdmin } from "@/components/travel-admin/PackagesAdmin";
import { TRAVEL_SELECT_CLASS, TRIP_FILTER_OPTIONS, TravelEnquiryCard, matchesTripFilter, type TravelEnquiryPatch, type TripFilter } from "@/components/travel/TravelEnquiryCard";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { supabase } from "@/integrations/supabase/client";
import { matchesSearch } from "@/lib/list-search";
import { STATUS_LABEL, TRAVEL_STATUSES, fromDbRow, type TravelEnquiryRow, type TravelStatus } from "@/lib/travel";
import { fetchEnquiryRows } from "@/lib/travel-enquiries-query";
import { travelCsvFile, travelCsvFileName, travelDbProblem } from "@/lib/travel-admin";
import logo from "@/assets/kutchi-hub-logo.png";

const LIST_KEY = ["travel-admin-enquiries"] as const;

// The generated Database type does not know travel_enquiries yet, so the client is used untyped for this one table. It is still the
// signed-in user's own client (their JWT): row level security decides what a partner can read and change.
const db = () => supabase as unknown as SupabaseClient;

class TravelDbError extends Error {
  constructor(
    message: string,
    readonly problem: "missing" | "denied" | "other",
  ) {
    super(message);
  }
}

async function loadEnquiries(): Promise<TravelEnquiryRow[]> {
  // With the name of each enquiry's holiday package when the package link exists (supabase/pending/travel-packages/03).
  const { rows, error } = await fetchEnquiryRows(db());
  if (error) throw new TravelDbError(error.message ?? "Could not load", travelDbProblem(error));
  return rows.map(fromDbRow);
}

async function saveEnquiry(userId: string, id: string, patch: TravelEnquiryPatch) {
  const change: Record<string, unknown> = { handled_by: userId };
  if (patch.status !== undefined) change.status = patch.status;
  if (patch.adminNotes !== undefined) change.admin_notes = patch.adminNotes || null;
  // .select(): a row the database rules did not let us change comes back empty and is reported instead of ignored.
  const { data, error } = await db().from("travel_enquiries").update(change).eq("id", id).select("id");
  if (error) throw new Error(error.message);
  if (!data || data.length === 0) throw new Error("Could not update (not allowed or not found)");
}

/** Travel Desk > Enquiries: list, status filter, search, status, notes, call / WhatsApp, CSV (the current filter). */
function EnquiriesView({ userId }: { userId: string }) {
  const qc = useQueryClient();
  const { data, isPending, isError, error, refetch, isFetching } = useQuery({
    queryKey: LIST_KEY,
    queryFn: loadEnquiries,
    staleTime: 15_000,
    refetchInterval: 60_000,
    retry: false,
  });
  const [status, setStatus] = useState<TravelStatus | "all">("all");
  const [trip, setTrip] = useState<TripFilter>("all");
  const [search, setSearch] = useState("");
  const q = useDebouncedValue(search, 250);
  const rows = useMemo(() => data ?? [], [data]);
  const newCount = rows.filter((r) => r.status === "new").length;
  const shown = useMemo(
    () => rows.filter((r) => (status === "all" || r.status === status) && matchesTripFilter(r, trip) && matchesSearch(q, { text: [r.name, r.refCode, r.fromCity, r.toCity, r.notes, r.packageTitle, r.tripType], phones: [r.mobile] })),
    [rows, status, trip, q],
  );

  /** What is on screen (the current filter + search) as a CSV file; a UTF-8 BOM keeps Gujarati readable in Excel. */
  const exportCsv = () => {
    const url = URL.createObjectURL(new Blob([travelCsvFile(shown)], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = travelCsvFileName();
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-foreground">Travel enquiries</h2>
          <p className="text-sm text-muted-foreground">Newest first. Call the customer, book by hand, update the status.</p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="secondary">{rows.length} total</Badge>
          {newCount > 0 && <Badge className="bg-[#ff6a00] text-white hover:bg-[#ff6a00]">{newCount} new</Badge>}
          <Button size="sm" variant="outline" onClick={() => void refetch()} disabled={isFetching} aria-label="Refresh">
            <RefreshCw className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />
          </Button>
          <Button size="sm" variant="outline" onClick={exportCsv} disabled={shown.length === 0} data-export-travel>
            <Download className="mr-1 h-4 w-4" /> CSV download ({shown.length})
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <ListSearchInput value={search} onChange={setSearch} placeholder="Name or phone" className="min-w-[150px] flex-1" />
        <select aria-label="Filter by status" className={TRAVEL_SELECT_CLASS} value={status} onChange={(e) => setStatus(e.target.value as TravelStatus | "all")}>
          <option value="all">All statuses</option>
          {TRAVEL_STATUSES.map((s) => (
            <option key={s} value={s}>{STATUS_LABEL[s]}</option>
          ))}
        </select>
        <select aria-label="Filter by trip type" data-trip-filter className={TRAVEL_SELECT_CLASS} value={trip} onChange={(e) => setTrip(e.target.value as TripFilter)}>
          {TRIP_FILTER_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
      </div>

      {isPending ? (
        <p className="py-8 text-center text-sm text-muted-foreground">Loading…</p>
      ) : isError ? (
        <Card>
          <CardContent className="space-y-3 p-6 text-center text-sm">
            <p className="font-medium text-destructive">
              {error instanceof TravelDbError && error.problem === "missing"
                ? "Travel enquiries ka table abhi set nahi hai."
                : error instanceof TravelDbError && error.problem === "denied"
                  ? "Is account ko travel enquiries dekhne ki permission nahi mili. Admin se travel_admin role set karwao."
                  : "Enquiries load nahi ho payi."}
            </p>
            <p className="break-words text-muted-foreground">{error instanceof Error ? error.message : ""}</p>
            <Button size="sm" variant="outline" onClick={() => void refetch()}>Try again</Button>
          </CardContent>
        </Card>
      ) : shown.length === 0 ? (
        <Card>
          <CardContent className="p-6 text-center text-sm text-muted-foreground">{rows.length === 0 ? "No enquiries yet." : "No enquiry matches your filters."}</CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {shown.map((r) => (
            <TravelEnquiryCard
              key={r.id}
              r={r}
              save={(patch) => saveEnquiry(userId, r.id, patch)}
              onSaved={() => void qc.invalidateQueries({ queryKey: LIST_KEY })}
            />
          ))}
        </div>
      )}
    </div>
  );
}

type DeskTab = "enquiries" | "packages";

/**
 * The Travel Desk: two sub-tabs, "Enquiries" and "Packages".
 * - /travel-admin: the partner's whole page, with its own header (name + Logout).
 * - `embedded` (the owner dashboard's "Travel Desk" tab): the same without that header and without Logout; the dashboard has its
 *   own. Only the dashboard decides who gets to see it (server-side has_role); the database rules decide what it can read and change.
 */
export function TravelAdminPanel({
  userId,
  email = "",
  onSignOut,
  embedded = false,
}: {
  userId: string;
  email?: string;
  onSignOut?: () => Promise<void>;
  embedded?: boolean;
}) {
  const qc = useQueryClient();
  const [tab, setTab] = useState<DeskTab>("enquiries");

  const logout = async () => {
    qc.removeQueries({ queryKey: LIST_KEY });
    qc.removeQueries({ queryKey: PACKAGES_KEY });
    await onSignOut?.();
  };

  // Inside the dashboard the site already has its <main>.
  const Body = embedded ? "div" : "main";

  const tabs: { id: DeskTab; label: string; Icon: typeof Ticket }[] = [
    { id: "enquiries", label: "Enquiries", Icon: Ticket },
    { id: "packages", label: "Packages", Icon: Package },
  ];

  return (
    <div className={embedded ? undefined : "min-h-screen"}>
      {!embedded && (
        <header className="sticky top-0 z-20 border-b border-white/70 bg-white/70 backdrop-blur-xl">
          <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <img src={logo} alt="" className="h-9 w-9 shrink-0 rounded-xl shadow-sm" />
              <div className="min-w-0 leading-tight">
                <h1 className="truncate text-base font-extrabold tracking-tight text-foreground">Kutchi Hub Travel</h1>
                <p className="truncate text-xs text-muted-foreground">{email}</p>
              </div>
            </div>
            <Button size="sm" variant="outline" onClick={() => void logout()}>
              <LogOut className="mr-1 h-4 w-4" /> Logout
            </Button>
          </div>
        </header>
      )}

      <Body className={embedded ? "space-y-4" : "mx-auto max-w-4xl space-y-4 px-4 py-5"}>
        <div role="tablist" aria-label="Travel Desk" className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1">
          {tabs.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-desk-tab={id}
              onClick={() => setTab(id)}
              className={`inline-flex h-10 items-center justify-center gap-1.5 rounded-lg text-sm font-semibold transition-colors ${
                tab === id ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Icon className="h-4 w-4" aria-hidden /> {label}
            </button>
          ))}
        </div>

        {tab === "enquiries" ? <EnquiriesView userId={userId} /> : <PackagesAdmin />}
      </Body>
    </div>
  );
}
