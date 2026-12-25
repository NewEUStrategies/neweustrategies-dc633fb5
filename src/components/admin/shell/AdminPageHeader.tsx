// NAGŁÓWEK STRONY PANELU: jeden `h1`, jeden układ, jedno miejsce na akcje.
//
// Ikona pochodzi z mapy nawigacji (`useAdminNavIcon`), więc ekran i jego pozycja
// w pasku bocznym zawsze pokazują ten sam znak. Tytuł, opis i akcje stoją w jednym
// wierszu; na wąskim ekranie akcje schodzą pod tytuł, zamiast go ściskać.
import type { ReactNode } from "react";
import { useAdminScreenTitle } from "@/components/admin/shell/AdminDocumentTitle";
import { useAdminNavIcon } from "@/components/admin/shell/adminNavContext";
import type { AdminNavIcon } from "@/lib/admin/adminNav";
import { cn } from "@/lib/utils";

export type AdminPageHeaderProps = {
  title: ReactNode;
  description?: ReactNode;
  /** Własna ikona ekranu; `null` = bez ikony. Domyślnie ikona pozycji menu. */
  icon?: AdminNavIcon | null;
  /** Odznaki obok tytułu: status, licznik, język. */
  meta?: ReactNode;
  /** Przyciski ekranu; główny jako ostatni, przy prawej krawędzi. */
  actions?: ReactNode;
  /** Powrót do listy nad tytułem ekranu szczegółów. */
  back?: ReactNode;
  titleId?: string;
  className?: string;
};

export function AdminPageHeader({
  title,
  description,
  icon,
  meta,
  actions,
  back,
  titleId,
  className,
}: AdminPageHeaderProps) {
  useAdminScreenTitle(title);
  const navIcon = useAdminNavIcon();
  const Icon = icon === undefined ? navIcon : icon;
  return (
    <header
      data-admin-page-header=""
      className={cn(
        "mb-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between",
        className,
      )}
    >
      <div className="flex min-w-0 items-center gap-3">
        {Icon ? (
          // `p-0!`: `.admin-compact` daje każdej ramce „karty” odstęp 12 px i ściskało to ikonę.
          <span
            aria-hidden="true"
            className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg border border-border bg-card p-0! text-muted-foreground"
          >
            <Icon className="size-4" />
          </span>
        ) : null}
        <div className="min-w-0">
          {back ? <div className="mb-0.5 text-[12px] text-muted-foreground">{back}</div> : null}
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <h1 id={titleId} className="m-0 min-w-0 break-words font-display">
              {title}
            </h1>
            {meta}
          </div>
          {description ? (
            <p className="m-0 mt-0.5 max-w-[72ch] text-pretty text-muted-foreground">
              {description}
            </p>
          ) : null}
        </div>
      </div>
      {actions ? (
        <div className="flex shrink-0 flex-wrap items-center gap-2 md:justify-end">{actions}</div>
      ) : null}
    </header>
  );
}
