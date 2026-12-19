import type { ReactNode } from "react";

// Pieces shared by the two forms of /travel (the normal enquiry form and the Udaipur Getaway form).

export const FIELD = "h-12 w-full min-w-0 rounded-lg border border-input bg-background px-3 text-base shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ff6a00]/60 disabled:opacity-60";

export function Field({ label, gu, error, htmlFor, children, hint }: { label: string; gu: string; error?: string; htmlFor: string; children: ReactNode; hint?: string }) {
  return (
    <div className="min-w-0">
      <label htmlFor={htmlFor} className="mb-1 block text-sm font-semibold text-foreground">
        {label} <span className="font-normal text-muted-foreground">/ {gu}</span>
      </label>
      {children}
      {hint && !error && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
      {error && (
        <p id={`${htmlFor}-error`} role="alert" className="mt-1 text-xs font-medium text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

/** A row of big "pick one" buttons (aria-pressed), used for trip type, food, gender ... */
export function ChoiceRow<T extends string>({
  label,
  options,
  value,
  onChange,
  columns = "grid-cols-2",
  name,
}: {
  label: string;
  options: readonly { value: T; en: string; gu: string }[];
  value: string;
  onChange: (v: T) => void;
  columns?: string;
  name: string;
}) {
  return (
    <div role="group" aria-label={label} id={name} className={`grid gap-2 ${columns}`}>
      {options.map((o) => {
        const on = value === o.value;
        return (
          <button
            key={o.value}
            type="button"
            data-choice={`${name}:${o.value}`}
            aria-pressed={on}
            onClick={() => onChange(o.value)}
            className={`min-h-12 rounded-xl border-2 px-2 py-2 text-center transition-colors ${
              on ? "border-[#ff6a00] bg-[#fff4ea] text-[#c24e00]" : "border-border bg-background text-foreground hover:border-[#ff6a00]/50"
            }`}
          >
            <span className="block text-sm font-bold leading-tight">{o.en}</span>
            <span className="block text-[11px] leading-tight text-muted-foreground">{o.gu}</span>
          </button>
        );
      })}
    </div>
  );
}
