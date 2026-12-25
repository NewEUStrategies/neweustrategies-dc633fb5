// Molecule: cień elementu. Gotowe stopnie wybiera się z listy, a własny zapis
// CSS wpisuje dopiero ten, kto go potrzebuje.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PropField } from "../atoms/PropField";
import "@/lib/i18n-builder";

const PRESETS = {
  soft: "0 2px 8px rgba(0,0,0,.08)",
  medium: "0 8px 24px rgba(0,0,0,.18)",
  strong: "0 16px 40px rgba(0,0,0,.28)",
};
type Preset = keyof typeof PRESETS;
const NAMES = ["none", ...(Object.keys(PRESETS) as Preset[]), "custom"] as const;

interface Props {
  label: string;
  value: string | undefined;
  onChange: (next: string | undefined) => void;
}

export function ShadowField({ label, value, onChange }: Props) {
  const { t } = useTranslation();
  const [own, setOwn] = useState(false);
  const preset = NAMES.find((name) => name in PRESETS && PRESETS[name as Preset] === value);
  const choice = own || (value && !preset) ? "custom" : (preset ?? "none");
  return (
    <>
      <PropField label={label}>
        <Select
          value={choice}
          onValueChange={(next) => {
            setOwn(next === "custom");
            if (next === "none") onChange(undefined);
            else if (next !== "custom") onChange(PRESETS[next as Preset]);
          }}
        >
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {NAMES.map((name) => (
              <SelectItem key={name} value={name}>
                {t(`builder.shadowField.${name}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </PropField>
      {choice === "custom" ? (
        <PropField label={t("builder.shadowField.css")} hint={t("builder.shadowField.cssHint")}>
          <Input
            value={value ?? ""}
            placeholder={PRESETS.medium}
            onChange={(e) => onChange(e.target.value || undefined)}
            className="font-mono text-xs"
            spellCheck={false}
          />
        </PropField>
      ) : null}
    </>
  );
}
