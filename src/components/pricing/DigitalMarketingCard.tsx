import { MessageCircle, Megaphone, Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CONTACT_PHONE } from "@/lib/contact";
import { telHref, whatsappHref } from "@/lib/phone";
import { CardNumber, FeatureTick, GLASS } from "./PlanCard";

const FEATURES = [
  "Social media management (Instagram & Facebook)",
  "Reels & creative design",
  "Google & Meta ads campaigns",
  "Google Business Profile setup",
  "SEO for your website",
  "WhatsApp marketing",
];

const MESSAGE = "Hi Kutchi Hub, I want a custom Digital Marketing plan for my business.";

/**
 * The Digital Marketing offer: a fixed card on the pricing page (it is NOT a row of the plans table and has no price). People
 * ask for a custom plan by WhatsApp or phone.
 */
export function DigitalMarketingCard({ number }: { number: number }) {
  return (
    <div className={`relative overflow-hidden rounded-3xl p-7 sm:p-8 ${GLASS}`} data-digital-marketing>
      {/* red -> orange accent along the left edge */}
      <div aria-hidden className="absolute inset-y-0 left-0 w-1.5 bg-gradient-to-b from-[#e5202a] to-[#ff6a00]" />

      <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <div className="flex items-center gap-4">
            <span className="inline-flex h-[46px] w-[46px] items-center justify-center rounded-2xl bg-[#ff6a00]/10 text-[#ff6a00]">
              <Megaphone className="h-6 w-6" />
            </span>
            <CardNumber n={number} />
          </div>
          <h3 className="mt-5 text-2xl font-extrabold tracking-tight text-[#1f1714]">Digital Marketing</h3>
          <p className="mt-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#1f1714]/55">Custom plan for your brand</p>
          <p className="mt-5 text-3xl font-extrabold tracking-tight text-[#1f1714]">Custom pricing</p>
          <p className="mt-1 text-sm text-[#1f1714]/60">Tell us your goals, we&apos;ll share a plan</p>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row lg:flex-col lg:items-stretch">
          <Button asChild className="h-11 rounded-xl bg-[#25D366] px-6 text-sm font-bold text-white hover:bg-[#1fb957]">
            <a href={whatsappHref(CONTACT_PHONE, MESSAGE) ?? "#"} target="_blank" rel="noopener noreferrer">
              <MessageCircle className="h-4 w-4" /> WhatsApp us
            </a>
          </Button>
          <Button asChild className="h-11 rounded-xl border border-[#1f1714]/15 bg-white/70 px-6 text-sm font-bold text-[#1f1714] shadow-none hover:bg-white">
            <a href={telHref(CONTACT_PHONE)}>
              <Phone className="h-4 w-4" /> Call us
            </a>
          </Button>
        </div>
      </div>

      <div className="my-6 h-px bg-[#1f1714]/10" />

      <ul className="grid grid-cols-1 gap-x-8 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
        {FEATURES.map((f) => (
          <li key={f} className="flex items-start gap-2.5 text-sm text-[#1f1714]">
            <FeatureTick />
            <span>{f}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
