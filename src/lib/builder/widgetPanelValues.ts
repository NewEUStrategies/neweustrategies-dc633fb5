// CZYSTA warstwa dostępu do wartości pól panelu właściwości widgetu.
//
// PO CO OSOBNY MODUŁ. Audyt pokrycia z 2026-08-18 nazwał
// `components/admin/builder/**` (112 plików, 2 077 funkcji) „jedyną dużą
// powierzchnią MODUŁU 3 bez żadnego progu per-ścieżka - i dlatego jedyną, która
// osunęła się do 13,6%". Diagnoza była trafna także co do przyczyny: reguły
// odczytu i zapisu wartości (klasyfikacja trybu szerokości, klampy rozmiarów,
// rozpakowanie zapisu responsywnego, „auto" jako brak wartości) siedziały jako
// domknięcia WEWNĄTRZ komponentu `WidgetProperties.tsx` (1 800 linii), więc
// jedynym sposobem ich przetestowania było wyrenderowanie całego panelu.
//
// Ten plik zbiera je jako zwykłe funkcje. Kontrakt jest ten sam CO DO BAJTU -
// to przeniesienie, nie zmiana zachowania (`bun run check:widget-fidelity`
// i pełna suita zielone przed i po).
// Która wartość obowiązuje na danym urządzeniu, rozstrzyga `deviceValue.ts`.
//
// ZASADA: zero Reacta, zero DOM-u, wyłącznie importy typów. To ten sam zabieg,
// który dał `lib/builder/schema.ts` 100% funkcji, i ta sama reguła, którą
// `lib/sanitizePure.ts` opisuje dla swojej warstwy.
/** Granice wysokości stałej. Poza nimi widget przestaje być użyteczny w kanwie. */
export const WIDGET_HEIGHT_MIN_PX = 40;
export const WIDGET_HEIGHT_MAX_PX = 2400;

// ---------------------------------------------------------------------------
// Szerokość widgetu (segmentowany przełącznik pełna / % / px / do treści)
// ---------------------------------------------------------------------------

/** Tryb szerokości pokazywany w panelu - pochodna KSZTAŁTU zapisanej wartości. */
export type WidgetWidthMode = "full" | "percent" | "px" | "wrapped";

type ActiveWidth = number | "auto" | `${number}%` | undefined;

/**
 * Klasyfikuje wartość na tryb przełącznika. `"100%"` to NIE „procent" a „pełna
 * szerokość" - inaczej przełącznik pokazywałby suwak 100% zamiast zaznaczonego
 * trybu pełnego. Brak wartości i wartość nierozpoznana dają `"full"`, bo taka
 * jest domyślna szerokość widgetu w kolumnie.
 */
export function widgetWidthMode(active: ActiveWidth): WidgetWidthMode {
  if (active === "auto") return "wrapped";
  if (typeof active === "string" && active.endsWith("%")) {
    return active === "100%" ? "full" : "percent";
  }
  if (typeof active === "number") return "px";
  return "full";
}

/**
 * Liczba pokazywana w polu obok przełącznika. Wartości domyślne (50%, 320 px)
 * są tym, co redaktor zobaczy po przełączeniu trybu na pustym zapisie -
 * `parseFloat`/`Number` na śmieciu dają `NaN`, więc `||` sprowadza je do nich.
 * Tryb „do treści" nie ma liczby, stąd 0.
 */
export function widgetWidthValue(active: ActiveWidth, mode: WidgetWidthMode): number {
  if (mode === "percent") return Number.parseFloat(String(active)) || 50;
  if (mode === "px") return Number(active) || 320;
  if (mode === "full") return 100;
  return 0;
}

/** Wartość, którą przełączenie trybu wpisuje do dokumentu. */
export function seedWidthForMode(mode: WidgetWidthMode): number | "auto" | `${number}%` {
  if (mode === "full") return "100%";
  if (mode === "percent") return "50%";
  if (mode === "px") return 320;
  return "auto";
}
