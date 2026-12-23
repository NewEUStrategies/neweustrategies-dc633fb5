// Organism: edytor widgetu "progress-carousel" (karuzela z paskiem postępu).
//
// Wygląd karuzeli (`ratio`, `accentColor`) mieszka w
// `WIDGET_SCHEMAS["progress-carousel"]` i jest rysowany molekułą
// `SchemaFieldControl`, żeby lista wariantów proporcji nie rozjechała się
// z mapą `RATIO_CLASS` renderera przy kolejnej zmianie.
import { WIDGET_SCHEMAS } from "@/lib/builder/schemas";
import {
  PROGRESS_CAROUSEL_MAX_DURATION,
  PROGRESS_CAROUSEL_MIN_DURATION,
  clampDuration,
} from "@/lib/builder/progressCarousel";
import { getBool, getNum, getStr } from "@/components/builder/organisms/widget-view/frame";
import { useBuilderLabel } from "@/lib/builder/labelsEn";
import { PanelSection } from "@/components/admin/editor-panel";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { PropField } from "../../atoms";
import { ClampedNumberInput } from "../../atoms/ClampedNumberInput";
import { SchemaFieldControl } from "../../molecules/SchemaFieldControl";
import { SchemaItemList } from "./SchemaItemList";
import { itemsOf, newItemId, saveItems, type EditorProps } from "./shared";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-builder";

/** Pola wyglądu rysowane ze schematu (jedyne źródło etykiet i opcji). */
const APPEARANCE_FIELDS = WIDGET_SCHEMAS["progress-carousel"] ?? [];

/**
 * Klucze treści obsługiwane przez ten edytor. Panel dorenderowuje pola
 * schematu spoza tego zbioru - patrz `CUSTOM_EDITOR_HANDLED_KEYS`.
 */
export const PROGRESS_CAROUSEL_EDITOR_HANDLED_KEYS: ReadonlySet<string> = new Set<string>([
  "heading",
  "duration",
  "vertical",
  "showDesc",
  "items",
  ...APPEARANCE_FIELDS.map((f) => f.key),
]);

export function ProgressCarouselEditor(props: EditorProps) {
  const { c, lang, setContent } = props;
  const { t } = useTranslation();
  const bl = useBuilderLabel();
  const text = (key: string) =>
    t(`builder.progressCarouselEditor.${key}`, { lang: lang.toUpperCase() });
  const items = itemsOf(c, "items");

  // Odczyt TAK SAMO jak `ProgressCarouselView`: czas po klamrze renderera,
  // przełączniki przez `getBool` - inaczej panel i strona rozjeżdżają się na
  // treści z importu ("true" / "false" / 0 / 1 zamiast booleanów).
  const duration = clampDuration(getNum(c, "duration", 5000));
  const toggle = (key: "vertical" | "showDesc", fallback: boolean) => (
    <PropField label={text(key)} inline>
      <Switch checked={getBool(c, key, fallback)} onCheckedChange={(on) => setContent(key, on)} />
    </PropField>
  );

  return (
    <div className="space-y-3">
      <PropField label={text("heading")}>
        <Input
          value={getStr(c, `heading_${lang}`)}
          onChange={(e) => setContent(`heading_${lang}`, e.target.value)}
          className="h-8 text-xs"
        />
      </PropField>
      <SchemaItemList
        label={text("slides")}
        items={items}
        onChange={saveItems("items", props)}
        lang={lang}
        title="title"
        fields={() => [
          { key: "img", type: "image", label: text("img") },
          { key: "title", type: "i18nText", label: text("title") },
          { key: "desc", type: "i18nText", label: text("desc"), rows: 2 },
          { key: "href", type: "url", label: text("href") },
        ]}
        // Bez własnego klucza strona liczy go z tytułu: slajd w podglądzie
        // montuje się wtedy od nowa przy każdej wpisanej literze.
        duplicate={(item) => ({ ...item, value: newItemId("slide") })}
        create={() => ({
          value: newItemId("slide"),
          img: "",
          href: "",
          title_pl: `Slajd ${items.length + 1}`,
          title_en: `Slide ${items.length + 1}`,
          desc_pl: "",
          desc_en: "",
        })}
      />
      <PanelSection id="content.behaviour" title={text("behaviour")}>
        <PropField label={text("duration")}>
          <ClampedNumberInput
            value={duration}
            min={PROGRESS_CAROUSEL_MIN_DURATION}
            max={PROGRESS_CAROUSEL_MAX_DURATION}
            step={500}
            onCommit={(v) => {
              if (v !== undefined && v !== duration) setContent("duration", v);
            }}
          />
        </PropField>
        {toggle("vertical", false)}
        {toggle("showDesc", true)}
      </PanelSection>
      <PanelSection id="content.appearance" title={bl("Wygląd")}>
        {APPEARANCE_FIELDS.map((field) => (
          <SchemaFieldControl
            key={field.key}
            field={field}
            lang={lang}
            content={c}
            setContent={setContent}
          />
        ))}
      </PanelSection>
    </div>
  );
}
