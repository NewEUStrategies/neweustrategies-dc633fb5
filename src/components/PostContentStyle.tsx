// Emituje globalne style content-area do <head> na podstawie post_layout_settings.
// Wpisuje CSS variables / nadpisuje wartości tylko w kontekście pojedynczego wpisu.
import { useEffect } from "react";
import { usePostLayoutSettings } from "@/hooks/usePostLayoutSettings";

const STYLE_ID = "nes-post-content-style";

export function PostContentStyle() {
  const { data: s } = usePostLayoutSettings();

  useEffect(() => {
    if (!s) return;
    let el = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
    if (!el) {
      el = document.createElement("style");
      el.id = STYLE_ID;
      document.head.appendChild(el);
    }

    const lightLink = s.hyperlink_color ? `color: ${s.hyperlink_color};` : "";
    const darkLink = s.hyperlink_color_dark ? `color: ${s.hyperlink_color_dark};` : "";
    const lightUl = s.underline_color ? `text-decoration-color: ${s.underline_color};` : "";
    const darkUl = s.underline_color_dark
      ? `text-decoration-color: ${s.underline_color_dark};`
      : "";

    const fontStyle =
      s.hyperlink_style === "bold"
        ? "font-weight:600;"
        : s.hyperlink_style === "italic"
          ? "font-style:italic;"
          : s.hyperlink_style === "bold-italic"
            ? "font-weight:600;font-style:italic;"
            : "";

    const underline = s.hyperlink_underline
      ? "text-decoration: underline;"
      : "text-decoration: none;";

    const listStyleVal =
      s.list_style === "circle"
        ? "circle"
        : s.list_style === "square"
          ? "square"
          : s.list_style === "disc"
            ? "disc"
            : s.list_style === "none"
              ? "none"
              : "disc";

    el.textContent = `
      /* Odstępy akapitów/list żyją w <ContentAreaStyle/> + tokenach motywu
         (--sp-list). Tutaj tylko style linków i obrazów, bez duplikatów. */
      .single-post-content a { ${fontStyle} ${underline} ${lightLink} ${lightUl} }
      .dark .single-post-content a { ${darkLink} ${darkUl} }
      .single-post-content ul:not(.cms-content-list):where(:not([role="list"])) { list-style: ${listStyleVal}; padding-left: 1.5rem; }
      .single-post-content ol:not(.cms-content-list):where(:not([role="list"])) { padding-left: 1.5rem; }
      .single-post-content .cms-content-list,
      .single-post-content .cms-rich-content :is(ul, ol):not([data-footnotes-list]):not(.task-list):not(.contains-task-list):where(:not([role="list"])) { list-style: none; padding: 0; }
      .single-post-content img { max-width: 100%; height: auto; max-height: 70vh; }
      .single-post-content figure.is-wide { max-width: ${s.wide_align_max_width}px; margin-left: auto; margin-right: auto; }
      ${s.image_caption_left_border ? ".single-post-content figcaption { border-left: 3px solid var(--border); padding-left: 0.75rem; }" : ""}
      .single-post-content .manual-toc { border: 1px solid var(--border); border-radius: 0.75rem; padding: 1rem 1.25rem; margin: 1.5rem 0; background: color-mix(in oklab, var(--muted) 40%, transparent); }
      .single-post-content .manual-toc__title { font-size: 0.7rem; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; color: var(--muted-foreground); margin-bottom: 0.5rem; }
      .single-post-content .manual-toc__list { list-style: none; padding-left: 0; counter-reset: toc; margin: 0; }
      .single-post-content .manual-toc__item { counter-increment: toc; padding: 0.2rem 0; }
      .single-post-content .manual-toc__item a { text-decoration: none; color: var(--foreground); }
      .single-post-content .manual-toc__item a:hover { color: var(--brand, var(--primary)); }
      .single-post-content .manual-toc__item--sub { padding-left: 1.25rem; font-size: 0.95em; color: var(--muted-foreground); }
    `;
  }, [s]);

  return null;
}
