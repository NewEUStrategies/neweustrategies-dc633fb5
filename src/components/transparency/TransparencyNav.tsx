// Pasek nawigacji modułu przejrzystości - na każdej stronie modułu. Pozycje są
// linkami z własnym adresem (SSR, `head()`, wpis w mapie strony), aktywną
// pozycję czyta router. Wzorzec i uzasadnienie: components/legal/LegalDocSwitcher.
import { Link, useRouterState } from "@tanstack/react-router";
import { resolveTransparencyNav } from "@/lib/transparency/nav";
import { useTransparencyVisibility } from "@/lib/transparency/useTransparencyVisibility";

export function TransparencyNav() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const nav = resolveTransparencyNav(pathname, useTransparencyVisibility());

  return (
    <nav aria-label={nav.label} className="rounded-lg border border-border bg-muted/20 p-3 sm:p-4">
      <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        {nav.label}
      </p>
      <ul className="flex flex-wrap gap-1.5">
        {nav.items.map((item) => (
          <li key={item.href}>
            <Link
              to={item.href}
              aria-current={item.active ? "page" : undefined}
              className={
                "inline-flex rounded-[6px] px-2.5 py-1 text-xs transition-colors " +
                (item.active
                  ? "bg-brand-ink/10 text-brand-ink font-medium ring-1 ring-brand-ink/30"
                  : "border border-border bg-background/60 text-muted-foreground hover:text-foreground")
              }
            >
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
