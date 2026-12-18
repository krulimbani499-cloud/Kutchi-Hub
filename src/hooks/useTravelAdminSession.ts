import { useCallback, useEffect, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import {
  RESET_INVALID_EMAIL_MESSAGE,
  RESET_LINK_PROBLEM_MESSAGE,
  RESET_SENT_MESSAGE,
  TRAVEL_ADMIN_RESET_REDIRECT,
  TRAVEL_LINKERROR_KEY,
  TRAVEL_RECOVERY_KEY,
  TRAVEL_DENIED_MESSAGE,
  hasTravelPanelAccess,
  isPlausibleEmail,
  parseAuthHash,
  resetFailureMessage,
  validateNewPassword,
} from "@/lib/travel-admin";

export type TravelAdminSession =
  | { status: "loading" }
  | { status: "signed-out"; notice: string | null; openForgot: boolean }
  | { status: "recovery"; email: string }
  | { status: "allowed"; userId: string; email: string };

// "The emailed reset link was opened and the new password is not set yet." Kept in sessionStorage so a page reload in between cannot
// slip past the new-password form. The head script (TRAVEL_ADMIN_ARRIVAL_SCRIPT) sets it the moment the link is opened.
const RECOVERY_KEY = TRAVEL_RECOVERY_KEY;
const flag = {
  get: () => {
    try {
      return sessionStorage.getItem(RECOVERY_KEY) === "1";
    } catch {
      return false;
    }
  },
  set: (on: boolean) => {
    try {
      if (on) sessionStorage.setItem(RECOVERY_KEY, "1");
      else sessionStorage.removeItem(RECOVERY_KEY);
    } catch {
      /* private mode: the in-memory state below still holds for this page view */
    }
  },
};

/**
 * Who is looking at /travel-admin. Signed out -> the login form. Opened from the emailed reset link -> the new-password form.
 * Signed in with the role travel_admin or admin -> the panel. Signed in WITHOUT one of those roles -> signed out again at once
 * and a notice ("Access nahi hai"). The roles come from the person's own user_roles rows (row level security: everybody can read
 * their own and nobody else's).
 */
export function useTravelAdminSession() {
  // How the person arrived. The Supabase client removes the #fragment as soon as it has used it (possibly before this runs), so the
  // head script's note in sessionStorage is the main source; the live #fragment is the fallback.
  const [arrival] = useState<"recovery" | "link-error" | null>(() => {
    if (typeof window === "undefined") return null;
    let failed = false;
    try {
      failed = sessionStorage.getItem(TRAVEL_LINKERROR_KEY) === "1";
      sessionStorage.removeItem(TRAVEL_LINKERROR_KEY);
    } catch {
      /* no storage: the fragment below still tells */
    }
    return parseAuthHash(window.location.hash) ?? (failed ? "link-error" : null);
  });
  const [state, setState] = useState<TravelAdminSession>({ status: "loading" });
  const recoveryOpen = useRef(false);
  // Set when somebody was turned away, so the "signed out" that follows keeps showing the reason.
  const deniedNotice = useRef<string | null>(arrival === "link-error" ? RESET_LINK_PROBLEM_MESSAGE : null);

  const evaluate = useCallback(async (session: Session | null, isAlive: () => boolean = () => true) => {
    if (!session) {
      recoveryOpen.current = false;
      flag.set(false);
      if (isAlive()) setState({ status: "signed-out", notice: deniedNotice.current, openForgot: deniedNotice.current === RESET_LINK_PROBLEM_MESSAGE });
      return;
    }
    // A reset link was opened: the new password comes first, the role check after it.
    if (recoveryOpen.current || flag.get()) {
      recoveryOpen.current = true;
      if (isAlive()) setState({ status: "recovery", email: session.user.email ?? "" });
      return;
    }
    const { data, error } = await supabase.from("user_roles").select("role").eq("user_id", session.user.id);
    if (!isAlive()) return;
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
    if (isAlive()) setState({ status: "signed-out", notice: deniedNotice.current, openForgot: false });
  }, []);

  useEffect(() => {
    let alive = true;
    const isAlive = () => alive;
    if (arrival === "recovery") {
      recoveryOpen.current = true;
      flag.set(true);
    }

    void supabase.auth.getSession().then(({ data }) => evaluate(data.session, isAlive));
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      // The first answer comes from getSession above; a token refresh or a profile update changes nothing about who is signed in.
      if (event === "INITIAL_SESSION" || event === "TOKEN_REFRESHED" || event === "USER_UPDATED") return;
      if (event === "PASSWORD_RECOVERY") {
        recoveryOpen.current = true;
        flag.set(true);
      }
      // Not awaited inside the callback (supabase-js can deadlock if it runs another auth call from here).
      setTimeout(() => void evaluate(session, isAlive), 0);
    });
    return () => {
      alive = false;
      sub.subscription.unsubscribe();
    };
  }, [arrival, evaluate]);

  const signIn = useCallback(async (email: string, password: string): Promise<string | null> => {
    deniedNotice.current = null;
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) return /invalid login|invalid credentials/i.test(error.message) ? "Email ya password galat hai." : error.message;
    return null; // the SIGNED_IN event decides: panel or "Access nahi hai"
  }, []);

  const signOut = useCallback(async () => {
    deniedNotice.current = null;
    recoveryOpen.current = false;
    flag.set(false);
    await supabase.auth.signOut();
  }, []);

  /**
   * "Pehli baar login / Password bhool gaye?": emails a reset link. Returns the sentence to show and whether it went fine.
   * The answer is the same for an email that is registered and one that is not.
   */
  const requestReset = useCallback(async (email: string): Promise<{ ok: boolean; message: string }> => {
    if (!isPlausibleEmail(email)) return { ok: false, message: RESET_INVALID_EMAIL_MESSAGE };
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: TRAVEL_ADMIN_RESET_REDIRECT });
    if (error) return { ok: false, message: resetFailureMessage(error) };
    return { ok: true, message: RESET_SENT_MESSAGE };
  }, []);

  /** The new-password form: sets the password of the person who opened the emailed link, then checks their role and opens the panel. */
  const setNewPassword = useCallback(
    async (password: string, confirm: string): Promise<string | null> => {
      const problem = validateNewPassword(password, confirm);
      if (problem) return problem;
      const { error } = await supabase.auth.updateUser({ password });
      if (error) return error.message;
      recoveryOpen.current = false;
      flag.set(false);
      // The link's #fragment is gone from the address already; make sure nothing of it is left.
      if (typeof window !== "undefined") window.history.replaceState(null, "", window.location.pathname);
      const { data } = await supabase.auth.getSession();
      await evaluate(data.session);
      return null;
    },
    [evaluate],
  );

  return { state, signIn, signOut, requestReset, setNewPassword };
}
