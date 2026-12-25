import type { ReactNode } from "react";

// The look shared by the text pages (About, Terms, Disclaimer, Contact): a title, an optional "last updated" line, and a card of sections.

export function InfoPage({ title, updated, intro, children }: { title: string; updated?: string; intro?: string; children: ReactNode }) {
  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <h1 className="mb-2 text-2xl font-bold text-foreground">{title}</h1>
      {updated && <p className="mb-6 text-sm text-muted-foreground">Last updated: {updated}</p>}
      {intro && <p className="mb-6 text-base leading-relaxed text-muted-foreground">{intro}</p>}
      <div className="space-y-6 rounded-2xl border border-border bg-card p-5 text-muted-foreground sm:p-6">{children}</div>
    </div>
  );
}

export const H2 = ({ children }: { children: ReactNode }) => <h2 className="mb-2 text-lg font-semibold text-foreground">{children}</h2>;

export const P = ({ children }: { children: ReactNode }) => <p className="leading-relaxed [&:not(:first-child)]:mt-3">{children}</p>;

export const UL = ({ children }: { children: ReactNode }) => <ul className="list-disc space-y-1.5 pl-5 leading-relaxed">{children}</ul>;
