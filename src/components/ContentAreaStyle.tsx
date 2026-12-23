// Wstrzykuje styl typografii Content Area (z `post_layout_settings`) jako
// klasy `.post-content` na publicznym widoku. Komponent montowany raz w
// `__root.tsx`, podobnie jak <DesignTokensStyle/>.
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { postLayoutSettingsQueryOptions } from "@/hooks/usePostLayoutSettings";
import { defaultPostLayoutSettings, type PostLayoutSettings } from "@/lib/postLayouts";
import { StyleSink } from "@/components/theme/StyleSink";
import { useInteractionOrQuiet } from "@/lib/performance/interactionOrQuiet";
import { safeWidgetColor } from "@/lib/builder/cssColor";
import { ARTICLE_TEXT_ONLY } from "@/lib/theme/articleScope";

/** Jedna instancja defaultów - `defaultPostLayoutSettings()` tworzy nowy obiekt. */
const DEFAULT_SETTINGS: PostLayoutSettings = defaultPostLayoutSettings();

function num(px: number | null | undefined, fallback: string) {
  return typeof px === "number" && px > 0 ? `${px}px` : fallback;
}

/**
 * Odstęp między blokami tekstu - we wpisie, na stronie CMS oraz w kolumnach i
 * grupach (`cms-flow`). Jedna wartość z /admin/content-area
 * (`--cms-paragraph-spacing`) rządzi akapitami, pozostałymi blokami
 * (`.cms-block` w `styles.css`), builderem i kanwą.
 * `data-block-type` niosą tylko bloki `paragraph` i `html` (`div` bez
 * marginesu, `renderer/atoms.tsx`), więc odstęp stoi między sąsiednimi blokami
 * tekstu, także rozdzielonymi niewidoczną granicą zajawki z WordPressa; pusty
 * blok (`data-block-empty`: białe znaki, `&nbsp;`, `<br>`) znika i nie dokłada
 * drugiego odstępu. Widget `text` buildera: preflight zeruje marginesy `<p>`.
 * Komentarze CSS zostają tutaj, nie w szablonie - bramka wagi dokumentu liczy
 * bajty komentarzy w `<style>` (`inlineCssCommentBytes`).
 */
const BLOCK_SPACING_CSS = `:is(.blocks-content, .cms-flow) > :is([data-block-type], .read-more, .page-break) + [data-block-type] { margin-top: var(--cms-paragraph-spacing); }
.blocks-content [data-block-empty] { display: none; }
[data-reading="article"] .cms-elementor-richtext > p:not(:last-child) { margin-bottom: var(--cms-paragraph-spacing); }`;

/** Tekst formatowany wpisu i strony: bloki, akapit edytowany w kanwie, teksty widgetów. */
const TEXT =
  ":where(.article-body, .home-body) " +
  ":is(.blocks-content, .ProseMirror, .cms-elementor-richtext, .cms-widget-richtext)";
/** Przyciski, przypisy, karty i kafelki trzymają własny wygląd. */
const LINK = `a:where(:not(.btn, [class*="button"], [class*="bg-"], [data-slot="button"], [data-footnote-backlink], sup a))${ARTICLE_TEXT_ONLY}`;
/** Fragment z kolorem nadanym w edytorze tekstu. */
const COLORED = `:is([style^="color:"], [style*=" color:"], [style*=";color:"]):not([data-own-color])`;

/**
 * Budowa CSS wydzielona z ciała komponentu: `useMemo` przelicza ją tylko przy
 * zmianie wiersza ustawień, a nie przy każdym renderze korzenia aplikacji.
 */
function contentAreaCss(s: PostLayoutSettings): string {
  // Pusty kolor = „Link Color" z kolorów globalnych.
  const linkLight = safeWidgetColor(s.hyperlink_color) || "var(--gc-link, var(--brand))";
  const linkDark = safeWidgetColor(s.hyperlink_color_dark) || linkLight;
  const underlineLight = safeWidgetColor(s.underline_color) || "currentColor";
  const underlineDark = safeWidgetColor(s.underline_color_dark) || underlineLight;
  const linkStyle = s.hyperlink_style || "normal";
  const linkWeight = linkStyle.startsWith("bold") ? "600" : "inherit";
  const linkSlant = linkStyle.endsWith("italic") ? "italic" : "inherit";
  const linkLine = s.hyperlink_underline === false ? "none" : "underline";

  // `.single-post-content` to treść HTML sprzed edytorów, `.post-content` - jej podgląd.
  const rules = `
:root, .light { --pc-link: ${linkLight}; --pc-underline: ${underlineLight}; }
.dark { --pc-link: ${linkDark}; --pc-underline: ${underlineDark}; }
.post-content .alignwide,
.post-content figure.wide,
.post-content img.wide,
.single-post-content .alignwide,
.single-post-content figure.wide,
.single-post-content figure.is-wide,
.single-post-content img.wide { max-width: ${num(s.wide_align_max_width, "1600px")}; margin-left: auto; margin-right: auto; }
/* Klasa "object-*" = obraz wypełnia ramkę bloku (awatar, slajd, tło, "przed/po"),
   a wymiary podaje sam blok. */
:is(.post-content, .blocks-content, .single-post-content) img:where(:not([class*="object-"])) { max-width: 100%; height: auto; max-height: 50vh; }
/* Obraz wyższy niż limit: pole zwęża się razem z nim. Inaczej atrybut "width"
   trzyma całą szerokość, a zaokrąglenie i cień obejmują puste boki. */
@supports (width: calc(1px * attr(width type(<number>)))) {
  .blocks-content .cms-block-image[width][height] { max-width: min(100%, calc(50vh * attr(width type(<number>)) / attr(height type(<number>)))); }
}
/* Zewnętrzne shortcode awatarów (np. WP Author Profile) nie powinny rozpychać
   layoutu - ograniczamy je do standardowego rozmiaru avatara. */
.blocks-content .awpa-avatar, .post-content .awpa-avatar, .single-post-content .awpa-avatar { max-width: 80px !important; max-height: 80px !important; }
/* Tylko akapity - odstępy list i cytatów pochodzą z tokenów motywu
   (--sp-list / --sp-blockquote), żeby nie było dwóch źródeł prawdy. */
.post-content p, .blocks-content p${ARTICLE_TEXT_ONLY}, .single-post-content p { margin-bottom: ${s.paragraph_spacing_rem || 1.5}rem; }
/* Kanwa bloków: Enter tworzy nowy blok akapitu, a odstęp między akapitami ma
   być IDENTYCZNY z odstępem na stronie (paragraph_spacing_rem). Sąsiednie
   wiersze kanwy mają już 2 x 0,5rem własnego odstępu. */
:root { --cms-paragraph-spacing: ${s.paragraph_spacing_rem || 1.5}rem; }
${BLOCK_SPACING_CSS}
.block-canvas > [data-block-type="paragraph"] + :is([data-block-type="paragraph"], [data-block-type="list"], [data-block-type="html"]) {
  margin-top: max(0px, var(--cms-paragraph-spacing) - 1rem);
}
.post-content ul:not(.cms-content-list):where(:not([role="list"])), .blocks-content ul:not(.cms-content-list):where(:not([role="list"])), .single-post-content ul:not(.cms-content-list):where(:not([role="list"])) { list-style: ${s.list_style || "disc"}; padding-left: 1.5rem; }
.post-content ol:not(.cms-content-list):where(:not([role="list"])), .blocks-content ol:not(.cms-content-list):where(:not([role="list"])), .single-post-content ol:not(.cms-content-list):where(:not([role="list"])) { padding-left: 1.5rem; }
.cms-content-list,
.cms-rich-content :is(ul, ol):not([data-footnotes-list]):not(.task-list):not(.contains-task-list):where(:not([role="list"])) { list-style: none; padding: 0; }

.post-content a, .single-post-content a, ${TEXT} ${LINK} {
  color: var(--own-color, var(--pc-link));
  font-weight: var(--gc-link-weight, ${linkWeight});
  font-style: var(--gc-link-style, ${linkSlant});
  text-decoration: var(--gc-link-decoration, ${linkLine});
  text-decoration-color: var(--pc-underline);
  text-underline-offset: 3px;
}
${TEXT} ${COLORED} ${LINK} { color: inherit; }
@media (hover: hover) {
  :is(.post-content, .single-post-content) a:hover, ${TEXT} ${LINK}:hover { color: var(--own-color, var(--gc-link-hover, var(--pc-link))); opacity: .8; }
}
${
  s.image_caption_left_border
    ? `
:is(.post-content, .single-post-content) figcaption, .cms-image-caption {
  border-left: 3px solid var(--pc-link);
  padding-left: .75rem;
  text-align: left;
}`
    : ""
}
${
  s.center_header
    ? `
.post-header { text-align: center; }`
    : ""
}
${
  s.center_entry_meta
    ? `
.post-meta { justify-content: center; }`
    : ""
}
`.replace(/\s+\n/g, "\n");

  return rules;
}

/**
 * Bez wiersza w bazie emitujemy blok z DOMYŚLNYMI ustawieniami (wzorzec
 * `ThemeFontSizesStyle`) zamiast `null`. Dawne `return null` znaczyło "SSR bez
 * typografii treści, klient z typografią": odstępy akapitów, kolor i
 * podkreślenie linków oraz limit wysokości obrazków dochodziły dopiero po
 * hydratacji i przesuwały całą treść wpisu (audyt CWV, F29a).
 */
export function ContentAreaStyle() {
  // BEZ POBRANIA W HYDRATACJI (P3.8). Korzeń zasiewa ten klucz domyślnymi
  // z `updatedAt: 0` (`routes/__root.tsx`), więc zwykły `refetchOnMount`
  // wysyłał GET `post_layout_settings` + preflight w efekcie hydratacji KAŻDEJ
  // trasy bez własnej rozgrzewki - także `/`, na której żaden selektor tego
  // arkusza nie ma elementu. Zapytanie jest więc włączone dopiero od otwarcia
  // zatrzasku „pierwsza interakcja ALBO punkt ciszy": do tej chwili obserwator
  // czyta wpis z cache'u (zasiew albo wiersz rozgrzany przez `$.tsx`) bez
  // sieci, a włączenie pobiera wyłącznie wpis nieświeży (zasiew tak, świeży
  // wiersz z `$.tsx` nie). Zatrzask jest faktem dokumentu, więc w panelu
  // (po pierwszej interakcji) zapis i inwalidacja odświeżają wpis jak dotąd.
  const latchOpen = useInteractionOrQuiet();
  const { data } = useQuery({ ...postLayoutSettingsQueryOptions(), enabled: latchOpen });
  // CSS zależy WYŁĄCZNIE od wiersza ustawień, a komponent wisi przy korzeniu
  // aplikacji - bez memo przeliczał się przy każdym renderze drzewa.
  // `StyleSink` utwardza go w miejscu renderu i nie przepisuje `<style>`, gdy
  // re-render korzenia daje ten sam napis (P1.2).
  const css = useMemo(() => contentAreaCss(data ?? DEFAULT_SETTINGS), [data]);
  return <StyleSink data-content-area css={css} />;
}
