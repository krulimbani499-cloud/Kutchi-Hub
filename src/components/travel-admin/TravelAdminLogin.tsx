import { useEffect, useState, type FormEvent } from "react";
import { CheckCircle2, Loader2, LogIn, Mail, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import logo from "@/assets/kutchi-hub-logo.png";

/** How long the "send link" button stays off after a send (a courtesy to the mail service and a stop for double clicks). */
const RESEND_AFTER_S = 60;

/**
 * The partner's own login: email + password, and "Pehli baar login / Password bhool gaye?" (a reset link by email).
 * Nothing else (no sign-up, no social login, no links into the rest of the site).
 */
export function TravelAdminLogin({
  notice,
  startInForgot = false,
  onSignIn,
  onRequestReset,
}: {
  notice: string | null;
  startInForgot?: boolean;
  onSignIn: (email: string, password: string) => Promise<string | null>;
  onRequestReset: (email: string) => Promise<{ ok: boolean; message: string }>;
}) {
  const [mode, setMode] = useState<"login" | "forgot">(startInForgot ? "forgot" : "login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const [wait, setWait] = useState(0);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const switchTo = (next: "login" | "forgot") => {
    setMode(next);
    setError(null);
    setSent(null);
  };

  const submitLogin = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const problem = await onSignIn(email, password);
    setBusy(false);
    if (problem) setError(problem);
  };

  const submitForgot = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || wait > 0) return;
    setBusy(true);
    setError(null);
    setSent(null);
    const result = await onRequestReset(email);
    setBusy(false);
    if (result.ok) {
      setSent(result.message);
      setWait(RESEND_AFTER_S);
    } else {
      setError(result.message);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm rounded-3xl border border-white/80 bg-white/70 p-6 shadow-[0_12px_40px_-14px_rgba(140,70,20,0.28)] backdrop-blur-xl sm:p-8">
        <div className="mb-6 flex flex-col items-center text-center">
          <img src={logo} alt="" className="mb-3 h-14 w-14 rounded-2xl shadow" />
          <h1 className="text-xl font-extrabold tracking-tight text-foreground">Kutchi Hub Travel</h1>
          <p className="mt-1 text-sm text-muted-foreground">{mode === "login" ? "Partner login" : "Password reset"}</p>
        </div>

        {notice && (
          <div role="alert" className="mb-4 flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        {mode === "login" ? (
          <form onSubmit={submitLogin} className="space-y-4" noValidate>
            <div className="space-y-1.5">
              <Label htmlFor="ta-email">Email</Label>
              <Input id="ta-email" type="email" autoComplete="username" inputMode="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ta-password">Password</Label>
              <Input id="ta-password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
            </div>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <Button type="submit" className="w-full bg-[#ff6a00] text-white hover:bg-[#e65f00]" disabled={busy || !email.trim() || !password}>
              {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <LogIn className="mr-2 h-4 w-4" />}
              Sign in
            </Button>
            <button type="button" data-ta-forgot onClick={() => switchTo("forgot")} className="block w-full text-center text-sm text-[#ff6a00] underline-offset-4 hover:underline">
              Pehli baar login / Password bhool gaye?
            </button>
          </form>
        ) : (
          <form onSubmit={submitForgot} className="space-y-4" noValidate>
            <p className="text-sm text-muted-foreground">Apna email daalo. Password banane / badalne ka link email par aayega.</p>
            <div className="space-y-1.5">
              <Label htmlFor="ta-reset-email">Email</Label>
              <Input id="ta-reset-email" type="email" autoComplete="username" inputMode="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            {sent && (
              <p role="status" className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{sent}</span>
              </p>
            )}
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <Button type="submit" className="w-full bg-[#ff6a00] text-white hover:bg-[#e65f00]" disabled={busy || wait > 0 || !email.trim()}>
              {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Mail className="mr-2 h-4 w-4" />}
              {wait > 0 ? `Dobara bhejo (${wait}s)` : "Reset link bhejo"}
            </Button>
            <button type="button" onClick={() => switchTo("login")} className="block w-full text-center text-sm text-muted-foreground underline-offset-4 hover:underline">
              Login par wapas jao
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
