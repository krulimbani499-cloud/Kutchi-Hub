import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Copy, MessageCircle, Package, Phone, Save } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { ServiceIcon } from "@/components/travel/ServiceIcon";
import { telHref, whatsappHref } from "@/lib/phone";
import { TRIP_TYPE_LABEL, TRIP_TYPES, type TripType } from "@/lib/udaipur-getaway";
import {
  SERVICE_LABEL,
  STATUS_LABEL,
  TRAVEL_STATUSES,
  adminReplyText,
  copyDetailsText,
  datesText,
  enquiryDetailLines,
  paxText,
  routeText,
  timeAgo,
  type TravelEnquiryRow,
  type TravelStatus,
} from "@/lib/travel";

export const STATUS_STYLE: Record<TravelStatus, string> = {
  new: "bg-[#ff6a00] text-white hover:bg-[#ff6a00]",
  contacted: "bg-sky-100 text-sky-900 hover:bg-sky-100",
  quoted: "bg-violet-100 text-violet-900 hover:bg-violet-100",
  booked: "bg-emerald-100 text-emerald-900 hover:bg-emerald-100",
  cancelled: "bg-muted text-muted-foreground hover:bg-muted",
};

export const TRAVEL_SELECT_CLASS =
  "h-10 rounded-md border border-input bg-background px-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";

/** The trip-type filter of the staff lists: everything, one Udaipur Getaway type, or the normal (non-Udaipur) enquiries. */
export type TripFilter = "all" | TripType | "none";
export const TRIP_FILTER_OPTIONS: { value: TripFilter; label: string }[] = [
  { value: "all", label: "All trips" },
  ...TRIP_TYPES.map((t) => ({ value: t as TripFilter, label: `Udaipur · ${TRIP_TYPE_LABEL[t].en}` })),
  { value: "none", label: "Normal enquiries" },
];
export const matchesTripFilter = (r: { tripType?: TripType | null }, f: TripFilter): boolean =>
  f === "all" || (f === "none" ? !r.tripType : r.tripType === f);

export type TravelEnquiryPatch = { status?: TravelStatus; adminNotes?: string };

/**
 * One enquiry: details, status, internal notes and the one-tap actions (call, WhatsApp, copy). Used by the /admin "Travel" tab and by
 * the /travel-admin partner panel; each passes its own `save` (the admin tab uses a server function, the partner panel the signed-in
 * user's own Supabase session). `onSaved` refreshes the list.
 */
export function TravelEnquiryCard({
  r,
  save,
  onSaved,
}: {
  r: TravelEnquiryRow;
  save: (patch: TravelEnquiryPatch) => Promise<unknown>;
  onSaved: () => void;
}) {
  const [notes, setNotes] = useState(r.adminNotes ?? "");
  useEffect(() => setNotes(r.adminNotes ?? ""), [r.adminNotes]);

  const update = useMutation({
    mutationFn: save,
    onSuccess: onSaved,
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not save"),
  });

  // The Udaipur answers, or (every other enquiry) the answers of the search card: trip way, infants, quota, preference, budget, month ...
  const details = enquiryDetailLines(r);
  const wa = whatsappHref(r.mobile, adminReplyText(r));
  const notesChanged = notes.trim() !== (r.adminNotes ?? "");

  return (
    <Card data-travel-row data-status={r.status}>
      <CardContent className="space-y-3 p-3 sm:p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-x-2 text-sm">
              <ServiceIcon service={r.service} className="h-4 w-4 shrink-0 text-[#ff6a00]" />
              <span className="font-bold text-foreground">{r.refCode}</span>
              <span className="text-muted-foreground">· {SERVICE_LABEL[r.service].en}</span>
              <span className="text-xs text-muted-foreground">· {timeAgo(r.createdAt)}</span>
            </p>
            <p className="mt-1 truncate text-base font-semibold text-foreground">{r.name}</p>
            <p className="text-sm text-muted-foreground">{r.mobile}</p>
          </div>
          <div className="flex flex-col items-end gap-1">
            <Badge className={STATUS_STYLE[r.status]}>{STATUS_LABEL[r.status]}</Badge>
            {r.tripType && (
              <Badge data-trip-badge={r.tripType} className="bg-violet-100 text-violet-900 hover:bg-violet-100">
                Udaipur · {TRIP_TYPE_LABEL[r.tripType].en}
              </Badge>
            )}
          </div>
        </div>

        <div className="rounded-lg bg-muted/50 p-2.5 text-sm">
          {r.packageTitle && (
            <p data-enquiry-package className="mb-1 flex items-center gap-1.5 font-semibold text-[#c24e00]">
              <Package className="h-4 w-4 shrink-0" aria-hidden /> Package: {r.packageTitle}
            </p>
          )}
          <p className="font-medium text-foreground">{routeText(r)}</p>
          <p className="text-muted-foreground">
            {datesText(r)} · {paxText(r.adults, r.children)}
            {r.travelClass ? ` · ${r.travelClass}` : ""}
          </p>
          {details.length > 0 && (
            <dl data-enquiry-details className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 border-t border-border/60 pt-2 text-sm">
              {details.map((l) => (
                <div key={l.label} className="contents">
                  <dt className="text-muted-foreground">{l.label}</dt>
                  <dd className="min-w-0 break-words font-medium text-foreground">{l.value}</dd>
                </div>
              ))}
            </dl>
          )}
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
              className={TRAVEL_SELECT_CLASS}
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
