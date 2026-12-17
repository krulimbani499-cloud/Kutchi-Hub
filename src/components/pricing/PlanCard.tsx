import { Award, Check, Crown, Gem, Monitor, ShieldCheck, Sparkles, X, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { PlanRow } from "@/lib/plans.functions";
import { perMonthPrice, periodLabel, planPeriodMonths } from "@/lib/subscription-utils";
import { CONTACT_PHONE } from "@/lib/contact";
import { telHref } from "@/lib/phone";

// The icon of a plan: by its name first (Silver, Gold, ...), else by the icon word saved in the plans table.
const slugIcon: Record<string, LucideIcon> = {
  silver: ShieldCheck,
  gold: Award,
  platinum: Crown,
  diamond: Gem,
  enterprise: Monitor,
};
const iconWordMap: Record<string, LucideIcon> = {
  crown: Crown,
  gem: Gem,
  award: Award,
  "shield-check": ShieldCheck,
  sparkles: Sparkles,
};

const GOLD_GRADIENT = "from-[#f5d77a] via-[#c9a227] to-[#8a6a10]";
const BRAND_GRADIENT = "from-[#e5202a] via-[#ff6a00] to-[#ffc41a]";

/** The small orange tick used in every feature list. */
export function FeatureTick({ gold = false }: { gold?: boolean }) {
  return (
    <span
      className={`mt-0.5 inline-flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full ${
        gold ? "bg-[#c9a227]/20 text-[#8a6a10]" : "bg-[#ff6a00]/15 text-[#ff6a00]"
      }`}
      aria-hidden
    >
      <Check className="h-3 w-3" strokeWidth={3} />
    </span>
  );
}

/** "01", "02", ... in the top corner of a card. */
export function CardNumber({ n }: { n: number }) {
  return <span className="font-mono text-sm tracking-[0.2em] text-[#1f1714]/40">{String(n).padStart(2, "0")}</span>;
}

/** The frosted-glass look every pricing card shares. */
export const GLASS =
  "border border-white/90 bg-white/60 shadow-[0_12px_40px_-14px_rgba(140,70,20,0.22)] backdrop-blur-xl";

interface Props {
  plan: PlanRow;
  /** Position on the page, shown as "01", "02", ... */
  number: number;
  onSelect?: () => void;
}

export function PlanCard({ plan, number, onSelect }: Props) {
  const isDiamond = plan.slug === "diamond";
  const isEnterprise = plan.slug === "enterprise";
  const isPopular = plan.is_popular && !isDiamond;
  const Icon = slugIcon[plan.slug] ?? iconWordMap[plan.icon ?? "sparkles"] ?? Sparkles;
  const price = Number(plan.price_yearly);
  const isFree = price === 0;
  // How long the price covers: 3 years for Silver / Gold / Platinum, 5 years for Enterprise and Diamond (a year for every plan
  // until billing_period_months exists in the database).
  const months = planPeriodMonths(plan);

  // Diamond's "Custom website not included" is a small note under the list, not a feature.
  const features = (plan.features ?? []).filter((f) => !(isDiamond && /not included/i.test(f)));

  const featureList = (
    <ul className="flex-1 space-y-2.5">
      {features.map((f, i) => (
        <li key={i} className="flex items-start gap-2.5 text-sm text-[#1f1714] xl:text-[13px]">
          <FeatureTick gold={isDiamond} />
          <span>{f}</span>
        </li>
      ))}
      {/* Product catalog (PDF): shown from the plan's allow_catalog flag. Hidden when the flag is missing (SQL not applied)
          or when the feature list already mentions a catalog. */}
      {plan.allow_catalog !== undefined && !features.some((f) => /catalog/i.test(f)) &&
        (plan.allow_catalog ? (
          <li className="flex items-start gap-2.5 text-sm text-[#1f1714] xl:text-[13px]">
            <FeatureTick gold={isDiamond} />
            <span>Product catalog (PDF)</span>
          </li>
        ) : (
          <li className="flex items-start gap-2.5 text-sm text-[#1f1714]/50 xl:text-[13px]">
            <span className="mt-0.5 inline-flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-[#1f1714]/5" aria-hidden>
              <X className="h-3 w-3" />
            </span>
            <span className="line-through">Product catalog (PDF)</span>
            <span className="sr-only">not included</span>
          </li>
        ))}
    </ul>
  );

  const buttonClass = isDiamond
    ? "bg-[#1f1714] text-[#f5d77a] hover:bg-[#2c211c] hover:text-[#f5d77a]"
    : isPopular
      ? "border-0 bg-gradient-to-r from-[#e5202a] to-[#ff6a00] text-white shadow-[0_10px_28px_-6px_rgba(255,106,0,0.65)] hover:brightness-105"
      : "border border-[#1f1714]/15 bg-white/70 text-[#1f1714] shadow-none hover:bg-white";

  const card = (
    <div
      className={`relative flex h-full flex-col overflow-hidden p-7 xl:p-5 ${
        isDiamond || isPopular ? "rounded-[calc(1.5rem-1.5px)] border-0 bg-white/85 backdrop-blur-xl" : `rounded-3xl ${GLASS}`
      }`}
    >
      {isDiamond && (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(245,215,122,0.5),transparent_55%)]"
        />
      )}

      <div className="relative flex items-center justify-between">
        <span
          className={`inline-flex h-[46px] w-[46px] items-center justify-center rounded-2xl ${
            isDiamond ? "bg-[#c9a227]/20 text-[#8a6a10]" : "bg-[#ff6a00]/10 text-[#ff6a00]"
          }`}
        >
          <Icon className="h-6 w-6" />
        </span>
        <CardNumber n={number} />
      </div>

      <h3
        className={`relative mt-5 text-2xl font-extrabold tracking-tight xl:text-xl min-[1400px]:text-2xl ${
          isDiamond ? "bg-gradient-to-r from-[#b8921f] via-[#9a7512] to-[#6f5208] bg-clip-text text-transparent" : "text-[#1f1714]"
        }`}
      >
        {plan.name}
      </h3>
      {plan.description && (
        <p className="relative mt-1 line-clamp-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#1f1714]/55">{plan.description}</p>
      )}

      <div className="relative mt-5">
        {isFree ? (
          <div className="text-4xl font-extrabold text-[#1f1714] xl:text-3xl">Free</div>
        ) : (
          <>
            <div className="flex flex-wrap items-baseline gap-1.5">
              <span
                className={`text-4xl font-extrabold tracking-tight xl:text-3xl ${
                  isDiamond ? "bg-gradient-to-r from-[#c9a227] to-[#8a6a10] bg-clip-text text-transparent" : "text-[#1f1714]"
                }`}
              >
                ₹{price.toLocaleString("en-IN")}
              </span>
              <span className="text-sm text-[#1f1714]/55">/ {periodLabel(months)}</span>
            </div>
            {months > 1 && (
              <p className="mt-1 text-sm text-[#1f1714]/60">≈ ₹{perMonthPrice(price, months).toLocaleString("en-IN")} per month</p>
            )}
          </>
        )}
      </div>

      <div className="relative my-5 h-px bg-[#1f1714]/10" />

      <div className="relative flex flex-1 flex-col">
        {featureList}
        {isDiamond && <p className="mt-4 text-xs italic text-[#1f1714]/55">Custom website not included</p>}
        {isEnterprise && <p className="mt-4 text-xs italic text-[#1f1714]/55">Hosting &amp; domain not included</p>}
      </div>

      <Button onClick={onSelect} className={`relative mt-7 h-11 w-full rounded-xl text-sm font-bold ${buttonClass}`}>
        {isDiamond ? "Go Diamond" : isFree ? "Get Started" : "Contact to Upgrade"}
      </Button>
      {!isFree && (
        <a
          href={telHref(CONTACT_PHONE)}
          className="relative mt-2 text-center text-xs font-medium text-[#1f1714]/55 underline-offset-2 hover:text-[#ff6a00] hover:underline"
        >
          or call {CONTACT_PHONE}
        </a>
      )}
    </div>
  );

  if (isDiamond || isPopular) {
    // Gradient border: the card sits inside a 1.5px gradient frame. The pill sits on the top edge.
    const frame = isDiamond ? GOLD_GRADIENT : BRAND_GRADIENT;
    return (
      <div
        className={`relative h-full rounded-3xl bg-gradient-to-br p-[1.5px] ${frame} ${
          isDiamond ? "shadow-[0_0_60px_-8px_rgba(201,162,39,0.55)]" : "shadow-[0_18px_50px_-14px_rgba(255,106,0,0.45)]"
        }`}
      >
        <span
          className={`absolute -top-3 z-10 whitespace-nowrap rounded-full px-3.5 py-1 text-[10px] font-extrabold uppercase tracking-[0.14em] ${
            isDiamond
              ? "left-7 bg-[#1f1714] text-[#f5d77a] xl:left-5"
              : "left-1/2 -translate-x-1/2 bg-gradient-to-r from-[#e5202a] to-[#ff6a00] text-white"
          }`}
        >
          {isDiamond ? (
            <>
              {/* Five cards across leave no room for the long name between 1280 and 1399px: "All India" there, the full name elsewhere. */}
              <span className="xl:max-[1399px]:hidden">♛ Special National Package</span>
              <span className="hidden xl:max-[1399px]:inline">♛ All India</span>
            </>
          ) : (
            "Most Popular"
          )}
        </span>
        {card}
      </div>
    );
  }
  return card;
}
