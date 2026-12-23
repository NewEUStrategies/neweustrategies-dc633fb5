// Atom: pole rozmiaru CSS z jednostką (16px, 1.25rem, 120%) i strzałkami.
//
// Pole trzyma szkic wpisywanego tekstu: dokument dostaje pełną długość
// („2" -> „2px"), a w polu zostaje to, co wpisał redaktor - dopisanie „4" daje
// 24, nie „2px4". Liczba bez jednostki przejmuje jednostkę dotychczasowej
// wartości. Pustka, wartość spoza zakresu i zapis inny niż liczba („auto",
// „var(--gap)") wchodzą po wyjściu z pola albo po Enter - jak w `ClampedNumberInput`.
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { StepperButtons } from "./StepperButtons";

interface Props {
  value: string | undefined;
  onChange: (next: string | undefined) => void;
  placeholder?: string;
  min?: number;
  max?: number;
  step?: number;
  /** Strzałki myszy przy prawej krawędzi (klawiatura działa zawsze). */
  stepper?: boolean;
  ariaLabel?: string;
  className?: string;
}

const LENGTH = /^(-?\d*[.,]?\d+)\s*(px|rem|em|%|vh|vw)?$/i;

function parse(raw: string): { num: number; unit: string | undefined } | null {
  const match = LENGTH.exec(raw.trim());
  return match
    ? { num: parseFloat(match[1].replace(",", ".")), unit: match[2]?.toLowerCase() }
    : null;
}

export function StepperInput({
  value,
  onChange,
  placeholder = "16px",
  min = Number.NEGATIVE_INFINITY,
  max = Number.POSITIVE_INFINITY,
  step = 1,
  stepper = true,
  ariaLabel,
  className,
}: Props) {
  const shown = value ?? "";
  /** `null` = nikt nie pisze, pole pokazuje dokument. */
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft ?? shown;
  const unitOf = (own: string | undefined) => own ?? parse(shown)?.unit ?? "px";
  const clamp = (n: number) => Math.max(min, Math.min(max, n));

  const type = (raw: string) => {
    setDraft(raw);
    const length = parse(raw);
    if (length && length.num >= min && length.num <= max) {
      onChange(`${length.num}${unitOf(length.unit)}`);
    }
  };

  const settle = () => {
    if (draft === null) return;
    setDraft(null);
    const raw = draft.trim();
    const length = parse(raw);
    const next = length ? `${clamp(length.num)}${unitOf(length.unit)}` : raw;
    if (next !== shown) onChange(next || undefined);
  };

  const bump = (delta: number) => {
    const current = parse(text);
    const unit = unitOf(current?.unit);
    const next = clamp((current?.num ?? 0) + delta);
    const rounded = unit === "px" || unit === "%" ? Math.round(next) : Math.round(next * 100) / 100;
    setDraft(null);
    onChange(`${rounded}${unit}`);
  };

  return (
    <div className={cn("relative", className)}>
      <Input
        value={text}
        placeholder={placeholder}
        aria-label={ariaLabel}
        autoComplete="off"
        className={cn("h-8 text-xs", stepper ? "pr-6" : "px-1 text-center")}
        onChange={(e) => type(e.target.value)}
        onBlur={settle}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            settle();
          } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
            e.preventDefault();
            bump((e.key === "ArrowUp" ? step : -step) * (e.shiftKey ? 10 : 1));
          }
        }}
      />
      {stepper ? (
        <StepperButtons onIncrement={() => bump(step)} onDecrement={() => bump(-step)} />
      ) : null}
    </div>
  );
}
