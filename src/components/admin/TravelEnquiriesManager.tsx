import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Download, MessageCircle, Phone, RefreshCw, Save } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { ListSearchInput } from "@/components/ListSearchInput";
import { ServiceIcon } from "@/components/travel/ServiceIcon";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { matchesSearch } from "@/lib/list-search";
import { telHref, whatsappHref } from "@/lib/phone";
import { adminListTravelEnquiries, adminUpdateTravelEnquiry } from "@/lib/travel.functions";
import {
  SERVICE_LABEL,
  STATUS_LABEL,
  TRAVEL_SERVICES,
  TRAVEL_STATUSES,
  adminReplyText,
  buildTravelCsv,
  copyDetailsText,
  datesText,
  paxText,
  routeText,
  timeAgo,
  type TravelEnquiryRow,
  type TravelService,
  type TravelStatus,
} from "@/lib/travel";

export const TRAVEL_NEW_COUNT_KEY = ["admin-travel-new-count"] as const;
const LIST_KEY = ["admin-travel-enquiries"] as const;

const STATUS_STYLE: Record<TravelStatus, string> = {
  new: "bg-[#ff6a00] text-white hover:bg-[#ff6a00]",
  contacted: "bg-sky-100 text-sky-900 hover:bg-sky-100",
  quoted: "bg-violet-100 text-violet-900 hover:bg-violet-100",
  booked: "bg-emerald-100 text-emerald-900 hover:bg-emerald-100",
  cancelled: "bg-muted text-muted-foreground hover:bg-muted",
};

const SELECT = "h-10 rounded-md border border-input bg-background px-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";

/** One enquiry: details, status, internal notes and the one-tap actions (call, WhatsApp, copy). */
function EnquiryCard({ r }: { r: TravelEnquiryRow }) {
  const qc = useQueryClient();
  const [notes, setNotes] = useState(r.adminNotes ?? "");
  useEffect(() => setNotes(r.adminNotes ?? ""), [r.adminNotes]);

  const update = useMutation({
    mutationFn: (patch: { status?: TravelStatus; adminNotes?: string }) => adminUpdateTravelEnquiry({ data: { id: r.id, ...patch } }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: LIST_KEY });
      void qc.invalidateQueries({ queryKey: TRAVEL_NEW_COUNT_KEY });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not save"),
  });

  const wa = whatsappHref(r.mobile, adminReplyText(r));
  const notesChanged = notes.trim() !== (r.adminNotes ?? "");

  return (
    <Card data-travel-row data-status={r.status}>
      <CardContent className="space-y-3 p-3 sm:p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-sm">
              <ServiceIcon service={r.service} className="h-4 w-4 shrink-0 text-[#ff6a00]" />
              <span className="font-bold text-foreground">{r.refCode}</span>
              <span className="text-muted-foreground">· {SERVICE_LABEL[r.service].en}</span>
              <span className="text-xs text-muted-foreground">· {timeAgo(r.createdAt)}</span>
            </p>
            <p className="mt-1 truncate text-base font-semibold text-foreground">{r.name}</p>
            <p className="text-sm text-muted-foreground">{r.mobile}</p>
          </div>
          <Badge className={STATUS_STYLE[r.status]}>{STATUS_LABEL[r.status]}</Badge>
        </div>

        <div className="rounded-lg bg-muted/50 p-2.5 text-sm">
          <p className="font-medium text-foreground">{routeText(r)}</p>
          <p className="text-muted-foreground">
            {datesText(r)} · {paxText(r.adults, r.children)}
            {r.travelClass ? ` · ${r.travelClass}` : ""}
          </p>
          {r.notes && <p className="mt-1 whitespace-pre-wrap break-words text-foreground">“{r.notes}”</p>}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button asChild size="sm" className="bg-emerald-600 text-white hover:bg-emerald-700">
            <a href={telHref(r.mobile)} aria-label={`Call ${r.name}`}>
              <Phone className="mr-1 h-4 w-4" /> Call
            </a>
          </Button>
          {wa && (
            <Button asChild size="sm" variant="outline">
              <a href={wa} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp ${r.name}`}>
                <MessageCircle className="mr-1 h-4 w-4" /> WhatsApp
              </a>
            </Button>
          )}
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              void navigator.clipboard.writeText(copyDetailsText(r)).then(
                () => toast.success("Details copied"),
                () => toast.error("Could not copy"),
              );
            }}
          >
            <Copy className="mr-1 h-4 w-4" /> Copy details
          </Button>
          <label className="ml-auto flex items-center gap-2 text-sm text-muted-foreground">
            Status
            <select
              aria-label={`Status of ${r.refCode}`}
              className={SELECT}
              value={r.status}
              disabled={update.isPending}
              onChange={(e) => update.mutate({ status: e.target.value as TravelStatus })}
            >
              {TRAVEL_STATUSES.map((s) => (
                <option key={s} value={s}>{STATUS_LABEL[s]}</option>
              ))}
            </select>
          </label>
        </div>

        <div className="flex items-end gap-2">
          <Textarea
            aria-label={`Admin notes for ${r.refCode}`}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            maxLength={2000}
            rows={2}
            placeholder="Internal notes (quote, PNR, what the customer said...)"
            className="min-w-0 flex-1 text-sm"
          />
          <Button size="sm" variant="outline" disabled={!notesChanged || update.isPending} onClick={() => update.mutate({ adminNotes: notes.trim() })}>
            <Save className="mr-1 h-4 w-4" /> Save
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

/** Admin > "Travel enquiries": newest first, filter by status / service, search, call / WhatsApp / copy, CSV export. */
export function TravelEnquiriesManager() {
  const { data, isPending, isError, error, refetch, isFetching } = useQuery({
    queryKey: LIST_KEY,
    queryFn: () => adminListTravelEnquiries(),
    staleTime: 15_000,
    refetchInterval: 60_000,
  });
  const [status, setStatus] = useState<TravelStatus | "all">("all");
  const [service, setService] = useState<TravelService | "all">("all");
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
          matchesSearch(q, { text: [r.name, r.refCode, r.fromCity, r.toCity, r.notes], phones: [r.mobile] }),
      ),
    [rows, status, service, q],
  );

  /** The enquiries on screen as a CSV file (UTF-8 with a BOM so Gujarati names stay readable in Excel / Zoho import). */
  const exportCsv = () => {
    const url = URL.createObjectURL(new Blob(["﻿" + buildTravelCsv(shown)], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `kutchi-hub-travel-enquiries-${new Date().toISOString().slice(0, 10)}.csv`;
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
        <select aria-label="Filter by status" className={SELECT} value={status} onChange={(e) => setStatus(e.target.value as TravelStatus | "all")}>
          <option value="all">All statuses</option>
          {TRAVEL_STATUSES.map((s) => (
            <option key={s} value={s}>{STATUS_LABEL[s]}</option>
          ))}
        </select>
        <select aria-label="Filter by service" className={SELECT} value={service} onChange={(e) => setService(e.target.value as TravelService | "all")}>
          <option value="all">All services</option>
          {TRAVEL_SERVICES.map((s) => (
            <option key={s} value={s}>{SERVICE_LABEL[s].en}</option>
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
            <EnquiryCard key={r.id} r={r} />
          ))}
        </div>
      )}
    </div>
  );
}
