// Organism: edytor widgetu "Interaktywne koło". Umożliwia edycję pozycji
// (ikona Lucide, etykieta, tytuł, opis, link), tekstu centralnego, układu
// (semi / full), zachowania (hover / click), rozmiarów i wszystkich kolorów.
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { LookSection, PanelSection } from "@/components/admin/editor-panel";
import { PropField, ColorField } from "../../atoms";
import { ClampedNumberInput } from "../../atoms/ClampedNumberInput";
import { EditorParts } from "../EditorParts";
import { SchemaItemList } from "./SchemaItemList";
import { itemsOf, saveItems, type EditorProps } from "./shared";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-builder";

/** Tyle pozycji rysuje `InteractiveCircleWidget`; dalsze pomija. */
const MAX_ITEMS = 8;

const s = (v: unknown, d = ""): string => (typeof v === "string" ? v : d);
const n = (v: unknown, d = 0): number => (typeof v === "number" ? v : d);

// Zakresy pól liczbowych 1:1 z `InteractiveCircleWidget` (odczyt
// `Math.max(min, Math.min(max, getNum(c, klucz, domyślna)))`). Panel czyta
// tą samą klamrą i zapisuje domknięte - inaczej pokazywał średnicę 5000,
// a kanwa rysowała 900.
const RANGES = {
  size: { fallback: 480, min: 280, max: 900 },
  itemSize: { fallback: 72, min: 40, max: 140 },
  circleThickness: { fallback: 2, min: 1, max: 8 },
  activeScale: { fallback: 1.15, min: 1, max: 1.6 },
  intervalMs: { fallback: 4000, min: 1500, max: 15000 },
} as const;

export function InteractiveCircleEditor(props: EditorProps) {
  const { c, lang, setContent } = props;
  const { t } = useTranslation();
  const items = itemsOf(c, "items");
  const text = (key: string) =>
    t(`builder.interactiveCircleEditor.${key}`, { lang: lang.toUpperCase() });

  // Listy pokazują to, co RYSUJE renderer (`InteractiveCircleWidget`): brak
  // klucza albo wartość spoza zestawu to półokrąg / najechanie / bez
  // autoodtwarzania. Obrót renderer stosuje WYŁĄCZNIE dla pełnego koła -
  // półokrąg z zapisanym obrotem stoi w miejscu, więc lista pokazuje „brak".
  // Wcześniej warunek opcji obrotu brał dla brakującego układu „pełny", choć
  // lista układu (i renderer) brały „półokrąg" - panel oferował wtedy obrót,
  // który byłby cichym no-opem.
  const layout = s(c.layout) === "full" ? "full" : "semi";
  const trigger = s(c.trigger) === "click" ? "click" : "hover";
  const autoplay = s(c.autoplay) === "on" ? "on" : "off";
  const storedAnimation = s(c.animation);
  const animation =
    storedAnimation === "pulse"
      ? "pulse"
      : storedAnimation === "rotate" && layout === "full"
        ? "rotate"
        : "none";

  const choice = (key: string, value: string, options: readonly (readonly [string, string])[]) => (
    <PropField label={text(key)}>
      <Select value={value} onValueChange={(v) => setContent(key, v)}>
        <SelectTrigger className="h-8 text-xs">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map(([option, name]) => (
            <SelectItem key={option} value={option}>
              {text(name)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </PropField>
  );
  const number = (key: keyof typeof RANGES, step?: number, precision?: number) => {
    const { fallback, min, max } = RANGES[key];
    const value = Math.max(min, Math.min(max, n(c[key], fallback)));
    return (
      <PropField label={text(key)}>
        <ClampedNumberInput
          value={value}
          min={min}
          max={max}
          step={step}
          precision={precision}
          onCommit={(v) => {
            if (v !== undefined && v !== value) setContent(key, v);
          }}
        />
      </PropField>
    );
  };
  const color = (key: "circleColor" | "itemBg" | "itemColor" | "activeBg" | "activeColor") => (
    <PropField label={text(key)}>
      <ColorField
        value={s(c[key]) || undefined}
        onChange={(v) => setContent(key, v ?? "")}
        placeholder={text(`${key}Ph`)}
      />
    </PropField>
  );

  return (
    <EditorParts
      look={
        <LookSection>
          {choice("layout", layout, [
            ["semi", "semi"],
            ["full", "full"],
          ])}
          {/* Półokrąg po obrocie stanąłby poza swoim miejscem, więc renderer
              obraca tylko pełne koło. */}
          {choice("animation", animation, [
            ["none", "animNone"],
            ...(layout === "full" ? ([["rotate", "animRotate"]] as const) : []),
            ["pulse", "animPulse"],
          ])}
          <div className="grid grid-cols-2 gap-2">
            {number("size")}
            {number("itemSize")}
            <p className="col-span-2 text-[11px] leading-snug text-muted-foreground">
              {text("itemSizeHint")}
            </p>
            {number("circleThickness")}
            {number("activeScale", 0.05, 2)}
          </div>
          {color("circleColor")}
          {color("itemBg")}
          {color("itemColor")}
          {color("activeBg")}
          {color("activeColor")}
        </LookSection>
      }
    >
      <SchemaItemList
        label={text("items")}
        items={items}
        onChange={saveItems("items", props)}
        lang={lang}
        max={MAX_ITEMS}
        title="label"
        fields={() => [
          { key: "label", type: "i18nText", label: text("label"), hint: text("labelHint") },
          { key: "icon", type: "icon", label: text("icon") },
          { key: "title", type: "i18nText", label: text("centerTitle") },
          { key: "desc", type: "i18nHtml", label: text("itemDesc") },
          { key: "href", type: "url", label: text("link"), hint: text("linkHint") },
        ]}
        create={() => ({
          icon: "Star",
          label_pl: `Pozycja ${items.length + 1}`,
          label_en: `Item ${items.length + 1}`,
          title_pl: `Pozycja ${items.length + 1}`,
          title_en: `Item ${items.length + 1}`,
          desc_pl: "",
          desc_en: "",
          href: "",
        })}
      />

      {/* Nagłówek i wstęp stoją NAD kołem. W środku koła jest treść aktywnej
          pozycji, a treść widgetu tylko przy pustej liście. */}
      <PanelSection id="content.interactiveCircle.intro" title={text("defaultText")}>
        <PropField label={text("heading")}>
          <Input
            value={s(c[`title_${lang}`])}
            onChange={(e) => setContent(`title_${lang}`, e.target.value)}
            className="text-xs"
          />
        </PropField>
        <PropField label={text("desc")}>
          <Textarea
            rows={3}
            value={s(c[`desc_${lang}`])}
            onChange={(e) => setContent(`desc_${lang}`, e.target.value)}
            className="text-xs"
          />
        </PropField>
      </PanelSection>

      <PanelSection id="content.behaviour" title={text("behaviour")}>
        {choice("trigger", trigger, [
          ["hover", "hover"],
          ["click", "click"],
        ])}
        {choice("autoplay", autoplay, [
          ["off", "autoplayOff"],
          ["on", "autoplayOn"],
        ])}
        {autoplay === "on" ? number("intervalMs", 250) : null}
      </PanelSection>
    </EditorParts>
  );
}
