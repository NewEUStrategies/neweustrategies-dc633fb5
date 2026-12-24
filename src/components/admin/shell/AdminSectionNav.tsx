// ZAKŁADKI SEKCJI PANELU: podstrony jednego modułu pod paskiem kontekstu.
//
// To są ODNOŚNIKI (`nav` + `aria-current`), nie `role="tablist"`: każda pozycja
// ma własny adres, otwiera się w nowej karcie i nie obsługuje strzałek. Nazwę
// sekcji niosą okruszki, więc pasek nie dokłada drugiego `h1` obok tytułu strony.
//
// JEDEN WIERSZ, ZAWSZE. Wiele zakładek przewija się w poziomie zamiast łamać
// w dwa rzędy, a aktywna sama wjeżdża w widok (Newsletter ma ich jedenaście).
import { useEffect, useRef } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import type { AdminNavIcon, AdminNavSearch } from "@/lib/admin/adminNav";
import { cn } from "@/lib/utils";

export type AdminSectionTab = {
  to: string;
  search?: AdminNavSearch;
  label: string;
  icon?: AdminNavIcon;
  /** Adres startowy sekcji: aktywny tylko przy dokładnym trafieniu. */
  exact?: boolean;
  /** Przedrostek adresu, gdy zakładka obejmuje więcej niż swój `to`. */
  match?: string;
  badge?: { count: number; label: string };
};

export function isSectionTabActive(tab: AdminSectionTab, pathname: string): boolean {
  const base = tab.match ?? tab.to;
  if (pathname === base) return true;
  // Granica segmentu: `/admin/seo` nie może świecić na `/admin/seo-raport`.
  return !tab.exact && pathname.startsWith(`${base}/`);
}

type AdminSectionNavProps = {
  label: string;
  tabs: readonly AdminSectionTab[];
  /** Drugi poziom (podsekcja) rysuje się lżej i bez linii na całą szerokość. */
  level?: 1 | 2;
  className?: string;
};

export function AdminSectionNav({ label, tabs, level = 1, className }: AdminSectionNavProps) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const scroller = useRef<HTMLDivElement | null>(null);

  // Przewija TYLKO pasek. `scrollIntoView` ruszyłby też całą stronę w pionie.
  useEffect(() => {
    const box = scroller.current;
    const active = box?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!box || !active) return;
    const left = active.offsetLeft - box.offsetLeft;
    if (left < box.scrollLeft || left + active.offsetWidth > box.scrollLeft + box.clientWidth) {
      box.scrollLeft = left - (box.clientWidth - active.offsetWidth) / 2;
    }
  }, [pathname]);

  return (
    <nav
      aria-label={label}
      data-admin-section-nav={level}
      className={cn(
        level === 1
          ? "mx-[calc(var(--admin-pad-x,0px)*-1)] mb-4 mt-[calc(var(--admin-pad-y,0px)*-1)] border-b border-border bg-card/60 px-(--admin-pad-x) lg:mb-5"
          : "mb-4",
        className,
      )}
    >
      <div ref={scroller} className="overflow-x-auto overscroll-x-contain [scrollbar-width:none]">
        <ul className={cn("m-0 flex w-max list-none p-0", level === 1 ? "gap-1" : "gap-1.5")}>
          {tabs.map((tab) => {
            const active = isSectionTabActive(tab, pathname);
            return (
              <li key={`${tab.to}?${JSON.stringify(tab.search ?? {})}`} className="flex">
                <Link
                  to={tab.to}
                  search={tab.search}
                  // Router dokłada własne `aria-current` przy dopasowaniu po
                  // przedrostku - bez `exact` pulpit sekcji byłby „bieżący"
                  // na każdej jej podstronie.
                  activeOptions={{ exact: tab.exact ?? false, includeSearch: false }}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "inline-flex items-center justify-center gap-1.5 whitespace-nowrap text-[13px] font-medium leading-none transition-colors",
                    "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
                    level === 1
                      ? "h-10 border-b-2 border-t-2 border-t-transparent px-2.5 pointer-coarse:h-11"
                      : "h-8 rounded-md border px-3 pointer-coarse:h-11",
                    level === 1 &&
                      (active
                        ? "border-b-brand text-foreground"
                        : "border-b-transparent text-muted-foreground hover:text-foreground"),
                    level === 2 &&
                      (active
                        ? "border-border bg-card text-foreground shadow-xs"
                        : "border-transparent text-muted-foreground hover:bg-muted hover:text-foreground"),
                  )}
                >
                  {tab.icon ? <tab.icon className="size-3.5 shrink-0" /> : null}
                  {tab.label}
                  {tab.badge && tab.badge.count > 0 ? (
                    <span
                      aria-label={tab.badge.label}
                      className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-brand/20 px-1 text-[10px] font-semibold leading-none tabular-nums text-brand-ink dark:text-brand"
                    >
                      {tab.badge.count > 99 ? "99+" : tab.badge.count}
                    </span>
                  ) : null}
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </nav>
  );
}
