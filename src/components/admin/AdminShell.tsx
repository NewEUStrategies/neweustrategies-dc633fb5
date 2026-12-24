// POWŁOKA PANELU: pasek boczny (na telefonie szuflada), pasek kontekstu i treść.
//
// Ten plik trzyma STAN i układ; kawałki paska mieszkają w `admin/shell/`:
// marka, wyszukiwarka, nawigacja, stopka, wysuwane grupy zwiniętego paska.
// Geometria (szerokości, wysokości, odstępy) wychodzi z `adminShellGeometry.ts`
// i jest wspólna ze szkieletem ładowania.
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useAuth } from "@/hooks/useAuth";
import { AdminLangBar } from "@/components/admin/AdminLangBar";
import { AdminSidebarModeControl } from "@/components/admin/AdminSidebarModeControl";
import {
  AdminSidebarExtrasProvider,
  useAdminSidebarExtrasSlot,
} from "@/components/admin/AdminSidebarExtras";
import {
  ADMIN_SIDEBAR_BRAND_BOX_CLASS,
  ADMIN_SIDEBAR_FRAME_CLASS,
  adminContentColumnClass,
  adminContentPaddingClass,
  adminContextBarVisibilityClass,
  adminShellRootClass,
  adminSidebarBrandRowClass,
  adminSidebarWidthClass,
  isAdminSidebarCompact,
  isAdminThemeOptionsRoute,
  type AdminSidebarMode,
} from "@/components/admin/adminShellGeometry";
import {
  AdminSidebarBrand,
  SIDEBAR_LOGO_DEFAULTS,
  type SidebarLogoCfg,
} from "@/components/admin/shell/AdminSidebarBrand";
import { AdminContextBar } from "@/components/admin/shell/AdminContextBar";
import { AdminSidebarFooter } from "@/components/admin/shell/AdminSidebarFooter";
import { AdminSidebarNav } from "@/components/admin/shell/AdminSidebarNav";
import { AdminSidebarSearch } from "@/components/admin/shell/AdminSidebarSearch";
import { SidebarTooltip } from "@/components/admin/shell/AdminNavRow";
import {
  AdminNavPlaceContext,
  NO_NAV_PLACE,
  type AdminNavPlace,
} from "@/components/admin/shell/adminNavContext";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { TooltipProvider } from "@/components/ui/tooltip";
import {
  adminNavItemKey,
  buildAdminNavGroups,
  isCompactSidebarRoute,
  resolveActiveNavTarget,
  searchAdminNav,
} from "@/lib/admin/adminNav";
import {
  defaultCollapsedNavGroups,
  readCollapsedNavGroups,
  readPinnedNavItems,
  saveCollapsedNavGroups,
  savePinnedNavItems,
  togglePinnedNavItem,
} from "@/lib/admin/adminNavPreferences";
import {
  readRememberedSidebarStyle,
  readSidebarMode,
  rememberSidebarStyle,
  saveSidebarMode,
} from "@/lib/admin/sidebarStylePreference";
import type { SidebarStyle } from "@/lib/builder/sidebarStyles";
import { useClubPendingCounts } from "@/lib/clubs/useClubs";
import { resolveSetting, siteSettingsQueryOptions } from "@/lib/useSiteSetting";
import { useIsomorphicLayoutEffect } from "@/lib/react/useIsomorphicLayoutEffect";
import { cn } from "@/lib/utils";

/** Stała tożsamość „brak ról" - nowa tablica w każdym renderze psułaby `useMemo` mapy. */
const NO_ROLES: readonly string[] = [];

export function AdminShell({
  children,
  hideSidebar,
}: {
  children: ReactNode;
  hideSidebar?: boolean;
}) {
  return (
    <AdminSidebarExtrasProvider>
      <AdminShellInner hideSidebar={hideSidebar}>{children}</AdminShellInner>
    </AdminSidebarExtrasProvider>
  );
}

/**
 * Okna, listy i dymki montują się w portalu, POZA korzeniem powłoki, więc
 * reguły `.admin-compact` ich nie sięgają i ich kontrolki miałyby inną wysokość
 * niż te na ekranie. Atrybut na `<html>` rozciąga na nie tokeny z
 * `admin-styles.css`; znika razem z panelem, więc witryna go nie widzi.
 */
function useAdminSurface() {
  useIsomorphicLayoutEffect(() => {
    document.documentElement.setAttribute("data-admin-surface", "");
    return () => document.documentElement.removeAttribute("data-admin-surface");
  }, []);
}

/**
 * WARIANT PASKA NAJEMCY.
 *
 * SZEROKOŚĆ PASKA JEST DECYZJĄ UKŁADU, więc nie wolno jej podjąć dwa razy.
 * `useSiteSetting` scala domyślne z danymi i NIE ODRÓŻNIA "jeszcze nie wiem" od
 * "najemca ma style-1", a te dwa stany prowadzą do dwóch szerokości (14 rem vs
 * 3 rem dla `style-4`). Czytamy więc surowe zapytanie: dopóki mapa ustawień nie
 * przyjechała, pierwszym malowaniem rządzi wariant ZAPAMIĘTANY z poprzedniego
 * wejścia (`lib/admin/sidebarStylePreference.ts`, naprawa CLS 0,532).
 *
 * `dataUpdatedAt > 0`, nie samo `data !== undefined`: loader korzenia zasiewa
 * pustą mapę z `updatedAt: 0`, gdy fala 1 nic nie dowiozła. Potraktowanie takiego
 * zasiewu jako rozstrzygnięcia skasowałoby z pamięci poprawny wariant najemcy.
 */
function useTenantSidebarStyle(): SidebarStyle {
  const settingsQuery = useQuery(siteSettingsQueryOptions);
  const themeOpts = resolveSetting<SidebarLogoCfg>(
    settingsQuery.data,
    "theme_options",
    SIDEBAR_LOGO_DEFAULTS,
  );
  // Inicjalizator, nie odczyt w renderze: zapis z innej karty nie może
  // przestawić układu w środku sesji.
  const [rememberedStyle] = useState<SidebarStyle | null>(() =>
    typeof window === "undefined" ? null : readRememberedSidebarStyle(),
  );
  const settingsResolved = settingsQuery.data !== undefined && settingsQuery.dataUpdatedAt > 0;
  const resolvedStyle: SidebarStyle | null = settingsResolved
    ? (themeOpts.sidebars?.style ?? "style-1")
    : null;
  useEffect(() => {
    if (resolvedStyle) rememberSidebarStyle(resolvedStyle);
  }, [resolvedStyle]);
  return resolvedStyle ?? rememberedStyle ?? "style-1";
}

function AdminShellInner({
  children,
  hideSidebar,
}: {
  children: ReactNode;
  hideSidebar?: boolean;
}) {
  const { t } = useTranslation();
  useAdminSurface();
  const { isAdmin, isSuperAdmin, roles: sessionRoles } = useAuth();
  // Dokładne role sesji - widoczność huba „Przychód i lejek" (`adminNav`).
  const roles = sessionRoles ?? NO_ROLES;
  // Licznik kolejek klubów (premoderacja + prośby o dostęp) na skrócie w menu.
  const clubCounts = useClubPendingCounts(isAdmin);
  const clubPending =
    (clubCounts.data?.moderationPending ?? 0) + (clubCounts.data?.joinRequests ?? 0);
  const navigate = useNavigate();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const locationSearch = useRouterState({ select: (s) => s.location.search });
  const { extras } = useAdminSidebarExtrasSlot();
  const sidebarStyle = useTenantSidebarStyle();

  const isEditRoute = isCompactSidebarRoute(path);
  const isThemeOptions = isAdminThemeOptionsRoute(path);
  const [sidebarMode, setSidebarMode] = useState(readSidebarMode);
  const compact = isAdminSidebarCompact({
    isEditRoute,
    style: sidebarStyle,
    mode: sidebarMode,
    hasExtras: Boolean(extras),
  });

  function updateSidebarMode(mode: AdminSidebarMode) {
    setSidebarMode(mode);
    saveSidebarMode(mode);
  }

  const groups = useMemo(
    () => buildAdminNavGroups({ t, isAdmin, isSuperAdmin, clubPending, roles }),
    [t, isAdmin, isSuperAdmin, clubPending, roles],
  );

  // DOKŁADNIE JEDNA aktywna pozycja: wygrywa najdłuższe dopasowanie, więc
  // podtrasa nie podświetla się razem z pozycją nadrzędną.
  const activeTo = useMemo(
    () => resolveActiveNavTarget(groups, path, locationSearch),
    [groups, path, locationSearch],
  );
  const place = useMemo<AdminNavPlace>(() => {
    if (activeTo === null) return NO_NAV_PLACE;
    for (const group of groups) {
      const item = group.items.find((entry) => adminNavItemKey(entry) === activeTo);
      if (item) return { group, item };
    }
    return NO_NAV_PLACE;
  }, [groups, activeTo]);

  const [query, setQuery] = useState("");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const drawerSearchRef = useRef<HTMLInputElement | null>(null);
  const results = useMemo(() => searchAdminNav(groups, query), [groups, query]);
  const searching = query.trim().length > 0;

  // `null` = nikt nie ustawił własnego układu, więc obowiązuje domyślny. Powłoka
  // montuje się dopiero po hydratacji, stąd odczyt w inicjalizatorze: układ grup
  // jest gotowy na pierwsze malowanie, a nie po efekcie.
  const [savedCollapsed, setSavedCollapsed] = useState<string[] | null>(readCollapsedNavGroups);
  const collapsedGroups = useMemo(
    () => savedCollapsed ?? defaultCollapsedNavGroups(groups),
    [savedCollapsed, groups],
  );
  const toggleGroup = (id: string) => {
    const next = collapsedGroups.includes(id)
      ? collapsedGroups.filter((group) => group !== id)
      : [...collapsedGroups, id];
    setSavedCollapsed(next);
    saveCollapsedNavGroups(next);
  };
  const [pinned, setPinned] = useState<string[]>(readPinnedNavItems);
  const togglePin = (key: string) => {
    const next = togglePinnedNavItem(pinned, key);
    setPinned(next);
    savePinnedNavItems(next);
  };

  // Skrót klawiaturowy: Cmd/Ctrl+K ustawia fokus na wyszukiwarce panelu.
  // Faza PRZECHWYTYWANIA: globalna paleta (`useCommandPaletteShortcut`) słucha
  // na tym samym oknie i ustępuje, gdy zdarzenie jest już `defaultPrevented`.
  // W fazie bąbelkowania kolejność zależała od tego, który nasłuch zarejestrował
  // się pierwszy (wejście wprost na /admin vs przejście z witryny), więc raz
  // wygrywał panel, a raz paleta.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const field = searchRef.current;
      if (field && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        field.focus();
        field.select();
      }
    };
    window.addEventListener("keydown", onKey, { capture: true });
    return () => window.removeEventListener("keydown", onKey, { capture: true });
  }, []);

  const openFirstResult = () => {
    const first = results[0]?.item;
    if (!first || !("to" in first)) return;
    setQuery("");
    setDrawerOpen(false);
    // `search` jedzie razem z celem: skrót ⌘K do podstrony z `?tab=` ma
    // wylądować tam samo, co klik w wynik.
    void navigate({ to: first.to, search: first.search });
  };

  const navFor = (isCompact: boolean, onNavigate: () => void) => (
    <AdminSidebarNav
      groups={groups}
      path={path}
      activeTo={activeTo}
      compact={isCompact}
      collapsedGroups={collapsedGroups}
      onToggleGroup={toggleGroup}
      pinned={pinned}
      onTogglePin={togglePin}
      results={!isCompact && searching ? results : null}
      query={query.trim()}
      extras={extras}
      onNavigate={onNavigate}
    />
  );

  return (
    <AdminNavPlaceContext.Provider value={place}>
      <div data-admin-shell="" className={adminShellRootClass(Boolean(hideSidebar))}>
        {hideSidebar && <AdminLangBar />}
        {!hideSidebar && (
          <aside
            data-sidebar="sidebar"
            data-sidebar-style={sidebarStyle}
            data-sidebar-expanded={!compact || undefined}
            style={{ viewTransitionName: "admin-sidebar" }}
            className={cn(
              adminSidebarWidthClass(compact),
              ADMIN_SIDEBAR_FRAME_CLASS,
              "transition-all duration-200",
            )}
          >
            <TooltipProvider delayDuration={0}>
              <div className={ADMIN_SIDEBAR_BRAND_BOX_CLASS}>
                <div className={cn("flex items-center gap-2", compact && "flex-col")}>
                  <SidebarTooltip label={t("admin.nav.dashboard")} compact={compact}>
                    <Link
                      to="/admin"
                      data-sidebar-brand
                      title={compact ? undefined : t("admin.nav.dashboard")}
                      // Marka NIE JEST pozycją menu. Domyślnie `Link` dokłada klasę
                      // `active` na każdej podtrasie `/admin/*`, a arkusz maluje
                      // `.active` kolorem tekstu pozycji aktywnej (biały) - na
                      // przezroczystym tle nazwa serwisu znikała z paska.
                      activeProps={NO_ACTIVE_PROPS}
                      // WYSOKOŚĆ WIERSZA MARKI JEST PRZYPIĘTA (`h-8`/`h-9`), bo
                      // zawartość zmienia się PO pierwszym malowaniu: napis, a po
                      // odpowiedzi bazy logo najemcy. Bez tego cała nawigacja pod
                      // spodem zjeżdżała w dół.
                      className={`font-display font-bold text-sm flex items-center overflow-hidden min-w-0 ${compact ? "justify-center" : "justify-start"} ${adminSidebarBrandRowClass(compact)} bg-transparent hover:bg-transparent`}
                    >
                      <AdminSidebarBrand compact={compact} />
                    </Link>
                  </SidebarTooltip>
                  <AdminSidebarModeControl
                    compact={compact}
                    mode={sidebarMode}
                    onChange={updateSidebarMode}
                  />
                </div>
              </div>
              {!compact && (
                <AdminSidebarSearch
                  inputRef={searchRef}
                  query={query}
                  onQueryChange={setQuery}
                  onSubmit={openFirstResult}
                />
              )}
              {navFor(compact, () => setQuery(""))}
              <AdminSidebarFooter compact={compact} />
            </TooltipProvider>
          </aside>
        )}
        {!hideSidebar && (
          <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
            <SheetContent
              side="left"
              data-sidebar="sidebar"
              aria-describedby={undefined}
              className="flex w-[min(20rem,88vw)] flex-col gap-0 p-0"
            >
              <SheetTitle className="flex h-14 shrink-0 items-center border-b border-border px-4 pr-12 text-sm">
                <AdminSidebarBrand compact={false} />
              </SheetTitle>
              <TooltipProvider delayDuration={0}>
                <AdminSidebarSearch
                  inputRef={drawerSearchRef}
                  query={query}
                  onQueryChange={setQuery}
                  onSubmit={openFirstResult}
                />
                {navFor(false, () => {
                  setQuery("");
                  setDrawerOpen(false);
                })}
                <AdminSidebarFooter compact={false} />
              </TooltipProvider>
            </SheetContent>
          </Sheet>
        )}
        <main
          id="main-content"
          className={adminContentColumnClass({ hideSidebar: Boolean(hideSidebar), isEditRoute })}
          style={{ viewTransitionName: "admin-main" }}
        >
          {!hideSidebar && (
            <div className={adminContextBarVisibilityClass(isEditRoute)}>
              <AdminContextBar
                path={path}
                roles={roles}
                isAdmin={isAdmin}
                onOpenNav={() => setDrawerOpen(true)}
              />
            </div>
          )}
          <div
            data-admin-content
            className={adminContentPaddingClass({ isEditRoute, isThemeOptions })}
          >
            {children}
          </div>
        </main>
      </div>
    </AdminNavPlaceContext.Provider>
  );
}

const NO_ACTIVE_PROPS = {};
