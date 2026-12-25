// STOPKA PASKA: kto jest zalogowany i cztery akcje w jednym wierszu.
//
// Wcześniej były to cztery pełne wiersze (strona, motyw, język, wylogowanie),
// czyli 120 px stałej wysokości odebrane nawigacji na każdym ekranie, a panel
// nigdzie nie mówił, NA CZYIM koncie pracuje - przy kilku kontach redakcyjnych
// i trybie „oglądaj jako" to jest informacja, a nie ozdoba.
import { Link, useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { ExternalLink, LogOut, Moon, Sun } from "@/lib/lucide-shim";
import { useAuth } from "@/hooks/useAuth";
import { useTheme } from "@/components/ThemeProvider";
import { SidebarTooltip } from "@/components/admin/shell/AdminNavRow";
import { cn } from "@/lib/utils";

const ACTION_CLASS =
  "inline-flex h-8 flex-1 items-center justify-center rounded-md text-[12px] font-medium transition hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring";

/** Nazwa z konta; `user_metadata` to dowolny JSON, więc liczy się tylko napis. */
function accountName(user: { email?: string; user_metadata?: unknown } | null | undefined): string {
  const meta = user?.user_metadata;
  if (meta && typeof meta === "object") {
    for (const key of ["full_name", "display_name", "name"] as const) {
      const value = (meta as Record<string, unknown>)[key];
      if (typeof value === "string" && value.trim()) return value.trim();
    }
  }
  return user?.email ?? "";
}

function initials(name: string): string {
  const words = name
    .replace(/@.*$/, "")
    .split(/[\s._-]+/)
    .filter(Boolean);
  return (words[0]?.[0] ?? "") + (words.length > 1 ? (words[words.length - 1]?.[0] ?? "") : "");
}

export function AdminSidebarFooter({ compact }: { compact: boolean }) {
  const { t, i18n } = useTranslation();
  const { user, signOut, isSuperAdmin, isAdmin, roles } = useAuth();
  const { theme, toggle } = useTheme();
  const navigate = useNavigate();
  const isPolish = (i18n.language ?? "pl").startsWith("pl");
  const langLabel = isPolish ? "PL" : "EN";

  const name = accountName(user);
  const roleKey = isSuperAdmin
    ? "superAdmin"
    : isAdmin
      ? "admin"
      : (roles ?? []).some((role) => role === "editor")
        ? "editor"
        : "author";

  const handleSignOut = async () => {
    await signOut();
    void navigate({ to: "/login" });
  };

  return (
    <div className="shrink-0 border-t border-border p-2">
      {name && !compact ? (
        <div className="mb-1 flex items-center gap-2 px-1.5 py-1">
          <span
            aria-hidden="true"
            className="inline-flex size-7 shrink-0 items-center justify-center rounded-full border border-border text-[11px] font-semibold uppercase"
          >
            {initials(name)}
          </span>
          <span className="min-w-0 flex-1 leading-tight">
            <span className="block truncate text-[12.5px] font-medium" title={name}>
              {name}
            </span>
            <span className="block truncate text-[11px] opacity-70">
              {t(`admin.sidebar.role.${roleKey}`)}
            </span>
          </span>
        </div>
      ) : null}
      <div className={cn("flex gap-0.5", compact && "flex-col")}>
        <SidebarTooltip label={t("admin.viewSite")} compact side={compact ? "right" : "top"}>
          <Link to="/" aria-label={t("admin.viewSite")} className={ACTION_CLASS}>
            <ExternalLink className="size-3.5" aria-hidden="true" />
          </Link>
        </SidebarTooltip>
        <SidebarTooltip label={t("admin.theme")} compact side={compact ? "right" : "top"}>
          <button
            type="button"
            onClick={toggle}
            aria-label={t("admin.theme")}
            className={ACTION_CLASS}
          >
            {theme === "dark" ? <Sun className="size-3.5" /> : <Moon className="size-3.5" />}
          </button>
        </SidebarTooltip>
        <SidebarTooltip label={t("admin.language")} compact side={compact ? "right" : "top"}>
          <button
            type="button"
            onClick={() => void i18n.changeLanguage(isPolish ? "en" : "pl")}
            className={ACTION_CLASS}
          >
            {langLabel}
          </button>
        </SidebarTooltip>
        <SidebarTooltip label={t("admin.signout")} compact side={compact ? "right" : "top"}>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            aria-label={t("admin.signout")}
            className={cn(ACTION_CLASS, "text-destructive hover:bg-destructive/10")}
          >
            <LogOut className="size-3.5" />
          </button>
        </SidebarTooltip>
      </div>
    </div>
  );
}
