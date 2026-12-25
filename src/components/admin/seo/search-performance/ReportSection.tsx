// Atom raportu: ramka z tytułem, jednym zdaniem wyjaśnienia i treścią albo
// zdaniem zamiast niej.
import type { ReactNode } from "react";

export function ReportSection({
  title,
  hint,
  empty = false,
  children,
}: {
  title: string;
  hint: string;
  /** Zdanie zamiast treści, gdy nie ma czego pokazać. */
  empty?: string | false;
  children: ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-[6px] border border-border bg-card">
      <header className="border-b border-border px-4 py-3">
        <h3 className="m-0 text-sm font-semibold">{title}</h3>
        <p className="m-0 mt-0.5 text-xs text-muted-foreground">{hint}</p>
      </header>
      <div className="px-4 py-3">
        {empty ? <p className="m-0 text-sm text-muted-foreground">{empty}</p> : children}
      </div>
    </section>
  );
}
