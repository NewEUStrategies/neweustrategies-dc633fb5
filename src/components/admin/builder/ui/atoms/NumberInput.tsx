// Atom: pole liczbowe ze strzałkami myszy i opcjonalną jednostką obok.
//
// Zachowanie wpisywania (szkic, domykanie do zakresu, strzałki klawiatury) daje
// `ClampedNumberInput`. Puste pole zapisuje `undefined`: „brak wartości" to
// w dokumencie inny stan niż zero.
import { ClampedNumberInput } from "./ClampedNumberInput";
import { decimalsOf } from "./numberPrecision";

export function NumberInput({
  value,
  onChange,
  min,
  max,
  step = 1,
  suffix,
  placeholder,
  ariaLabel,
}: {
  value?: number;
  onChange: (v: number | undefined) => void;
  min?: number;
  max?: number;
  step?: number;
  suffix?: string;
  placeholder?: string;
  /** Nazwa dla czytnika ekranu, gdy pole stoi poza `PropField` albo obok
   *  drugiego pola pod tą samą etykietą. */
  ariaLabel?: string;
}) {
  return (
    <div className="flex items-center gap-2">
      <ClampedNumberInput
        value={value}
        onCommit={onChange}
        min={min}
        max={max}
        step={step}
        // Dwa miejsca to najmniejsza precyzja: pole przyjmuje „1,5" także przy kroku 1.
        precision={Math.max(2, Math.min(4, decimalsOf(step)))}
        allowEmpty
        stepper
        placeholder={placeholder}
        ariaLabel={ariaLabel}
      />
      {suffix && <span className="text-[11px] text-muted-foreground">{suffix}</span>}
    </div>
  );
}
