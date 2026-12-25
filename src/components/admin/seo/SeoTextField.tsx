// Molecule: SEO title/description field - input or textarea with the pixel
// meter, a placeholder showing the derived fallback, and a character cap.
// Wskazniki bledow:
//   - twardy limit znakow (maxLength) -> aria-invalid, czerwony pasek, komunikat
//     z role="alert" (czytnik przerywa).
//   - miekkie przekroczenie budzetu pikselowego Google (grade === "long")
//     -> aria-describedby z ostrzezeniem w STALYM regionie role="status"
//     (`severityLiveRole("warning")`), pole zostaje edytowalne (Google tylko
//     utnie snippet, ale nie odrzuci wpisu). Ostrzezenie liczy sie od wartosci
//     SKUTECZNEJ - takze gdy pole jest puste i do Google pojdzie fallback.
//     Ramka pola robi sie czerwona TYLKO przy bledzie albo przy WLASNYM wpisie
//     ponad budzetem; nietkniete puste pole z dlugim fallbackiem dostaje sam
//     komunikat w regionie status (czerwien = blad, a redakcja niczego tu nie
//     wpisala - w wiekszosci wpisow fallback opisu z zajawki ma ~1150 px).
//
// Dlaczego region jest staly, a nie warunkowy: ostrzezenie pojawia sie w trakcie
// pisania, gdy pole ma juz fokus, wiec `aria-describedby` (czytane przy wejsciu
// w pole) go nie oglosi. Region `status` musi istniec w DOM PRZED wstawieniem
// tresci, inaczej czesc czytnikow przemilczy pierwsza zmiane. Tresc zmienia sie
// tylko przy ZMIANIE STANU (brak -> ostrzezenie -> brak); kolejne znaki przy
// trwajacym ostrzezeniu nie dotykaja wezla tekstowego, wiec czytnik nie
// powtarza komunikatu przy kazdym nacisnieciu klawisza.
import { useId, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { AiSuggest } from "@/components/admin/seo/ai/AiSuggest";
import { SerpMeter } from "@/components/admin/seo/SerpMeter";
import { CharCounter, isAtHardLimit } from "@/components/admin/seo/atoms/CharCounter";
import { severityLiveRole } from "@/components/admin/seo/atoms/SeverityBadge";
import { AI_TEXT_MAX_CHARS, type AiSnippetRequest } from "@/lib/seo/aiText.functions";
import { serpDescriptionMetric, serpTitleMetric } from "@/lib/seo/serp";

/** Z czego AI ma napisać tytuł albo opis. */
export interface SeoTextSource extends Pick<AiSnippetRequest, "lang" | "title" | "entity"> {
  /** Tekst w chwili kliknięcia; bez niego serwer czyta zapisaną treść. */
  text?: () => string;
}

interface SeoTextFieldProps {
  label: string;
  /** Jedno zdanie: gdzie ten tekst się pojawia i co dzieje się przy pustym polu. */
  hint?: string;
  kind: "title" | "description";
  value: string | null;
  /** Derived fallback shown as placeholder and measured when value is empty. */
  fallback: string;
  /**
   * Tekst, ktory przy PUSTYM polu naprawde pojdzie do Google, gdy rozni sie od
   * placeholdera - dla tytulu to fallback RAZEM z sufiksem marki
   * (`applyTitleSuffix(fallback, effectiveTitleSuffix(settings), false)`),
   * bo `<title>` dostaje sufiks tylko wtedy, gdy redakcja nie nadpisala tytulu.
   * Bez tego pole mierzy 460 px "dobrego" fallbacku, a Google tnie 737 px.
   * Domyslnie `fallback`. Wlasny wpis redakcji jest mierzony bez zmian.
   */
  measuredFallback?: string;
  maxLength: number;
  onChange: (value: string | null) => void;
  /** Podpowiedzi AI; bez źródła (np. ustawienia serwisu) nie ma z czego pisać. */
  suggest?: SeoTextSource;
}

export function SeoTextField({
  label,
  hint,
  kind,
  value,
  fallback,
  measuredFallback,
  maxLength,
  onChange,
  suggest,
}: SeoTextFieldProps) {
  const { t } = useTranslation();
  const id = useId();
  const errorId = `${id}-err`;
  const warnId = `${id}-warn`;
  const hintId = `${id}-hint`;
  const raw = value ?? "";
  const ownValue = raw.trim();
  const effective = ownValue || (measuredFallback ?? fallback);
  // Pomiar tylko przy zmianie mierzonego tekstu: rodzic (SeoPanel) renderuje
  // wszystkie pola przy kazdym nacisnieciu klawisza w KTORYMKOLWIEK z nich.
  const metric = useMemo(
    () => (kind === "title" ? serpTitleMetric(effective) : serpDescriptionMetric(effective)),
    [kind, effective],
  );
  const overHardLimit = isAtHardLimit(raw.length, maxLength);
  // Mierzona jest wartosc SKUTECZNA, wiec i ostrzezenie od niej zalezy: przy
  // pustym polu Google dostanie fallback - i utnie go tak samo.
  const overPixelBudget = metric.grade === "long";
  const isInvalid = overHardLimit;
  // Twardy limit wygrywa: jeden komunikat naraz, nie dwa.
  const showPixelWarning = overPixelBudget && !overHardLimit;
  // Czerwien tylko dla bledu albo dla WLASNEGO wpisu ponad budzetem.
  const destructiveTone = isInvalid || (overPixelBudget && ownValue.length > 0);
  // Same odstępy to „puste pole", nie nadpisanie: inaczej `"  "` trafiało do
  // bazy jako tytuł SEO i strona kodowa renderowała pusty `<title>`.
  const handle = (next: string) => onChange(next.trim().length ? next : null);
  const describedBy =
    [hint ? hintId : null, overHardLimit ? errorId : showPixelWarning ? warnId : null]
      .filter(Boolean)
      .join(" ") || undefined;

  const commonProps = {
    id,
    value: raw,
    maxLength,
    placeholder: fallback,
    "aria-invalid": isInvalid || undefined,
    "aria-describedby": describedBy,
    className: cn(destructiveTone && "border-destructive/70 focus-visible:ring-destructive/40"),
  };

  return (
    <div>
      <Label htmlFor={id} className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2">
          {label}
          {/* Czy do Google idzie wpis redakcji, czy tekst wyliczony z treści -
              bez tego puste pole z podpowiedzią wyglądało jak brak wartości. */}
          <span
            className={cn(
              "rounded-[6px] px-1.5 py-0.5 text-[10px] font-medium",
              ownValue ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground",
            )}
          >
            {ownValue ? t("admin.seo.sourceCustom") : t("admin.seo.sourceAuto")}
          </span>
        </span>
        <CharCounter length={raw.length} max={maxLength} />
      </Label>
      {hint && (
        <p id={hintId} className="mb-1.5 text-[11px] text-muted-foreground">
          {hint}
        </p>
      )}
      {kind === "title" ? (
        <Input {...commonProps} onChange={(e) => handle(e.target.value)} />
      ) : (
        <Textarea {...commonProps} rows={3} onChange={(e) => handle(e.target.value)} />
      )}
      <SerpMeter metric={metric} />
      {overHardLimit && (
        <p
          id={errorId}
          role={severityLiveRole("error")}
          className="mt-1 text-[11px] text-destructive"
        >
          {t("admin.seo.field.errorMax", { max: maxLength })}
        </p>
      )}
      <p
        id={warnId}
        role={severityLiveRole("warning")}
        className={cn("text-[11px] text-brand-ink dark:text-brand", showPixelWarning && "mt-1")}
      >
        {showPixelWarning ? t("admin.seo.field.warnPixel") : null}
      </p>
      {suggest && (
        <AiSuggest
          key={suggest.lang}
          kind={kind}
          request={() => ({
            ...suggest,
            kind,
            text: suggest.text?.().slice(0, AI_TEXT_MAX_CHARS),
          })}
          onUse={handle}
        />
      )}
    </div>
  );
}
