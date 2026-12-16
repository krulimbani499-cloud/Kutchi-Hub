import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Plane } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ServiceIcon } from "@/components/travel/ServiceIcon";
import { listMyTravelEnquiries } from "@/lib/travel.functions";
import { SERVICE_LABEL, STATUS_LABEL_CUSTOMER, datesText, paxText, routeText, timeAgo, type TravelStatus } from "@/lib/travel";

const STATUS_STYLE: Record<TravelStatus, string> = {
  new: "bg-amber-100 text-amber-900 hover:bg-amber-100",
  contacted: "bg-sky-100 text-sky-900 hover:bg-sky-100",
  quoted: "bg-violet-100 text-violet-900 hover:bg-violet-100",
  booked: "bg-emerald-100 text-emerald-900 hover:bg-emerald-100",
  cancelled: "bg-muted text-muted-foreground hover:bg-muted",
};

/** "My travel enquiries" on the account page: the signed-in user's own enquiries (and no one else's) with their status. */
export function MyTravelEnquiries() {
  const { data, isPending, isError } = useQuery({
    queryKey: ["my-travel-enquiries"],
    queryFn: () => listMyTravelEnquiries(),
    staleTime: 30_000,
  });
  const rows = data ?? [];

  return (
    <Card data-my-travel>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Plane className="h-5 w-5 text-[#ff6a00]" />
          My travel enquiries
        </CardTitle>
      </CardHeader>
      <CardContent>
        {isPending ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Loading…</p>
        ) : isError ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Could not load your travel enquiries. Please try again later.</p>
        ) : rows.length === 0 ? (
          <div className="py-8 text-center text-sm text-muted-foreground">
            You have not sent a travel enquiry yet.
            <div className="mt-4">
              <Button className="bg-[#ff6a00] text-white hover:bg-[#e65a00]" asChild>
                <Link to="/travel">Book train, flight, bus or hotel</Link>
              </Button>
            </div>
          </div>
        ) : (
          <ul className="space-y-3">
            {rows.map((r) => (
              <li key={r.id} data-my-travel-row className="rounded-lg border border-border p-3 sm:p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 font-semibold text-foreground">
                      <ServiceIcon service={r.service} className="h-4 w-4 shrink-0 text-[#ff6a00]" />
                      <span className="truncate">{SERVICE_LABEL[r.service].en}: {routeText(r)}</span>
                    </p>
                    <p className="mt-0.5 text-sm text-muted-foreground">{datesText(r)} · {paxText(r.adults, r.children)}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      <span className="font-semibold text-foreground">{r.refCode}</span> · sent {timeAgo(r.createdAt)}
                    </p>
                  </div>
                  <Badge className={STATUS_STYLE[r.status]}>{STATUS_LABEL_CUSTOMER[r.status]}</Badge>
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
