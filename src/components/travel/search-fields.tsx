import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { Check, Minus, Plus } from "lucide-react";
import { citySubText, searchCities, type CityMode, type CityOption } from "@/lib/travel-cities";
import { dateParts, pickFromOption, pickFromText, type CityPick } from "@/lib/travel-search";

// The boxes of the /travel search card. Every box is "small grey label / big bold navy value / small grey sub-text"; a tap opens its
// input or picker. Colours: navy #0B3A6E (values), muted #5A6578 (labels), border #DCE2EC, orange #F07A12 (accent; orange TEXT on white
// is always #B35207 for contrast).

export const NAVY = "#0B3A6E";

const FIELD_BASE =
  "relative min-w-0 rounded-xl border border-[#DCE2EC] bg-white transition-colors focus-within:ring-2 focus-within:ring-[#F07A12]/50 lg:rounded-none lg:border-0 lg:border-l lg:border-[#DCE2EC] lg:first:rounded-l-xl lg:first:border-l-0 lg:last:rounded-r-xl lg:[flex:var(--grow,1)_1_0%]";

/** Closes `onClose` on a tap / click outside `ref` and on Escape, while `active`. */
export function useDismiss(ref: React.RefObject<HTMLElement | null>, active: boolean, onClose: () => void) {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!active) return;
    const down = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) close.current();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") close.current();
    };
    document.addEventListener("pointerdown", down);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", down);
      document.removeEventListener("keydown", key);
    };
  }, [active, ref]);
}

type ShellProps = {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  error?: string;
  /** The look of an empty value ("— Tap to add"). */
  muted?: boolean;
  className?: string;
  style?: React.CSSProperties;
  "data-field"?: string;
};

function FieldText({ label, value, sub, muted }: Pick<ShellProps, "label" | "value" | "sub" | "muted">) {
  return (
    <>
      <span className="block text-xs font-medium uppercase tracking-wide text-[#5A6578]">{label}</span>
      <span className={`mt-0.5 block truncate text-lg font-bold leading-snug sm:text-xl lg:text-[22px] ${muted ? "text-[#5A6578]/70" : "text-[#0B3A6E]"}`}>{value}</span>
      {sub ? <span className="mt-0.5 block truncate text-xs text-[#5A6578]">{sub}</span> : null}
    </>
  );
}

function FieldError({ id, error }: { id: string; error?: string }) {
  if (!error) return null;
  return (
    <p id={id} role="alert" className="px-3.5 pb-2 text-xs font-medium text-[#B42318]">
      {error}
    </p>
  );
}

// ---- A box with a panel (travellers, class, month) ----------------------------------------------------------------------------------

export function PanelField({
  id,
  open,
  onOpenChange,
  align = "left",
  panelLabel,
  children,
  style,
  error,
  ...text
}: ShellProps & { id: string; open: boolean; onOpenChange: (v: boolean) => void; align?: "left" | "right"; panelLabel: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const panelId = useId();
  useDismiss(ref, open, () => onOpenChange(false));
  return (
    <div ref={ref} style={style} data-field={id} className={`${FIELD_BASE} ${open ? "z-30 ring-2 ring-[#F07A12]/50" : ""}`}>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => onOpenChange(!open)}
        className="block min-h-[70px] sm:min-h-[76px] w-full rounded-xl px-3.5 py-2.5 text-left focus-visible:outline-none lg:rounded-none"
      >
        <FieldText {...text} />
      </button>
      <FieldError id={`${id}-error`} error={error} />
      {open && (
        <div
          id={panelId}
          role="dialog"
          aria-label={panelLabel}
          className={`absolute top-full z-40 mt-1.5 w-[min(20rem,calc(100vw-2.5rem))] rounded-2xl border border-[#DCE2EC] bg-white p-4 shadow-[0_12px_32px_rgba(11,58,110,0.18)] ${align === "right" ? "right-0" : "left-0"}`}
        >
          {children}
        </div>
      )}
    </div>
  );
}

/** One row of a traveller panel: "Adults  (12+ yrs)   [-] 2 [+]". */
export function Stepper({ label, hint, value, min, max, onChange }: { label: string; hint?: string; value: number; min: number; max: number; onChange: (n: number) => void }) {
  return (
    <div className="flex items-center justify-between gap-3 py-1.5">
      <div className="min-w-0">
        <p className="text-sm font-semibold text-[#0B3A6E]">{label}</p>
        {hint ? <p className="text-xs text-[#5A6578]">{hint}</p> : null}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          aria-label={`Fewer ${label}`}
          disabled={value <= min}
          onClick={() => onChange(value - 1)}
          className="grid h-11 w-11 place-items-center rounded-full border border-[#DCE2EC] text-[#0B3A6E] transition-colors hover:border-[#F07A12] disabled:opacity-35 disabled:hover:border-[#DCE2EC]"
        >
          <Minus className="h-4 w-4" aria-hidden />
        </button>
        <span className="w-7 text-center text-base font-bold text-[#0B3A6E]" aria-live="polite">
          {value}
        </span>
        <button
          type="button"
          aria-label={`More ${label}`}
          disabled={value >= max}
          onClick={() => onChange(value + 1)}
          className="grid h-11 w-11 place-items-center rounded-full border border-[#DCE2EC] text-[#0B3A6E] transition-colors hover:border-[#F07A12] disabled:opacity-35 disabled:hover:border-[#DCE2EC]"
        >
          <Plus className="h-4 w-4" aria-hidden />
        </button>
      </div>
    </div>
  );
}

export function PanelDone({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="mt-2 min-h-11 w-full rounded-full bg-[#0B3A6E] px-4 text-sm font-bold text-white hover:bg-[#134C8C]">
      Done
    </button>
  );
}

/** A list of choices in a panel (a class, a month). */
export function OptionList({ options, value, onPick, columns = 1 }: { options: readonly { value: string; label: string }[]; value: string; onPick: (v: string) => void; columns?: 1 | 2 }) {
  return (
    <div role="radiogroup" className={`grid gap-1 ${columns === 2 ? "grid-cols-2" : "grid-cols-1"}`}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value || "any"}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onPick(o.value)}
            className={`flex min-h-11 items-center justify-between gap-2 rounded-lg px-3 text-left text-sm font-semibold transition-colors ${
              on ? "bg-[#FFF1E3] text-[#B35207]" : "text-[#0B3A6E] hover:bg-[#F4F6FA]"
            }`}
          >
            <span className="truncate">{o.label}</span>
            {on ? <Check className="h-4 w-4 shrink-0" aria-hidden /> : null}
          </button>
        );
      })}
    </div>
  );
}

// ---- A date box: the phone's / browser's own date picker opens on a tap ---------------------------------------------------------------

export function DateField({
  id,
  label,
  value,
  min,
  onChange,
  onBeforeOpen,
  emptyValue = "Select date",
  emptySub = "Tap to choose",
  error,
  style,
}: {
  id: string;
  label: string;
  value: string;
  min: string;
  onChange: (v: string) => void;
  /** Called when the box is tapped, before the picker opens (the Return box turns a one-way trip into a round trip here). */
  onBeforeOpen?: () => void;
  emptyValue?: string;
  emptySub?: string;
  error?: string;
  style?: React.CSSProperties;
}) {
  const parts = dateParts(value);
  const input = useRef<HTMLInputElement>(null);
  const errorId = `${id}-error`;
  return (
    <div style={style} data-field={id} className={FIELD_BASE}>
      <div className="relative min-h-[70px] sm:min-h-[76px] px-3.5 py-2.5">
        <div className="pointer-events-none">
          <FieldText label={label} value={parts ? parts.big : emptyValue} sub={parts ? parts.day : emptySub} muted={!parts} />
        </div>
        <input
          ref={input}
          id={id}
          type="date"
          min={min}
          value={value}
          aria-label={`${label}${parts ? `: ${parts.big}, ${parts.day}` : ""}`}
          aria-invalid={!!error}
          aria-describedby={error ? errorId : undefined}
          suppressHydrationWarning
          onChange={(e) => onChange(e.target.value)}
          onClick={(e) => {
            onBeforeOpen?.();
            // Desktop browsers only open the calendar from their little icon; showPicker() opens it from anywhere on the box.
            try {
              e.currentTarget.showPicker?.();
            } catch {
              /* the browser has no picker (or refused): the typed date field still works */
            }
          }}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        />
      </div>
      <FieldError id={errorId} error={error} />
    </div>
  );
}

// ---- A city box with suggestions -------------------------------------------------------------------------------------------------------

export function CityField({
  id,
  label,
  mode,
  value,
  onPick,
  open,
  onOpenChange,
  error,
  placeholder,
  emptySub,
  align = "left",
  style,
}: {
  id: string;
  label: string;
  mode: CityMode;
  value: CityPick | null;
  onPick: (c: CityPick) => void;
  open: boolean;
  onOpenChange: (v: boolean) => void;
  error?: string;
  placeholder: string;
  emptySub: string;
  align?: "left" | "right";
  style?: React.CSSProperties;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const [q, setQ] = useState("");
  const [typed, setTyped] = useState(false);
  const [active, setActive] = useState(0);

  const options = useMemo(() => searchCities(typed ? q : "", mode), [q, typed, mode]);
  const text = q.replace(/\s+/g, " ").trim();
  const exact = options.some((o) => o.name.toLowerCase() === text.toLowerCase());
  // "Use “text”" only when the list has nothing for it (a town that is not in the list); a tap outside or Tab keeps typed text anyway.
  const showFree = typed && text.length >= 2 && !exact && options.length === 0;

  // Opening the box: the input starts with the current choice, all selected, so typing replaces it.
  useEffect(() => {
    if (!open) return;
    setQ(value?.name ?? "");
    setTyped(false);
    setActive(0);
    const t = window.setTimeout(() => inputRef.current?.select(), 0);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const commitTyped = () => {
    if (typed) {
      const p = pickFromText(q);
      if (p) onPick(p);
    }
  };
  // A tap outside keeps what was typed (a town that is not in the list is fine).
  useDismiss(ref, open, () => {
    commitTyped();
    onOpenChange(false);
  });

  const choose = (c: CityOption) => {
    onPick(pickFromOption(c));
    onOpenChange(false);
  };
  const rows = options.length + (showFree ? 1 : 0);

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => (rows ? (a + 1) % rows : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => (rows ? (a - 1 + rows) % rows : 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (active < options.length && options[active]) choose(options[active]);
      else if (showFree) {
        commitTyped();
        onOpenChange(false);
      } else if (options[0]) choose(options[0]);
    } else if (e.key === "Tab") {
      commitTyped();
      onOpenChange(false);
    }
  };

  const sub = value ? citySubText(value, mode) : emptySub;
  const errorId = `${id}-error`;
  return (
    <div ref={ref} style={style} data-field={id} className={`${FIELD_BASE} ${open ? "z-30 ring-2 ring-[#F07A12]/50" : ""}`}>
      {open ? (
        <div className="min-h-[70px] sm:min-h-[76px] px-3.5 py-2.5">
          <label htmlFor={`${id}-input`} className="block text-xs font-medium uppercase tracking-wide text-[#5A6578]">
            {label}
          </label>
          <input
            ref={inputRef}
            id={`${id}-input`}
            role="combobox"
            aria-expanded
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={`${listId}-${active}`}
            autoComplete="off"
            autoCapitalize="words"
            spellCheck={false}
            value={q}
            maxLength={80}
            placeholder={placeholder}
            onChange={(e) => {
              setQ(e.target.value);
              setTyped(true);
              setActive(0);
            }}
            onKeyDown={onKeyDown}
            className="mt-0.5 block h-8 w-full min-w-0 bg-transparent text-lg font-bold leading-snug text-[#0B3A6E] placeholder:font-semibold placeholder:text-[#5A6578]/60 focus:outline-none sm:text-xl lg:text-[22px]"
          />
          <span className="mt-0.5 block truncate text-xs text-[#5A6578]">{typed ? "Type a city, airport code or place" : sub}</span>
        </div>
      ) : (
        <button
          type="button"
          aria-haspopup="listbox"
          aria-expanded={false}
          aria-describedby={error ? errorId : undefined}
          onClick={() => onOpenChange(true)}
          className="block min-h-[70px] sm:min-h-[76px] w-full rounded-xl px-3.5 py-2.5 text-left focus-visible:outline-none lg:rounded-none"
        >
          <FieldText label={label} value={value ? value.name : placeholder} sub={sub} muted={!value} />
        </button>
      )}
      <FieldError id={errorId} error={error} />
      {open && (
        <ul
          id={listId}
          role="listbox"
          aria-label={`${label} suggestions`}
          className={`absolute top-full z-40 mt-1.5 max-h-[19rem] w-[min(21rem,calc(100vw-2.5rem))] overflow-y-auto rounded-2xl border border-[#DCE2EC] bg-white py-1.5 shadow-[0_12px_32px_rgba(11,58,110,0.18)] ${align === "right" ? "right-0" : "left-0"}`}
        >
          {options.map((c, i) => (
            <li key={c.name} id={`${listId}-${i}`} role="option" aria-selected={i === active}>
              <button
                type="button"
                // Keep the focus in the box: a tap must pick the row, not first blur the input.
                onPointerDown={(e) => e.preventDefault()}
                onMouseEnter={() => setActive(i)}
                onClick={() => choose(c)}
                className={`flex min-h-12 w-full items-center justify-between gap-3 px-3.5 py-1.5 text-left ${i === active ? "bg-[#F4F6FA]" : ""}`}
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm font-bold text-[#0B3A6E]">{c.name}</span>
                  <span className="block truncate text-xs text-[#5A6578]">{citySubText(c, mode)}</span>
                </span>
                {(mode === "flight" ? c.code : mode === "train" ? c.station : c.code) ? (
                  <span className="shrink-0 rounded-md bg-[#F4F6FA] px-1.5 py-0.5 text-xs font-bold text-[#134C8C]">{mode === "train" ? c.station : c.code}</span>
                ) : null}
              </button>
            </li>
          ))}
          {showFree && (
            <li id={`${listId}-${options.length}`} role="option" aria-selected={active === options.length}>
              <button
                type="button"
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => {
                  commitTyped();
                  onOpenChange(false);
                }}
                className={`flex min-h-12 w-full items-center px-3.5 py-1.5 text-left text-sm font-semibold text-[#B35207] ${active === options.length ? "bg-[#F4F6FA]" : ""}`}
              >
                <span className="truncate">Use “{text}”</span>
              </button>
            </li>
          )}
          {rows === 0 && <li className="px-3.5 py-3 text-sm text-[#5A6578]">Type at least 2 letters</li>}
        </ul>
      )}
    </div>
  );
}
