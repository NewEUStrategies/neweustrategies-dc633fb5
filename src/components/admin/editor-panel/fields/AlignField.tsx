// Wyrównanie w opcjach elementu: przyciski z ikonami, te same w obu edytorach.
import { useTranslation } from "react-i18next";
import "@/lib/i18n-editor-panel";
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  AlignVerticalSpaceAround,
  GalleryVertical,
} from "lucide-react";
import { PanelField } from "../PanelField";
import { SegmentedControl } from "../SegmentedControl";

const ICONS = {
  /** Bez własnego ustawienia: element układa się tak, jak każe otoczenie. */
  auto: null,
  left: AlignLeft,
  center: AlignCenter,
  right: AlignRight,
  justify: AlignJustify,
  wide: AlignVerticalSpaceAround,
  full: GalleryVertical,
};

export type Alignment = keyof typeof ICONS;

export function AlignField<V extends Alignment>({
  label,
  hint,
  value,
  options,
  onChange,
}: {
  label: string;
  hint?: string;
  value: string;
  options: readonly V[];
  onChange: (value: V) => void;
}) {
  const { t } = useTranslation();
  return (
    <PanelField label={label} hint={hint}>
      <SegmentedControl
        label={label}
        value={options.find((option) => option === value) ?? null}
        options={options.map((option) => ({
          value: option,
          label: t(`editorPanel.align.${option}`),
          icon: ICONS[option] ?? undefined,
          iconOnly: ICONS[option] !== null,
        }))}
        onChange={onChange}
      />
    </PanelField>
  );
}
