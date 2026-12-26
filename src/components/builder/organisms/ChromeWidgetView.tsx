// DYSPOZYTOR CHROME: nagłówek i stopka renderują z niego KAŻDĄ stronę.
//
// DLACZEGO ISTNIEJE (audyt CWV, F17)
// `Header`/`Footer` -> `BuilderRenderer` -> `BuilderWidgetNode` -> `WidgetView`
// ciągnęły do chunku wejściowego komplet gałęzi buildera, w tym widgety, które
// w chrome nie wystąpią nigdy (newsletter treściowy, listy wpisów, karty
// wydarzeń, wykresy...). Ten moduł zawiera wyłącznie to, czego chrome naprawdę
// używa; wszystko inne dojeżdża leniwym `WidgetView`.
//
// KIERUNEK ZALEŻNOŚCI JEST CELOWY
// To jest JĄDRO renderu widgetu (ramka + typy chrome), a `WidgetView` jest jego
// ROZSZERZENIEM o widgety treściowe - dlatego `WidgetView` importuje stąd
// `useWidgetFrame` i `renderChromeWidget`, a nie odwrotnie. Gdyby ramka została
// w `WidgetView`, każdy import chrome wciągałby z powrotem cały dyspozytor i
// cała zmiana nie miałaby sensu. W drugą stronę W PRZEGLĄDARCE biegnie
// WYŁĄCZNIE `import()` dynamiczny (fallback dla nieznanego typu), który bundler
// tnie na chunk. Na SERWERZE dyspozytor jest importowany statycznie (patrz
// `fullWidgetView` niżej) - kompilator Start usuwa tę gałąź z bundla klienta.
//
// PARYTET HTML
// Ramka i gałęzie typów są tu FIZYCZNIE tym samym kodem, którego używa
// `WidgetView` - nie kopią. Dzięki temu SSR chrome jest bajt w bajt taki sam
// niezależnie od wybranego dyspozytora (zero CLS), co przypina test
// `__tests__/chromeWidgetViewParity.test.tsx`.
import {
  lazy,
  memo,
  startTransition,
  Suspense,
  use,
  useEffect,
  useMemo,
  useState,
  type ComponentType,
  type CSSProperties,
} from "react";
import { createIsomorphicFn } from "@tanstack/react-start";
import type { WidgetNode, Device, WidgetTypography } from "@/lib/builder/types";
// Server-only reference to the full dispatcher (see `fullWidgetView`). The
// Start compiler erases the `.server()` arm from the browser build, so this
// import never reaches the entry chunk; `check:entry-purity` and `check:bundle`
// verify the compiled split.
import { WidgetView as ServerWidgetView } from "./WidgetView";
import * as LucideIcons from "@/lib/lucide-shim";
import { DynamicIcon } from "@/lib/icons/DynamicIcon";
import { contentIcon } from "@/lib/icons/contentIcon";
import { sanitizeHtmlId, sanitizeCssClass, scopeCustomCss } from "@/lib/sanitizePure";
import { resolveFontFamily } from "@/lib/builder/fontFamily";
import { CURSOR_ONLY, hoverCss, inheritTextColorCss } from "@/lib/builder/hoverCss";
import {
  cssAttributeValue,
  normalizeTypographyGapPx,
  resolveWidgetTypography,
  subscribeWidgetTypography,
  widgetTypographyTemplate,
} from "@/lib/builder/liveTypography";
// Generator reguł typografii - WYŁĄCZNIE referencja serwerowa (gałąź
// `.server()` w `getServerLegacyTypography` niżej). Kompilator Start wycina tę
// gałąź z bundla przeglądarki razem z importem; przeglądarka dociąga generator
// przez `import()` tylko wtedy, gdy blok z HTML-a nie pasuje do danych
// (strażnik `check:entry-purity`: generator nie wraca do chunku wejściowego).
import {
  buildLegacyWidgetTypographyCss as serverLegacyTypographyCss,
  type LegacyWidgetTypographyInput,
} from "@/lib/builder/typographyCss";
import { StyleSink } from "@/components/theme/StyleSink";
import { hashStyleInput, readStyleSnapshot } from "@/lib/theme/styleSnapshot";
import { resolveColorForMode } from "@/lib/builder/autoInvertColor";
import { useLcpImage } from "@/lib/builder/aboveFold";
import { resolveGlobalWidgetInstance, useGlobalWidgetNode } from "@/lib/builder/globalWidgets";
import { overlayWidgetFootnotes, type Footnote } from "@/lib/footnotes";
import { RenderErrorBoundary } from "@/components/error/RenderErrorBoundary";
import { useTheme } from "@/components/ThemeProvider";
import { useBuilderMode } from "@/lib/content-model/editorCanvas";
import { LinkOrText } from "@/components/atoms/LinkOrText";
import { asOneOf, asStr, pickI18n } from "@/lib/content-model/contentValue";
import { besideText } from "@/lib/content-model/tileGrid";
import { realHref } from "@/lib/content/linkAddress";
import { BRAND, BRAND_INK, inkOn, readableForeground } from "@/lib/a11y/contrast";
import { ownColor } from "@/lib/theme/ownColor";
import {
  styleToCSS,
  getWidgetFrameStyle,
  hiddenOnDevice,
  COMPACT_WIDGET_TYPES,
  FILL_COLUMN_WIDGETS,
  MEDIA_WIDGETS,
  WIDE_UNLESS_ALIGNED_WIDGETS,
  keepsFullWidth,
  getStr,
  getNum,
  NEWSLETTER_ICON_LABEL,
  normalizeNewsletterVariant,
} from "./widget-view/frame";
import { useEnterMotion } from "./widget-view/useEnterMotion";
import {
  Editable,
  NewsletterForm as NewsletterFormLive,
  RichHtmlView,
} from "./widget-view/lazyWidgets";
import { NewsletterTrigger } from "./widget-view/NewsletterTrigger";
import { MegaMenu, type MegaMenuConfig } from "@/components/megaMenu/MegaMenu";
import { SiteMenu } from "@/components/menu/SiteMenu";
import { renderSimpleWidget, ResizableBox } from "./widget-view/SimpleWidgets";
import { requiresFullWidgetView } from "./widget-view/fullWidgetTypes";
import { searchOverflowAttr } from "@/lib/builder/searchOverflow";
import {
  SocialMailIcon,
  socialGlyphBoxStyle,
  SOCIAL_GLYPH_TILE_CLASS,
} from "./widget-view/socialGlyphs";

export { getWidgetFrameStyle, hiddenOnDevice };

type Lang = "pl" | "en";

export interface WidgetViewProps {
  node: WidgetNode;
  lang: Lang;
  device: Device;
  /** When true, click-to-edit text fields are enabled in canvas. */
  editable?: boolean;
  /** Commit a single content field. Called on blur / Enter / resize end. */
  onContentChange?: (key: string, value: string | number) => void;
}

/**
 * Props formularza newslettera rozszerzone o `previewMode`.
 *
 * HANDOFF (src/components/NewsletterForm.tsx): `previewMode?: boolean` ma
 * zablokować wysyłkę (`onSubmit` kończy się na `preventDefault()`), zostawiając
 * pełny render pól. Do czasu scalenia tamtej zmiany kanwa blokuje wysyłkę
 * lokalnie - przechwyceniem zdarzenia `submit` w fazie capture na hoście
 * `[data-newsletter-preview]`. Prop przekazujemy już teraz, bo jest opcjonalny,
 * więc typuje się i przed, i po scaleniu.
 */
interface HeadingSize {
  readonly fontSize: string;
  readonly lineHeight: string | number;
}

/**
 * Pole „Rozmiar" widgetu „Nagłówek": skala nagłówków z Opcji motywu. Styl stoi
 * na elemencie, bo klasy rozmiaru przegrywają z regułami nagłówków z arkusza
 * (`duży`, `bardzo duży` i `największy` dawały jeden rozmiar, mniejszy od średniego).
 */
const HEADING_SIZES: Readonly<Record<string, HeadingSize>> = {
  sm: { fontSize: "var(--fs-h5, 18px)", lineHeight: "var(--lh-h5, 1.4)" },
  md: { fontSize: "var(--fs-h3, 26px)", lineHeight: "var(--lh-h3, 1.25)" },
  lg: { fontSize: "var(--fs-h2, 34px)", lineHeight: "var(--lh-h2, 1.2)" },
  xl: { fontSize: "var(--fs-h1, 44px)", lineHeight: "var(--lh-h1, 1.15)" },
  display: { fontSize: "calc(var(--fs-h1, 44px) * 1.4)", lineHeight: 1.1 },
};

type NewsletterLiveProps = React.ComponentProps<typeof NewsletterFormLive> & {
  previewMode?: boolean;
};
const NewsletterFormPreviewable: React.ComponentType<NewsletterLiveProps> = NewsletterFormLive;

/**
 * Konfiguracja przekazywana do `NewsletterForm`.
 *
 * Podpowiedź pola e-mail zapisywały kiedyś dwa ustawienia: `placeholder` i
 * `emailPlaceholder`. Panel ma dziś jedno (drugie), a formularz czyta stary klucz,
 * gdy nowego nie ma - strony sprzed zmiany nie wymagają migracji.
 *
 * Tytuł wpisany nowemu widgetowi to etykieta ikony. W formularzu nie jest niczyim
 * wyborem, więc zostaje tam nagłówek z ustawień newslettera.
 */
function newsletterFormConfig(content: Readonly<Record<string, unknown>>): Record<string, unknown> {
  const cfg: Record<string, unknown> = { ...content };
  for (const lg of ["pl", "en"] as const) {
    if (cfg[`title_${lg}`] === NEWSLETTER_ICON_LABEL[lg]) delete cfg[`title_${lg}`];
    const explicit = asStr(content[`emailPlaceholder_${lg}`]).trim();
    const legacy = asStr(content[`placeholder_${lg}`]).trim();
    if (!explicit && legacy) cfg[`emailPlaceholder_${lg}`] = legacy;
  }
  return cfg;
}

/**
 * Nakładka WIDGETU GLOBALNEGO: żywy rekord (synchronizowany między stronami)
 * zamiast migawki osadzonej w dokumencie, która zostaje fallbackiem SSR i
 * pierwszej klatki.
 *
 * Wołana WYŁĄCZNIE w komponentach renderowanych dla węzła z `globalId`
 * (P2.4 - hydration:H10 a): `GlobalChromeWidgetView` (typy chrome, nad ramką)
 * i `GlobalFullWidgetView` (typy treściowe, POD granicą Suspense leniwego
 * dyspozytora - patrz `DeferredWidgetView`). Wcześniej każda ramka zakładała
 * wyłączone zapytanie react-query (obserwator, subskrypcja, `#updateTimers`)
 * tylko po to, żeby kolejność hooków była stała - na stronie z setką widgetów
 * i kilkoma globalnymi to setka zbędnych subskrypcji w commicie hydratacji
 * (księga P0.5, K12). Ramka (`useWidgetFrame`) dostaje już rozstrzygnięty
 * węzeł.
 */
function useGlobalWidgetOverlay(instanceNode: WidgetNode, lang: Lang, editable: boolean) {
  const globalData = useGlobalWidgetNode(instanceNode.globalId);
  // Inside the builder the document snapshot contains the optimistic edit and
  // must win immediately. Otherwise a still-stale global query overwrites the
  // new value for one render (or indefinitely if sync is delayed), making the
  // property control change while the canvas appears frozen. Read-only/public
  // rendering still prefers the live global record.
  //
  // Overlay stomps the pre-processed snapshot with the raw live record, więc
  // [fn]…[/fn] w globalnym widgecie znika po hydratacji jeśli tu nie
  // przepuścimy tego przez ten sam silnik przypisów, którego używa
  // prepareContentForRender. Noty pokazuje `GlobalWidgetFootnotes`.
  // Jeden `useMemo` na całość: węzeł zachowuje tożsamość między renderami,
  // więc `memo` leniwego dyspozytora niżej nie pęka przy każdym renderze.
  return useMemo(() => {
    const widget = resolveGlobalWidgetInstance(instanceNode, globalData, editable);
    return globalData && !editable
      ? overlayWidgetFootnotes(widget, instanceNode, lang)
      : { widget, notes: [] };
  }, [instanceNode, globalData, editable, lang]);
}

const FootnoteTooltips = lazy(() =>
  import("@/components/Footnotes").then((m) => ({ default: m.FootnoteTooltips })),
);

/** Dymki przypisów żywego rekordu; gdy ich moduł się nie pobierze, widget zostaje. */
function GlobalWidgetFootnotes({ owner, notes }: { owner: string; notes: Footnote[] }) {
  if (notes.length === 0) return null;
  return (
    <RenderErrorBoundary label={`footnotes:${owner}`} fallback={null}>
      <Suspense fallback={null}>
        <FootnoteTooltips owner={owner} notes={notes} />
      </Suspense>
    </RenderErrorBoundary>
  );
}

/**
 * Blok `<style>` GENERATORA typografii ramki (właściwości spoza szablonu
 * HW-2: krój, grubość, interlinia... albo rozmiary spoza białej listy).
 *
 * Kontrakt jak w `useDeferredStyleCss` (arkusze korzenia, P1.2): serwer liczy
 * CSS synchronicznie i dopisuje `data-css-hash` (skrót danych wejściowych),
 * przeglądarka przy hydratacji czyta ten sam blok z DOM-u - bez generatora w
 * chunku wejściowym. Generator dociąga się przez `import()` dopiero, gdy
 * skrót danych różni się od migawki (podgląd na żywo, przełączenie urządzenia
 * dla rozmiarów spoza listy) albo bloku nie ma (render czysto kliencki).
 * Wtedy komponent ZAWIESZA się na tym samym, współdzielonym imporcie (jak
 * leniwe widgety) zamiast malować widget bez typografii: przy przejściu w
 * `startTransition` (urządzenie, nawigacja) zostaje poprzedni widok.
 */
type LegacyTypographyGenerator = (input: LegacyWidgetTypographyInput) => string;

const getServerLegacyTypography = createIsomorphicFn()
  .server((): LegacyTypographyGenerator | null => serverLegacyTypographyCss)
  .client((): LegacyTypographyGenerator | null => null);
const serverLegacyTypography = getServerLegacyTypography();

// Jeden import na dokument, współdzielony przez wszystkie ramki. Po
// rozwiązaniu generator jest dostępny synchronicznie (`legacyTypographyLoaded`).
let legacyTypographyImport: Promise<LegacyTypographyGenerator | null> | null = null;
let legacyTypographyLoaded: LegacyTypographyGenerator | null = null;
function loadLegacyTypographyGenerator(): Promise<LegacyTypographyGenerator | null> {
  legacyTypographyImport ??= import("@/lib/builder/typographyCss").then(
    (m) => (legacyTypographyLoaded = m.buildLegacyWidgetTypographyCss),
    // Chunk nie dojechał (sieć, stary deploy): zostaje blok z HTML-a albo nic -
    // bez błędu renderu; rozmiary i tak niesie szablon HW-2.
    () => null,
  );
  return legacyTypographyImport;
}

const LegacyTypographyStyle = memo(function LegacyTypographyStyle({
  input,
}: {
  input: LegacyWidgetTypographyInput;
}) {
  const hash = useMemo(() => hashStyleInput(input), [input]);
  const [snapshot] = useState(() =>
    serverLegacyTypography
      ? null
      : readStyleSnapshot(`data-wt-css="${cssAttributeValue(input.widgetId)}"`),
  );
  const fresh = snapshot !== null && snapshot.hash === hash;
  const generate = serverLegacyTypography ?? legacyTypographyLoaded;
  const generated = useMemo(
    () => (!fresh && generate ? generate(input) : null),
    [fresh, generate, input],
  );
  // Nieaktualna migawka zostaje na ekranie, dopóki generator nie dojedzie.
  const [, setGeneratorReady] = useState(false);
  useEffect(() => {
    if (fresh || generate || !snapshot) return;
    let active = true;
    void loadLegacyTypographyGenerator().then((loaded) => {
      if (active && loaded) setGeneratorReady(true);
    });
    return () => {
      active = false;
    };
  }, [fresh, generate, snapshot]);
  let css: string;
  if (fresh && snapshot) css = snapshot.css;
  else if (generated !== null) css = generated;
  else if (snapshot) css = snapshot.css;
  else css = use(loadLegacyTypographyGenerator())?.(input) ?? "";
  if (!css) return null;
  return <StyleSink data-wt-css={input.widgetId} data-css-hash={hash} css={css} />;
});

/**
 * Wspólna RAMKA widgetu: identyfikatory, style, animacje wejścia, arkusz
 * instancji i funkcja `wrap()`, która opakowuje treść widgetu. Jeden hook,
 * wołany jako PIERWSZY w obu dyspozytorach - dzięki temu kolejność hooków jest
 * identyczna niezależnie od tego, który z nich renderuje dany widget.
 *
 * Węzeł widgetu globalnego przychodzi tu JUŻ z nakładką żywego rekordu
 * (`GlobalChromeWidgetView` / `GlobalFullWidgetView`); ramka sama nie
 * subskrybuje rekordów globalnych.
 */
export function useWidgetFrame({
  node,
  lang,
  device,
  editable = false,
  onContentChange,
}: WidgetViewProps) {
  const { theme } = useTheme();
  const builderMode = useBuilderMode();
  const effectiveMode = builderMode ?? theme;
  // Kandydat LCP strony (P1.4): wyłącznie widget wskazany przez renderer-
  // właściciela (`lcpCandidates`) maluje pierwszy obraz eager +
  // fetchpriority=high + `data-lcp-candidate`; w renderze czysto klienckim
  // pierwsza sekcja dostaje samo eager (`LcpImage`), każdy inny obraz jest
  // leniwy. Klucz to identyfikator INSTANCJI z dokumentu (kandydat liczy się
  // z dokumentu, a nakładka widgetu globalnego nie zmienia identyfikatora).
  const lcp = useLcpImage(node.id);
  const [liveTypography, setLiveTypography] = useState<WidgetTypography | undefined>(undefined);
  const baseStyle = styleToCSS(node.style, device, effectiveMode);
  const cls = sanitizeCssClass(node.advanced?.cssClass) ?? "";
  const htmlId = sanitizeHtmlId(node.advanced?.htmlId);
  const motion = useEnterMotion<HTMLDivElement>(node.advanced);

  const scopedCss = scopeCustomCss(node.advanced?.customCss, node.id);
  const hover = hoverCss(node.id, node.style, device, effectiveMode);

  // Podgląd na żywo w przejściu: blok generatora (właściwości spoza szablonu)
  // może się zawiesić na leniwym imporcie, a wtedy zostaje poprzedni widok
  // zamiast fallbacku sekcji.
  useEffect(
    () =>
      subscribeWidgetTypography(node.id, (next) => startTransition(() => setLiveTypography(next))),
    [node.id],
  );
  // Edytor (kanwa, podgląd panelu): zapis dokumentu idzie aktualizacją
  // synchroniczną (poza `startTransition`), więc pierwszy w sesji blok
  // generatora (redaktor ustawia grubość, krój...) zawiesiłby się na
  // `import()` i pokazał fallback najbliższej granicy - w kanwie dużą część
  // edytora. Ramka edytora dociąga więc generator od razu przy montażu
  // (recenzja P2.4 m3). Publiczny czytelnik nie płaci nic: tam efekt kończy
  // się na warunku.
  const preloadLegacyTypography = editable || builderMode !== null;
  useEffect(() => {
    if (preloadLegacyTypography) void loadLegacyTypographyGenerator();
  }, [preloadLegacyTypography]);

  // Widget-level color overrides win over any global/utility class colors
  // (text-foreground, text-muted-foreground, prose, etc.). When the user sets
  // a color on a widget, force descendants to inherit it.
  const widgetTextColor = resolveColorForMode(node.style?.textColor, effectiveMode);
  const widgetBgColor = resolveColorForMode(node.style?.bgColor, effectiveMode);
  const iconDefault = resolveColorForMode(node.style?.iconColor, effectiveMode);
  const iconHover = resolveColorForMode(node.style?.iconHoverColor, effectiveMode);
  const iconActive = resolveColorForMode(node.style?.iconActiveColor, effectiveMode);
  const overrideCss = (() => {
    const sel = `[data-w-id="${node.id}"]`;
    const rules: string[] = [];
    if (widgetTextColor) {
      rules.push(`${sel}{color:${widgetTextColor} !important}${inheritTextColorCss(sel)}`);
    }
    if (widgetBgColor) {
      rules.push(`${sel} { background: ${widgetBgColor} !important; }`);
    }
    // Icon states: SVG + .cms-icon nodes. Force color + fill via currentColor
    // so stroked and filled glyphs both react.
    const iconSel = `${sel} :is(svg,.cms-icon):not([data-keep-color])`;
    if (iconDefault) {
      rules.push(`${iconSel}{color:${iconDefault} !important;}`);
      rules.push(`${iconSel} *{fill:currentColor;stroke:currentColor;}`);
    }
    if (iconHover) {
      // Trigger on the closest interactive ancestor (a, button, [role=button])
      // or directly on the icon container.
      const icon = ":is(svg,.cms-icon):not([data-keep-color])";
      rules.push(
        `${CURSOR_ONLY}{${sel} :is(a,button,[role="button"]):hover ${icon},${sel} ${icon}:hover{color:${iconHover} !important;}}`,
      );
    }
    if (iconActive) {
      // Current page / active state - honour aria-current, .is-active, [data-active].
      rules.push(`${sel} :is(a,button)[aria-current="page"] :is(svg,.cms-icon):not([data-keep-color]),
${sel} :is(a,button).is-active :is(svg,.cms-icon):not([data-keep-color]),
${sel} :is(a,button)[data-active="true"] :is(svg,.cms-icon):not([data-keep-color]),
${sel} :is(a,button):active :is(svg,.cms-icon):not([data-keep-color]){color:${iconActive} !important;}`);
    }
    return rules.join("\n");
  })();
  const activeTypography = useMemo(
    () => resolveWidgetTypography(node.style?.typography, effectiveMode, liveTypography),
    [effectiveMode, liveTypography, node.style?.typography],
  );
  const activeGapPx = normalizeTypographyGapPx(activeTypography?.titleDescriptionGapPx);
  // Szablon typografii HW-2 (P2.4): tokeny `data-wt` + zmienne `--wt-*` dla
  // WSZYSTKICH urządzeń naraz - wynik nie zależy od `device`, więc
  // przełączenie urządzenia po hydratacji nie zmienia ani stylu ramki, ani
  // żadnego bloku `<style>` (reguły są raz, w `styles.css`). Blok generatora
  // zostaje tylko dla właściwości spoza szablonu.
  const typographyTemplate = useMemo(
    () => widgetTypographyTemplate(activeTypography),
    [activeTypography],
  );
  const legacyTypographyDevice = typographyTemplate.legacyFontSize ? device : null;
  const legacyTypographyInput = useMemo<LegacyWidgetTypographyInput | null>(
    () =>
      typographyTemplate.legacy
        ? { widgetId: node.id, typography: activeTypography, device: legacyTypographyDevice }
        : null,
    [typographyTemplate.legacy, node.id, activeTypography, legacyTypographyDevice],
  );

  const isImage = node.type === "image";
  const isMedia = MEDIA_WIDGETS.has(node.type);
  const resolvedFrameHeight = getWidgetFrameStyle(node, device).height;
  const fillsExplicitFrameHeight =
    resolvedFrameHeight !== undefined && resolvedFrameHeight !== "auto";
  const isCompactWidget = COMPACT_WIDGET_TYPES.has(node.type);
  // Coalesce the remaining per-widget CSS sources (hover, color override, user
  // custom CSS) into a SINGLE <style> node instead of up to three. All are
  // scoped to `[data-w-id="<id>"]`, so concatenation is order-safe. Typografia
  // idzie szablonem (wyżej) albo blokiem generatora PRZED tym blokiem - jak
  // dawniej przed nadpisaniem koloru i CSS-em autora.
  const widgetCss = [hover, overrideCss, scopedCss].filter(Boolean).join("\n");
  // Inner content shell - pozwala wycentrować treść i zmniejszyć jej szerokość
  // wewnątrz widgetu (bez zmieniania szerokości samego widgetu), oraz sterować
  // odstępem między dziećmi. Brak wartości = zachowanie legacy (pełna szerokość).
  const advContentMaxWidth = node.advanced?.contentMaxWidth;
  const advContentAlign = node.advanced?.contentAlign;
  const advContentGap = node.advanced?.contentGap;
  const toCssLen = (v: number | string | undefined): string | undefined =>
    v === undefined ? undefined : typeof v === "number" ? `${v}px` : v;
  const innerMaxWidth = toCssLen(advContentMaxWidth);
  const innerGap = toCssLen(advContentGap);
  const innerAlignItems =
    advContentAlign === "center"
      ? "center"
      : advContentAlign === "end"
        ? "flex-end"
        : advContentAlign === "start"
          ? "flex-start"
          : undefined;
  const hasInnerShell = Boolean(innerMaxWidth || innerGap || innerAlignItems);
  const fillsColumn = FILL_COLUMN_WIDGETS.has(node.type);
  const wideUnlessAligned = WIDE_UNLESS_ALIGNED_WIDGETS.has(node.type);
  const innerShellStyle: CSSProperties | undefined = hasInnerShell
    ? {
        display: "flex",
        flexDirection: "column",
        width: "100%",
        maxWidth: innerMaxWidth ?? "100%",
        marginInline: advContentAlign === "center" ? "auto" : undefined,
        marginLeft: advContentAlign === "end" ? "auto" : undefined,
        marginRight: advContentAlign === "start" ? "auto" : undefined,
        // Treść bez własnej szerokości wypełnia powłokę. Wyrównanie przesuwa
        // samą powłokę (marginesy wyżej), inaczej mapa zwinęłaby się do zera.
        alignItems: fillsColumn ? undefined : innerAlignItems,
        gap: innerGap,
        minWidth: 0,
        boxSizing: "border-box",
      }
    : undefined;

  // "Wyrównanie" dropdown (style.align → baseStyle.textAlign) drives block-level
  // alignment of widget children inside forms/newsletters. When the user picks
  // Lewo/Środek/Prawo, the whole inner column shifts accordingly (align-items
  // on the flex-col wrapper, and same on the inner shell when present).
  const styleAlignItems: CSSProperties["alignItems"] | undefined = (() => {
    const ta = baseStyle.textAlign;
    if (ta === "left" || ta === "justify" || ta === "start") return "flex-start";
    if (ta === "right" || ta === "end") return "flex-end";
    if (ta === "center") return "center";
    return undefined;
  })();
  // When user picks alignment (Lewo/Środek/Prawo) but hasn't defined a
  // contentMaxWidth, the direct child (e.g. join-us card / contact-form) is
  // still `width: 100%` and align-items on the flex-col parent has no visible
  // effect. Wrap children in a shrink-to-content div with align-self so the
  // block actually shifts inside its column.
  // Structural widgets describe horizontal space in the column. Wrapping a
  // divider/spacer in the generic `width:auto` alignment shell makes their
  // own `width:100%` resolve against a shrink-to-content box (often 0 px).
  // Keep their renderer attached directly to the full-width widget shell.
  const isStructuralWidthWidget = node.type === "divider" || node.type === "spacer";
  const allowsFloatingChrome = node.type === "account-link";
  const isSearchButton = node.type === "search-button";
  const needsAlignShrinkWrap =
    Boolean(styleAlignItems) && !innerShellStyle && !isStructuralWidthWidget;
  // Domyślna etykieta sekcji zagęszcza się według własnej szerokości (`.nes-kinetic-shell`),
  // a kontener zapytań nie zna szerokości swojej treści. Zwinięta do treści miałaby zero pikseli,
  // więc przy wybranym wyrównaniu mierzy za nią ramka widgetu.
  const frameMeasuresLabel = node.type === "section-label" && needsAlignShrinkWrap;
  const alignShrinkWrapStyle: CSSProperties | undefined = needsAlignShrinkWrap
    ? {
        alignSelf: styleAlignItems,
        // Media and their loading placeholders have percentage widths, often
        // with absolutely positioned children. Shrink-to-content collapses
        // that box until an image/text arrives, shifting everything below it.
        // Explicit contentMaxWidth is still handled by innerShellStyle above.
        width: keepsFullWidth(node.type) ? "100%" : "auto",
        maxWidth: "100%",
        minWidth: 0,
        display: "flex",
        flexDirection: "column",
        ...(frameMeasuresLabel ? { "--nes-label-box": "normal" } : {}),
      }
    : undefined;

  // Styl PRZED treścią: przy strumieniowanym HTML parser maluje widget od razu
  // po wczytaniu, a <style> na końcu ramki docierał dopiero po nim - pierwsza
  // klatka szła bez typografii widgetu i przeskakiwała. Blok stoi OBOK ramki,
  // a nie w środku, bo `[data-w-id] > :first-child` w styles.css zeruje
  // margines pierwszego dziecka - <style> w środku przejąłby tę regułę.
  //
  // `StyleSink` (P1.2): memo po surowym napisie, więc re-render ramki z tym
  // samym CSS-em (np. przełączenie urządzenia, commit hydratacji) nie robi
  // `innerHTML =` - wcześniej każdy taki render parsował blok od nowa (zadanie
  // K15 księgi P0.5).
  const wrap = (children: React.ReactNode) => (
    <>
      {legacyTypographyInput && <LegacyTypographyStyle input={legacyTypographyInput} />}
      {widgetCss && <StyleSink css={widgetCss} />}
      <div
        id={htmlId}
        data-w-id={node.id}
        data-wt={typographyTemplate.tokens}
        // Ramka wyszukiwarki przycina (`overflow: hidden` niżej) - znacznik z SSR
        // zdejmuje clip od pierwszej klatki (`@/lib/builder/searchOverflow`).
        data-search-overflow={searchOverflowAttr(isSearchButton)}
        data-typography-gap-active={typeof activeGapPx === "number" ? "1" : undefined}
        data-own-surface={widgetBgColor ? "" : undefined}
        ref={motion.ref}
        className={`text-foreground ${cls}`.trim()}
        style={{
          display: "flex",
          flexDirection: "column",
          // Powłoka treści o ograniczonej szerokości też wymaga wyrównania.
          alignItems:
            styleAlignItems ??
            (innerShellStyle || !(fillsColumn || wideUnlessAligned)
              ? "var(--nes-col-align, center)"
              : fillsColumn
                ? "stretch"
                : "var(--nes-col-align, stretch)"),
          justifyContent: isCompactWidget ? "center" : "flex-start",
          width: "100%",
          minWidth: 0,
          // Media normally keeps its intrinsic height, but a fixed widget height
          // must propagate through this shell so the canvas changes immediately.
          height: isMedia && !fillsExplicitFrameHeight ? "auto" : "100%",
          maxWidth: isImage ? "none" : "100%",
          boxSizing: "border-box",
          containerType: frameMeasuresLabel ? "inline-size" : undefined,
          overflow: isImage || isMedia || allowsFloatingChrome ? "visible" : "hidden",
          position: allowsFloatingChrome ? "relative" : undefined,
          zIndex: allowsFloatingChrome ? 30 : undefined,
          ...(typeof activeGapPx === "number"
            ? ({ "--cms-title-description-gap": `${activeGapPx}px` } as CSSProperties)
            : {}),
          ...(typographyTemplate.vars as CSSProperties | undefined),
          ...baseStyle,
          marginTop: 0,
          marginBottom: 0,
          ...motion.style,
        }}
      >
        {innerShellStyle ? (
          <div
            style={
              // When "Wyrównanie treści" (contentAlign) isn't set, let the top-level
              // "Wyrównanie" dropdown drive the inner shell alignment too.
              innerAlignItems || !styleAlignItems || fillsColumn
                ? innerShellStyle
                : { ...innerShellStyle, alignItems: styleAlignItems }
            }
          >
            {children}
          </div>
        ) : alignShrinkWrapStyle ? (
          <div style={alignShrinkWrapStyle}>{children}</div>
        ) : (
          children
        )}
      </div>
    </>
  );

  const c = node.content;
  const canEdit = editable && !!onContentChange;
  const commit = (k: string, v: string) => onContentChange?.(k, v);
  const compactRowStyle: CSSProperties = {
    boxSizing: "border-box",
  };
  return {
    node,
    lang,
    device,
    editable,
    onContentChange,
    effectiveMode,
    activeTypography,
    lcp,
    c,
    canEdit,
    commit,
    compactRowStyle,
    wrap,
  };
}

export type WidgetFrame = ReturnType<typeof useWidgetFrame>;

/**
 * Gałęzie typów, które obsługuje CHROME (nagłówek, stopka, menu mobilne).
 * Zwraca `undefined`, gdy typ do nich nie należy - wtedy dzwoni pełny
 * `WidgetView` (tu: leniwie, w kanwie i na stronach treści: bezpośrednio).
 */
export function renderChromeWidget(frame: WidgetFrame): React.ReactNode | undefined {
  const {
    node,
    lang,
    device,
    editable,
    onContentChange,
    c,
    canEdit,
    commit,
    compactRowStyle,
    wrap,
  } = frame;
  switch (node.type) {
    case "newsletter": {
      // Kanwa i strona publiczna renderują TEN SAM komponent.
      //
      // Wcześniej tryb edycji rysował statyczną atrapę honorującą 5 z 21
      // ustawień widgetu - showFirstName/showLastName/showCompany, wszystkie
      // require*, komplet *Label / *Placeholder oraz customFields były widoczne
      // dopiero po publikacji. Atrapa zniknęła: kanwa dostaje realny
      // <NewsletterForm/> z tą samą konfiguracją, tylko w trybie podglądu
      // (bez wysyłki do bazy).
      const tKey = `title_${lang}`;
      const title = pickI18n(c, "title", lang) || "Newsletter";
      const variant = normalizeNewsletterVariant(c.variant);
      const dialogProps = {
        title,
        lang,
        source: `widget:${node.id}`,
        config: newsletterFormConfig(c),
      };
      const iconName = getStr(c, "iconName") || "Mail";
      // Nazwa z wybieraka ikon (kebab-case) też się renderuje; pudełko `w-5 h-5`.
      const IconCmp = contentIcon(iconName, LucideIcons.Mail, 20);

      // Warianty kompaktowe nie mają formularza - to sam trigger. Tu inline
      // edycja tytułu jest możliwa i zostaje. Publicznie trigger otwiera okienko
      // z formularzem, w kanwie jest zwykłym elementem (klik zaznacza widget).
      if (variant === "minimal") {
        const minimalCls =
          "inline-flex items-center text-sm font-medium leading-none border-b border-dashed border-foreground/30";
        return wrap(
          canEdit ? (
            <Editable
              as="span"
              value={title}
              onCommit={(v) => commit(tKey, v)}
              style={compactRowStyle}
              className={minimalCls}
              placeholder="Newsletter…"
            />
          ) : editable ? (
            <span style={compactRowStyle} className={minimalCls}>
              {title}
            </span>
          ) : (
            <NewsletterTrigger
              {...dialogProps}
              style={compactRowStyle}
              className={`${minimalCls} hover:border-brand transition`}
            >
              {title}
            </NewsletterTrigger>
          ),
        );
      }
      if (variant === "icon-only" || variant === "icon") {
        const withLabel = variant === "icon";
        // Kafelek jest DOKŁADNIE taki sam jak w widgecie „Ikony social":
        // wspólny rysunek koperty, ten sam kwadrat (size + 6), promień i hover.
        // Domyślna koperta idzie ze wspólnego modułu; własna ikona z panelu
        // (iconName ≠ Mail) nadal wygrywa.
        const glyphSize = getNum(c, "size", 14);
        const useHouseMail = !getStr(c, "iconName") || iconName === "Mail";
        const glyph = useHouseMail ? (
          <SocialMailIcon size={glyphSize} />
        ) : IconCmp ? (
          <IconCmp className="w-5 h-5" />
        ) : (
          <span>✉</span>
        );
        const tileCls = `${SOCIAL_GLYPH_TILE_CLASS} ${withLabel ? "" : ""}`;
        const triggerCls = withLabel
          ? "inline-flex items-center gap-2 text-foreground transition-colors"
          : tileCls;
        const tileStyle = useHouseMail ? socialGlyphBoxStyle(glyphSize) : undefined;
        const triggerInner = withLabel ? (
          <>
            <span className={tileCls} style={tileStyle}>
              {glyph}
            </span>
            {canEdit ? (
              <Editable
                as="span"
                value={title}
                onCommit={(v) => commit(tKey, v)}
                className="text-sm font-medium"
                placeholder="Newsletter…"
              />
            ) : (
              <span className="text-sm font-medium">{title}</span>
            )}
          </>
        ) : (
          glyph
        );
        if (editable) {
          return wrap(
            <div
              className={`${triggerCls} cursor-pointer`}
              style={{ ...compactRowStyle, ...(withLabel ? {} : (tileStyle ?? {})) }}
              title={title}
              aria-label={withLabel ? undefined : title}
            >
              {triggerInner}
            </div>,
          );
        }
        return wrap(
          <NewsletterTrigger
            {...dialogProps}
            className={triggerCls}
            style={{ ...compactRowStyle, ...(withLabel ? {} : (tileStyle ?? {})) }}
            iconOnly={!withLabel}
          >
            {triggerInner}
          </NewsletterTrigger>,
        );
      }

      // Warianty z formularzem (inline / card): jeden komponent, jeden config.
      const liveForm = (
        <NewsletterFormPreviewable
          lang={lang}
          variant={variant === "inline" ? "inline" : "card"}
          source={dialogProps.source}
          widgetConfig={dialogProps.config}
          previewMode={editable}
        />
      );
      if (!editable) return wrap(liveForm);
      // Tryb podglądu: pola są w pełni widoczne i klikalne, ale zdarzenie
      // `submit` ginie w fazie capture, zanim dobiegnie do handlera formularza
      // (React woła natywne stopPropagation, więc listener bąbelkowy roota nie
      // wystartuje). Guard zostaje także po wdrożeniu `previewMode` - kanwa nie
      // może zapisywać do bazy nawet gdy ktoś doda tam kolejny formularz.
      return wrap(
        <div
          className="w-full"
          data-newsletter-preview="1"
          onSubmitCapture={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
        >
          {liveForm}
        </div>,
      );
    }

    case "heading": {
      const key = `text_${lang}`;
      const text = pickI18n(c, "text", lang);
      const subtitle = pickI18n(c, "subtitle", lang);
      const tag = (getStr(c, "tag") || "h2") as "h1" | "h2" | "h3" | "h4" | "h5" | "h6";
      const variant = getStr(c, "variant") || "default";
      // Bez wyboru obowiązuje „Post title" z Theme Design, a nie rozmiar średni.
      const preset = getStr(c, "sizePreset");
      const presetSize = Object.hasOwn(HEADING_SIZES, preset) ? HEADING_SIZES[preset] : undefined;
      const sizePx = getNum(c, "sizePx", 0);
      const titleWeight = getStr(c, "titleWeight");
      const subtitleSizePx = getNum(c, "subtitleSizePx", 0);
      const subtitleWeight = getStr(c, "subtitleWeight");
      const href = realHref(c.href);
      const target = getStr(c, "target") === "blank" ? "_blank" : undefined;
      const iconName = getStr(c, "iconName");
      const iconPos = getStr(c, "iconPosition") || "left";
      const chosenSize: HeadingSize | undefined =
        sizePx > 0 ? { fontSize: `${sizePx}px`, lineHeight: 1.1 } : presetSize;
      const gradientFrom = getStr(c, "gradientFrom");
      const gradientTo = getStr(c, "gradientTo");
      const gradientAngle = getNum(c, "gradientAngle", 90);
      const highlightColor = getStr(c, "highlightColor");
      const outlineColor = getStr(c, "outlineColor");
      const customGradient = variant === "gradient" && !!gradientFrom && !!gradientTo;
      const variantCls =
        variant === "gradient"
          ? customGradient
            ? "bg-clip-text"
            : "text-gradient-brand"
          : variant === "outlined"
            ? "[-webkit-text-stroke:1px_currentColor]"
            : variant === "highlight"
              ? `${highlightColor ? "" : "decoration-brand"} decoration-4 underline-offset-4 underline`
              : "";
      const headCls = `font-display ${variantCls}`.trim();
      const headStyle: React.CSSProperties = {
        ...(chosenSize
          ? { ...chosenSize, ["--cms-heading-size" as string]: chosenSize.fontSize }
          : { fontSize: "var(--td-pt-size, 15px)", lineHeight: "var(--td-pt-lh, 1.3)" }),
        fontWeight: (titleWeight
          ? titleWeight
          : "var(--td-pt-weight, 600)") as React.CSSProperties["fontWeight"],
        // W stylu, nie klasą: reguły tytułów motywu ustawiają kolor i wielkość
        // liter poza warstwami CSS, więc klasy narzędziowe przegrywały.
        ...(variant === "gradient" || variant === "outlined"
          ? { WebkitTextFillColor: "transparent" }
          : {}),
        ...(variant === "serif" ? { fontFamily: resolveFontFamily("serif") } : {}),
        ...(variant === "uppercase"
          ? { textTransform: "uppercase" as const, letterSpacing: "0.1em" }
          : {}),
        ...(customGradient
          ? {
              backgroundImage: `linear-gradient(${gradientAngle}deg, ${gradientFrom}, ${gradientTo})`,
            }
          : {}),
        ...(variant === "highlight" && highlightColor
          ? { textDecorationColor: highlightColor }
          : {}),
        ...(variant === "outlined" && outlineColor
          ? ({ WebkitTextStrokeColor: outlineColor } as React.CSSProperties)
          : {}),
      };
      const finalStyle = Object.keys(headStyle).length ? headStyle : undefined;
      const finalCls = headCls;
      const Icon = iconName ? contentIcon(iconName, null, 28) : null;
      const inner = canEdit ? (
        <Editable
          as={tag}
          value={text}
          onCommit={(v) => commit(key, v)}
          className={finalCls}
          style={finalStyle}
          placeholder={lang === "pl" ? "Nagłówek…" : "Heading…"}
        />
      ) : (
        (() => {
          const Tag = tag as React.ElementType;
          return (
            <Tag className={finalCls} style={finalStyle}>
              {text}
            </Tag>
          );
        })()
      );
      const titleRow = (
        <span
          className={`inline-flex max-w-full items-center gap-2 ${iconPos === "right" ? "flex-row-reverse" : ""}`}
        >
          {Icon && <Icon size={28} className="shrink-0 opacity-80" />}
          <span className="contents">{inner}</span>
        </span>
      );
      // Puste subtitleSizePx -> globalny "Post excerpt" z Theme Design.
      const useGlobalSubtitle = subtitleSizePx <= 0;
      const subtitleStyle: React.CSSProperties = {
        ...(useGlobalSubtitle
          ? { fontSize: "var(--td-pe-size, 13px)", lineHeight: "var(--td-pe-lh, 1.5)" }
          : { fontSize: `${subtitleSizePx}px`, lineHeight: 1.35 }),
        fontWeight: (subtitleWeight
          ? subtitleWeight
          : "var(--td-pe-weight, 400)") as React.CSSProperties["fontWeight"],
      };
      // Bez treści nie ma czego publikować: pusty <h2> psuje spis nagłówków
      // czytnika ekranu, a link bez nazwy jest nie do użycia.
      const hasTitle = Boolean(text.trim() || Icon);
      if (!canEdit && !hasTitle && !subtitle) return wrap(null);
      const block = (
        <div className="max-w-full">
          {href && hasTitle ? (
            <LinkOrText href={href} target={target} className="hover:opacity-80 transition">
              {titleRow}
            </LinkOrText>
          ) : hasTitle || canEdit ? (
            titleRow
          ) : null}
          {subtitle && (
            <p
              className="text-muted-foreground"
              style={subtitleStyle}
              data-typography-gap-target={hasTitle || canEdit ? "" : undefined}
            >
              {subtitle}
            </p>
          )}
        </div>
      );
      return wrap(block);
    }
    case "text": {
      const key = `html_${lang}`;
      const html = pickI18n(c, "html", lang);
      const cols = getNum(c, "columns", 1);
      const dropCap = getStr(c, "dropCap") === "on";
      // Explicit list/blockquote/heading rules - Tailwind Preflight strips
      // ul/ol markers and the project does not ship @tailwindcss/typography,
      // so `.prose` alone would leave bullets/numbers invisible. Mirror the
      // authoring toolbar (RichHtmlField) 1:1 so canvas == public output.
      // Wcięcia list dopasowane 1:1 do neweuropeanstrategies.com:
      // - marker na zewnątrz (list-style-position: outside) + pl-5 (marker poza kolumną tekstu, jedno spójne wcięcie)
      // - zagnieżdżone listy: bez dodatkowego pl (dziedziczą pl-5 z reguły ogólnej),
      //   zmienia się tylko kształt markera (circle/lower-alpha).
      const proseCls = `cms-rich-content cms-elementor-richtext prose prose-sm max-w-full break-words [&_*]:text-inherit [&_blockquote]:border-l-2 [&_blockquote]:border-border [&_blockquote]:pl-3 [&_blockquote]:italic [&_blockquote]:my-2 [&_h2]:font-semibold [&_h3]:font-semibold [&_a]:underline ${cols > 1 ? "cms-text-columns" : ""} ${dropCap ? "first-letter:float-left first-letter:text-5xl first-letter:font-display first-letter:mr-2 first-letter:leading-none" : ""}`;
      const colStyle =
        cols > 1 ? ({ columnCount: cols, columnGap: "1.5rem" } as CSSProperties) : undefined;
      // Multi-paragraph HTML (po Enterze pojawia się kolejny <p>) MUSI zachować
      // pionowy przepływ w bloku - poprzednie `display:flex` na kontenerze
      // rozpychało kolejne akapity poziomo, przez co treść wyglądała jak
      // pocięte kolumny mimo `columns=1`.
      if (canEdit) {
        return wrap(
          <Editable
            as="div"
            html
            multiline
            value={html}
            onCommit={(v) => commit(key, v)}
            className={proseCls}
            style={colStyle}
            placeholder={lang === "pl" ? "Wpisz tekst…" : "Type text…"}
          />,
        );
      }
      // RichHtmlView sanitizes + injects the HTML and re-mounts footnote tooltips
      // for migrated content whose footnote refs/list are baked into the markup.
      return wrap(<RichHtmlView html={html} className={proseCls} style={colStyle} />);
    }
    case "button": {
      const key = `label_${lang}`;
      const label = pickI18n(c, "label", lang);
      const href = realHref(c.href);
      const target = getStr(c, "target") === "blank" ? "_blank" : undefined;
      const variant = getStr(c, "variant") || "primary";
      const size = getStr(c, "size") || "md";
      const iconName = getStr(c, "iconName");
      const iconPos = getStr(c, "iconPosition") || "left";
      // "Szerokość": automatyczna = do treści, 100% = pełna szerokość kolumny.
      // Wcześniej klasa miała bezwarunkowe `w-full`, więc ustawienie było
      // martwe, a do tego kanwa (ResizableBox = inline-flex o szerokości auto)
      // i strona publiczna (brak wrappera, `w-full` w kolumnie flex) dawały dwa
      // różne wyniki dla tej samej konfiguracji.
      const fullWidth = asOneOf(getStr(c, "fullWidth"), ["auto", "full"], "auto") === "full";
      const widthPx = getNum(c, "widthPx", 0);
      const heightPx = getNum(c, "heightPx", 0);
      const variantCls =
        variant === "outline"
          ? "border border-border hover:bg-muted"
          : variant === "ghost"
            ? "hover:bg-muted"
            : variant === "gradient"
              ? "bg-gradient-brand text-brand-foreground hover:opacity-90"
              : variant === "soft"
                ? "bg-brand/10 text-brand hover:bg-brand/20"
                : variant === "link"
                  ? "underline-offset-4 hover:underline text-brand px-0"
                  : "bg-brand text-brand-foreground hover:opacity-90";
      // Default ("md") matches the search-widget closed pill height.
      const sizeCls =
        size === "sm"
          ? "px-3 py-1.5 text-xs"
          : size === "lg"
            ? "px-7 py-3 text-base"
            : "px-3.5 py-2 text-xs";
      // `cms-button`: link-przycisk nie bierze koloru linków z treści artykułu.
      const cls = `${variant === "link" ? "" : "cms-button "}inline-flex items-center justify-center gap-2 rounded-[6px] font-medium leading-none transition ${fullWidth ? "w-full" : "w-auto"} h-full ${sizeCls} ${variantCls} ${iconPos === "right" ? "flex-row-reverse" : ""}`;
      const btnGradFrom = getStr(c, "gradientFrom");
      const btnGradTo = getStr(c, "gradientTo");
      const btnGradAngle = getNum(c, "gradientAngle", 90);
      const btnBgColor = getStr(c, "btnBgColor");
      const btnTextColor = getStr(c, "btnTextColor");
      const btnBorderColor = getStr(c, "btnBorderColor");
      const btnStyle: React.CSSProperties = {};
      if (variant === "gradient" && btnGradFrom && btnGradTo) {
        btnStyle.backgroundImage = `linear-gradient(${btnGradAngle}deg, ${btnGradFrom}, ${btnGradTo})`;
        btnStyle.color = readableForeground(btnGradFrom, "#ffffff");
      }
      if (btnBgColor && (variant === "primary" || variant === "soft" || variant === "outline")) {
        btnStyle.backgroundColor = btnBgColor;
        // Bez wybranego koloru napis sam dobiera się do własnego tła; wariant „soft”
        // zachowuje napis w kolorze marki. Obrys nie ma własnego koloru napisu.
        if (variant !== "soft") {
          btnStyle.color = inkOn(btnBgColor, variant === "primary" ? BRAND_INK : "");
        }
      }
      if (btnTextColor) btnStyle.color = btnTextColor;
      if (btnBorderColor && variant === "outline") {
        btnStyle.borderColor = btnBorderColor;
      }
      const hasBtnStyle = Object.keys(btnStyle).length > 0;
      const Icon = iconName ? contentIcon(iconName, null, 14) : null;
      if (!canEdit && !label.trim() && !Icon) return wrap(null);
      const inner = canEdit ? (
        <span className={cls} style={hasBtnStyle ? btnStyle : undefined}>
          {Icon && <Icon size={14} />}
          <Editable
            as="span"
            value={label}
            onCommit={(v) => commit(key, v)}
            placeholder="Etykieta…"
          />
        </span>
      ) : (
        <LinkOrText
          href={href}
          target={target}
          rel={href.startsWith("http") ? "noopener noreferrer" : undefined}
          className={cls}
          style={hasBtnStyle ? btnStyle : undefined}
        >
          {Icon && <Icon size={14} />}
          {label}
        </LinkOrText>
      );
      const resizable = (
        <ResizableBox
          enabled={canEdit}
          widthPx={widthPx > 0 ? widthPx : undefined}
          heightPx={heightPx > 0 ? heightPx : undefined}
          onCommit={(w, h) => {
            onContentChange?.("widthPx", w);
            onContentChange?.("heightPx", h);
          }}
        >
          {inner}
        </ResizableBox>
      );
      // Dla "100%" opakowujemy w jednokolumnowy grid: element o `width:auto`
      // (a takim jest ResizableBox w kanwie) rozciąga się na całą ścieżkę
      // gridu, a publicznie ResizableBox znika i pełną szerokość wymusza samo
      // `w-full`. Efekt jest ten sam po obu stronach. Jawna szerokość w px
      // nadal wygrywa, bo `justify-items: stretch` nie dotyka elementów z
      // definitywną szerokością. Wariant "automatyczna" zostaje bez wrappera,
      // żeby nie zmieniać działania "Wyrównania" z panelu stylów.
      if (!fullWidth) return wrap(resizable);
      return wrap(
        <div
          data-button-full-width="1"
          style={{
            display: "grid",
            gridTemplateColumns: "minmax(0, 1fr)",
            justifyItems: "stretch",
            width: "100%",
            minWidth: 0,
          }}
        >
          {resizable}
        </div>,
      );
    }
    case "nav-link": {
      const key = `label_${lang}`;
      const label = pickI18n(c, "label", lang);
      const href = realHref(c.href);
      const target = getStr(c, "target") === "blank" ? "_blank" : undefined;
      const variant = getStr(c, "variant") || "text";
      const iconName = getStr(c, "iconName");
      const variantCls =
        variant === "primary"
          ? "inline-flex items-center gap-1.5 px-4 py-2 rounded-[6px] bg-brand text-brand-foreground hover:opacity-90"
          : variant === "outline"
            ? "inline-flex items-center gap-1.5 px-4 py-2 rounded-[6px] border border-border hover:bg-muted"
            : variant === "pill"
              ? "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-muted hover:bg-muted/70"
              : variant === "underline"
                ? "inline-flex items-center gap-1.5 underline-offset-4 hover:underline"
                : "inline-flex items-center gap-1.5 text-foreground hover:opacity-80";
      const cls = `h-10 text-xs font-bold tracking-wider leading-none transition w-fit self-start justify-start ${variantCls}`;
      const iconEl = iconName ? <DynamicIcon name={iconName} size={14} /> : null;
      if (canEdit) {
        // Znacznik jak na stronie (kolor odnośników z motywu), ale bez adresu:
        // klik na kanwie służy do pisania.
        const Tag = href ? "a" : "span";
        return wrap(
          <Tag className={cls}>
            {iconEl}
            <Editable
              as="span"
              value={label}
              onCommit={(v) => commit(key, v)}
              placeholder="Etykieta…"
            />
          </Tag>,
        );
      }
      if (!label.trim() && !iconEl) return wrap(null);
      return wrap(
        <LinkOrText
          href={href}
          target={target}
          rel={href.startsWith("http") ? "noopener noreferrer" : undefined}
          className={cls}
        >
          {iconEl}
          {label}
        </LinkOrText>,
      );
    }
    case "mega-menu": {
      return wrap(
        <MegaMenu
          config={c as unknown as MegaMenuConfig}
          lang={lang}
          mobile={device === "mobile"}
        />,
      );
    }
    case "menu": {
      const menuKey = getStr(c, "menu_key") || "main";
      return wrap(<SiteMenu menuKey={menuKey} lang={lang} mobile={device === "mobile"} />);
    }
    case "cta": {
      const tKey = `title_${lang}`;
      const cKey = `cta_${lang}`;
      const title = pickI18n(c, "title", lang);
      const subtitle = pickI18n(c, "subtitle", lang);
      const cta = pickI18n(c, "cta", lang);
      const href = realHref(c.href);
      const variant = getStr(c, "variant") || "default";
      const align = getStr(c, "align") || "between";
      const containerCls =
        variant === "gradient"
          ? "bg-gradient-brand text-brand-foreground rounded-xl p-8"
          : variant === "bar"
            ? "bg-brand text-brand-foreground rounded-md py-3 px-5"
            : variant === "card"
              ? "bg-card border border-border rounded-xl p-8 shadow-2xl"
              : "bg-brand text-brand-foreground rounded-lg p-8";
      const layoutCls =
        variant === "split"
          ? "flex flex-col items-start gap-4"
          : `flex flex-wrap items-center gap-4 ${align === "left" ? "" : align === "center" ? "justify-center text-center" : "justify-between"}`;
      const ctaTextStyle = variant === "split" ? undefined : besideText("14rem");
      const ctaWidthPx = getNum(c, "ctaWidthPx", 0);
      const ctaHeightPx = getNum(c, "ctaHeightPx", 0);
      const ctaBgFrom = getStr(c, "ctaBgFrom");
      const ctaBgTo = getStr(c, "ctaBgTo");
      const ctaGradientAngle = getNum(c, "ctaGradientAngle", 135);
      const ctaBgColor = getStr(c, "ctaBgColor");
      const ctaTextColor = getStr(c, "ctaTextColor");
      const ctaBtnBg = getStr(c, "ctaBtnBg");
      const ctaBtnText = getStr(c, "ctaBtnText");
      const containerStyle: React.CSSProperties = {};
      if (variant === "gradient" && ctaBgFrom && ctaBgTo) {
        containerStyle.backgroundImage = `linear-gradient(${ctaGradientAngle}deg, ${ctaBgFrom}, ${ctaBgTo})`;
      }
      if (variant !== "gradient" && ctaBgColor) containerStyle.backgroundColor = ctaBgColor;
      // Bez wybranego koloru tekst sam dobiera się do własnego tła.
      const ownBg = variant === "gradient" ? ctaBgTo && ctaBgFrom : ctaBgColor;
      const textColor =
        ctaTextColor ||
        (ownBg &&
          readableForeground(
            ownBg,
            variant === "card" ? "var(--card-foreground)" : "var(--brand-foreground)",
          ));
      if (textColor) Object.assign(containerStyle, ownColor(textColor));
      const hasContainerStyle = Object.keys(containerStyle).length > 0;
      // Rozmiar ustawiony uchwytem nosi opakowanie; bez niego przycisk ma szerokość napisu,
      // a na telefonie całą. Rozciągnięty ściskał tytuł do kolumny po jednym słowie.
      const ctaBtnCls = `inline-flex items-center justify-center ${canEdit || ctaWidthPx > 0 || ctaHeightPx > 0 ? "w-full h-full" : "w-full sm:w-auto sm:shrink-0"} bg-brand-foreground text-brand px-3.5 py-2 rounded-[6px] font-medium text-xs leading-none`;
      const ctaBtnStyle: React.CSSProperties = {};
      if (ctaBtnBg) {
        ctaBtnStyle.backgroundColor = ctaBtnBg;
        ctaBtnStyle.color = inkOn(ctaBtnBg, BRAND);
      }
      if (ctaBtnText) ctaBtnStyle.color = ctaBtnText;
      const hasBtnStyle = Object.keys(ctaBtnStyle).length > 0;
      const ctaInner = canEdit ? (
        <Editable
          as="span"
          value={cta}
          onCommit={(v) => commit(cKey, v)}
          className={ctaBtnCls}
          style={hasBtnStyle ? ctaBtnStyle : undefined}
          placeholder="Etykieta…"
        />
      ) : (
        <LinkOrText
          href={href}
          className={`${ctaBtnCls} hover:opacity-90 transition`}
          style={hasBtnStyle ? ctaBtnStyle : undefined}
        >
          {cta}
        </LinkOrText>
      );
      const ctaBtn = (
        <ResizableBox
          enabled={canEdit}
          widthPx={ctaWidthPx > 0 ? ctaWidthPx : undefined}
          heightPx={ctaHeightPx > 0 ? ctaHeightPx : undefined}
          // Podgląd telefonu: cały wiersz, tak jak `w-full` na stronie.
          fill={device === "mobile" && ctaHeightPx <= 0}
          onCommit={(w, h) => {
            onContentChange?.("ctaWidthPx", w);
            onContentChange?.("ctaHeightPx", h);
          }}
        >
          {ctaInner}
        </ResizableBox>
      );
      return wrap(
        <div
          className={containerCls}
          style={hasContainerStyle ? containerStyle : undefined}
          data-own-color={variant !== "card" || textColor ? "" : undefined}
        >
          <div className={layoutCls}>
            <div style={ctaTextStyle}>
              {canEdit ? (
                <Editable
                  as="h3"
                  value={title}
                  onCommit={(v) => commit(tKey, v)}
                  className="font-display text-2xl"
                  placeholder={lang === "pl" ? "Nagłówek CTA…" : "CTA heading…"}
                />
              ) : (
                title && <h3 className="font-display text-2xl">{title}</h3>
              )}
              {subtitle && (
                <p
                  className={`text-sm opacity-80 ${title || canEdit ? "mt-1" : ""}`.trim()}
                  data-typography-gap-target={title || canEdit ? "" : undefined}
                >
                  {subtitle}
                </p>
              )}
            </div>
            {canEdit || cta.trim() ? ctaBtn : null}
          </div>
        </div>,
      );
    }
    default:
      return undefined;
  }
}

/**
 * Wysokość rezerwowana na widget nieznany chrome'owi. Bez niej fallback
 * Suspense ma zero pikseli i doładowanie pełnego dyspozytora przesuwa układ
 * (CLS) dokładnie w tym miejscu, w którym chrome ma być stabilne.
 */
const UNKNOWN_WIDGET_MIN_HEIGHT = 40;

// Jedyne wejście do pełnego dyspozytora. W PRZEGLĄDARCE dynamiczne, żeby
// `WidgetView` i wszystko, co ciągnie, zostało poza chunkiem wejściowym.
//
// NA SERWERZE STATYCZNE (2026-10-01, docs/performance/2026-10-01-first-visit-lcp-streaming.md).
// `React.lazy` zawiesza się przy PIERWSZYM renderze w procesie, a SSR
// strumieniowy wypycha powłokę zanim ten import się rozwiąże: każdy widget
// treści (post-list, tailored-must-reads...) wychodził do przeglądarki jako
// 40-pikselowy placeholder, a jego HTML dojeżdżał na końcu dokumentu i był
// wstawiany skryptem `$RC` po sparsowaniu całej powłoki. Cache brzegowy
// utrwalał ten kształt na każdy ciepły HIT. Zmierzone: LCP karty pierwszej
// sekcji = czas podmiany + 50-110 ms (272 albo 552-680 ms zamiast FCP),
// przesunięcie 0,0168 przy każdej podmianie. Bundel SSR i tak zawiera
// dyspozytor, więc po stronie serwera renderujemy go synchronicznie; granica
// Suspense zostaje, bo klient nadal hydruje ją leniwym chunkiem.
const getServerWidgetView = createIsomorphicFn()
  .server((): ComponentType<WidgetViewProps> | null => ServerWidgetView)
  .client((): ComponentType<WidgetViewProps> | null => null);
const ClientWidgetView = lazy(() =>
  import("./WidgetView").then((m) => ({ default: m.WidgetView })),
);
let resolvedFullWidgetView: ComponentType<WidgetViewProps> | null = null;
// Rozstrzygane przy pierwszym renderze, nie przy ładowaniu modułu: statyczny
// import tworzy cykl ChromeWidgetView <-> WidgetView, więc w zależności od
// tego, który moduł wszedł pierwszy, `ServerWidgetView` może być jeszcze
// niezainicjalizowane podczas ewaluacji tego pliku.
function fullWidgetView(): ComponentType<WidgetViewProps> {
  resolvedFullWidgetView ??= getServerWidgetView() ?? ClientWidgetView;
  return resolvedFullWidgetView;
}

// Frame subscriptions (theme/global-widget/typography) can update before this
// chunk hydrates. Keep the unchanged props behind a memo boundary so those
// updates cannot replace already-painted server content with a 40 px fallback.
//
// Dlatego granica dostaje ZAWSZE propsy INSTANCJI (bez nakładki widgetu
// globalnego), a nakładka dla `globalId` żyje POD nią
// (`GlobalFullWidgetView`) - jak w bazie, gdzie wołał ją `WidgetView`. Rekord
// globalny nie jest pobierany w SSR i przychodzi po montażu; nakładka NAD
// granicą dawała jej nowy węzeł, zanim chunk się uwodnił, a React porzucał
// HTML serwera na rzecz fallbacku (recenzja P2.4 M1, test
// `__tests__/globalWidgetHydration.test.tsx`). Pod granicą zapytanie startuje
// dopiero po uwodnieniu, a rekord podmienia treść zwykłą aktualizacją.
const DeferredWidgetView = memo(function DeferredWidgetView(props: WidgetViewProps) {
  const FullWidgetView = fullWidgetView();
  return (
    <Suspense
      fallback={
        <div
          data-chrome-widget-pending={props.node.type}
          style={{ minHeight: UNKNOWN_WIDGET_MIN_HEIGHT, width: "100%" }}
        />
      }
    >
      {props.node.globalId ? <GlobalFullWidgetView {...props} /> : <FullWidgetView {...props} />}
    </Suspense>
  );
});

/** Instancja widgetu globalnego w pełnym dyspozytorze: nakładka POD granicą Suspense. */
function GlobalFullWidgetView(props: WidgetViewProps) {
  const { widget, notes } = useGlobalWidgetOverlay(props.node, props.lang, props.editable === true);
  const FullWidgetView = fullWidgetView();
  return (
    <>
      <FullWidgetView {...props} node={widget} />
      <GlobalWidgetFootnotes owner={widget.id} notes={notes} />
    </>
  );
}

interface FramedChromeWidgetViewProps extends WidgetViewProps {
  /**
   * Węzeł INSTANCJI, gdy `node` przyszedł już z nakładką widgetu globalnego
   * (`GlobalChromeWidgetView`). Leniwy dyspozytor dostaje właśnie jego - patrz
   * `DeferredWidgetView`.
   */
  instanceNode?: WidgetNode;
}

function FramedChromeWidgetView({ instanceNode, ...props }: FramedChromeWidgetViewProps) {
  const frame = useWidgetFrame(props);
  const { node, lang, effectiveMode, editable, onContentChange, activeTypography, lcp, wrap } =
    frame;

  const simple = renderSimpleWidget(
    node,
    lang,
    effectiveMode,
    editable,
    onContentChange,
    activeTypography,
    lcp,
  );
  if (simple !== undefined) return wrap(simple);

  const chrome = renderChromeWidget(frame);
  if (chrome !== undefined) return chrome;

  // Żywy rekord typu treściowego w instancji chrome: pełny dyspozytor sam
  // nakłada rekord pod swoją granicą, więc dostaje węzeł instancji (stabilne
  // propsy - `memo` granicy nie pęka, gdy rekord przyjdzie).
  return <DeferredWidgetView {...props} node={instanceNode ?? props.node} />;
}

/**
 * Instancja widgetu globalnego typu CHROME: nakładka nad ramką, jak w bazie
 * (ramka chrome renderuje się z chunku wejściowego, bez granicy leniwego
 * dyspozytora). Typ treściowy nakłada rekord pod tą granicą
 * (`GlobalFullWidgetView`).
 */
function GlobalChromeWidgetView(props: WidgetViewProps) {
  const { widget, notes } = useGlobalWidgetOverlay(props.node, props.lang, props.editable === true);
  return (
    <>
      <FramedChromeWidgetView {...props} node={widget} instanceNode={props.node} />
      {!requiresFullWidgetView(widget.type) && (
        <GlobalWidgetFootnotes owner={widget.id} notes={notes} />
      )}
    </>
  );
}

export const ChromeWidgetView = memo(function ChromeWidgetView(props: WidgetViewProps) {
  // The full dispatcher owns the frame for content widgets. Do not build a
  // discarded frame here: it duplicates theme/typography subscriptions, CSS
  // generation and motion observers during hydration. Keep hooks in the
  // separate chrome component so editor type changes stay valid.
  //
  // Wybór dyspozytora po typie INSTANCJI. hydration:H10 (a): zapytanie o
  // rekord globalny tylko dla węzła z `globalId` (`GlobalChromeWidgetView`
  // albo `GlobalFullWidgetView`). Węzeł, który go zyskuje albo traci (zapis
  // jako globalny, odpięcie w edytorze), przechodzi między dwoma
  // komponentami - to rzadka operacja edytora i remontuje wyłącznie ten
  // widget.
  if (requiresFullWidgetView(props.node.type)) return <DeferredWidgetView {...props} />;
  return props.node.globalId ? (
    <GlobalChromeWidgetView {...props} />
  ) : (
    <FramedChromeWidgetView {...props} />
  );
});

ChromeWidgetView.displayName = "ChromeWidgetView";
