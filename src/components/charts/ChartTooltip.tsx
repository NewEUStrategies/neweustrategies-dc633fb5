// TOOLTIP DANYCH - mówi ILE. Druga, całkowicie osobna funkcja to tooltip
// OBJAŚNIAJĄCY (`MetricTooltip`), który mówi CO TO ZNACZY i wisi przy nazwie
// wskaźnika, nie nad punktem. Mieszanie ich w jeden dymek daje ścianę tekstu
// nad punktem danych, w której nie widać ani liczby, ani definicji.
//
// Wartość jest tu elementem wiodącym (mocny kontrast, cyfry tabelaryczne),
// nazwa serii drugorzędna, klucz serii to KWADRATOWA próbka w kolorze slotu.
//
// JEDEN WSPÓLNY DYMEK NA WYKRES, nie osobny na serię, a serie w nim SORTOWANE
// MALEJĄCO PO WARTOŚCI - nie w kolejności definicji. Czytelnik porównuje wtedy
// dokładnie to, co widzi na prowadnicy: kolejność w dymku odpowiada kolejności
// w pionie na wykresie. Kolejność definicji jest przypadkowa wobec danych
// i zmusza do wodzenia wzrokiem tam i z powrotem.
// Pozycjonowany translate3d względem kontenera wykresu. Kolory wyłącznie
// z tokenów `--chart-tip-*`, więc w trybie jasnym dymek jest ODWRÓCONY wobec
// płyty, a w ciemnym PODNIESIONY - patrz komentarz przy tokenach w styles.css.
//
// MIEJSCE. Komponent mierzy własny rozmiar po wyrenderowaniu, a `tooltipPlace` trzyma dymek
// w całości wewnątrz rysunku i odsuwa go od napisów oznaczonych `data-tip-avoid`.
//
// `pointer-events: none` (w klasie `.neh-tooltip`) jest tu obowiązkowe:
// dymek, który łapie kursor, odbiera zdarzenia warstwie trafień i wykres
// zaczyna migotać przy każdym ruchu myszy nad punktem.
//
// Czysto wizualny duplikat danych - pełne wartości ZAWSZE niesie tabela
// w ChartFrame, bo tooltip nie istnieje ani na klawiaturze bez focusu, ani
// w druku, ani dla czytnika ekranu.
import { Fragment, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { EDGE_PAD, tooltipPlace, type TipBox } from "./tooltipPlace";

export interface TooltipRow {
  name: string;
  value: string;
  /** null = wiersz bez klucza koloru (np. suma, krok mostka). */
  colorSlot: number | null;
  /**
   * Kolor próbki podany wprost (rola palety `focus`, kolor znaku). Wygrywa
   * ze slotem - seria w palecie ról nie ma koloru pod numerem slotu.
   */
  color?: string;
  /**
   * Seria pod kursorem. Wyróżniana WAGĄ FONTU, nie tłem wiersza: tło
   * wprowadziłoby do dymka drugą powierzchnię i konkurowało z próbką koloru,
   * a waga pisma jest nośnikiem, który nie zajmuje miejsca i nie koduje nic
   * poza "to ta, na której stoisz".
   */
  emphasised?: boolean;
}

/**
 * Wiersz klucz-wartość pod seriami: zmiana, status, znaczenie, konwersja.
 * Wiersz bez wartości się nie wyświetla - pusta etykieta jest szumem.
 */
export interface TooltipFact {
  label: string;
  value: string;
  /** Kolor wartości (status) - zawsze OBOK słowa, nigdy zamiast niego. */
  color?: string;
  /** Zdanie zamiast liczby (znaczenie) - wyrównane do lewej. */
  wide?: boolean;
}

interface ChartTooltipProps {
  visible: boolean;
  /** Pozycja kotwicy w px względem kontenera wykresu. */
  x: number;
  y: number;
  containerWidth: number;
  title: string;
  /** Dopisek pod tytułem - np. oznaczenie, że kategoria jest prognozą. */
  note?: string;
  rows: TooltipRow[];
  facts?: readonly TooltipFact[];
  /** Etykiety wierszy to nazwy z danych, a nie krótkie słowa: dostają szerszą kolumnę. */
  namedFacts?: boolean;
  /** Linia źródła na dole („Źródło: Twoje dane"); null = brak. */
  source?: string | null;
  /** Sama nazwa (np. państwa) - dymek bez wartości i bez minimalnej szerokości. */
  nameOnly?: boolean;
}

/** Widoczne napisy rysunku względem jego ramki. */
function labelBoxes(host: Element | null): TipBox[] {
  const labels = host?.querySelectorAll?.("[data-tip-avoid]") ?? [];
  if (!host || labels.length === 0) return [];
  const origin = host.getBoundingClientRect();
  return Array.from(labels)
    .filter((label) => getComputedStyle(label).visibility !== "hidden")
    .map((label) => {
      const box = label.getBoundingClientRect();
      return {
        left: box.left - origin.left,
        top: box.top - origin.top,
        w: box.width,
        h: box.height,
        dim: label.closest("[data-dim]") !== null,
      };
    });
}

/** Miejsce w karcie wykresu nad rysunkiem i pod nim. */
function cardRoom(tip: HTMLElement): { above: number; below: number } | null {
  const card = tip.closest("figure");
  if (!card || !tip.offsetParent) return null;
  const frame = card.getBoundingClientRect();
  const drawing = tip.offsetParent.getBoundingClientRect();
  return { above: drawing.top - frame.top, below: frame.bottom - drawing.bottom };
}

/** Wszystko, z czego wynika miejsce dymka - czytane z ekranu naraz. */
interface Measured {
  w: number;
  h: number;
  /** Wysokość rysunku, w którym dymek stoi. */
  height: number | undefined;
  labels: TipBox[];
  room: ReturnType<typeof cardRoom>;
}

export function ChartTooltip({
  visible,
  x,
  y,
  containerWidth,
  title,
  note,
  rows,
  facts = [],
  namedFacts = false,
  source = null,
  nameOnly = false,
}: ChartTooltipProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [measured, setMeasured] = useState<Measured | null>(null);

  // Pomiar PO wyrenderowaniu, przed malowaniem - dymek jest niewidzialny
  // (opacity: 0) do czasu, aż znamy jego rozmiar i policzymy pozycję,
  // więc czytelnik nigdy nie widzi ramki "skaczącej" z pozycji surowej.
  // Schowany dymek kasuje pomiar: następny otwiera się przy innym punkcie,
  // a bez wysokości rysunku stawał przy jego górnej krawędzi.
  useLayoutEffect(() => {
    const el = ref.current;
    const next: Measured | null = el && {
      w: el.offsetWidth,
      h: el.offsetHeight,
      height: el.offsetParent?.clientHeight,
      labels: labelBoxes(el.offsetParent),
      room: cardRoom(el),
    };
    setMeasured((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
  }, [visible, containerWidth, title, note, rows, facts, source]);

  const shownFacts = facts.filter((f) => f.label !== "" && f.value !== "");
  if (!visible || (!nameOnly && rows.length === 0 && shownFacts.length === 0)) return null;

  let style: CSSProperties;
  if (measured === null || (measured.w === 0 && measured.h === 0)) {
    // GAŁĄŹ AWARYJNA. Rozmiar nieznany: pierwszy przebieg przed pomiarem
    // (ukrywany opacity: 0) ALBO środowisko bez layoutu (jsdom raportuje
    // offsetWidth/Height = 0 zawsze). Zachowanie historyczne: odbicie przy
    // sztywnym progu 60% szerokości i wyśrodkowanie -50% w pionie. W praw-
    // dziwej przeglądarce pomiar zawsze dojeżdża i wygrywa gałąź zacisku.
    const flip = x > containerWidth * 0.6;
    style = {
      transform: `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0) translate(${
        flip ? "calc(-100% - 12px)" : "12px"
      }, -50%)`,
      ...(measured === null ? { opacity: 0 } : {}),
    };
  } else {
    const { w, h, height = h + 2 * EDGE_PAD, labels, room } = measured;
    const { left, top } = tooltipPlace(
      { x, y, w, h, width: containerWidth, height, ...room },
      labels,
    );
    style = {
      transform: `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0)`,
    };
  }

  return (
    <div
      ref={ref}
      className="neh-tooltip"
      role="presentation"
      aria-hidden
      style={nameOnly ? { ...style, minWidth: 0, padding: "4px 8px" } : style}
      // Typografia widgetu buildera omija dymek i jego potomków - wiersze
      // `dt`/`dd` i `span` dostawałyby inaczej rozmiar opisu widgetu.
      data-typography-exempt=""
      data-keep-color=""
    >
      {title && (
        <div className="neh-tip-head" style={nameOnly ? { margin: 0, fontSize: 12 } : undefined}>
          {title}
        </div>
      )}
      {note && (
        <div className="mb-1 text-[0.6875rem] uppercase tracking-wide opacity-60">{note}</div>
      )}
      {rows.length > 0 && (
        <dl className="m-0 space-y-0.5">
          {rows.map((row, i) => (
            <div key={i} className="flex flex-wrap items-center justify-between gap-x-3">
              <dt className="flex min-w-0 items-center gap-1.5">
                {(row.color !== undefined || row.colorSlot !== null) && (
                  /* PRÓBKA KWADRATOWA, nie kreska. Kreska czyta się jako
                     fragment linii serii, czyli jako znacznik danych; kwadrat
                     czyta się jako klucz. */
                  <span
                    aria-hidden
                    className="h-2 w-2 shrink-0 rounded-[2px]"
                    // Pierścień w jasnym tuszu: ciemny łupek na ciemnym tooltipie
                    // byłby niewidoczny, a próbka MUSI mieć kolor linii.
                    style={{
                      background: row.color ?? `var(--chart-${row.colorSlot})`,
                      boxShadow: "0 0 0 1px rgb(255 255 255 / 0.35)",
                    }}
                  />
                )}
                <span className={`truncate ${row.emphasised ? "font-semibold" : "opacity-85"}`}>
                  {row.name}
                </span>
              </dt>
              <dd className="m-0 font-bold tabular-nums">{row.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {shownFacts.length > 0 && (
        <dl className="neh-tip-facts" data-named={namedFacts || undefined}>
          {shownFacts.map((fact) => (
            <Fragment key={fact.label}>
              <dt>{fact.label}</dt>
              <dd
                data-wide={fact.wide ? "true" : undefined}
                style={fact.color ? { color: fact.color } : undefined}
              >
                {fact.value}
              </dd>
            </Fragment>
          ))}
        </dl>
      )}
      {source && <div className="neh-tip-source">{source}</div>}
    </div>
  );
}
