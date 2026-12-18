import { useState, type FormEvent } from "react";
import { KeyRound, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import logo from "@/assets/kutchi-hub-logo.png";
import { MIN_NEW_PASSWORD } from "@/lib/travel-admin";

/** Shown when the partner comes back from the emailed link: pick a new password (8+ characters, typed twice). */
export function TravelAdminNewPassword({
  email,
  onSubmit,
  onCancel,
}: {
  email: string;
  onSubmit: (password: string, confirm: string) => Promise<string | null>;
  onCancel: () => Promise<void>;
}) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const problem = await onSubmit(password, confirm);
    setBusy(false);
    if (problem) setError(problem);
  };

  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm rounded-3xl border border-white/80 bg-white/70 p-6 shadow-[0_12px_40px_-14px_rgba(140,70,20,0.28)] backdrop-blur-xl sm:p-8">
        <div className="mb-6 flex flex-col items-center text-center">
          <img src={logo} alt="" className="mb-3 h-14 w-14 rounded-2xl shadow" />
          <h1 className="text-xl font-extrabold tracking-tight text-foreground">Naya password banao</h1>
          {email && <p className="mt-1 break-all text-sm text-muted-foreground">{email}</p>}
        </div>

        <form onSubmit={submit} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="ta-new-password">Naya password</Label>
            <Input id="ta-new-password" type="password" autoComplete="new-password" minLength={MIN_NEW_PASSWORD} required value={password} onChange={(e) => setPassword(e.target.value)} />
            <p className="text-xs text-muted-foreground">Kam se kam {MIN_NEW_PASSWORD} characters.</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ta-confirm-password">Password dobara likho</Label>
            <Input id="ta-confirm-password" type="password" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <Button type="submit" className="w-full bg-[#ff6a00] text-white hover:bg-[#e65f00]" disabled={busy || !password || !confirm}>
            {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <KeyRound className="mr-2 h-4 w-4" />}
            Password save karo
          </Button>
          <button type="button" onClick={() => void onCancel()} className="block w-full text-center text-sm text-muted-foreground underline-offset-4 hover:underline">
            Cancel
          </button>
        </form>
      </div>
    </div>
  );
}
