// Wspólny szkielet stron modułu przejrzystości (/przejrzystosc, /finansowanie,
// /rada-programowa, /raport-roczny): nagłówek, nawigacja modułu, treść.
// Geometria i typografia nagłówka jak w components/legal/LegalPage - strony
// modułu sąsiadują w nawigacji z dokumentami wydawcy i mają wyglądać jak
// jedna rodzina.
import type { ReactNode } from "react";
import { TransparencyNav } from "./TransparencyNav";

interface Props {
  eyebrow: string;
  title: string;
  lead: string;
  children: ReactNode;
  footnote?: string;
}

export function TransparencyPageShell({ eyebrow, title, lead, children, footnote }: Props) {
  return (
    <main className="mx-auto max-w-4xl px-4 sm:px-6 py-10 sm:py-14 space-y-10">
      <header className="space-y-4">
        <div className="inline-flex items-center gap-2 rounded-[6px] bg-brand-ink/10 text-brand-ink px-3 py-1 text-xs font-medium ring-1 ring-brand-ink/30">
          {eyebrow}
        </div>
        <h1 className="font-display text-3xl sm:text-4xl leading-tight">{title}</h1>
        <p className="text-muted-foreground max-w-2xl">{lead}</p>
      </header>

      <TransparencyNav />

      <div className="space-y-8">{children}</div>

      {footnote ? <p className="text-xs text-muted-foreground">{footnote}</p> : null}
    </main>
  );
}

/** Komunikat pustej sekcji - stan legalny (redakcja jeszcze nie uzupełniła danych). */
export function TransparencyEmpty({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-lg border border-dashed border-border p-5 text-sm text-muted-foreground">
      {children}
    </p>
  );
}
