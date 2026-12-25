// NAWIGACJA PASKA: przypięte, grupy (akordeon), wyniki wyszukiwania i slot
// `extras`. Ten sam komponent rysuje pasek rozwinięty i szufladę na telefonie;
// pasek zwinięty dostaje ikony grup z wysuwaną listą (`AdminNavFlyout`).
import { useTranslation } from "react-i18next";
import { ChevronDown, Star } from "@/lib/lucide-shim";
import type { ExtraNav } from "@/components/admin/AdminSidebarExtras";
import {
  AdminNavRow,
  NavBadge,
  SidebarRowButton,
  SidebarTooltip,
} from "@/components/admin/shell/AdminNavRow";
import { AdminNavFlyout } from "@/components/admin/shell/AdminNavFlyout";
import {
  adminNavItemKey,
  type AdminNavGroup,
  type AdminNavItem,
  type AdminNavSearchHit,
} from "@/lib/admin/adminNav";
import { cn } from "@/lib/utils";

/**
 * Czy grupa prowadzi do bieżącej trasy. Rozstrzyga JEDYNA aktywna pozycja, więc
 * `/admin/settings/marketing` otwiera Marketing, a nie dodatkowo System (tam
 * mieszka nadrzędne `/admin/settings`). Prefiks liczy się dopiero wtedy, gdy
 * żadna pozycja nie jest aktywna.
 */
function groupIsCurrent(group: AdminNavGroup, path: string, activeTo: string | null): boolean {
  if (activeTo !== null) return group.items.some((item) => adminNavItemKey(item) === activeTo);
  return group.items.some(
    (item) => "to" in item && (path === item.to || path.startsWith(`${item.to}/`)),
  );
}

/** Suma kolejek w grupie - zwinięta grupa nie może ukryć czekającej pracy. */
function groupBadge(group: AdminNavGroup): number {
  return group.items.reduce(
    (sum, item) => sum + ("to" in item && typeof item.badge === "number" ? item.badge : 0),
    0,
  );
}

type AdminSidebarNavProps = {
  groups: AdminNavGroup[];
  path: string;
  activeTo: string | null;
  compact: boolean;
  collapsedGroups: readonly string[];
  onToggleGroup: (id: string) => void;
  pinned: readonly string[];
  onTogglePin: (key: string) => void;
  /** Wyniki wyszukiwania albo `null`, gdy pole jest puste. */
  results: AdminNavSearchHit[] | null;
  query: string;
  extras: ExtraNav | null;
  onNavigate: () => void;
};

export function AdminSidebarNav({
  groups,
  path,
  activeTo,
  compact,
  collapsedGroups,
  onToggleGroup,
  pinned,
  onTogglePin,
  results,
  query,
  extras,
  onNavigate,
}: AdminSidebarNavProps) {
  const { t } = useTranslation();
  const shared = {
    activeTo,
    externalHint: t("admin.nav.externalNewTab"),
    badgeLabel: t("admin.nav.pendingItems"),
    onNavigate,
  };
  const pinFor = (item: AdminNavItem) => {
    const key = adminNavItemKey(item);
    const isPinned = pinned.includes(key);
    return {
      pinned: isPinned,
      label: t(isPinned ? "admin.sidebar.unpin" : "admin.sidebar.pin", { name: item.label }),
      onToggle: () => onTogglePin(key),
    };
  };

  if (results) {
    return (
      <nav aria-label={t("admin.sidebar.searchResults")} className="flex-1 overflow-y-auto p-2">
        <div className="space-y-0.5">
          {results.length === 0 ? (
            <p className="px-2 py-3 text-[12px] text-muted-foreground">
              {t("admin.sidebar.searchEmpty", { query })}
            </p>
          ) : (
            results.map((hit) => (
              <AdminNavRow
                key={`${hit.groupId}-${adminNavItemKey(hit.item)}`}
                item={hit.item}
                compact={false}
                groupLabel={hit.groupLabel}
                {...shared}
              />
            ))
          )}
        </div>
      </nav>
    );
  }

  // Przypięte tylko spośród pozycji, które rola WIDZI: klucz zapamiętany na
  // koncie z większymi uprawnieniami nie może pokazać martwego skrótu.
  const itemsByKey = new Map(
    groups.flatMap((group) => group.items).map((item) => [adminNavItemKey(item), item]),
  );
  const pinnedItems = pinned.flatMap((key) => itemsByKey.get(key) ?? []);

  return (
    <nav
      aria-label={t("admin.sidebar.navLabel")}
      className={cn("flex-1 overflow-y-auto p-2", compact ? "space-y-0.5" : "space-y-1")}
    >
      {pinnedItems.length > 0 && !compact ? (
        <div data-admin-nav-pinned className="mb-2 border-b border-border/60 pb-2">
          <p
            data-sidebar="group-label"
            className="flex items-center gap-1.5 px-2 pb-1 pt-0.5 text-[11px] font-semibold text-muted-foreground"
          >
            <Star className="size-3" aria-hidden="true" />
            {t("admin.sidebar.pinned")}
          </p>
          <div className="space-y-0.5">
            {pinnedItems.map((item) => (
              <AdminNavRow
                key={adminNavItemKey(item)}
                item={item}
                compact={false}
                pin={pinFor(item)}
                {...shared}
              />
            ))}
          </div>
        </div>
      ) : null}
      {groups.map((group) => {
        const hasActive = groupIsCurrent(group, path, activeTo);
        const badge = groupBadge(group);
        if (compact) {
          return group.label ? (
            <div key={group.id}>
              <AdminNavFlyout group={group} active={hasActive} badge={badge} {...shared} />
            </div>
          ) : (
            <div key={group.id} className="space-y-0.5">
              {group.items.map((item) => (
                <SidebarTooltip key={adminNavItemKey(item)} label={item.label} compact>
                  <AdminNavRow item={item} compact {...shared} />
                </SidebarTooltip>
              ))}
            </div>
          );
        }
        // Grupa bez etykiety nie ma przełącznika, więc nie wolno jej schować:
        // zapisany kiedyś identyfikator zabierałby skrót do kokpitu na stałe.
        const collapsed = Boolean(group.label) && !hasActive && collapsedGroups.includes(group.id);
        const GroupIcon = group.icon;
        return (
          <div key={group.id}>
            {group.label ? (
              <button
                type="button"
                onClick={() => onToggleGroup(group.id)}
                data-sidebar="group-label"
                aria-label={group.label}
                aria-expanded={!collapsed}
                className={cn(
                  "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] font-semibold transition hover:bg-muted",
                  hasActive ? "text-foreground" : "text-muted-foreground",
                )}
              >
                {GroupIcon ? <GroupIcon className="size-3.5 shrink-0" /> : null}
                <span className="truncate">{group.label}</span>
                {collapsed && badge > 0 ? (
                  <NavBadge count={badge} label={shared.badgeLabel} />
                ) : null}
                <ChevronDown
                  className={cn(
                    "size-3.5 shrink-0 opacity-60 transition-transform",
                    !(collapsed && badge > 0) && "ml-auto",
                    collapsed && "-rotate-90",
                  )}
                  aria-hidden="true"
                />
              </button>
            ) : null}
            {!collapsed ? (
              <div
                className={cn(
                  "space-y-0.5",
                  // Linia prowadząca wiąże pozycje z ich grupą, gdy obok siebie
                  // stoją dwie rozwinięte.
                  group.label && "mb-2 ml-[0.9375rem] mt-0.5 border-l border-border pl-1.5",
                )}
              >
                {group.items.map((item) => (
                  <AdminNavRow
                    key={adminNavItemKey(item)}
                    item={item}
                    compact={false}
                    pin={group.label ? pinFor(item) : undefined}
                    {...shared}
                  />
                ))}
              </div>
            ) : null}
          </div>
        );
      })}

      {extras && !compact && (
        <div className="mt-4 space-y-0.5 border-t border-border pt-3">
          {extras.title && (
            <div
              data-sidebar="group-label"
              className="px-2 pb-1 text-[11px] font-semibold text-muted-foreground"
            >
              {extras.title}
            </div>
          )}
          {extras.items.map((it) => (
            <SidebarRowButton
              key={it.id}
              icon={it.icon}
              label={it.label}
              compact={compact}
              tone="accent"
              active={extras.activeId === it.id}
              onClick={() => {
                extras.onSelect(it.id);
                onNavigate();
              }}
            />
          ))}
        </div>
      )}
    </nav>
  );
}
