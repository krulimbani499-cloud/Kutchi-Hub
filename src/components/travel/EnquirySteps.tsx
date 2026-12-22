import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { CheckCircle2, Copy, Loader2, MapPinned, MessageCircle, Package, Pencil, Send, X } from "lucide-react";
import { toast } from "sonner";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { siteWhatsappHref } from "@/lib/contact";
import { normalizeIndianMobile } from "@/lib/phone";
import { submitTravelEnquiry } from "@/lib/travel.functions";
import { compactDetails, customerWhatsappText, validateTravelForm, type TravelFieldErrors, type TravelService, type TravelSummary } from "@/lib/travel";
import { buildEnquiryInput, summaryParts, type SearchState } from "@/lib/travel-search";
import { ServiceIcon } from "@/components/travel/ServiceIcon";

export type PackagePrefill = { id: string; title: string; destination: string };

export const CTA_CLASS =
  "inline-flex h-14 w-full items-center justify-center gap-2 rounded-full bg-[#D9650C] px-10 text-[18px] font-bold text-white shadow-[0_8px_20px_rgba(217,101,12,0.4)] transition-colors hover:bg-[#C4590A] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#F07A12]/40 disabled:cursor-not-allowed disabled:opacity-70 lg:w-auto";

const INPUT =
  "h-12 w-full min-w-0 rounded-xl border border-[#DCE2EC] bg-white px-3.5 text-base text-[#0B3A6E] placeholder:text-[#5A6578]/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F07A12]/60 aria-[invalid=true]:border-[#B42318]";

function Label({ htmlFor, children, hint }: { htmlFor: string; children: React.ReactNode; hint?: string }) {
  return (
    <label htmlFor={htmlFor} className="mb-1 block text-sm font-semibold text-[#0B3A6E]">
      {children} {hint ? <span className="font-normal text-[#5A6578]">· {hint}</span> : null}
    </label>
  );
}

const ErrorLine = ({ id, error }: { id: string; error?: string }) =>
  error ? (
    <p id={id} role="alert" className="mt-1 text-xs font-medium text-[#B42318]">
      {error}
    </p>
  ) : null;

/** Step 2, "Almost done!": the trip in one line, then name + mobile (+ notes), then the enquiry is sent. */
export function EnquiryStep({
  tab,
  search,
  pkg,
  onRemovePackage,
  onEdit,
  onSent,
}: {
  tab: TravelService;
  search: SearchState;
  pkg: PackagePrefill | null;
  onRemovePackage: () => void;
  onEdit: () => void;
  onSent: (done: { ref: string; summary: TravelSummary }) => void;
}) {
  const [name, setName] = useState("");
  const [mobile, setMobile] = useState("");
  const [fromText, setFromText] = useState("");
  const [notes, setNotes] = useState(pkg ? `Package: ${pkg.title}` : "");
  const [website, setWebsite] = useState(""); // hidden trap field for bots
  const [errors, setErrors] = useState<TravelFieldErrors>({});
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const touched = useRef({ name: false, mobile: false });
  const top = useRef<HTMLFormElement>(null);

  // A signed-in visitor: fill in the name and mobile from their profile (never over something already typed).
  useEffect(() => {
    let cancelled = false;
    void supabase.auth.getSession().then(async ({ data }) => {
      const user = data.session?.user;
      if (!user || cancelled) return;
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

  useEffect(() => {
    top.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, []);

  const parts = summaryParts(tab, search);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sending) return;
    const input = buildEnquiryInput(tab, search, { name, mobile, notes, website, packageId: pkg?.id ?? "", fromText });
    const checked = validateTravelForm(input);
    setErrors(checked.errors);
    if (!checked.data) {
      const mine = ["name", "mobile", "fromCity", "notes"] as const;
      const first = mine.find((k) => checked.errors[k]);
      if (first) {
        const id = first === "fromCity" ? "tr-from-text" : `tr-${first}`;
        document.getElementById(id)?.focus();
      } else {
        // A problem with the search itself (a date that has just passed ...): say it and offer to go back.
        const other = Object.values(checked.errors)[0];
        setFailure(`${other ?? "Please check your search"}. Tap “Edit search” to change it.`);
      }
      return;
    }
    setSending(true);
    setFailure(null);
    try {
      const { ref } = await submitTravelEnquiry({ data: { ...input, mobile: checked.data.mobile } as never });
      const d = checked.data;
      onSent({
        ref,
        summary: {
          name: d.name,
          mobile: d.mobile,
          service: d.service,
          fromCity: d.service === "hotel" ? null : d.fromCity,
          toCity: d.toCity,
          travelDate: d.travelDate || null,
          returnDate: d.returnDate || null,
          adults: d.adults,
          children: d.children,
          travelClass: d.travelClass || null,
          notes: d.notes || null,
          details: compactDetails(d.details),
        },
      });
    } catch (err) {
      setFailure(err instanceof Error && err.message ? err.message : "Something went wrong. Please try again, or WhatsApp us.");
    } finally {
      setSending(false);
    }
  };

  return (
    <form ref={top} data-travel-form data-step="details" onSubmit={submit} noValidate className="scroll-mt-24 space-y-4 lg:mx-auto lg:max-w-2xl">
      <div>
        <h2 className="text-2xl font-extrabold text-[#0B3A6E]">Almost done!</h2>
        <p className="mt-0.5 text-sm text-[#5A6578]">Tell us who to call. Our team checks the best options and calls you back. <span lang="gu">લગભગ પૂરું!</span></p>
      </div>

      <div data-trip-summary className="flex items-start gap-3 rounded-2xl border border-[#DCE2EC] bg-[#F4F6FA] p-3.5">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#FFF1E3] text-[#B35207]">
          <ServiceIcon service={tab} className="h-5 w-5" />
        </span>
        <p className="min-w-0 flex-1 self-center text-base font-bold leading-snug text-[#0B3A6E]">{parts.join(" · ")}</p>
        <button type="button" onClick={onEdit} className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-full px-3 text-sm font-bold text-[#B35207] hover:bg-[#FFF1E3]">
          <Pencil className="h-4 w-4" aria-hidden /> Edit<span className="sr-only"> search</span>
        </button>
      </div>

      {pkg && (
        <div data-travel-package-banner className="flex items-center gap-2 rounded-xl border border-[#F07A12]/40 bg-[#FFF1E3] p-3 text-sm">
          <Package className="h-4 w-4 shrink-0 text-[#B35207]" aria-hidden />
          <p className="min-w-0 flex-1 text-[#0B3A6E]">
            Enquiry for package: <span className="font-bold">{pkg.title}</span>
          </p>
          <button
            type="button"
            aria-label="Remove package"
            onClick={() => {
              setNotes((n) => (n === `Package: ${pkg.title}` ? "" : n));
              onRemovePackage();
            }}
            className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-[#5A6578] hover:bg-black/5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor="tr-name">Name</Label>
          <input
            id="tr-name"
            name="name"
            autoComplete="name"
            value={name}
            maxLength={80}
            onChange={(e) => {
              touched.current.name = true;
              setName(e.target.value);
            }}
            aria-invalid={!!errors.name}
            aria-describedby={errors.name ? "tr-name-error" : undefined}
            className={INPUT}
            placeholder="Your full name"
          />
          <ErrorLine id="tr-name-error" error={errors.name} />
        </div>
        <div>
          <Label htmlFor="tr-mobile">Mobile (WhatsApp)</Label>
          <input
            id="tr-mobile"
            name="mobile"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            value={mobile}
            maxLength={30}
            onChange={(e) => {
              touched.current.mobile = true;
              setMobile(e.target.value);
            }}
            aria-invalid={!!errors.mobile}
            aria-describedby={errors.mobile ? "tr-mobile-error" : undefined}
            className={INPUT}
            placeholder="98765 43210"
          />
          <ErrorLine id="tr-mobile-error" error={errors.mobile} />
        </div>
      </div>

      {tab === "holiday" && (
        <div>
          <Label htmlFor="tr-from-text" hint="Optional">Travelling from</Label>
          <input id="tr-from-text" name="fromCity" value={fromText} maxLength={80} onChange={(e) => setFromText(e.target.value)} aria-invalid={!!errors.fromCity} className={INPUT} placeholder="e.g. Ahmedabad" />
          <ErrorLine id="tr-from-text-error" error={errors.fromCity} />
        </div>
      )}

      <div>
        <Label htmlFor="tr-notes" hint={`Optional · ${notes.length}/500`}>Notes</Label>
        <Textarea
          id="tr-notes"
          name="notes"
          value={notes}
          maxLength={500}
          rows={3}
          onChange={(e) => setNotes(e.target.value)}
          aria-invalid={!!errors.notes}
          className="w-full min-w-0 rounded-xl border-[#DCE2EC] px-3.5 py-2.5 text-base text-[#0B3A6E] focus-visible:ring-[#F07A12]/60"
          placeholder="Preferred time, budget, any special request"
        />
        <ErrorLine id="tr-notes-error" error={errors.notes} />
      </div>

      {/* Trap for bots: a real visitor never sees or fills this. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden opacity-0">
        <label>
          Website
          <input type="text" name="website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
        </label>
      </div>

      {failure && (
        <div role="alert" data-travel-failure className="rounded-xl border border-[#B42318]/30 bg-[#FEF3F2] p-3 text-sm text-[#B42318]">
          <p>{failure}</p>
          <a
            className="mt-2 inline-flex min-h-11 items-center gap-1 font-semibold underline"
            href={siteWhatsappHref("Hi Kutchi Hub, I want to book a ticket / hotel / holiday package. Please help me.")}
            target="_blank"
            rel="noopener noreferrer"
          >
            <MessageCircle className="h-4 w-4" aria-hidden /> WhatsApp us instead
          </a>
        </div>
      )}

      <div className="flex flex-col items-stretch gap-2 lg:items-start">
        <button type="submit" disabled={sending} className={CTA_CLASS}>
          {sending ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <Send className="h-5 w-5" aria-hidden />}
          {sending ? "Sending…" : "Send enquiry"}
        </button>
        <p className="text-xs text-[#5A6578]">No payment on this website. We call you back with the best price.</p>
      </div>
    </form>
  );
}

/** Step 3: "Request mil gayi! Ref: TRV-xxxx" and a WhatsApp button with the trip already typed. */
export function EnquiryDone({ refCode, summary, onAnother }: { refCode: string; summary: TravelSummary; onAnother: () => void }) {
  const top = useRef<HTMLElement>(null);
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => {
    top.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    let cancelled = false;
    void supabase.auth.getSession().then(({ data }) => {
      if (!cancelled && data.session) setSignedIn(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  const wa = siteWhatsappHref(customerWhatsappText(summary, refCode));
  return (
    <section ref={top} data-travel-done role="status" className="scroll-mt-24 rounded-2xl bg-[#F0FAF4] p-5 text-center sm:p-8 lg:mx-auto lg:max-w-2xl">
      <CheckCircle2 className="mx-auto h-12 w-12 text-[#17803D]" aria-hidden />
      <h2 className="mt-3 text-2xl font-extrabold text-[#0B3A6E]">Request mil gayi!</h2>
      <p className="mt-1 text-base font-semibold text-[#0B3A6E]">
        Ref: <span data-travel-ref className="tracking-wider">{refCode}</span>
      </p>
      <button
        type="button"
        onClick={() => void navigator.clipboard?.writeText(refCode).then(() => toast.success("Reference copied"), () => undefined)}
        className="mx-auto mt-1 inline-flex min-h-11 items-center gap-1 px-3 text-sm font-semibold text-[#134C8C] hover:underline"
      >
        <Copy className="h-4 w-4" aria-hidden /> Copy reference
      </button>
      <p className="mt-2 text-base font-semibold text-[#0B3A6E]">Hamari team aapko call karegi.</p>
      <p className="mt-0.5 text-sm text-[#5A6578]" lang="gu">અમારી ટીમ તમને જલ્દી call કરશે.</p>

      <a
        data-travel-wa
        href={wa}
        target="_blank"
        rel="noopener noreferrer"
        className="mx-auto mt-5 inline-flex h-14 w-full max-w-sm items-center justify-center gap-2 rounded-full bg-[#25D366] px-6 text-base font-bold text-[#06361B] shadow-md transition-colors hover:bg-[#20BD5A] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#25D366]/40"
      >
        <MessageCircle className="h-5 w-5" aria-hidden /> WhatsApp us the details
      </a>
      <p className="mt-2 text-xs text-[#5A6578]">Send this message on WhatsApp for the quickest reply.</p>

      <div className="mt-4 flex flex-wrap items-center justify-center gap-x-5 gap-y-1 text-sm">
        <button type="button" className="inline-flex min-h-11 items-center gap-1 font-semibold text-[#134C8C] hover:underline" onClick={onAnother}>
          <MapPinned className="h-4 w-4" aria-hidden /> Send another enquiry
        </button>
        {signedIn && (
          <Link to="/dashboard" search={{ tab: "travel" }} className="inline-flex min-h-11 items-center font-semibold text-[#134C8C] hover:underline">
            See my travel enquiries
          </Link>
        )}
      </div>
    </section>
  );
}
