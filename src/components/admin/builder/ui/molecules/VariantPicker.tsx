// Molecule: pole wyboru wariantu z zamkniętej listy (segmentowany przełącznik).
//
// Powód istnienia: edytory widgetów (accordion i kolejne) potrzebują kontrolki
// "wybierz jeden z 2-4 wariantów", która jest w pełni bezstanowa, klawiaturowa
// i czytelna dla czytników ekranu. Wcześniej takie wybory wklejano inline w
// organizmach, przez co każdy edytor miał inny wygląd i inną dostępność.
import { SegmentedControl } from "@/components/admin/editor-panel";
import { PropField } from "../atoms/PropField";

export interface VariantOption {
  value: string;
  label: string;
}

interface Props {
  label: string;
  value: string;
  options: ReadonlyArray<VariantOption>;
  onChange: (value: string) => void;
  hint?: string;
}

export function VariantPicker({ label, value, options, onChange, hint }: Props) {
  return (
    <PropField label={label} hint={hint}>
      <SegmentedControl label={label} value={value} options={options} onChange={onChange} />
    </PropField>
  );
}
