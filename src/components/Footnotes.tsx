// Renders the "Przypisy źródłowe" list at the bottom of an article and wires
// up hover tooltips for the [N] markers inserted by processHtmlFootnotes /
// processDocFootnotes.
import { useEffect } from "react";
import { WordTooltip } from "@/components/WordTooltip";
import { sanitizeHtml } from "@/lib/sanitize";
import type { Footnote } from "@/lib/footnotes";
import { useAnchorScope } from "@/lib/footnotes/anchorScope";
import { resolveFootnoteTargetId, scrollToFootnoteId } from "@/lib/footnotes/navigation";

/**
 * Przechwytuje kliknięcia w odsyłacze przypisów w całym dokumencie i zamienia
 * natywny skok kotwicy na płynne przewinięcie z offsetem pod sticky header.
 * Działa w obie strony: marker w treści -> sekcja "Przypisy źródłowe",
 * numer/strzałka w sekcji -> miejsce w treści.
 */
export function useFootnoteNavigation(): void {
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)
        return;
      const target = e.target as Element | null;
      const id = resolveFootnoteTargetId(target);
      // Notę pokazuje wtedy dymek, a skakać nie ma dokąd: lista leży pod otwartym oknem
      // albo przypis globalnego widgetu nie ma na niej pozycji i wskazuje sam siebie.
      const stays = target?.closest?.(
        '[role="dialog"] a[data-fn], a[data-fn-local]:not([href*="fn-"])',
      );
      if (stays || (id && scrollToFootnoteId(id))) e.preventDefault();
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);
}

const FN_LIST_LABELS = {
  pl: {
    title: "Przypisy źródłowe:",
    back: (id: number) => `Wróć do odsyłacza ${id}`,
    backTitle: "Wróć do czytanego fragmentu",
  },
  en: {
    title: "Source notes:",
    back: (id: number) => `Back to reference ${id}`,
    backTitle: "Back to the passage you were reading",
  },
} as const;

export function FootnotesList({ notes, lang = "pl" }: { notes: Footnote[]; lang?: "pl" | "en" }) {
  const scope = useAnchorScope();
  if (!notes.length) return null;
  const L = FN_LIST_LABELS[lang] ?? FN_LIST_LABELS.pl;
  return (
    <section
      className="mt-12 pt-6 border-t border-border"
      aria-labelledby={`${scope}footnotes-heading`}
      lang={lang}
    >
      <h2
        id={`${scope}footnotes-heading`}
        data-footnotes-title
        className="font-display text-xl mb-4 scroll-mt-28"
      >
        {L.title}
      </h2>
      <ol data-footnotes-list className="space-y-2 text-sm text-muted-foreground">
        {notes.map((n) => (
          <li key={n.id} id={`${scope}fn-${n.id}`} className="leading-relaxed scroll-mt-28">
            {/* Numer jest klikalny i wraca do markera w treści - to najbardziej
                naturalny cel kliknięcia, strzałka ↩ zostaje jako duplikat. */}
            <a
              href={`#${scope}fnref-${n.id}`}
              data-fn-marker
              data-footnote-backlink
              className="text-foreground/80 font-medium mr-1 hover:underline"
              aria-label={L.back(n.id)}
              title={L.backTitle}
            >
              [{n.id}]
            </a>
            <span dangerouslySetInnerHTML={{ __html: sanitizeHtml(n.html) }} />{" "}
            <a
              href={`#${scope}fnref-${n.id}`}
              data-footnote-backlink
              className="text-brand-ink hover:underline ml-1"
              aria-label={L.back(n.id)}
              title={L.backTitle}
            >
              ↩
            </a>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Dymki z treścią not przy odsyłaczach [N] w `containerRef` (bez niego: na całej stronie). */
export function FootnoteTooltips({
  notes,
  containerRef,
  owner,
  dialogs = true,
}: {
  notes: Footnote[];
  containerRef?: React.RefObject<HTMLElement | null>;
  /** Globalny widget, do którego należą noty; bez niego są to noty treści strony. */
  owner?: string;
  /** Czy noty mają też odsyłacze w oknach nad stroną, na przykład w biogramie osoby. */
  dialogs?: boolean;
}) {
  const scope = useAnchorScope();
  useFootnoteNavigation();
  if (notes.length === 0) return null;
  return (
    <WordTooltip
      containerRef={containerRef}
      also={dialogs ? `[role="dialog"] a[href^="#${scope}fn-"]` : undefined}
      selector={
        owner ? `a[data-fn-local=${JSON.stringify(owner)}]` : "a[data-fn]:not([data-fn-local])"
      }
      data-footnote-tooltip
      className="max-w-[min(34rem,calc(100vw-1.5rem))] rounded-[6px] border-brand"
    >
      {(word) => {
        const note = notes.find((n) => n.id === Number(word.dataset.fn));
        return (
          note && (
            <>
              <span className="font-medium mr-1">[{note.id}]</span>
              <span dangerouslySetInnerHTML={{ __html: sanitizeHtml(note.html) }} />
            </>
          )
        );
      }}
    </WordTooltip>
  );
}
