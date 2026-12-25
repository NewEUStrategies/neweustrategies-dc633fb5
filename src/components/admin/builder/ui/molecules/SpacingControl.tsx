// Molecule: align + padding + margin (per-side).
// Wartości są wspólne dla wszystkich urządzeń (desktop / tablet / mobile)
// - zapisujemy je jednocześnie do każdego breakpointa.
import type { Align, CommonStyle, Device, ResponsiveValue } from "@/lib/builder/types";
import { useTranslation } from "react-i18next";
import { AlignField } from "@/components/admin/editor-panel/fields/AlignField";
import { useFieldLabel } from "@/components/ui/fieldLabel";
import { PropField } from "../atoms/PropField";
import { StepperInput } from "../atoms/StepperInput";
import "@/lib/i18n-builder";

interface Props {
  style: CommonStyle | undefined;
  device: Device;
  /** Czy „Wyrównanie zawartości” coś tu przesunie; zapisane widać zawsze. */
  alignable?: boolean;
  onChange: (mut: (s: CommonStyle) => void) => void;
}

const ALIGNMENTS = ["auto", "left", "center", "right"] as const;

type Sides = { top: string; right: string; bottom: string; left: string };

/** Wartości skrótu; spacja wewnątrz `calc(…)` nie rozdziela stron. */
function splitValues(input: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  for (const word of input.trim().split(/\s+/).filter(Boolean)) {
    if (depth > 0) parts[parts.length - 1] += ` ${word}`;
    else parts.push(word);
    depth += (word.match(/\(/g)?.length ?? 0) - (word.match(/\)/g)?.length ?? 0);
  }
  return parts;
}

function parseSides(input: string | undefined): Sides {
  const empty = { top: "", right: "", bottom: "", left: "" };
  if (!input) return empty;
  const parts = splitValues(input);
  if (parts.length === 0) return empty;
  if (parts.length === 1)
    return { top: parts[0], right: parts[0], bottom: parts[0], left: parts[0] };
  if (parts.length === 2)
    return { top: parts[0], right: parts[1], bottom: parts[0], left: parts[1] };
  if (parts.length === 3)
    return { top: parts[0], right: parts[1], bottom: parts[2], left: parts[1] };
  return { top: parts[0], right: parts[1], bottom: parts[2], left: parts[3] };
}

function sidesToString(s: Sides): string | undefined {
  if (!s.top && !s.right && !s.bottom && !s.left) return undefined;
  const t = s.top || "0";
  const r = s.right || "0";
  const b = s.bottom || "0";
  const l = s.left || "0";
  if (t === r && r === b && b === l) return t;
  if (t === b && r === l) return `${t} ${r}`;
  if (r === l) return `${t} ${r} ${b}`;
  return `${t} ${r} ${b} ${l}`;
}

// Wybierz reprezentatywną wartość (preferuj desktop, potem tablet, potem mobile).
function pickUnified<T>(rv: ResponsiveValue<T> | undefined): T | undefined {
  if (!rv) return undefined;
  return rv.desktop ?? rv.tablet ?? rv.mobile;
}

// Ustaw tę samą wartość dla wszystkich urządzeń.
function setAllDevices<T>(value: T | undefined): ResponsiveValue<T> {
  return { desktop: value, tablet: value, mobile: value };
}

function SideInputs({
  value,
  placeholder,
  onChange,
}: {
  value: ResponsiveValue<string> | undefined;
  placeholder?: string;
  onChange: (next: ResponsiveValue<string>) => void;
}) {
  const { t } = useTranslation();
  const fieldLabel = useFieldLabel();
  const sides = parseSides(pickUnified(value));

  const set = (key: keyof Sides, raw = "") => {
    // Druga wartość albo niedomknięty nawias w jednej stronie przesunęłyby
    // pozostałe strony skrótu - taki wpis pole odrzuca.
    const closed = raw.split("(").length === raw.split(")").length;
    if (splitValues(raw).length > 1 || !closed) return;
    const next = { ...sides, [key]: raw === "0px" ? "0" : raw };
    // Skrót CSS zapisuje pustą stronę jako „0", więc wyczyszczenie ostatniej
    // niezerowej strony zostawiałoby jawne zero zamiast powrotu do motywu.
    const cleared = raw === "" && Object.values(next).every((side) => !side || side === "0");
    onChange(setAllDevices(cleared ? undefined : sidesToString(next)));
  };

  const inputs: Array<{ key: keyof Sides; label: string }> = [
    { key: "top", label: t("builder.common.top") },
    { key: "right", label: t("builder.common.right") },
    { key: "bottom", label: t("builder.common.bottom") },
    { key: "left", label: t("builder.common.left") },
  ];

  return (
    <div role="group" aria-labelledby={fieldLabel} className="grid grid-cols-4 gap-1.5">
      {inputs.map((s) => (
        <div key={s.key} className="space-y-1">
          <div aria-hidden className="text-[10px] text-muted-foreground text-center">
            {s.label}
          </div>
          <StepperInput
            value={sides[s.key]}
            placeholder={placeholder}
            stepper={false}
            ariaLabel={s.label}
            onChange={(v) => set(s.key, v)}
          />
        </div>
      ))}
    </div>
  );
}

export function SpacingControl({ style, alignable = true, onChange }: Props) {
  const { t } = useTranslation();

  return (
    <div className="space-y-3">
      {alignable || pickUnified(style?.align) ? (
        <AlignField
          label={t("builder.spacing.align")}
          value={pickUnified(style?.align) ?? "auto"}
          options={ALIGNMENTS}
          onChange={(align) =>
            onChange((s) => {
              if (align === "auto") delete s.align;
              else s.align = setAllDevices<Align>(align);
            })
          }
        />
      ) : null}
      <PropField label={t("builder.spacing.padding")}>
        <SideInputs
          value={style?.padding}
          placeholder="0"
          onChange={(padding) =>
            onChange((s) => {
              s.padding = padding;
            })
          }
        />
      </PropField>
      <PropField label={t("builder.spacing.margin")}>
        <SideInputs
          value={style?.margin}
          placeholder="0"
          onChange={(margin) =>
            onChange((s) => {
              s.margin = margin;
            })
          }
        />
      </PropField>
    </div>
  );
}
