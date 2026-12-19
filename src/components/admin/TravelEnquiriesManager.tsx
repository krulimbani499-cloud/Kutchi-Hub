import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ListSearchInput } from "@/components/ListSearchInput";
import { TRAVEL_SELECT_CLASS, TRIP_FILTER_OPTIONS, TravelEnquiryCard, matchesTripFilter, type TravelEnquiryPatch, type TripFilter } from "@/components/travel/TravelEnquiryCard";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { matchesSearch } from "@/lib/list-search";
import { adminListTravelEnquiries, adminUpdateTravelEnquiry } from "@/lib/travel.functions";
import { travelCsvFile, travelCsvFileName } from "@/lib/travel-admin";
import {
  SERVICE_LABEL,
  STATUS_LABEL,
  TRAVEL_SERVICES,
  TRAVEL_STATUSES,
  type TravelService,
  type TravelStatus,
} from "@/lib/travel";

export const TRAVEL_NEW_COUNT_KEY = ["admin-travel-new-count"] as const;
const LIST_KEY = ["admin-travel-enquiries"] as const;
/** The admin tab's save: a server function that checks the admin role. */
const saveAsAdmin = (id: string) => (patch: TravelEnquiryPatch) => adminUpdateTravelEnquiry({ data: { id, ...patch } });

/** Admin > "Travel enquiries": newest first, filter by status / service, search, call / WhatsApp / copy, CSV export. */
export function TravelEnquiriesManager() {
  const qc = useQueryClient();
  const { data, isPending, isError, error, refetch, isFetching } = useQuery({
    queryKey: LIST_KEY,
    queryFn: () => adminListTravelEnquiries(),
    staleTime: 15_000,
    refetchInterval: 60_000,
  });
  const [status, setStatus] = useState<TravelStatus | "all">("all");
  const [service, setService] = useState<TravelService | "all">("all");
  const [trip, setTrip] = useState<TripFilter>("all");
  const [search, setSearch] = useState("");
  const q = useDebouncedValue(search, 250);
  const rows = useMemo(() => data?.rows ?? [], [data]);
  const newCount = rows.filter((r) => r.status === "new").length;
  const shown = useMemo(
    () =>
      rows.filter(
        (r) =>
          (status === "all" || r.status === status) &&
          (service === "all" || r.service === service) &&
          matchesTripFilter(r, trip) &&
          matchesSearch(q, { text: [r.name, r.refCode, r.fromCity, r.toCity, r.notes, r.packageTitle, r.tripType], phones: [r.mobile] }),
      ),
    [rows, status, service, trip, q],
  );

  /** The enquiries on screen as a CSV file (UTF-8 with a BOM so Gujarati names stay readable in Excel / Zoho import). */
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

  if (isPending) return <p className="py-8 text-center text-sm text-muted-foreground">Loading…</p>;
  if (isError) {
    return (
      <Card>
        <CardContent className="p-6 text-center text-sm text-destructive">
          {error instanceof Error ? error.message : "Could not load the enquiries."}
          <div className="mt-3">
            <Button size="sm" variant="outline" onClick={() => void refetch()}>Try again</Button>
          </div>
        </CardContent>
      </Card>
    );
  }
  if (!data.ready) {
    return (
      <Card>
        <CardContent className="p-6 text-sm text-muted-foreground">
          <p className="font-medium text-foreground">Travel enquiries are not set up yet.</p>
          <p className="mt-1">
            Run <code className="rounded bg-muted px-1">supabase/sql/travel_enquiries.sql</code> in the Supabase SQL editor. Until then the /travel form
            tells visitors to WhatsApp or call Kutchi Hub instead of saving their enquiry.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-foreground">Travel enquiries</h2>
          <p className="text-sm text-muted-foreground">Train, flight, bus, hotel and holiday enquiries from /travel. Call, book by hand, update the status.</p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="secondary">{rows.length} total</Badge>
          {newCount > 0 && <Badge className="bg-[#ff6a00] text-white hover:bg-[#ff6a00]">{newCount} new</Badge>}
          <Button size="sm" variant="outline" onClick={() => void refetch()} disabled={isFetching} aria-label="Refresh">
            <RefreshCw className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />
          </Button>
          <Button size="sm" variant="outline" onClick={exportCsv} disabled={shown.length === 0} data-export-travel>
            <Download className="mr-1 h-4 w-4" /> Export CSV ({shown.length})
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <ListSearchInput value={search} onChange={setSearch} placeholder="Search name, mobile, TRV-1234, city" className="min-w-[220px] flex-1" />
        <select aria-label="Filter by status" className={TRAVEL_SELECT_CLASS} value={status} onChange={(e) => setStatus(e.target.value as TravelStatus | "all")}>
          <option value="all">All statuses</option>
          {TRAVEL_STATUSES.map((s) => (
            <option key={s} value={s}>{STATUS_LABEL[s]}</option>
          ))}
        </select>
        <select aria-label="Filter by service" className={TRAVEL_SELECT_CLASS} value={service} onChange={(e) => setService(e.target.value as TravelService | "all")}>
          <option value="all">All services</option>
          {TRAVEL_SERVICES.map((s) => (
            <option key={s} value={s}>{SERVICE_LABEL[s].en}</option>
          ))}
        </select>
        <select aria-label="Filter by trip type" data-trip-filter className={TRAVEL_SELECT_CLASS} value={trip} onChange={(e) => setTrip(e.target.value as TripFilter)}>
          {TRIP_FILTER_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
      </div>

      {shown.length === 0 ? (
        <Card>
          <CardContent className="p-6 text-center text-sm text-muted-foreground">{rows.length === 0 ? "No enquiries yet." : "No enquiry matches your filters."}</CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {shown.map((r) => (
            <TravelEnquiryCard
              key={r.id}
              r={r}
              save={saveAsAdmin(r.id)}
              onSaved={() => {
                void qc.invalidateQueries({ queryKey: LIST_KEY });
                void qc.invalidateQueries({ queryKey: TRAVEL_NEW_COUNT_KEY });
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}
