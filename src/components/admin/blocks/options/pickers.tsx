// Kontrolki wyboru z listy: ikona, kategoria, menu, miesiąc, zestaw opcji.
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-block-forms";
import { BLOCK_ICONS, type BlockIconName } from "@/components/blocks/blockIcons";
import { PanelField } from "@/components/admin/editor-panel/PanelField";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { categoriesQueryOptions } from "@/lib/builder/taxonomyQuery";
import type { BlockFormText } from "@/lib/i18n-block-forms";
import { menusListQueryOptions } from "@/lib/menus/queries";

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

interface PickerProps {
  value: string;
  onChange: (value: string) => void;
}

export function CategorySelect({ value, onChange, lang }: PickerProps & { lang: "pl" | "en" }) {
  const { t } = useTranslation();
  const { data = [] } = useQuery(categoriesQueryOptions());
  const categories = data
    .map((row) => ({
      value: row.slug,
      label: (lang === "en" ? row.name_en : row.name_pl) || row.name_pl || row.slug,
    }))
    .sort((a, b) => a.label.localeCompare(b.label, lang));
  return (
    <ChoiceSelect
      value={value}
      onChange={onChange}
      options={withStored(
        [{ value: "", label: t("blockForm.allCategories") }, ...categories],
        value,
      )}
    />
  );
}

export function MenuSelect({ value, onChange }: PickerProps) {
  const { t } = useTranslation();
  const { data = [] } = useQuery(menusListQueryOptions);
  const menus = data.map((menu) => ({ value: menu.key, label: menu.name || menu.key }));
  return (
    <ChoiceSelect
      // „primary" to dawny zapis domyślny: nie wskazuje menu, tylko kategorie.
      value={menus.some((menu) => menu.value === value) ? value : ""}
      onChange={onChange}
      options={[{ value: "", label: t("blockForm.menuCategories") }, ...menus]}
    />
  );
}

/** Miesiąc i rok z "YYYY-MM"; `null` dla pustej albo uszkodzonej wartości. */
export function readMonth(value: string): { year: number; month: number } | null {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(value);
  return match ? { year: Number(match[1]), month: Number(match[2]) } : null;
}

const YEARS_AROUND = 5;

export function MonthSelect({ value, onChange }: PickerProps) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language?.startsWith("en") ? "en-GB" : "pl-PL";
  const picked = readMonth(value);
  const thisYear = new Date().getFullYear();
  const year = picked?.year ?? thisYear;
  const years = [
    ...new Set([
      year,
      ...Array.from({ length: YEARS_AROUND * 2 + 1 }, (_, i) => thisYear - YEARS_AROUND + i),
    ]),
  ].sort((a, b) => a - b);
  const monthName = new Intl.DateTimeFormat(locale, { month: "long" });
  const write = (nextYear: number, month: string) =>
    onChange(month ? `${nextYear}-${month.padStart(2, "0")}` : "");
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_6rem] gap-1.5">
      <ChoiceSelect
        value={picked ? String(picked.month) : ""}
        onChange={(month) => write(year, month)}
        options={[
          { value: "", label: t("blockForm.currentMonth") },
          ...Array.from({ length: 12 }, (_, index) => ({
            value: String(index + 1),
            label: monthName.format(new Date(2000, index, 15)),
          })),
        ]}
      />
      <ChoiceSelect
        label={t("blockForm.year")}
        value={String(year)}
        disabled={!picked}
        onChange={(next) => write(Number(next), String(picked?.month ?? ""))}
        options={years.map((option) => ({ value: String(option), label: String(option) }))}
      />
    </div>
  );
}

const ICON_LABELS: Record<BlockIconName, BlockFormText> = {
  star: "iconStar",
  heart: "iconHeart",
  zap: "iconZap",
  shield: "iconShield",
  trophy: "iconTrophy",
  rocket: "iconRocket",
  sparkles: "iconSparkles",
  check: "iconCheck",
  clock: "iconClock",
  globe: "iconGlobe",
  users: "iconUsers",
  award: "iconAward",
  gem: "iconGem",
  flame: "iconFlame",
  leaf: "iconLeaf",
  target: "iconTarget",
  lightbulb: "iconLightbulb",
  gauge: "iconGauge",
};

export function IconField({ label, value, onChange }: PickerProps & { label: string }) {
  const { t } = useTranslation();
  // Nieznana nazwa rysuje się na stronie jako gwiazdka, więc ją zaznacza panel.
  const current = Object.hasOwn(BLOCK_ICONS, value) ? value : "star";
  return (
    <PanelField label={label}>
      <div role="group" aria-label={label} className="grid grid-cols-6 gap-1">
        {(Object.keys(BLOCK_ICONS) as BlockIconName[]).map((name) => {
          const Icon = BLOCK_ICONS[name];
          const title = t(`blockForm.${ICON_LABELS[name]}`);
          return (
            <button
              key={name}
              type="button"
              aria-label={title}
              aria-pressed={name === current}
              title={title}
              onClick={() => onChange(name)}
              className="inline-flex h-9 items-center justify-center rounded-md border border-border text-muted-foreground hover:bg-muted hover:text-foreground aria-pressed:border-brand aria-pressed:bg-brand/15 aria-pressed:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Icon aria-hidden className="h-4 w-4" />
            </button>
          );
        })}
      </div>
    </PanelField>
  );
}

export function ChecksField({
  label,
  hint,
  value,
  options,
  onChange,
}: {
  label: string;
  hint?: string;
  value: readonly string[];
  options: readonly Choice[];
  onChange: (value: string[]) => void;
}) {
  return (
    <PanelField label={label} hint={hint}>
      <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
        {options.map((option) => {
          const on = value.includes(option.value);
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={on}
              // Pusty zestaw strona czyta jako domyślny, więc ostatniej opcji
              // nie da się wyłączyć - przycisk mówi o tym, zamiast nie działać.
              disabled={on && value.length === 1}
              onClick={() =>
                onChange(
                  on ? value.filter((name) => name !== option.value) : [...value, option.value],
                )
              }
              className="min-h-8 rounded-md border border-border px-2.5 text-[12px] font-medium hover:bg-muted aria-pressed:border-brand aria-pressed:bg-brand/15 disabled:cursor-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </PanelField>
  );
}
