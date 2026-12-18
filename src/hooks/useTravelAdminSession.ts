import { useCallback, useEffect, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { TRAVEL_DENIED_MESSAGE, hasTravelPanelAccess } from "@/lib/travel-admin";

export type TravelAdminSession =
  | { status: "loading" }
  | { status: "signed-out"; notice: string | null }
  | { status: "allowed"; userId: string; email: string };

/**
 * Who is looking at /travel-admin. Signed out -> the login form. Signed in with the role travel_admin or admin -> the panel.
 * Signed in WITHOUT one of those roles -> signed out again at once and a notice ("Access nahi hai").
 * The roles come from the person's own user_roles rows (row level security: everybody can read their own and nobody else's).
 */
export function useTravelAdminSession() {
  const [state, setState] = useState<TravelAdminSession>({ status: "loading" });
  // Set when somebody was turned away, so the "signed out" that follows keeps showing the reason.
  const deniedNotice = useRef<string | null>(null);

  useEffect(() => {
    let alive = true;

    const evaluate = async (session: Session | null) => {
      if (!session) {
        if (alive) setState({ status: "signed-out", notice: deniedNotice.current });
        return;
      }
      const { data, error } = await supabase.from("user_roles").select("role").eq("user_id", session.user.id);
      if (!alive) return;
      const roles = (data ?? []).map((r) => String(r.role));
      if (!error && hasTravelPanelAccess(roles)) {
        deniedNotice.current = null;
        const userId = session.user.id;
        const email = session.user.email ?? "";
        setState((prev) => (prev.status === "allowed" && prev.userId === userId ? prev : { status: "allowed", userId, email }));
        return;
      }
      deniedNotice.current = error ? "Access check nahi ho paya. Thodi der baad dobara try karo." : TRAVEL_DENIED_MESSAGE;
      await supabase.auth.signOut();
      if (alive) setState({ status: "signed-out", notice: deniedNotice.current });
    };

    void supabase.auth.getSession().then(({ data }) => evaluate(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      // The first answer comes from getSession above; a token refresh changes nothing about who is signed in.
      if (event === "INITIAL_SESSION" || event === "TOKEN_REFRESHED") return;
      // Not awaited inside the callback (supabase-js can deadlock if it runs another auth call from here).
      setTimeout(() => void evaluate(session), 0);
    });
    return () => {
      alive = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const signIn = useCallback(async (email: string, password: string): Promise<string | null> => {
    deniedNotice.current = null;
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) return /invalid login|invalid credentials/i.test(error.message) ? "Email ya password galat hai." : error.message;
    return null; // the SIGNED_IN event decides: panel or "Access nahi hai"
  }, []);

  const signOut = useCallback(async () => {
    deniedNotice.current = null;
    await supabase.auth.signOut();
  }, []);

  return { state, signIn, signOut };
}
