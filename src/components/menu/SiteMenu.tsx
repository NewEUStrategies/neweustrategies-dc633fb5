// SiteMenu - widget renderujący strukturę menu z admin/appearance/menu.
// Pobiera pozycje z publicznego query `menuWithItemsQueryOptions` (auto-sync).
// Wspiera:
//   - top-level jako linki lub triggery dropdown (gdy mają dzieci albo mega),
//   - zwykły dropdown (płaska lista dzieci),
//   - mega-panel (item.mega_enabled + mega_config.columns),
//   - wariant mobilny (accordion na <details>).
import { lazy, memo, Suspense, useEffect, useId, useRef, useState } from "react";
import { useIsomorphicLayoutEffect } from "@/lib/react/useIsomorphicLayoutEffect";
import { createPortal } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ChevronDown, ChevronRight } from "@/lib/lucide-shim";
// `MenuIcon` = `DynamicIcon` z `allowFull={false}`: nieznana nazwa ikony rysuje
// `Circle` z zestawu kuratorowanego, zamiast dociągać pełny rejestr lucide
// (109 KB gzip) w bocie menu, które jedzie na każdej stronie.
import { MenuIcon as DynamicIcon } from "@/lib/icons/DynamicIcon";
import { AppLink } from "@/components/atoms/AppLink";
import { CanvasHint } from "@/components/builder/atoms/CanvasHint";
import { useAuth } from "@/hooks/useAuth";
import { menuWithItemsQueryOptions } from "@/lib/menus/queries";
import { megaFeaturedPostQueryOptions } from "@/lib/menus/megaFeatured";
// PANEL REDAKCYJNY (mega) JEST WYŁĄCZNIE POHYDRATACYJNY - i dlatego jego kod
// nie ma prawa siedzieć w chunku wejściowym KAŻDEJ strony.
//
// `DropdownPanel` (jedyny konsument) renderuje się TYLKO w portalu, pod
// warunkiem `mounted && open && anchor`: `mounted` ustawia efekt, więc ani
// render serwerowy, ani PIERWSZY render klienta tego modułu nie dotykają.
// Statyczny import trzymał mimo to ~14 kB źródeł w domknięciu bootu - kod,
// którego czytelnik nie wykona, dopóki sam nie sięgnie do menu.
//
// KOSZT OTWARCIA SIĘ NIE ZMIENIA, bo pobranie startuje razem z INTENCJĄ
// najechania (`warmMegaPanel` w `scheduleOpen`), czyli ~80 ms przed montażem
// panelu - a `Suspense` z `fallback={null}` zachowuje dotychczasowy stan
// pośredni (portal z `opacity: 0`), więc nie ma nowego przebłysku układu.
const MegaPanelView = lazy(() =>
  import("@/components/menu/MegaPanelView").then((m) => ({ default: m.MegaPanelView })),
);

/** Start pobrania chunku panelu - wołany przy intencji najechania. */
function warmMegaPanel(): void {
  void import("@/components/menu/MegaPanelView");
}
// Reguły menu (drzewo, etykiety, wariant panelu, źródło kolumn, geometria
// panelu) mieszkają w `lib/menus/siteMenu.ts` i mają tam własne asercje -
// ten plik jest kompozycją nagłówka, nie miejscem na logikę.
import {
  buildPublicMenuTree,
  filterMenuItemsForViewer,
  hasPanel,
  isMenuItemVisible,
  megaColumnsFor,
  megaFeaturedCard,
  megaPanelHasContent,
  megaPanelLayout,
  menuBarColumns,
  menuBarItemColumn,
  menuItemHref as itemHref,
  menuItemRel,
  menuItemTarget as itemTarget,
  mobileMegaLinks,
  panelGeometry,
  panelKindFor,
  pickMenuLabel as pickLabel,
  type SiteMenuLang,
  type SiteMenuNode as TreeNode,
} from "@/lib/menus/siteMenu";
import { useMenuBarFit } from "@/components/menu/useMenuBarFit";

/**
 * Odnośnik menu to przycisk nawigacji, nie link w tekście: klasa z „button"
 * wyłącza regułę koloru linków w treści (`globalColors.ts`), więc w treści
 * strony pozycje z panelem i bez panelu mają ten sam kolor.
 */
const NAV_LINK = "menu-button";

export type { SiteMenuLang };

interface Props {
  menuKey: string;
  lang: SiteMenuLang;
  mobile?: boolean;
}

/* -------------------------------- Desktop -------------------------------- */

function DropdownPanel({
  node,
  lang,
  onRequestClose,
}: {
  node: TreeNode;
  lang: SiteMenuLang;
  onRequestClose: () => void;
}) {
  // Wariant panelu (link / dropdown / mega, razem z auto-promocją menu
  // zagnieżdżonego) rozstrzyga `panelKindFor` - patrz lib/menus/siteMenu.ts.
  if (panelKindFor(node) === "mega") {
    return <MegaPanel node={node} lang={lang} onRequestClose={onRequestClose} />;
  }
  const parentLabel = pickLabel(node, lang);
  const eyebrow = lang === "en" ? "In section" : "W sekcji";
  const sectionHome = lang === "en" ? "Section home" : "Strona sekcji";
  return (
    <div
      role="menu"
      className="menu-card overflow-hidden rounded-md border border-border/50 bg-popover text-popover-foreground ring-1 ring-black/5"
      style={{ width: "min(320px, calc(100vw - 32px))" }}
      onMouseLeave={onRequestClose}
    >
      {parentLabel ? (
        <AppLink
          href={itemHref(node)}
          target={itemTarget(node)}
          rel={menuItemRel(node)}
          className="group flex items-center gap-2 border-b border-border/50 bg-muted/30 px-3 py-2 transition-colors hover:bg-muted/50"
        >
          <span
            aria-hidden
            className="inline-block h-3.5 w-[3px] rounded-sm"
            style={{ background: "var(--brand)" }}
          />
          <span className="text-[10px] font-black uppercase tracking-[0.2em] text-muted-foreground">
            {eyebrow}
          </span>
          <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-foreground/80 transition-colors group-hover:text-brand">
            {parentLabel}
          </span>
          <ChevronRight
            size={12}
            aria-hidden
            className="ml-auto text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-brand"
          />
        </AppLink>
      ) : null}
      <ul className="menu-card-list flex flex-col gap-1 p-1.5">
        {parentLabel ? (
          <li>
            <AppLink
              href={itemHref(node)}
              target={itemTarget(node)}
              rel={menuItemRel(node)}
              className="menu-card-item menu-card-item--primary group"
              role="menuitem"
            >
              <span aria-hidden className="menu-card-item__icon menu-card-item__icon--primary">
                <ChevronRight size={13} strokeWidth={2} />
              </span>
              <span className="menu-card-item__label">{parentLabel}</span>
              <span className="menu-card-item__badge">{sectionHome}</span>
            </AppLink>
          </li>
        ) : null}

        {node.children.map((child) => (
          <SubmenuItem key={child.id} node={child} lang={lang} />
        ))}
      </ul>
    </div>
  );
}

/* ------------------------------- Mega panel ------------------------------ */
// Redesigned editorial mega menu (see MegaPanelView). Ten wrapper wybiera
// źródło kolumn (admin lub auto-derived z drzewa dzieci), pobiera featured
// wpis (per-config lub najnowszy) i przekazuje do wspólnego widoku.

function MegaPanel({
  node,
  lang,
  onRequestClose,
}: {
  node: TreeNode;
  lang: SiteMenuLang;
  onRequestClose: () => void;
}) {
  const cols = megaColumnsFor(node);
  // Układ (kolumny w rzędzie, szerokość) z konfiguracji pozycji - te same
  // wartości dostaje podgląd w edytorze, więc oba miejsca liczą siatkę 1:1.
  const layout = megaPanelLayout(node.mega_config);
  // Karta wyłączona w edytorze = brak zapytania o wpis (nie tylko brak karty).
  const featuredCard = megaFeaturedCard(node.mega_config);
  const featuredQuery = useQuery({
    ...megaFeaturedPostQueryOptions(node.mega_config.featured_post_id ?? null),
    enabled: !featuredCard.hidden,
  });
  const featured = featuredCard.hidden ? null : (featuredQuery.data ?? null);

  if (!megaPanelHasContent(node)) return null;

  return (
    <Suspense fallback={null}>
      <MegaPanelView
        cols={cols}
        lang={lang}
        parentLabel={pickLabel(node, lang)}
        parentHref={itemHref(node)}
        featured={featured}
        featuredCard={featuredCard}
        variant="live"
        onMouseLeave={onRequestClose}
        columnsPerRow={layout.columnsPerRow}
        width={layout.width}
      />
    </Suspense>
  );
}

/**
 * Pozycja płaskiej listy dropdownu.
 *
 * NIE MA tu gałęzi „pozycja z własnymi dziećmi" i nie może jej być: dropdown
 * renderuje się wyłącznie wtedy, gdy ŻADNE dziecko nie ma dzieci - inaczej
 * `panelKindFor` promuje całą pozycję do panelu redakcyjnego (mega), który
 * pokazuje drugi poziom jako kolumny. Do 18.08.2026 mieszkał tu drugi,
 * nieosiągalny wariant z własnym `useState` i zagnieżdżonym `<ul role="menu">`
 * wysuwanym w bok - martwy kod w chunku wejściowym KAŻDEJ strony.
 * Inwariant pilnuje `lib/menus/__tests__/siteMenu.test.ts`.
 */
function SubmenuItem({ node, lang }: { node: TreeNode; lang: SiteMenuLang }) {
  const label = pickLabel(node, lang);
  if (!label) return null;

  return (
    <li>
      <AppLink
        href={itemHref(node)}
        target={itemTarget(node)}
        rel={menuItemRel(node)}
        className="menu-card-item group"
        role="menuitem"
      >
        <span aria-hidden className="menu-card-item__icon">
          {node.icon ? (
            <DynamicIcon name={node.icon} size={14} strokeWidth={1.75} />
          ) : (
            <ChevronRight size={13} strokeWidth={2} />
          )}
        </span>
        <span className="menu-card-item__label">{label}</span>
        <ChevronRight size={13} aria-hidden className="menu-card-item__chevron" />
      </AppLink>
    </li>
  );
}

/** Zwłoka intencji najechania przed montażem panelu (ms). */
const HOVER_INTENT_MS = 80;

function DesktopItem({
  node,
  lang,
  column,
}: {
  node: TreeNode;
  lang: SiteMenuLang;
  /** Ścieżka siatki paska (`menuBarItemColumn`) - pozycje stoją między odstępami. */
  column: number;
}) {
  const withPanel = hasPanel(node);
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [visible, setVisible] = useState(false);
  const [anchor, setAnchor] = useState<{ top: number; left: number; width: number } | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const openTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wrapRef = useRef<HTMLLIElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) {
      setVisible(false);
      return;
    }
    const raf = requestAnimationFrame(() => setVisible(true));
    return () => cancelAnimationFrame(raf);
  }, [open]);

  useEffect(() => setMounted(true), []);

  // Oba timery (intencja najechania i zwłoka zamknięcia) muszą zginąć razem z
  // pozycją - inaczej odmontowane menu jeszcze przez chwilę ustawia stan.
  useEffect(
    () => () => {
      if (openTimer.current) clearTimeout(openTimer.current);
      if (closeTimer.current) clearTimeout(closeTimer.current);
    },
    [],
  );

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      const t = e.target as Node;
      if (wrapRef.current?.contains(t)) return;
      if (panelRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    // Kotwica przelicza się RAZ NA KLATKĘ, nie raz na zdarzenie przewijania:
    // `getBoundingClientRect()` w każdym callbacku scrolla to wymuszony reflow
    // na najgorętszej ścieżce, jaką ma przeglądarka (wzorzec z Header.tsx).
    // `passive: true` dokłada obietnicę, że nasłuch nie zawoła
    // `preventDefault`, więc kompozytor nie musi na nas czekać.
    let frame = 0;
    const onScrollOrResize = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        updateAnchor();
      });
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScrollOrResize, { capture: true, passive: true });
    window.addEventListener("resize", onScrollOrResize, { passive: true });
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScrollOrResize, { capture: true });
      window.removeEventListener("resize", onScrollOrResize);
    };
  }, [open]);

  const updateAnchor = () => {
    const el = wrapRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    setAnchor({ top: r.bottom, left: r.left, width: r.width });
  };

  // Pomiar kotwicy zostaje w gałęzi LAYOUTOWEJ na kliencie (panel dostaje
  // współrzędne przed malowaniem, więc nie mruga w lewym górnym rogu), a w
  // renderze serwerowym schodzi do `useEffect`. Menu jedzie w SSR na każdej
  // stronie; `open` jest tam `false`, więc ciało i tak byłoby puste - ale
  // `getBoundingClientRect()` w efekcie layoutowym nie ma prawa zależeć od tego,
  // że React nie odpala efektów na serwerze. Wybór gałęzi jest tu NAPISANY.
  useIsomorphicLayoutEffect(() => {
    if (open) updateAnchor();
  }, [open]);

  const scheduleClose = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => setOpen(false), 150);
  };
  const cancelClose = () => {
    if (closeTimer.current) {
      clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  };
  const cancelOpen = () => {
    if (openTimer.current) {
      clearTimeout(openTimer.current);
      openTimer.current = null;
    }
  };
  // Najechanie kursorem OTWIERA PANEL DOPIERO PO CHWILI: przejazd myszą przez
  // pasek nawigacji po drodze do treści mijał dotąd kilka triggerów, a każdy z
  // nich montował panel (mega ciągnie zapytanie o wpis wyróżniony i całą
  // siatkę kolumn) tylko po to, żeby go zaraz odmontować. Zwłoka odróżnia
  // INTENCJĘ od przejazdu; klik otwiera dalej natychmiast.
  const scheduleOpen = () => {
    if (open || openTimer.current) return;
    // Pobranie chunku panelu biegnie RÓWNOLEGLE ze zwłoką intencji, więc
    // leniwy import nie dokłada opóźnienia do otwarcia (patrz `warmMegaPanel`).
    if (panelKindFor(node) === "mega") warmMegaPanel();
    openTimer.current = setTimeout(() => {
      openTimer.current = null;
      setOpen(true);
    }, HOVER_INTENT_MS);
  };

  const label = pickLabel(node, lang);
  if (!label) return null;

  if (!withPanel) {
    return (
      <li className={node.css_class || undefined} style={{ gridColumn: column }}>
        <AppLink
          href={itemHref(node)}
          target={itemTarget(node)}
          rel={menuItemRel(node)}
          data-site-menu-top-level
          className={`${NAV_LINK} inline-flex min-h-11 items-center gap-1.5 rounded-[6px] py-2.5 text-sm font-medium text-foreground/90 hover:text-foreground`}
        >
          {node.icon ? (
            <DynamicIcon name={node.icon} size={14} strokeWidth={1.75} aria-hidden />
          ) : null}
          {label}
        </AppLink>
      </li>
    );
  }

  return (
    <li
      ref={wrapRef}
      className={`relative ${node.css_class ?? ""}`}
      style={{ gridColumn: column }}
      onMouseEnter={() => {
        cancelClose();
        scheduleOpen();
      }}
      onMouseLeave={() => {
        cancelOpen();
        scheduleClose();
      }}
    >
      <button
        type="button"
        data-site-menu-top-level
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => {
          // Klik jest deklaracją intencji - zwłoka najechania nie ma tu nic do
          // roboty (inaczej panel otwierałby się jeszcze raz po zamknięciu).
          cancelOpen();
          // Ścieżka dotykowa/klawiaturowa nie przechodzi przez `scheduleOpen`,
          // więc pobranie chunku panelu trzeba zacząć również tutaj.
          if (panelKindFor(node) === "mega") warmMegaPanel();
          setOpen((v) => !v);
        }}
        className="inline-flex min-h-11 items-center gap-1.5 rounded-[6px] py-2.5 text-sm font-medium text-foreground/90 hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {node.icon ? (
          <DynamicIcon name={node.icon} size={14} strokeWidth={1.75} aria-hidden />
        ) : null}
        {label}
        <ChevronDown
          size={14}
          aria-hidden
          className={`shrink-0 transition-transform duration-200 ${open ? "rotate-180" : ""}`}
        />
      </button>
      <CrawlableMenuLinks node={node} lang={lang} />
      {mounted && open && anchor
        ? createPortal(
            (() => {
              // Mega panels: wyśrodkuj poziomo względem viewportu.
              // Zwykłe dropdowny: dokotwicz do triggera z clampem do krawędzi.
              // Arytmetyka siedzi w `panelGeometry` (lib/menus/siteMenu.ts).
              // Szerokość mega wchodzi do rachunku, bo panel „full" ma szerokość
              // okna - wyśrodkowany jak „container" wystawałby poza ekran.
              const { left: clampedLeft } = panelGeometry({
                isMega: panelKindFor(node) === "mega",
                anchorLeft: anchor.left,
                viewportWidth: typeof window !== "undefined" ? window.innerWidth : 1440,
                megaWidth: megaPanelLayout(node.mega_config).width,
              });
              return (
                <div
                  ref={panelRef}
                  id={panelId}
                  onMouseEnter={cancelClose}
                  onMouseLeave={scheduleClose}
                  style={{
                    position: "fixed",
                    top: anchor.top + 8,
                    left: clampedLeft,
                    zIndex: 60,
                    opacity: visible ? 1 : 0,
                    transform: visible ? "translateY(0)" : "translateY(-6px)",
                    transition: "opacity 180ms ease-out, transform 180ms ease-out",
                    pointerEvents: visible ? "auto" : "none",
                    willChange: "opacity, transform",
                  }}
                  aria-hidden={!open}
                >
                  <DropdownPanel node={node} lang={lang} onRequestClose={scheduleClose} />
                </div>
              );
            })(),
            document.body,
          )
        : null}
    </li>
  );
}

/**
 * Lustro linków panelu W HTML-U SERWERA - dla crawlera, nie dla człowieka.
 *
 * Pozycja z panelem jest triggerem `<button>` (bez `href`), a sam panel
 * montuje się w portalu dopiero po najechaniu albo kliknięciu. W dokumencie,
 * który dostaje wyszukiwarka, Analizy, Wydarzenia czy O nas nie były więc
 * ŻADNYM linkiem - pomiar 2026-10-09 na produkcji: nagłówek strony głównej
 * niósł wyłącznie /category/wywiady, /category/policy-papers i
 * /category/raport. Google buduje sitelinki ze struktury linków wewnętrznych
 * (https://developers.google.com/search/docs/appearance/sitelinks), więc
 * najważniejsze sekcje serwisu nie miały szans na sitelink.
 *
 * `hidden` zdejmuje listę z layoutu i z drzewa dostępności - wygląd,
 * klawiatura i czytnik ekranu zostają dokładnie takie, jak przed zmianą -
 * a `href` pozostają w HTML-u, z którego crawler wyciąga linki. Zawartość:
 * strona samej sekcji, jej podpozycje (dwa poziomy) i linki kolumn mega,
 * czyli to samo, co redakcja pokazuje w panelu i w akordeonie mobilnym.
 */
function CrawlableMenuLinks({ node, lang }: { node: TreeNode; lang: SiteMenuLang }) {
  const links: Array<{ key: string; href: string; label: string }> = [];
  const push = (key: string, href: string, label: string) => {
    if (label && href !== "#") links.push({ key, href, label });
  };
  push(node.id, itemHref(node), pickLabel(node, lang));
  for (const child of node.children) {
    push(child.id, itemHref(child), pickLabel(child, lang));
    for (const grandchild of child.children) {
      push(grandchild.id, itemHref(grandchild), pickLabel(grandchild, lang));
    }
  }
  mobileMegaLinks(node, lang).forEach((lnk, i) => push(`m-${i}`, lnk.href, lnk.label));
  if (links.length === 0) return null;
  return (
    <ul hidden data-site-menu-crawl>
      {links.map((lnk) => (
        <li key={lnk.key}>
          <a href={lnk.href}>{lnk.label}</a>
        </li>
      ))}
    </ul>
  );
}

/* --------------------------------- Mobile -------------------------------- */

function MobileItem({ node, lang }: { node: TreeNode; lang: SiteMenuLang }) {
  const label = pickLabel(node, lang);
  const goToPage = lang === "en" ? "Go to page" : "Przejdź do strony";
  if (!label) return null;
  const hasChildren = node.children.length > 0;
  const megaLinks = mobileMegaLinks(node, lang);
  const hasMega = megaLinks.length > 0;

  if (!hasChildren && !hasMega) {
    return (
      <li>
        <AppLink
          href={itemHref(node)}
          target={itemTarget(node)}
          className={`${NAV_LINK} flex min-h-11 items-center gap-2 px-3 py-2.5 text-sm font-medium`}
        >
          {node.icon ? (
            <DynamicIcon name={node.icon} size={14} strokeWidth={1.75} aria-hidden />
          ) : null}
          {label}
        </AppLink>
      </li>
    );
  }
  return (
    <li>
      <details className="group">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between px-3 py-2.5 text-sm font-medium">
          <span className="flex items-center gap-2">
            {node.icon ? (
              <DynamicIcon name={node.icon} size={14} strokeWidth={1.75} aria-hidden />
            ) : null}
            {label}
          </span>
          <ChevronDown
            size={14}
            className="transition-transform group-open:rotate-180"
            aria-hidden
          />
        </summary>
        <ul className="pl-4">
          <li>
            <AppLink
              href={itemHref(node)}
              target={itemTarget(node)}
              rel={menuItemRel(node)}
              className={`${NAV_LINK} flex min-h-11 items-center gap-2 px-3 py-2.5 text-sm font-semibold text-foreground transition-colors hover:text-brand`}
            >
              {node.icon ? (
                <DynamicIcon name={node.icon} size={14} strokeWidth={1.75} aria-hidden />
              ) : null}
              {label}
            </AppLink>
          </li>
          {node.children.map((child) => (
            <MobileItem key={child.id} node={child} lang={lang} />
          ))}
          {megaLinks.map((lnk, i) =>
            lnk.label ? (
              <li key={`m-${i}`}>
                <AppLink
                  href={lnk.href}
                  className={`${NAV_LINK} block min-h-10 px-3 py-2.5 text-sm text-foreground/80`}
                >
                  {lnk.label}
                </AppLink>
              </li>
            ) : null,
          )}
          <li className="border-t border-border/40 pt-1">
            <AppLink
              href={itemHref(node)}
              target={itemTarget(node)}
              rel={menuItemRel(node)}
              className="flex items-center gap-2 px-3 py-2 text-xs font-bold text-brand"
            >
              {goToPage}: <span className="font-black uppercase tracking-[0.08em]">{label}</span>
              <ChevronRight size={14} aria-hidden />
            </AppLink>
          </li>
        </ul>
      </details>
    </li>
  );
}

/* -------------------------------- Component ------------------------------ */

function SiteMenuImpl({ menuKey, lang, mobile }: Props) {
  const { t } = useTranslation();
  const { data, isPending, isError } = useQuery(menuWithItemsQueryOptions(menuKey || "main"));
  // Widoczność per stan zalogowania (np. „Zarejestruj się" tylko dla gości).
  // Sesja na SSR i w PIERWSZYM renderze klienta jest `null`, więc znacznik
  // serwera zgadza się z hydratacją, a pozycje tylko-dla-zalogowanych
  // pojawiają się po rozwiązaniu sesji.
  const { session } = useAuth();
  const items = filterMenuItemsForViewer(data?.items ?? [], Boolean(session));
  const tree = buildPublicMenuTree(items);

  if (tree.length === 0) {
    // Dopóki zapytanie trwa (brak SSR-owego warm-upu, np. w podglądzie
    // buildera), pokazujemy szkielet o wysokości paska nawigacji zamiast
    // komunikatu "Menu jest puste" - ten pojawiał się na ułamek sekundy przy
    // każdym zimnym renderze i wyglądał jak błąd konfiguracji.
    if (isPending) {
      return (
        <div
          aria-hidden
          className={
            mobile
              ? "flex flex-col gap-2 px-3 py-2"
              : "flex flex-nowrap items-center gap-2 overflow-hidden px-1 py-2.5"
          }
        >
          {[72, 96, 64, 88, 80].map((w, i) => (
            <span
              key={i}
              className="block h-4 animate-pulse rounded bg-muted/60"
              style={{ width: mobile ? "100%" : w }}
            />
          ))}
        </div>
      );
    }
    return (
      <CanvasHint>
        {t(isError ? "builder.canvasHint.menuLoadFailed" : "builder.canvasHint.menuEmpty")}
      </CanvasHint>
    );
  }

  if (mobile) {
    return (
      <nav aria-label={lang === "en" ? "Primary navigation" : "Nawigacja główna"}>
        <ul className="flex flex-col">
          {tree.map((n) => (
            <MobileItem key={n.id} node={n} lang={lang} />
          ))}
        </ul>
      </nav>
    );
  }

  return <DesktopMenuBar tree={tree} lang={lang} />;
}

/**
 * Pasek nawigacji desktopowej - ZAWSZE jeden wiersz (PL i EN).
 *
 * Do 10.12.2026 lista była `flex flex-wrap`: w nagłówku produkcyjnym ostatnie
 * pozycje („O nas", „About us", przy węższych oknach także „Członkostwo")
 * spadały do drugiego wiersza. Teraz `.site-menu-bar` (styles.css) układa
 * pozycje w siatce z elastycznymi odstępami, a `useMenuBarFit` zmniejsza pismo
 * tylko wtedy, gdy kolumna nie mieści treści nawet przy zerowych odstępach.
 * Reguły i ich uzasadnienie: „Pasek menu desktopowego" w lib/menus/siteMenu.ts.
 */
function DesktopMenuBar({ tree, lang }: { tree: TreeNode[]; lang: SiteMenuLang }) {
  const navRef = useRef<HTMLElement | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);
  // Pozycja bez nazwy nie renderuje się wcale (`DesktopItem` zwraca null) -
  // odpada TU, żeby szablon siatki nie dostał pustej ścieżki z odstępem.
  const nodes = tree.filter((n) => isMenuItemVisible(n, lang));
  // Klucz dopasowania: zmiana składu lub etykiet (np. pozycje tylko dla
  // zalogowanych po rozstrzygnięciu sesji) mierzy pasek od nowa.
  const layoutKey = nodes
    .map((n) => `${n.id}\u0000${pickLabel(n, lang)}\u0000${hasPanel(n) ? 1 : 0}`)
    .join("\u0001");
  useMenuBarFit(navRef, listRef, layoutKey);

  return (
    <nav
      ref={navRef}
      className="site-menu-nav"
      aria-label={lang === "en" ? "Primary navigation" : "Nawigacja główna"}
    >
      <ul
        ref={listRef}
        className="site-menu-bar"
        style={{ gridTemplateColumns: menuBarColumns(nodes.length) }}
      >
        {nodes.map((n, i) => (
          <DesktopItem key={n.id} node={n} lang={lang} column={menuBarItemColumn(i)} />
        ))}
      </ul>
    </nav>
  );
}

export const SiteMenu = memo(SiteMenuImpl);
