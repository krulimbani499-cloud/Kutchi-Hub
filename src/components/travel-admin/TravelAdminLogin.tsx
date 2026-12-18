import { useState, type FormEvent } from "react";
import { Loader2, LogIn, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import logo from "@/assets/kutchi-hub-logo.png";

/** The partner's own login: email + password, nothing else (no sign-up, no social login, no links into the rest of the site). */
export function TravelAdminLogin({ notice, onSignIn }: { notice: string | null; onSignIn: (email: string, password: string) => Promise<string | null> }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const problem = await onSignIn(email, password);
    setBusy(false);
    if (problem) setError(problem);
  };

  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm rounded-3xl border border-white/80 bg-white/70 p-6 shadow-[0_12px_40px_-14px_rgba(140,70,20,0.28)] backdrop-blur-xl sm:p-8">
        <div className="mb-6 flex flex-col items-center text-center">
          <img src={logo} alt="" className="mb-3 h-14 w-14 rounded-2xl shadow" />
          <h1 className="text-xl font-extrabold tracking-tight text-foreground">Kutchi Hub Travel</h1>
          <p className="mt-1 text-sm text-muted-foreground">Partner login</p>
        </div>

        {notice && (
          <div role="alert" className="mb-4 flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        <form onSubmit={submit} className="space-y-4" noValidate>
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
        </form>
      </div>
    </div>
  );
}
