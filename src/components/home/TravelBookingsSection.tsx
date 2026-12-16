import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { ServiceIcon } from "@/components/travel/ServiceIcon";
import { TRAVEL_SERVICES, type TravelService } from "@/lib/travel";

// Short names for the small tiles ("Holiday Package" does not fit in a tile on a phone).
const TILE_LABEL: Record<TravelService, string> = { train: "Train", flight: "Flight", bus: "Bus", hotel: "Hotel", holiday: "Holiday" };

/** The "Travel Booking" banner on the home page: opens /travel (the enquiry page), optionally with a service chosen. */
export function TravelBookingsSection() {
  return (
    <section aria-label="Travel Booking" className="mx-auto w-full max-w-7xl px-4 py-4 sm:py-6">
      <div className="overflow-hidden rounded-2xl bg-gradient-to-br from-[#ff6a00] to-[#ff8a3d] p-4 text-white shadow-md sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-extrabold leading-tight sm:text-2xl">✈️ Travel Booking</h2>
            <p className="mt-0.5 text-sm font-semibold text-white/95">હવે Kutchi Hub પર!</p>
            <p className="mt-1 hidden text-sm text-white/90 sm:block">Train • Flight • Bus • Hotel • Holiday Package: send an enquiry, we book it and call you back.</p>
          </div>
          <Link
            to="/travel"
            className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-full bg-white px-4 py-2 text-sm font-bold text-[#c24e00] shadow-sm transition-colors hover:bg-white/90"
          >
            Book now <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </div>
        <ul className="mt-4 grid grid-cols-5 gap-2 sm:gap-3">
          {TRAVEL_SERVICES.map((s) => (
            <li key={s}>
              <Link
                to="/travel"
                search={{ service: s }}
                className="flex min-h-[64px] flex-col items-center justify-center gap-1 rounded-xl bg-white/15 px-1 py-2 text-center ring-1 ring-inset ring-white/30 transition-colors hover:bg-white/25"
              >
                <ServiceIcon service={s} className="h-6 w-6" />
                <span className="text-[11px] font-bold leading-none sm:text-sm">{TILE_LABEL[s]}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
