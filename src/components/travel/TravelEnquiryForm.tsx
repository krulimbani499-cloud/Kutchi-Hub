import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { CheckCircle2, Copy, Landmark, Loader2, MessageCircle, Package, Send, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ServiceIcon } from "@/components/travel/ServiceIcon";
import { FIELD, Field } from "@/components/travel/form-parts";
import { UdaipurGetawayForm } from "@/components/travel/UdaipurGetawayForm";
import { UDAIPUR_TRIP, isUdaipurLive } from "@/lib/udaipur-getaway";
import { siteWhatsappHref } from "@/lib/contact";
import { todayInIndia } from "@/lib/india-date";
import { normalizeIndianMobile } from "@/lib/phone";
import { submitTravelEnquiry } from "@/lib/travel.functions";
import {
  CLASS_OPTIONS,
  SERVICE_LABEL,
  TRAVEL_SERVICES,
  customerWhatsappText,
  datesText,
  paxText,
  routeText,
  usesTwoCities,
  validateTravelForm,
  type TravelFieldErrors,
  type TravelService,
  type TravelSummary,
} from "@/lib/travel";

type Done = { ref: string; summary: TravelSummary };

/**
 * The enquiry form of /travel. Server-rendered (so the fields are in the page's HTML), then it works in the browser:
 * checks the fields with the same rules as the server, sends the enquiry, shows the reference number and a WhatsApp button.
 */
/** The choices of the service tiles: the five services, and the Udaipur Getaway (its own form; saved as a holiday enquiry). */
export type FormService = TravelService | "udaipur";

export type PackagePrefill = { id: string; title: string; destination: string };

export function TravelEnquiryForm({ initialService, packagePrefill = null }: { initialService: FormService | null; packagePrefill?: PackagePrefill | null }) {
  const [service, setService] = useState<FormService | null>(initialService);
  // "Enquire now" on a package page: the enquiry is for that package (service Holiday Package, To city = its destination, its name in
  // the notes). The person can take the package off again with the x.
  const [pkg, setPkg] = useState<PackagePrefill | null>(packagePrefill);
  const [name, setName] = useState("");
  const [mobile, setMobile] = useState("");
  const [fromCity, setFromCity] = useState("");
  const [toCity, setToCity] = useState(packagePrefill?.destination ?? "");
  const [travelDate, setTravelDate] = useState("");
  const [returnDate, setReturnDate] = useState("");
  const [adults, setAdults] = useState("1");
  const [children, setChildren] = useState("0");
  const [travelClass, setTravelClass] = useState("");
  const [notes, setNotes] = useState(packagePrefill ? `Package: ${packagePrefill.title}` : "");
  const [website, setWebsite] = useState(""); // hidden trap field for bots
  const [errors, setErrors] = useState<TravelFieldErrors>({});
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const [signedIn, setSignedIn] = useState(false);
  const touched = useRef({ name: false, mobile: false });
  const topRef = useRef<HTMLDivElement>(null);

  // A link such as /travel?service=train (reels, banners) moves the choice even when the page is already open.
  useEffect(() => {
    if (initialService) setService(initialService);
  }, [initialService]);

  // The same page opened for another package (or a package link followed while the form is already there): fill in again.
  useEffect(() => {
    setPkg(packagePrefill);
    if (!packagePrefill) return;
    setService("holiday");
    setFromCity("");
    setToCity(packagePrefill.destination);
    setNotes(`Package: ${packagePrefill.title}`);
  }, [packagePrefill]);

  // A signed-in visitor: fill in the name and mobile from their profile (never over something already typed).
  useEffect(() => {
    let cancelled = false;
    void supabase.auth.getSession().then(async ({ data }) => {
      const user = data.session?.user;
      if (!user || cancelled) return;
      setSignedIn(true);
      const { data: profile } = await supabase.from("profiles").select("display_name, phone").eq("user_id", user.id).maybeSingle();
      if (cancelled || !profile) return;
      if (!touched.current.name && profile.display_name && !profile.display_name.includes("@")) setName((v) => v || profile.display_name!);
      const phone = profile.phone ? normalizeIndianMobile(profile.phone) : null;
      if (!touched.current.mobile && phone) setMobile((v) => v || phone);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const pickService = (s: FormService) => {
    setService(s);
    setErrors((e) => ({ ...e, service: undefined }));
    if (s === "udaipur") return;
    // The class list belongs to the service: drop a class that the new service does not offer.
    const options = CLASS_OPTIONS[s];
    if (options && !options.includes(travelClass)) setTravelClass("");
    if (s === "hotel") setFromCity("");
  };

  const today = todayInIndia();
  const hotel = service === "hotel";
  const classOptions = service && service !== "udaipur" ? CLASS_OPTIONS[service] : undefined;
  const udaipurOn = isUdaipurLive();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sending) return;
    const input = { name, mobile, service: service ?? "", fromCity, toCity, travelDate, returnDate, adults, children, travelClass, notes, website, packageId: pkg?.id ?? "" };
    const checked = validateTravelForm(input as never);
    setErrors(checked.errors);
    if (!checked.data) {
      // Take the visitor to the first field with a problem.
      const first = ["service", "name", "mobile", "fromCity", "toCity", "travelDate", "returnDate", "adults", "children", "travelClass", "notes"].find((k) => checked.errors[k as keyof TravelFieldErrors]);
      if (first === "service") document.getElementById("travel-services")?.scrollIntoView({ block: "center", behavior: "smooth" });
      else if (first) document.getElementById(`tr-${first}`)?.focus();
      return;
    }
    setSending(true);
    setFailure(null);
    try {
      const { ref } = await submitTravelEnquiry({ data: { ...input, mobile: checked.data.mobile } as never });
      const d = checked.data;
      setDone({
        ref,
        summary: {
          name: d.name,
          mobile: d.mobile,
          service: d.service,
          fromCity: usesTwoCities(d.service) ? d.fromCity : null,
          toCity: d.toCity,
          travelDate: d.travelDate,
          returnDate: d.returnDate || null,
          adults: d.adults,
          children: d.children,
          travelClass: d.travelClass || null,
          notes: d.notes || null,
        },
      });
      requestAnimationFrame(() => topRef.current?.scrollIntoView({ block: "start", behavior: "smooth" }));
    } catch (err) {
      setFailure(err instanceof Error && err.message ? err.message : "Something went wrong. Please try again, or WhatsApp us.");
    } finally {
      setSending(false);
    }
  };

  if (done) {
    const s = done.summary;
    const wa = siteWhatsappHref(customerWhatsappText(s, done.ref));
    return (
      <section ref={topRef} data-travel-done role="status" className="scroll-mt-20 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-center sm:p-8">
        <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" aria-hidden />
        <h2 className="mt-3 text-xl font-extrabold text-emerald-900 sm:text-2xl">તમારી enquiry મળી ગઈ!</h2>
        <p className="mt-1 text-base font-semibold text-emerald-900">અમારી ટીમ જલ્દી call કરશે (સવારે 9 થી રાત્રે 9)</p>
        <p className="mt-1 text-sm text-emerald-900/80">We have received your enquiry. Our team will call you soon (9 AM - 9 PM).</p>

        <div className="mx-auto mt-5 max-w-xs rounded-xl border border-emerald-300 bg-white px-4 py-3">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Reference number</p>
          <p data-travel-ref className="mt-0.5 text-3xl font-extrabold tracking-wider text-foreground">{done.ref}</p>
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard?.writeText(done.ref).then(() => toast.success("Reference copied"), () => undefined);
            }}
            className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
          >
            <Copy className="h-3.5 w-3.5" aria-hidden /> Copy
          </button>
        </div>

        <div className="mx-auto mt-5 max-w-sm rounded-xl bg-white/70 p-3 text-left text-sm text-foreground">
          <p className="flex items-center gap-2 font-semibold">
            <ServiceIcon service={s.service} className="h-4 w-4 text-[#ff6a00]" /> {SERVICE_LABEL[s.service].en}: {routeText(s)}
          </p>
          <p className="mt-1 text-muted-foreground">{datesText(s)} · {paxText(s.adults, s.children)}</p>
        </div>

        <Button asChild size="lg" className="mt-6 h-12 w-full max-w-sm rounded-full bg-[#25D366] text-base font-bold text-white hover:bg-[#1ebe5b]">
          <a data-travel-wa href={wa} target="_blank" rel="noopener noreferrer">
            <MessageCircle className="mr-2 h-5 w-5" aria-hidden /> WhatsApp us now
          </a>
        </Button>
        <p className="mt-2 text-xs text-muted-foreground">Send us this message on WhatsApp for the quickest reply.</p>

        <div className="mt-5 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-sm">
          <button type="button" className="font-semibold text-primary hover:underline" onClick={() => { setDone(null); setNotes(""); setWebsite(""); setPkg(null); }}>
            Send another enquiry
          </button>
          {signedIn && (
            <Link to="/dashboard" search={{ tab: "travel" }} className="font-semibold text-primary hover:underline">
              See my travel enquiries
            </Link>
          )}
        </div>
      </section>
    );
  }

  const tiles = (
    <div id="travel-services" className="scroll-mt-24">
      <p className="mb-2 text-sm font-bold text-foreground">
        What do you want to book? <span className="font-normal text-muted-foreground">/ શું બુક કરવું છે?</span>
      </p>
      <div role="group" aria-label="Service" className={`grid grid-cols-3 gap-2 sm:gap-3 ${udaipurOn ? "sm:grid-cols-6" : "sm:grid-cols-5"}`}>
        {TRAVEL_SERVICES.map((s) => {
          const on = service === s;
          return (
            <button
              key={s}
              type="button"
              data-service={s}
              aria-pressed={on}
              onClick={() => pickService(s)}
              className={`flex min-h-[84px] flex-col items-center justify-center gap-1 rounded-2xl border-2 px-1 py-2 text-center transition-colors ${
                on ? "border-[#ff6a00] bg-[#fff4ea] text-[#c24e00] shadow-sm" : "border-border bg-background text-foreground hover:border-[#ff6a00]/50"
              }`}
            >
              <ServiceIcon service={s} className={`h-7 w-7 ${on ? "text-[#ff6a00]" : "text-muted-foreground"}`} />
              <span className="text-sm font-bold leading-tight">{SERVICE_LABEL[s].en}</span>
              <span className="text-[11px] leading-tight text-muted-foreground">{SERVICE_LABEL[s].gu}</span>
            </button>
          );
        })}
        {udaipurOn && (
          <button
            type="button"
            data-service="udaipur"
            aria-pressed={service === "udaipur"}
            onClick={() => pickService("udaipur")}
            className={`relative flex min-h-[84px] flex-col items-center justify-center gap-1 rounded-2xl border-2 px-1 py-2 text-center transition-colors ${
              service === "udaipur" ? "border-[#ff6a00] bg-[#fff4ea] text-[#c24e00] shadow-sm" : "border-border bg-background text-foreground hover:border-[#ff6a00]/50"
            }`}
          >
            <span data-udaipur-limited className="absolute -top-2 right-1 rounded-full bg-[#e5202a] px-2 py-0.5 text-[10px] font-extrabold uppercase leading-none text-white shadow">Limited</span>
            <Landmark className={`h-7 w-7 ${service === "udaipur" ? "text-[#ff6a00]" : "text-muted-foreground"}`} aria-hidden />
            <span className="text-sm font-bold leading-tight">{UDAIPUR_TRIP.title}</span>
            <span className="text-[11px] leading-tight text-muted-foreground">ઉદયપુર ગેટઅવે</span>
          </button>
        )}
      </div>
      {errors.service && <p role="alert" className="mt-2 text-xs font-medium text-destructive">{errors.service}</p>}
    </div>
  );

  // The Udaipur Getaway has its own questions below the same tiles.
  if (service === "udaipur" && udaipurOn) {
    return (
      <div className="space-y-5">
        {tiles}
        <UdaipurGetawayForm />
      </div>
    );
  }

  return (
    <form data-travel-form onSubmit={submit} noValidate className="space-y-5">
      {tiles}

      {pkg && (
        <div data-travel-package-banner className="flex items-start gap-2 rounded-xl border border-[#ff6a00]/30 bg-[#fff4ea] p-3 text-sm">
          <Package className="mt-0.5 h-4 w-4 shrink-0 text-[#ff6a00]" aria-hidden />
          <p className="min-w-0 flex-1 text-foreground">
            Enquiry for package: <span className="font-bold">{pkg.title}</span>
          </p>
          <button
            type="button"
            aria-label="Remove package"
            onClick={() => {
              // Take the package off: the enquiry becomes a normal holiday enquiry (its auto-filled note goes too).
              setNotes((n) => (n === `Package: ${pkg.title}` ? "" : n));
              setPkg(null);
            }}
            className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-black/5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" gu="નામ" htmlFor="tr-name" error={errors.name}>
          <Input id="tr-name" name="name" autoComplete="name" value={name} onChange={(e) => { touched.current.name = true; setName(e.target.value); }} maxLength={80} aria-invalid={!!errors.name} aria-describedby={errors.name ? "tr-name-error" : undefined} className={FIELD} placeholder="Your full name" />
        </Field>
        <Field label="Mobile" gu="મોબાઇલ" htmlFor="tr-mobile" error={errors.mobile} hint="10-digit number (+91 is fine)">
          <Input id="tr-mobile" name="mobile" type="tel" inputMode="tel" autoComplete="tel" value={mobile} onChange={(e) => { touched.current.mobile = true; setMobile(e.target.value); }} maxLength={30} aria-invalid={!!errors.mobile} aria-describedby={errors.mobile ? "tr-mobile-error" : undefined} className={FIELD} placeholder="98765 43210" />
        </Field>
      </div>

      {hotel ? (
        <Field label="Hotel city" gu="હોટેલ શહેર" htmlFor="tr-toCity" error={errors.toCity}>
          <Input id="tr-toCity" name="toCity" value={toCity} onChange={(e) => setToCity(e.target.value)} maxLength={80} aria-invalid={!!errors.toCity} className={FIELD} placeholder="e.g. Goa, Mumbai, Bhuj" />
        </Field>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="From city" gu="ક્યાંથી" htmlFor="tr-fromCity" error={errors.fromCity}>
            <Input id="tr-fromCity" name="fromCity" value={fromCity} onChange={(e) => setFromCity(e.target.value)} maxLength={80} aria-invalid={!!errors.fromCity} className={FIELD} placeholder="e.g. Ahmedabad" />
          </Field>
          <Field label="To city" gu="ક્યાં સુધી" htmlFor="tr-toCity" error={errors.toCity}>
            <Input id="tr-toCity" name="toCity" value={toCity} onChange={(e) => setToCity(e.target.value)} maxLength={80} aria-invalid={!!errors.toCity} className={FIELD} placeholder="e.g. Mumbai" />
          </Field>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 sm:gap-4">
        <Field label={hotel ? "Check-in date" : "Travel date"} gu={hotel ? "ચેક-ઇન" : "મુસાફરીની તારીખ"} htmlFor="tr-travelDate" error={errors.travelDate}>
          <input id="tr-travelDate" name="travelDate" type="date" min={today} value={travelDate} onChange={(e) => setTravelDate(e.target.value)} suppressHydrationWarning aria-invalid={!!errors.travelDate} className={FIELD} />
        </Field>
        <Field label={hotel ? "Check-out date" : "Return date"} gu={hotel ? "ચેક-આઉટ" : "પાછા ફરવાની તારીખ"} htmlFor="tr-returnDate" error={errors.returnDate} hint="Optional">
          <input id="tr-returnDate" name="returnDate" type="date" min={travelDate || today} value={returnDate} onChange={(e) => setReturnDate(e.target.value)} suppressHydrationWarning aria-invalid={!!errors.returnDate} className={FIELD} />
        </Field>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4">
        <Field label={hotel ? "Guests (adults)" : "Adults"} gu="મોટા" htmlFor="tr-adults" error={errors.adults}>
          <input id="tr-adults" name="adults" type="number" inputMode="numeric" min={1} max={20} value={adults} onChange={(e) => setAdults(e.target.value)} aria-invalid={!!errors.adults} className={FIELD} />
        </Field>
        <Field label="Children" gu="બાળકો" htmlFor="tr-children" error={errors.children}>
          <input id="tr-children" name="children" type="number" inputMode="numeric" min={0} max={10} value={children} onChange={(e) => setChildren(e.target.value)} aria-invalid={!!errors.children} className={FIELD} />
        </Field>
      </div>

      <Field label="Class / preference" gu="ક્લાસ / પસંદગી" htmlFor="tr-travelClass" error={errors.travelClass} hint="Optional">
        {classOptions ? (
          <select id="tr-travelClass" name="travelClass" value={travelClass} onChange={(e) => setTravelClass(e.target.value)} className={FIELD}>
            <option value="">Any / not sure</option>
            {classOptions.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        ) : (
          <Input id="tr-travelClass" name="travelClass" value={travelClass} onChange={(e) => setTravelClass(e.target.value)} maxLength={40} className={FIELD} placeholder={service === "hotel" ? "e.g. 3-star, near beach, 2 rooms" : service === "holiday" ? "e.g. Dubai 5 nights, budget" : "Anything we should know"} />
        )}
      </Field>

      <Field label="Notes" gu="નોંધ" htmlFor="tr-notes" error={errors.notes} hint={`Optional · ${notes.length}/500`}>
        <Textarea id="tr-notes" name="notes" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} rows={3} className="w-full min-w-0 rounded-lg px-3 py-2 text-base" placeholder="Preferred time, budget, any special request" />
      </Field>

      {/* Trap for bots: a real visitor never sees or fills this. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden opacity-0">
        <label>
          Website
          <input type="text" name="website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
        </label>
      </div>

      {failure && (
        <div role="alert" data-travel-failure className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
          <p>{failure}</p>
          <a className="mt-2 inline-flex items-center gap-1 font-semibold underline" href={siteWhatsappHref("Hi Kutchi Hub, I want to book a ticket / hotel / holiday package. Please help me.")} target="_blank" rel="noopener noreferrer">
            <MessageCircle className="h-4 w-4" aria-hidden /> WhatsApp us instead
          </a>
        </div>
      )}

      <Button type="submit" disabled={sending} size="lg" className="h-12 w-full rounded-full bg-[#ff6a00] text-base font-bold text-white hover:bg-[#e65a00]">
        {sending ? <Loader2 className="mr-2 h-5 w-5 animate-spin" aria-hidden /> : <Send className="mr-2 h-5 w-5" aria-hidden />}
        {sending ? "Sending…" : "Send enquiry / મોકલો"}
      </Button>
      <p className="text-center text-xs text-muted-foreground">
        No payment on this website. Our team checks the best options and prices and calls you back.
      </p>
    </form>
  );
}
