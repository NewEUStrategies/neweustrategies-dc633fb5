// Auto-podlinkowanie słowniczka (A7): pierwsze wystąpienie każdego terminu
// w treści wpisu dostaje kropkowane podkreślenie + dymek z definicją (położenie
// i zamykanie dymka: `WordTooltip`, wspólny z przypisami). Działa na
// WYRENDEROWANYM DOM, więc obejmuje tekst wpisu ze wszystkich silników treści
// (bloki, builder, richtext); gdzie on stoi, mówi `GLOSSARY_TEXT`.
//
// Ten plik jest ORGANIZMEM: spina warstwę danych (query słowniczka) z regułą
// oznaczania i z prezentacją dymka. Sama reguła - chodzenie po węzłach
// tekstowych artykułu i ich podmiana - żyje w czystym module
// `lib/post/glossaryHighlight` i tam jest testowana (granice słów, linki,
// nagłówki, runda mark -> unmark bajt w bajt).
import { useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { WordTooltip } from "@/components/WordTooltip";
import { glossaryTermsQueryOptions } from "@/lib/queries/glossary";
import { glossaryLabels, markFirstOccurrences, unmarkAll } from "@/lib/post/glossaryHighlight";
import { whenIdle } from "@/lib/ads/idle";

export function GlossaryHighlighter({
  containerRef,
  lang,
  scanKey,
}: {
  containerRef: React.RefObject<HTMLElement | null>;
  lang: "pl" | "en";
  /** Zmiana klucza (wpis/język) wymusza ponowny skan. */
  scanKey: string;
}) {
  const { data: terms } = useQuery(glossaryTermsQueryOptions());

  const labels = useMemo(() => glossaryLabels(terms ?? [], lang), [terms, lang]);

  useEffect(() => {
    const root = containerRef.current;
    if (!root || labels.length === 0) return;
    // Skan chodzi po WSZYSTKICH węzłach tekstowych artykułu, więc nie ma prawa
    // biec w oknie pierwszej interakcji (F38). `requestAnimationFrame` stał
    // dokładnie PRZED malowaniem klatki po hydratacji; `whenIdle` czeka na
    // bezczynny wątek główny, a najpóźniej 2 s - dla czytelnika podkreślenia
    // pojawiają się tak samo "od razu", dla INP to inne zadanie.
    // Treść dostrumieniowana później jest nadal pomijana - trade świadomy:
    // skan raz, bez MutationObservera na gorącej ścieżce czytania.
    const cancel = whenIdle(() => markFirstOccurrences(root, labels), 2000);
    return () => {
      cancel();
      unmarkAll(root);
    };
  }, [containerRef, labels, scanKey]);

  return (
    <WordTooltip
      containerRef={containerRef}
      selector="span[data-glossary-term]"
      data-glossary-tooltip
      className="rounded-md border-border text-xs leading-snug"
      style={{ maxWidth: "min(24rem, calc(100vw - 1.5rem))" }}
    >
      {(word) => {
        const term = terms?.find((item) => item.slug === word.dataset.glossaryTerm);
        return (
          term && (
            <>
              <p className="font-semibold mb-0.5">
                {lang === "en" ? term.term_en || term.term_pl : term.term_pl}
              </p>
              <p>{lang === "en" ? term.definition_en || term.definition_pl : term.definition_pl}</p>
              <p className="mt-1 text-[10px] text-muted-foreground">
                <Link to="/glossary" className="underline underline-offset-2">
                  {lang === "en" ? "Glossary" : "Słowniczek"}
                </Link>
              </p>
            </>
          )
        );
      }}
    </WordTooltip>
  );
}
