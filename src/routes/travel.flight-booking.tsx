import { createFileRoute, redirect } from "@tanstack/react-router";

// The old placeholder page (a search box with no booking behind it) is gone. The address keeps working: it opens the real
// Travel Booking enquiry page with Flight already chosen.
export const Route = createFileRoute("/travel/flight-booking")({
  beforeLoad: () => {
    throw redirect({ to: "/travel", search: { service: "flight" }, statusCode: 301 });
  },
});
