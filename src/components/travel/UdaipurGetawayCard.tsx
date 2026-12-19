import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { useIsIosApp } from "@/hooks/useIsIosApp";
import { UDAIPUR_GETAWAY, UDAIPUR_TRIP, isUdaipurLive, udaipurPriceLine } from "@/lib/udaipur-getaway";

/**
 * The highlight card at the very top of /travel: "Udaipur Getaway - 2 Nights / 3 Days | Ex Ahmedabad | Sirf 50 seats".
 * Nothing at all when the feature is off or past its last day (lib/udaipur-getaway.ts). The price is not shown in the iOS app
 * (useIsIosApp + data-ios-hide, the same rule as the plans and the holiday packages: Apple 3.1.1).
 */
export function UdaipurGetawayCard() {
  const ios = useIsIosApp();
  if (!isUdaipurLive()) return null;
  return (
    <section data-udaipur-card aria-labelledby="udaipur-getaway" className="mb-6 overflow-hidden rounded-2xl border-2 border-[#ff6a00]/50 bg-gradient-to-br from-[#fff4ea] via-white to-[#fff4ea] p-4 shadow-lg sm:p-5">
      <p className="text-xs font-bold uppercase tracking-wider text-[#c24e00]">Limited seats · સીમિત સીટ</p>
      <h2 id="udaipur-getaway" className="mt-1 text-lg font-extrabold leading-snug text-foreground sm:text-xl">
        🔥 {UDAIPUR_TRIP.title} — {UDAIPUR_TRIP.nights} Nights / {UDAIPUR_TRIP.days} Days | Ex {UDAIPUR_TRIP.fromCity} | Sirf {UDAIPUR_GETAWAY.total_seats} seats
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">Stranger, Group ya Couple: apne hisaab se seat book karo. Hum call karke sab batayenge.</p>
      {!ios && (
        <p data-ios-hide data-udaipur-price className="mt-2 text-base font-extrabold text-[#c24e00]">
          {udaipurPriceLine()}
        </p>
      )}
      <Button asChild size="lg" className="mt-3 h-12 w-full rounded-full bg-[#ff6a00] text-base font-bold text-white hover:bg-[#e65a00] sm:w-auto sm:px-8">
        <Link to="/travel" search={{ service: "udaipur" }} hash="travel-form" data-udaipur-book>
          Book now
        </Link>
      </Button>
    </section>
  );
}
