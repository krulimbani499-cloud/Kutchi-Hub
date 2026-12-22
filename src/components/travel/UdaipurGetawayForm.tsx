import { useEffect, useRef, useState } from "react";
import { CheckCircle2, Copy, Loader2, MessageCircle, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ChoiceRow, FIELD, Field } from "@/components/travel/form-parts";
import { useIsIosApp } from "@/hooks/useIsIosApp";
import { supabase } from "@/integrations/supabase/client";
import { siteWhatsappHref } from "@/lib/contact";
import { normalizeIndianMobile } from "@/lib/phone";
import { submitUdaipurEnquiry } from "@/lib/travel.functions";
import {
  FOOD_LABEL,
  FOOD_OPTIONS,
  MAX_ADULTS,
  MAX_CHILDREN,
  OCCASIONS,
  OCCASION_LABEL,
  OCCUPATIONS,
  OCCUPATION_LABEL,
  STRANGER_MIN_AGE,
  TRIP_TYPES,
  TRIP_TYPE_LABEL,
  UDAIPUR_TRIP,
  emptyUdaipurInput,
  isTripType,
  udaipurPriceLine,
  udaipurWhatsappText,
  validateUdaipurForm,
  type UdaipurData,
  type UdaipurErrors,
  type UdaipurInput,
} from "@/lib/udaipur-getaway";

const opt = <T extends string>(map: Record<T, { en: string; gu: string }>, keys: readonly T[]) => keys.map((k) => ({ value: k, en: map[k].en, gu: map[k].gu }));
const YES_NO = [
  { value: "yes", en: "Yes", gu: "હા" },
  { value: "no", en: "No", gu: "ના" },
] as const;
const GENDERS = [
  { value: "male", en: "Male", gu: "પુરુષ" },
  { value: "female", en: "Female", gu: "સ્ત્રી" },
] as const;

type Done = { ref: string; data: UdaipurData };

/**
 * The Udaipur Getaway enquiry (the temporary trip on /travel), shown when its tile / card / ?service=udaipur is chosen.
 * First the three big cards (Stranger / Group / Couple); the questions below them follow the choice. No date and no pickup point.
 * It is checked with the same function as on the server (validateUdaipurForm) and sent with submitUdaipurEnquiry.
 */
export function UdaipurGetawayForm() {
  const ios = useIsIosApp();
  const [v, setV] = useState<UdaipurInput>(() => emptyUdaipurInput());
  const [leaderTouched, setLeaderTouched] = useState(false);
  const [errors, setErrors] = useState<UdaipurErrors>({});
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const touched = useRef({ name: false, mobile: false });
  const topRef = useRef<HTMLDivElement>(null);

  const set = <K extends keyof UdaipurInput>(key: K, value: UdaipurInput[K]) => {
    setV((p) => ({ ...p, [key]: value }));
    setErrors((e) => (e[key] ? { ...e, [key]: undefined } : e));
  };

  // A signed-in visitor: fill in the name and mobile from their profile (never over something already typed).
  useEffect(() => {
    let cancelled = false;
    void supabase.auth.getSession().then(async ({ data }) => {
      const user = data.session?.user;
      if (!user || cancelled) return;
      const { data: profile } = await supabase.from("profiles").select("display_name, phone").eq("user_id", user.id).maybeSingle();
      if (cancelled || !profile) return;
      if (!touched.current.name && profile.display_name && !profile.display_name.includes("@")) setV((p) => ({ ...p, name: p.name || profile.display_name! }));
      const phone = profile.phone ? normalizeIndianMobile(profile.phone) : null;
      if (!touched.current.mobile && phone) setV((p) => ({ ...p, mobile: p.mobile || phone }));
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const tripType = isTripType(v.tripType) ? v.tripType : null;
  const groupAdults = (Number(v.gents) || 0) + (Number(v.ladies) || 0);
  const coupleAdults = (Number(v.couples) || 0) * 2;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sending) return;
    // The group leader is the person above until somebody types another name.
    const input: UdaipurInput = { ...v, leaderName: leaderTouched ? v.leaderName : v.name };
    const checked = validateUdaipurForm(input);
    setErrors(checked.errors);
    if (!checked.data) {
      const first = Object.keys(checked.errors)[0];
      if (first === "tripType") document.getElementById("ud-tripType")?.scrollIntoView({ block: "center", behavior: "smooth" });
      else if (first) {
        const el = document.getElementById(`ud-${first}`);
        el?.scrollIntoView({ block: "center", behavior: "smooth" });
        (el?.matches("input,textarea") ? el : el?.querySelector("button"))?.focus({ preventScroll: true });
      }
      return;
    }
    setSending(true);
    setFailure(null);
    try {
      const { ref } = await submitUdaipurEnquiry({ data: input as never });
      setDone({ ref, data: checked.data });
      requestAnimationFrame(() => topRef.current?.scrollIntoView({ block: "start", behavior: "smooth" }));
    } catch (err) {
      setFailure(err instanceof Error && err.message ? err.message : "Something went wrong. Please try again, or WhatsApp us.");
    } finally {
      setSending(false);
    }
  };

  if (done) {
    const wa = siteWhatsappHref(udaipurWhatsappText(done.data, done.ref));
    return (
      <section ref={topRef} data-udaipur-done role="status" className="scroll-mt-20 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-center sm:p-8">
        <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" aria-hidden />
        <h2 className="mt-3 text-xl font-extrabold text-emerald-900 sm:text-2xl">Seat request mil gayi!</h2>
        <p className="mt-1 text-base font-semibold text-emerald-900">તમારી seat request મળી ગઈ છે.</p>
        <div className="mx-auto mt-5 max-w-xs rounded-xl border border-emerald-300 bg-white px-4 py-3">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Ref</p>
          <p data-travel-ref className="mt-0.5 text-3xl font-extrabold tracking-wider text-foreground">{done.ref}</p>
          <button
            type="button"
            onClick={() => void navigator.clipboard?.writeText(done.ref).then(() => toast.success("Reference copied"), () => undefined)}
            className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
          >
            <Copy className="h-3.5 w-3.5" aria-hidden /> Copy
          </button>
        </div>
        <p className="mt-4 text-base font-semibold text-emerald-900">Hum jaldi call karenge. <span className="font-normal">(સવારે 9 થી રાત્રે 9)</span></p>
        <Button asChild size="lg" className="mt-5 h-12 w-full max-w-sm rounded-full bg-[#25D366] text-base font-bold text-white hover:bg-[#1ebe5b]">
          <a data-travel-wa href={wa} target="_blank" rel="noopener noreferrer">
            <MessageCircle className="mr-2 h-5 w-5" aria-hidden /> WhatsApp us now
          </a>
        </Button>
        <p className="mt-2 text-xs text-muted-foreground">Quickest reply ke liye yeh message WhatsApp par bhejein.</p>
        <button type="button" className="mt-4 text-sm font-semibold text-primary hover:underline" onClick={() => { setDone(null); setV(emptyUdaipurInput()); setLeaderTouched(false); }}>
          Another seat request
        </button>
      </section>
    );
  }

  return (
    <form data-udaipur-form onSubmit={submit} noValidate className="space-y-5">
      <div className="rounded-xl bg-[#fff4ea] p-3 text-sm">
        <p className="font-extrabold text-foreground">{UDAIPUR_TRIP.title} <span className="font-semibold text-muted-foreground">· {UDAIPUR_TRIP.nights} Nights / {UDAIPUR_TRIP.days} Days · Ex {UDAIPUR_TRIP.fromCity}</span></p>
        {!ios && (
          <p data-ios-hide data-udaipur-price className="mt-0.5 font-extrabold text-[#c24e00]">
            {udaipurPriceLine()}
          </p>
        )}
      </div>

      <div>
        <p className="mb-2 text-sm font-bold text-foreground">
          Trip type <span className="font-normal text-muted-foreground">/ ટ્રીપનો પ્રકાર</span>
        </p>
        <div id="ud-tripType" role="group" aria-label="Trip type" className="grid grid-cols-1 gap-2 sm:grid-cols-3 sm:gap-3">
          {TRIP_TYPES.map((t) => {
            const on = tripType === t;
            return (
              <button
                key={t}
                type="button"
                data-trip-type={t}
                aria-pressed={on}
                onClick={() => set("tripType", t)}
                className={`flex min-h-[84px] flex-col items-start justify-center rounded-2xl border-2 px-4 py-3 text-left transition-colors ${
                  on ? "border-[#ff6a00] bg-[#fff4ea] text-[#c24e00] shadow-sm" : "border-border bg-background text-foreground hover:border-[#ff6a00]/50"
                }`}
              >
                <span className="text-base font-extrabold leading-tight">{TRIP_TYPE_LABEL[t].en} <span className="text-sm font-semibold text-muted-foreground">/ {TRIP_TYPE_LABEL[t].gu}</span></span>
                <span className="mt-0.5 text-xs text-muted-foreground">{TRIP_TYPE_LABEL[t].hint}</span>
              </button>
            );
          })}
        </div>
        {errors.tripType && <p role="alert" className="mt-2 text-xs font-medium text-destructive">{errors.tripType}</p>}
      </div>

      {tripType && (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Name" gu="નામ" htmlFor="ud-name" error={errors.name}>
              <Input id="ud-name" autoComplete="name" value={v.name} maxLength={80} onChange={(e) => { touched.current.name = true; set("name", e.target.value); }} aria-invalid={!!errors.name} className={FIELD} placeholder="Your full name" />
            </Field>
            <Field label="Mobile (WhatsApp)" gu="મોબાઇલ (WhatsApp)" htmlFor="ud-mobile" error={errors.mobile} hint="10-digit number (+91 is fine)">
              <Input id="ud-mobile" type="tel" inputMode="tel" autoComplete="tel" value={v.mobile} maxLength={30} onChange={(e) => { touched.current.mobile = true; set("mobile", e.target.value); }} aria-invalid={!!errors.mobile} className={FIELD} placeholder="98765 43210" />
            </Field>
          </div>

          <div>
            <p className="mb-2 text-sm font-semibold text-foreground">Food <span className="font-normal text-muted-foreground">/ ખાવાનું</span></p>
            <ChoiceRow name="ud-food" label="Food" options={opt(FOOD_LABEL, FOOD_OPTIONS)} value={v.food} onChange={(x) => set("food", x)} />
            {errors.food && <p role="alert" className="mt-1 text-xs font-medium text-destructive">{errors.food}</p>}
          </div>

          {tripType === "stranger" && (
            <div data-udaipur-fields="stranger" className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Age" gu="ઉંમર" htmlFor="ud-age" error={errors.age} hint={`${STRANGER_MIN_AGE}+ only`}>
                  <Input id="ud-age" inputMode="numeric" value={v.age} maxLength={3} onChange={(e) => set("age", e.target.value)} aria-invalid={!!errors.age} className={FIELD} placeholder="e.g. 24" />
                </Field>
                <Field label="Emergency contact number" gu="ઇમરજન્સી નંબર" htmlFor="ud-emergencyContact" error={errors.emergencyContact} hint="Ghar ka koi / dost: 10 digit">
                  <Input id="ud-emergencyContact" type="tel" inputMode="tel" value={v.emergencyContact} maxLength={30} onChange={(e) => set("emergencyContact", e.target.value)} aria-invalid={!!errors.emergencyContact} className={FIELD} placeholder="98765 43210" />
                </Field>
              </div>
              <div>
                <p className="mb-2 text-sm font-semibold text-foreground">Gender <span className="font-normal text-muted-foreground">/ જાતિ</span></p>
                <ChoiceRow name="ud-gender" label="Gender" options={GENDERS} value={v.gender} onChange={(x) => set("gender", x)} />
                <p className="mt-1 text-xs text-muted-foreground">Room same gender ke saath share hoga <span className="text-muted-foreground/80">/ રૂમ સમાન જાતિ સાથે શેર થશે</span></p>
                {errors.gender && <p role="alert" className="mt-1 text-xs font-medium text-destructive">{errors.gender}</p>}
              </div>
              <div>
                <p className="mb-2 text-sm font-semibold text-foreground">Work <span className="font-normal text-muted-foreground">/ કામ · optional</span></p>
                <ChoiceRow name="ud-occupation" label="Work" columns="grid-cols-3" options={opt(OCCUPATION_LABEL, OCCUPATIONS)} value={v.occupation} onChange={(x) => set("occupation", v.occupation === x ? "" : x)} />
              </div>
            </div>
          )}

          {tripType === "group" && (
            <div data-udaipur-fields="group" className="space-y-4">
              <Field label="Group leader name" gu="ગ્રુપ લીડરનું નામ" htmlFor="ud-leaderName" error={errors.leaderName}>
                <Input id="ud-leaderName" value={leaderTouched ? v.leaderName : v.name} maxLength={80} onChange={(e) => { setLeaderTouched(true); set("leaderName", e.target.value); }} aria-invalid={!!errors.leaderName} className={FIELD} placeholder="Same as your name" />
              </Field>
              <div className="grid grid-cols-2 gap-3 sm:gap-4">
                <Field label="Gents" gu="પુરુષો" htmlFor="ud-gents" error={errors.gents}>
                  <Input id="ud-gents" inputMode="numeric" value={v.gents} maxLength={3} onChange={(e) => set("gents", e.target.value)} aria-invalid={!!errors.gents} className={FIELD} placeholder="0" />
                </Field>
                <Field label="Ladies" gu="સ્ત્રીઓ" htmlFor="ud-ladies" error={errors.ladies}>
                  <Input id="ud-ladies" inputMode="numeric" value={v.ladies} maxLength={3} onChange={(e) => set("ladies", e.target.value)} aria-invalid={!!errors.ladies} className={FIELD} placeholder="0" />
                </Field>
              </div>
              <p data-udaipur-total className="-mt-2 text-sm font-semibold text-foreground">Total adults / કુલ મોટા: {groupAdults} <span className="font-normal text-muted-foreground">(max {MAX_ADULTS})</span></p>
              <div className="grid grid-cols-2 gap-3 sm:gap-4">
                <Field label="Children (5–12 yrs)" gu="બાળકો (5–12 વર્ષ)" htmlFor="ud-children" error={errors.children} hint={`Max ${MAX_CHILDREN}`}>
                  <Input id="ud-children" inputMode="numeric" value={v.children} maxLength={2} onChange={(e) => set("children", e.target.value)} aria-invalid={!!errors.children} className={FIELD} />
                </Field>
                <Field label="Rooms (approx)" gu="રૂમ (અંદાજે)" htmlFor="ud-rooms" error={errors.rooms} hint="Optional">
                  <Input id="ud-rooms" inputMode="numeric" value={v.rooms} maxLength={2} onChange={(e) => set("rooms", e.target.value)} aria-invalid={!!errors.rooms} className={FIELD} />
                </Field>
              </div>
              <div>
                <p className="mb-2 text-sm font-semibold text-foreground">Senior citizens in the group? <span className="font-normal text-muted-foreground">/ સિનિયર સિટિઝન છે?</span></p>
                <ChoiceRow name="ud-seniors" label="Senior citizens" options={YES_NO} value={v.seniors} onChange={(x) => set("seniors", x)} />
                {errors.seniors && <p role="alert" className="mt-1 text-xs font-medium text-destructive">{errors.seniors}</p>}
              </div>
            </div>
          )}

          {tripType === "couple" && (
            <div data-udaipur-fields="couple" className="space-y-4">
              <Field label="Partner's name" gu="પાર્ટનરનું નામ" htmlFor="ud-partnerName" error={errors.partnerName}>
                <Input id="ud-partnerName" value={v.partnerName} maxLength={80} onChange={(e) => set("partnerName", e.target.value)} aria-invalid={!!errors.partnerName} className={FIELD} />
              </Field>
              <div className="grid grid-cols-2 gap-3 sm:gap-4">
                <Field label="How many couples" gu="કેટલા કપલ" htmlFor="ud-couples" error={errors.couples} hint="1 to 10">
                  <Input id="ud-couples" inputMode="numeric" value={v.couples} maxLength={2} onChange={(e) => set("couples", e.target.value)} aria-invalid={!!errors.couples} className={FIELD} />
                </Field>
                <Field label="Children with you" gu="બાળકો સાથે" htmlFor="ud-children" error={errors.children} hint="Count (0 if none)">
                  <Input id="ud-children" inputMode="numeric" value={v.children} maxLength={2} onChange={(e) => set("children", e.target.value)} aria-invalid={!!errors.children} className={FIELD} />
                </Field>
              </div>
              <p data-udaipur-total className="-mt-2 text-sm font-semibold text-foreground">Total adults / કુલ મોટા: {coupleAdults}</p>
              <div>
                <p className="mb-2 text-sm font-semibold text-foreground">Occasion <span className="font-normal text-muted-foreground">/ પ્રસંગ · optional</span></p>
                <ChoiceRow name="ud-occasion" label="Occasion" options={opt(OCCASION_LABEL, OCCASIONS)} value={v.occasion} onChange={(x) => set("occasion", v.occasion === x ? "" : x)} />
              </div>
            </div>
          )}

          <Field label="Notes" gu="નોંધ" htmlFor="ud-notes" error={errors.notes} hint={`Optional · ${v.notes.length}/500`}>
            <Textarea id="ud-notes" value={v.notes} maxLength={500} rows={3} onChange={(e) => set("notes", e.target.value)} className="w-full min-w-0 rounded-lg px-3 py-2 text-base" placeholder="Anything we should know" />
          </Field>

          {/* Trap for bots: a real visitor never sees or fills this. */}
          <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden opacity-0">
            <label>
              Website
              <input type="text" name="website" tabIndex={-1} autoComplete="off" value={v.website} onChange={(e) => set("website", e.target.value)} />
            </label>
          </div>

          {failure && (
            <div role="alert" data-travel-failure className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
              <p>{failure}</p>
              <a className="mt-2 inline-flex items-center gap-1 font-semibold underline" href={siteWhatsappHref("Hi Kutchi Hub, I want to book the Udaipur Getaway. Please help me.")} target="_blank" rel="noopener noreferrer">
                <MessageCircle className="h-4 w-4" aria-hidden /> WhatsApp us instead
              </a>
            </div>
          )}

          <button
            type="submit"
            disabled={sending}
            className="inline-flex h-14 w-full items-center justify-center gap-2 rounded-full bg-[#D9650C] px-10 text-[18px] font-bold uppercase text-white shadow-[0_8px_20px_rgba(217,101,12,0.4)] transition-colors hover:bg-[#C4590A] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#F07A12]/40 disabled:cursor-not-allowed disabled:opacity-70 lg:w-auto"
          >
            {sending ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <Send className="h-5 w-5" aria-hidden />}
            {sending ? "Sending…" : "Book my seat"}
          </button>
          <p className="text-center text-xs text-muted-foreground">No payment on this website. Our team calls you back to confirm.</p>
        </>
      )}
    </form>
  );
}
