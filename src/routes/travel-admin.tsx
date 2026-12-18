import { createFileRoute } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { TravelAdminLogin } from "@/components/travel-admin/TravelAdminLogin";
import { TravelAdminNewPassword } from "@/components/travel-admin/TravelAdminNewPassword";
import { TravelAdminPanel } from "@/components/travel-admin/TravelAdminPanel";
import { useTravelAdminSession } from "@/hooks/useTravelAdminSession";

// The Travel partner panel: an outside travel partner signs in here with their own email + password (role 'travel_admin') and sees the
// travel enquiries and nothing else of Kutchi Hub. The root layout shows no header / footer / menus on this address (__root.tsx), the
// page is noindex (meta here + the x-robots-tag header from src/server.ts) and it is not in the sitemap.
export const Route = createFileRoute("/travel-admin")({
  // Browser only: the session lives in the browser, so there is nothing to render on the server.
  ssr: false,
  head: () => ({
    meta: [{ title: "Kutchi Hub Travel" }, { name: "robots", content: "noindex,nofollow" }],
  }),
  component: TravelAdminPage,
});

function TravelAdminPage() {
  const { state, signIn, signOut, requestReset, setNewPassword } = useTravelAdminSession();
  return (
    <div className="min-h-screen bg-gradient-to-br from-[#fff7ef] via-white to-[#fff1e0]">
      {state.status === "loading" && (
        <div className="flex min-h-screen items-center justify-center text-muted-foreground" role="status" aria-label="Loading">
          <Loader2 className="h-6 w-6 animate-spin" />
        </div>
      )}
      {state.status === "signed-out" && (
        <TravelAdminLogin notice={state.notice} startInForgot={state.openForgot} onSignIn={signIn} onRequestReset={requestReset} />
      )}
      {state.status === "recovery" && <TravelAdminNewPassword email={state.email} onSubmit={setNewPassword} onCancel={signOut} />}
      {state.status === "allowed" && <TravelAdminPanel userId={state.userId} email={state.email} onSignOut={signOut} />}
    </div>
  );
}
