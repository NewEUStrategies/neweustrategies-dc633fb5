// Atom: pole liczbowe z zakresem, które NIE walczy z użytkownikiem podczas
// pisania. Klasyczny błąd (`value={n}` + clamp w onChange) sprawia, że po
// wyczyszczeniu pola natychmiast wskakuje wartość domyślna i nie da się wpisać
// np. "12" - tutaj trzymamy lokalny draft (string), a clamp/commit dzieje się
// dopiero gdy wartość jest kompletna: blur, Enter lub poprawna liczba w zakresie.
//
// Zakres podaje WYWOŁUJĄCY i ma to być zakres renderera (panel pokazujący 5000,
// gdy kanwa rysuje 900, to ten sam defekt w drugą stronę). Renderer domykający
// wartość tylko od dołu = brak `max`.
//
// Pole ma rolę `spinbutton`: czytnik ekranu podaje zakres i wie, że strzałki
// zmieniają wartość.
import { useEffect, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { StepperButtons } from "./StepperButtons";

export interface ClampedNumberInputProps {
  /** Wartość zatwierdzona (źródło prawdy z dokumentu buildera). */
  value: number | undefined;
  onCommit: (value: number | undefined) => void;
  /** Dolny kraniec; brak = bez dolnej granicy (przesunięcia bywają ujemne). */
  min?: number;
  /** Górny kraniec; brak = bez górnej granicy (renderer domyka tylko od dołu). */
  max?: number;
  step?: number;
  /**
   * Liczba miejsc po przecinku. Brak = pole przyjmuje wyłącznie liczby całkowite
   * (zachowanie wszystkich wywołań sprzed trybu ułamkowego). Wartość > 0
   * wpuszcza ułamek (kropka lub przecinek, najwyżej tyle cyfr po separatorze),
   * a zatwierdzenie i krok strzałki zaokrągla do tej precyzji - 1.1 + 0.05 to
   * w arytmetyce binarnej 1.1500000000000001, a nie 1.15.
   */
  precision?: number;
  /** Gdy true, puste pole zatwierdza `undefined` (np. min-height = auto). */
  allowEmpty?: boolean;
  /**
   * Punkt startu strzałek, gdy pole jest puste: wartość, którą renderer rysuje
   * bez nadpisania (zwykle ta sama, którą pokazuje `placeholder`). Brak = `min`.
   */
  emptyStart?: number;
  /** Strzałki myszy przy prawej krawędzi pola. */
  stepper?: boolean;
  /** Pole ma obok komunikat błędu (`aria-invalid` i czerwona ramka). */
  invalid?: boolean;
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
}

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
/** Liczba wklejona z arkusza albo tekstu: odstępy tysięcy i minus typograficzny. */
const typed = (raw: string) => raw.replace(/\s/g, "").replace("\u2212", "-");
const parse = (raw: string) => Number(raw.replace(",", "."));
// Treść dokumentu bywa uszkodzona (`null` zamiast liczby) - pole jest wtedy puste.
const textOf = (value: number | undefined) =>
  typeof value === "number" && Number.isFinite(value) ? String(value) : "";
const bound = (n: number) => (Number.isFinite(n) ? n : undefined);
/** Zapis bywa przeliczany (procent na ułamek), więc wraca z resztą binarną. */
const sameNumber = (shown: string, sent: number | undefined) =>
  shown !== "" && sent !== undefined && Math.abs(Number(shown) - sent) < 1e-6;

export function ClampedNumberInput({
  value,
  onCommit,
  min = Number.NEGATIVE_INFINITY,
  max = Number.POSITIVE_INFINITY,
  step = 1,
  precision,
  allowEmpty = false,
  emptyStart,
  stepper = false,
  invalid = false,
  placeholder,
  ariaLabel,
  className,
}: ClampedNumberInputProps) {
  const shown = textOf(value);
  const [draft, setDraft] = useState<string>(shown);
  const editing = useRef(false);
  // Opróżnienie pola bywa w dokumencie powrotem do wartości domyślnej, więc po
  // nim pole czyta dokument na nowo, zamiast zostać puste nad działającą liczbą.
  const emptied = useRef(false);
  const [, settle] = useState(0);
  // Liczba, którą bieżąca edycja już zapisała (w locie albo krokiem strzałki).
  // Zatwierdzenie tej samej liczby byłoby drugim, pustym krokiem historii.
  // Porównanie z `value` nie wystarcza: pokazana wartość bywa odziedziczona
  // (rozpiętość kolumny na telefonie = desktopowa), więc wpis „99” domknięty
  // do pokazanego 12 nie przypinał niczego, choć wpis „12” przypinał.
  const sent = useRef<number | undefined>(undefined);
  const fractional = precision !== undefined && precision > 0;
  // Wzorzec liczony z precyzji: separator i co najwyżej `precision` cyfr po nim.
  const accepts = fractional ? new RegExp(`^-?\\d*([.,]\\d{0,${precision}})?$`) : /^-?\d*$/;
  // Bez precyzji wynik zostaje dosłowny (dotychczasowa semantyka atomu).
  const round = (n: number) => (precision === undefined ? n : Number(n.toFixed(precision)));

  // W trakcie pisania pole zostawia wpis redaktora („2,50" zapisane jako 2.5).
  // Liczba inna niż ostatnio zapisana przyszła z zewnątrz, np. z „Cofnij",
  // więc zastępuje wpis także wtedy, gdy kursor stoi w polu.
  useEffect(() => {
    if (editing.current && sameNumber(shown, sent.current)) return;
    setDraft(shown);
  }, [shown]);
  useEffect(() => {
    if (!emptied.current) return;
    emptied.current = false;
    setDraft(shown);
  });

  const commit = (raw: string) => {
    // Zatwierdzenie kończy edycję - także te wyjścia, które niczego nie zapisują.
    const alreadySent = sent.current;
    sent.current = undefined;
    const trimmed = raw.trim();
    // Pole pokazuje dokładnie wartość dokumentu = redaktor niczego nie zmienił.
    // Samo przejście przez pole (Tab, klik i wyjście) NIE może zapisywać - inaczej
    // wartość spoza zakresu zapisana w dokumencie (np. ocena 15) była po cichu
    // przycinana i dawała wpis w historii cofania oraz autozapis bez edycji.
    if (trimmed === shown) {
      setDraft(shown);
      return;
    }
    if (trimmed === "") {
      if (allowEmpty) {
        onCommit(undefined);
        emptied.current = true;
        settle((n) => n + 1);
      } else {
        setDraft(shown);
      }
      return;
    }
    const parsed = parse(trimmed);
    if (!Number.isFinite(parsed)) {
      setDraft(shown);
      return;
    }
    const next = clamp(round(parsed), min, max);
    setDraft(String(next));
    if (next !== alreadySent) onCommit(next);
  };

  const bump = (delta: number) => {
    const base = parse(draft);
    // `Number("")` to ZERO, nie NaN - pusty draft musi jawnie wrócić do
    // wartości dokumentu, inaczej strzałka liczyła od zera.
    const start =
      draft.trim() !== "" && Number.isFinite(base)
        ? base
        : shown !== ""
          ? Number(shown)
          : (emptyStart ?? bound(min) ?? 0);
    const next = clamp(round(start + delta), min, max);
    setDraft(String(next));
    onCommit(next);
    sent.current = next;
  };

  const current = draft.trim() === "" ? Number.NaN : parse(draft);
  const input = (
    <Input
      type="text"
      role="spinbutton"
      aria-valuenow={bound(current)}
      aria-valuemin={bound(min)}
      aria-valuemax={bound(max)}
      inputMode={fractional ? "decimal" : "numeric"}
      autoComplete="off"
      aria-invalid={invalid || undefined}
      aria-label={ariaLabel}
      value={draft}
      placeholder={placeholder}
      onFocus={() => {
        editing.current = true;
        sent.current = undefined;
      }}
      onChange={(e) => {
        const raw = typed(e.target.value);
        // Wpuszczamy tylko cyfry (i minus, gdy zakres na to pozwala; w trybie
        // ułamkowym - jeden separator) - reszta znaków jest ignorowana, więc nie
        // trzeba "naprawiać" wartości później.
        if (!accepts.test(raw)) return;
        setDraft(raw);
        // Commit w locie tylko dla wartości już poprawnych w zakresie, żeby
        // podgląd reagował od razu bez blokowania dalszego pisania. Stany
        // pośrednie ("-", ".", "1.") albo nie są liczbą, albo są tą samą
        // liczbą co bez separatora - draft trzyma je dalej do dopisania cyfr.
        if (raw !== "" && raw !== "-") {
          const parsed = parse(raw);
          if (Number.isFinite(parsed) && parsed >= min && parsed <= max) {
            onCommit(parsed);
            sent.current = parsed;
          }
        }
      }}
      onBlur={(e) => {
        editing.current = false;
        commit(typed(e.target.value));
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          commit(typed((e.target as HTMLInputElement).value));
        } else if (e.key === "ArrowUp") {
          e.preventDefault();
          bump(e.shiftKey ? step * 10 : step);
        } else if (e.key === "ArrowDown") {
          e.preventDefault();
          bump(e.shiftKey ? -step * 10 : -step);
        }
      }}
      className={cn("h-8 text-xs", stepper && "pr-6", className)}
    />
  );
  if (!stepper) return input;
  return (
    <div className="relative min-w-0 flex-1">
      {input}
      <StepperButtons onIncrement={() => bump(step)} onDecrement={() => bump(-step)} />
    </div>
  );
}
