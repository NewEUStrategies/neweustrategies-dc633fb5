// Prymitywy powłoki huba klubu.
//
// JEDEN promień, JEDNA krawędź, JEDEN rytm odstępów dla wszystkich paneli
// i etykiet huba. `--radius` serwisu to 6 px, a `rounded-lg` mapuje się
// dokładnie na nie (`--radius-lg: var(--radius)`), więc wszystko poniżej
// używa `rounded-lg` i nigdzie nie ma pigułek: etykieta w kształcie tabletki
// jest z innego systemu niż karta o narożniku 6 px i widać to natychmiast,
// gdy stoją obok siebie.
import type { LucideIcon } from "lucide-react";
import type { CSSProperties, KeyboardEvent, ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Wspólna krawędź paneli. Wydzielona, bo powtarza się w ośmiu miejscach. */
export const HUB_SURFACE = "rounded-lg border border-border/60 bg-card";

/**
 * Szyna boczna klubu stoi 1 rem pod nagłówkiem strony. Wysokość nagłówka zna
 * tylko on sam (`Header` publikuje `--sticky-header-h`): stałe `top-20` chowało
 * górę szyny, gdy nagłówek był wyższy niż 80 px. Dół kończy się nad paskiem
 * członka.
 */
export const HUB_RAIL_STICKY: CSSProperties = {
  top: "calc(var(--sticky-header-h, 4rem) + 1rem)",
  maxHeight: "calc(100vh - var(--sticky-header-h, 4rem) - 1rem - var(--mbb-reserve, 1rem))",
};

// JEDNA SKALA ETYKIET I KONTROLEK.
//
// Przycisk w całym serwisie bierze rozmiar z tokenu `--fs-button` (globalny
// atom w `styles.css`, z `!important`), a ten sam chip wyrenderowany jako
// `<span>` brał go ze skali typografii klubu (`text-[11px]`, dziś co najmniej
// 12 px). Dział klikalny obok statycznego rodzaju miał więc inną wysokość
// i inny stopień pisma niż jego sąsiad, a podpis akcji-linku był większy niż
// podpis akcji-przycisku. Etykiety i kontrolki huba mówią teraz JEDNYM
// rozmiarem - rozmiarem przycisku - bez względu na to, jakim elementem są,
// więc zmiana tokenu w panelu motywu przesuwa je wszystkie razem.

/** Stopień pisma każdej etykiety i kontrolki huba. */
export const HUB_LABEL_TEXT = "text-[length:var(--fs-button)] font-medium leading-[1.2]";

/**
 * Etykieta w karcie (rodzaj, status, dział, obszar, kotwica, wątek):
 * 24 px w jednej linii. Długa nazwa ZAWIJA SIĘ, zamiast znikać pod
 * wielokropkiem - etykieta, której nie da się przeczytać, nie jest etykietą.
 */
export const HUB_LABEL = cn(
  "inline-flex min-h-6 max-w-full items-center gap-1 rounded-lg border px-2 py-1 text-left",
  "whitespace-normal [overflow-wrap:anywhere]",
  HUB_LABEL_TEXT,
);

/**
 * Kwadrat o wysokości etykiety (ikona rodzaju obok `HUB_LABEL`). Liczony
 * z TYCH SAMYCH składników co etykieta - linia pisma w px z tokenu, odstępy
 * w rem, włos 1 px - bo korzeń serwisu skaluje rem z szerokością okna i stałe
 * `h-6` rozjeżdżało się z etykietą o 1-2 px na laptopie.
 */
export const HUB_LABEL_SQUARE =
  "size-[max(1.5rem,calc(var(--fs-button)*1.2_+_0.5rem_+_2px))] shrink-0";

/** Cichy ton etykiety - obszar, kotwica, wszystko bez własnego koloru. */
export const HUB_LABEL_QUIET = "border-border/60 bg-muted/40 text-muted-foreground";

/**
 * Kontrolka nad strumieniem (przełącznik źródła, filtr, obszar): 28 px,
 * a pod palcem 36 px - kciuk nie trafia w niższy chip obok drugiego.
 * Rzędy kontrolek ZAWIJAJĄ SIĘ zamiast przewijać w bok - przewijany pasek
 * chował ostatnie pozycje za krawędzią ekranu i nic nie mówiło, że tam są.
 */
export const HUB_CONTROL = cn(
  "inline-flex min-h-7 max-w-full shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1 text-left pointer-coarse:min-h-9",
  HUB_LABEL_TEXT,
);

/**
 * Licznik w kontrolce - ten sam stopień pisma i ta sama WYSOKOŚĆ LINII, co
 * podpis obok: własna interlinia (16 px) podnosiła cyfrę o 1 px nad tekst.
 * Bez tła i bez odstępów, więc od podpisu dzieli go tyle, co podpis od ikony.
 */
export const HUB_COUNT = "tabular-nums";

/** Licznik, który ma się rzucać w oczy: cyfra na własnym tle. */
export const HUB_COUNT_BADGE = cn(HUB_COUNT, "rounded-lg px-1 font-semibold");

/**
 * Panel szyny bocznej: nagłówek, opcjonalna akcja w rogu, treść.
 * Nagłówek jest OPCJONALNY - panel bez tytułu (np. tożsamość klubu) używa tej
 * samej powierzchni, żeby szyna czytała się jak jedna kolumna, a nie jak
 * zbiór luźnych kafelków.
 */
export function ClubRailPanel({
  title,
  icon: Icon,
  action,
  children,
  className,
}: {
  title?: string;
  icon?: LucideIcon;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn(HUB_SURFACE, "p-3", className)}>
      {title !== undefined ? (
        <header className="mb-2.5 flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            {Icon !== undefined ? (
              <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            ) : null}
            <span className="truncate">{title}</span>
          </h2>
          {action}
        </header>
      ) : null}
      {children}
    </section>
  );
}

/**
 * Etykieta liczbowa: ikona + wartość + opis. Używana w pasku tożsamości
 * i w panelu pulsu, więc obie powierzchnie mówią o liczbach tym samym głosem.
 */
export function ClubStatPill({
  icon: Icon,
  value,
  label,
  className,
}: {
  icon: LucideIcon;
  value: string;
  label: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-lg border border-border/60 bg-muted/40 px-2 py-1 text-xs",
        className,
      )}
    >
      <Icon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span className="font-semibold tabular-nums">{value}</span>
      <span className="text-muted-foreground">{label}</span>
    </span>
  );
}

/**
 * Przełącznik segmentowy - jedna kontrolka, kilka wykluczających się stanów.
 * Świadomie NIE jest to `<Tabs>` z biblioteki: te renderują panel na każdą
 * zakładkę, a tutaj panel jest jeden (strumień) i tylko jego ŹRÓDŁO się
 * zmienia. Radio-group jest tu poprawnym modelem dostępności: jeden przystanek
 * tabulatora, a strzałki, Home i End wybierają od razu.
 *
 * `dense` - pięć trybów huba w JEDNYM rzędzie telefonu: poniżej `sm` segmenty
 * dzielą szerokość po równo i oddają ikony oraz liczniki. Zawijanie do drugiego
 * rzędu spychało pierwszy temat o kolejne 32 px.
 */
export function ClubSegmented<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  dense = false,
  className,
}: {
  value: T;
  options: ReadonlyArray<{ value: T; label: string; icon?: LucideIcon; count?: number }>;
  onChange: (next: T) => void;
  ariaLabel: string;
  dense?: boolean;
  className?: string;
}) {
  const current = options.findIndex((option) => option.value === value);
  // Bez wybranej opcji fokus przyjmuje pierwsza - jak w natywnej grupie radiowej.
  const stop = Math.max(current, 0);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    // Alt + strzałka to „wstecz" przeglądarki.
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const last = options.length - 1;
    let next: number;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") next = stop + 1;
    else if (event.key === "ArrowLeft" || event.key === "ArrowUp") next = stop - 1;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = last;
    else return;
    event.preventDefault();
    if (next < 0) next = last;
    else if (next > last) next = 0;
    if (next !== current) onChange(options[next].value);
    event.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]')[next].focus();
  };

  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      onKeyDown={onKeyDown}
      // Zawijanie, nie przewijanie w bok: na telefonie ostatnie segmenty
      // znikały za krawędzią ekranu i nic nie sygnalizowało, że istnieją.
      className={cn("flex flex-wrap gap-1", className)}
    >
      {options.map((option, index) => {
        const active = index === current;
        const Icon = option.icon;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            tabIndex={index === stop ? 0 : -1}
            onClick={() => onChange(option.value)}
            className={cn(
              HUB_CONTROL,
              "transition-colors",
              dense && "flex-1 justify-center px-1.5 sm:flex-none sm:justify-start sm:px-2",
              active
                ? "border-transparent bg-primary text-primary-foreground"
                : "border-border/60 bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground",
            )}
          >
            {Icon !== undefined ? (
              <Icon
                className={cn("h-3.5 w-3.5 shrink-0", dense && "hidden sm:block")}
                aria-hidden="true"
              />
            ) : null}
            <span>{option.label}</span>
            {option.count !== undefined && option.count > 0 ? (
              <span className={cn(HUB_COUNT, dense && "hidden sm:inline")}>{option.count}</span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

// ISKRA AKTYWNOŚCI ZNIKŁA W A34. `ClubSparkline` rysował 14 słupków z liczbą
// różnych osób odzywających się danego dnia i miał dwóch konsumentów: panel
// składu w szynie i nagłówek strony składu. Oba odpowiadały na pytanie
// o wolumen ruchu, a moduł ma odpowiadać na pytanie o LUDZI - w szynie stoi
// teraz rząd twarzy (`ClubRosterFaces`), a strona składu ma pod liczbami
// pełną listę nazwisk. Atom bez ani jednego wywołania zostałby kodem, który
// nikt nie utrzymuje, a każdy widzi w podpowiedziach edytora.
