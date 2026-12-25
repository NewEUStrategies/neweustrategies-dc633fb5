// PASEK KONTEKSTU nad treścią: „gdzie jestem" (okruszki) i „co mogę zrobić stąd"
// (utwórz). Na telefonie niesie też przycisk szuflady z pełną nawigacją.
//
// NIE JEST PRZYKLEJONY. Ekrany panelu mają własne przyklejone paski (zakładki
// sekcji, akcje buildera, nagłówki tabel) liczone od góry okna; drugi przyklejony
// element pod nimi kazałby każdemu z nich znać cudzą wysokość.
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useState } from "react";
import { ChevronRight, Menu, Plus } from "@/lib/lucide-shim";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ADMIN_CONTEXT_BAR_CLASS } from "@/components/admin/adminShellGeometry";
import { useAdminNavPlace } from "@/components/admin/shell/adminNavContext";
import { quickCreateActions } from "@/lib/admin/quickCreate";
import { cn } from "@/lib/utils";

type AdminContextBarProps = {
  path: string;
  roles: readonly string[];
  isAdmin: boolean;
  onOpenNav: () => void;
};

export function AdminContextBar({ path, roles, isAdmin, onOpenNav }: AdminContextBarProps) {
  const { t } = useTranslation();
  const { group, item } = useAdminNavPlace();
  const [createOpen, setCreateOpen] = useState(false);
  const actions = quickCreateActions({ isAdmin, roles });
  const atItemRoot = item !== null && "to" in item && item.to === path;

  return (
    <div data-admin-context-bar className={ADMIN_CONTEXT_BAR_CLASS}>
      <button
        type="button"
        onClick={onOpenNav}
        aria-label={t("admin.sidebar.openNav")}
        className="-ml-1 inline-flex size-8 shrink-0 items-center justify-center rounded-md text-foreground hover:bg-muted pointer-coarse:size-11 sm:hidden"
      >
        <Menu className="size-5" aria-hidden="true" />
      </button>
      <nav aria-label={t("admin.contextBar.breadcrumbs")} className="min-w-0 flex-1">
        <ol className="flex min-w-0 items-center gap-1 text-[12px] text-muted-foreground">
          <li className={cn("shrink-0", (group?.label || item) && "max-sm:hidden")}>
            <Link
              to="/admin"
              activeOptions={{ exact: true }}
              className="rounded hover:text-foreground"
            >
              {t("admin.contextBar.root")}
            </Link>
          </li>
          {group?.label ? (
            <li className="flex min-w-0 shrink-0 items-center gap-1 max-sm:hidden">
              <ChevronRight className="size-3 shrink-0 opacity-60" aria-hidden="true" />
              <span className="truncate">{group.label}</span>
            </li>
          ) : null}
          {item && group?.label ? (
            <li className="flex min-w-0 items-center gap-1">
              <ChevronRight
                className="size-3 shrink-0 opacity-60 max-sm:hidden"
                aria-hidden="true"
              />
              {atItemRoot || !("to" in item) ? (
                <span aria-current="page" className="truncate font-medium text-foreground">
                  {item.label}
                </span>
              ) : (
                <Link
                  to={item.to}
                  search={item.search}
                  className="truncate rounded font-medium text-foreground underline-offset-2 hover:underline"
                >
                  {item.label}
                </Link>
              )}
            </li>
          ) : null}
        </ol>
      </nav>
      {actions.length > 0 ? (
        <Popover open={createOpen} onOpenChange={setCreateOpen}>
          <PopoverTrigger asChild>
            <button
              type="button"
              className="inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-md border border-border bg-card px-3 text-[12px] font-medium leading-none text-foreground transition hover:bg-muted pointer-coarse:h-11"
            >
              <Plus className="size-3.5 shrink-0" aria-hidden="true" />
              {t("admin.contextBar.create")}
            </button>
          </PopoverTrigger>
          <PopoverContent
            align="end"
            className="w-56 p-1.5"
            aria-label={t("admin.contextBar.create")}
          >
            <ul className="space-y-0.5">
              {actions.map((action) => (
                <li key={action.id}>
                  <Link
                    to={action.to}
                    search={action.search}
                    onClick={() => setCreateOpen(false)}
                    className="flex items-center gap-2 rounded-md px-2 py-1.5 text-[13px] text-popover-foreground hover:bg-muted"
                  >
                    <action.icon className="size-3.5 shrink-0" />
                    {t(action.labelKey)}
                  </Link>
                </li>
              ))}
            </ul>
          </PopoverContent>
        </Popover>
      ) : null}
    </div>
  );
}
