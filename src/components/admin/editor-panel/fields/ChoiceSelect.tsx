// Lista wyboru w opcjach elementu - wspólna dla obu edytorów. Pusta wartość
// („bez wyboru") jest zwykłą opcją listy.
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export interface Choice {
  value: string;
  label: string;
}

/** Radix nie przyjmuje pustej wartości, a w dokumencie „bez wyboru" to "". */
const NONE = "__none__";

export function ChoiceSelect({
  value,
  options,
  onChange,
  label,
  disabled,
}: {
  value: string;
  options: readonly Choice[];
  onChange: (value: string) => void;
  /** Nazwa kontrolki, gdy nie daje jej etykieta pola (dwie listy w jednym polu). */
  label?: string;
  disabled?: boolean;
}) {
  return (
    <Select
      value={value || NONE}
      disabled={disabled}
      onValueChange={(next) => onChange(next === NONE ? "" : next)}
    >
      <SelectTrigger aria-label={label} className="h-8 text-xs">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value || NONE}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Wybrana pozycja, której nie ma już na liście, zostaje widoczna pod swoim adresem. */
export function withStored(options: Choice[], stored: string): Choice[] {
  return !stored || options.some((option) => option.value === stored)
    ? options
    : [...options, { value: stored, label: stored }];
}
