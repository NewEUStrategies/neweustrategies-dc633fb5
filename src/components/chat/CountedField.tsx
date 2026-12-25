// Pole z podpowiedzią i licznikiem znaków. Nie ma `maxLength`: ucięcie wklejonego
// tekstu gubi jego koniec bez słowa, a tu widać, o ile trzeba go skrócić.
import { useId, type KeyboardEvent } from "react";
import { FloatingInput, FloatingTextarea } from "@/components/ui/floating-input";
import { textLength } from "@/lib/chat/expertRequestForm";
import { cn } from "@/lib/utils";

export interface CountedFieldProps {
  label: string;
  value: string;
  max: number;
  onChange: (value: string) => void;
  error?: string;
  hint?: string;
  /** Liczba wierszy zamienia pole w wielowierszowe. */
  rows?: number;
  required?: boolean;
  autoFocus?: boolean;
  inputMode?: "url";
  placeholder?: string;
  /** Miejsce w formularzu - po nim znajdujemy pierwsze pole do poprawy. */
  name?: string;
  onKeyDown?: (event: KeyboardEvent) => void;
}

export function CountedField({
  value,
  max,
  onChange,
  hint,
  rows,
  inputMode,
  ...field
}: CountedFieldProps) {
  const hintId = useId();
  const countId = useId();
  const count = textLength(value);
  // Licznik dopiero wtedy, gdy limit robi się bliski - przy pustym polu to szum.
  const showCount = count > max * 0.8;
  const describedBy = [hint && hintId, showCount && countId].filter(Boolean).join(" ") || undefined;

  return (
    <div className="min-w-0">
      {rows ? (
        <FloatingTextarea
          {...field}
          value={value}
          aria-describedby={describedBy}
          rows={rows}
          onChange={(event) => onChange(event.target.value)}
        />
      ) : (
        <FloatingInput
          {...field}
          value={value}
          aria-describedby={describedBy}
          inputMode={inputMode}
          className="pointer-coarse:min-h-11"
          onChange={(event) => onChange(event.target.value)}
        />
      )}
      {(hint || showCount) && (
        <div className="mt-1 flex items-start justify-between gap-3 px-1 text-[11px] text-muted-foreground">
          {hint && (
            <p id={hintId} className="whitespace-pre-line">
              {hint}
            </p>
          )}
          {showCount && (
            <p
              id={countId}
              className={cn(
                "ml-auto shrink-0 tabular-nums",
                count > max && "font-semibold text-destructive",
              )}
            >
              {count}/{max}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
