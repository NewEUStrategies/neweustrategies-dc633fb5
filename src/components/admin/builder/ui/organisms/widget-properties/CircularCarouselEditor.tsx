// Organism: edytor widgetu "circular-carousel" (karuzela okrężna).
// Pola wyglądu (`visibleCount`, `radiusX`, `radiusY`, `accentColor`) mieszkają
// w `WIDGET_SCHEMAS["circular-carousel"]` i są rysowane `SchemaFieldControl`,
// żeby panel nie rozjechał się z rendererem.
import { WIDGET_SCHEMAS } from "@/lib/builder/schemas";
import {
  CIRCULAR_CAROUSEL_MAX_INTERVAL,
  CIRCULAR_CAROUSEL_MIN_INTERVAL,
  clampInterval,
} from "@/lib/builder/circularCarousel";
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

const APPEARANCE_FIELDS = WIDGET_SCHEMAS["circular-carousel"] ?? [];
const SWITCHES = ["autoPlay", "showCounter", "showDots", "showArrows"] as const;

export const CIRCULAR_CAROUSEL_EDITOR_HANDLED_KEYS: ReadonlySet<string> = new Set<string>([
  "heading",
  "autoPlayInterval",
  "items",
  ...SWITCHES,
  ...APPEARANCE_FIELDS.map((f) => f.key),
]);

export function CircularCarouselEditor(props: EditorProps) {
  const { c, lang, setContent } = props;
  const { t } = useTranslation();
  const bl = useBuilderLabel();
  const text = (key: string) =>
    t(`builder.circularCarouselEditor.${key}`, { lang: lang.toUpperCase() });
  const items = itemsOf(c, "items");

  // Odczyt TAK SAMO jak `CircularCarouselView`: interwał po klamrze renderera,
  // przełączniki przez `getBool` (import trzyma też "false" / 0 jako napis
  // albo liczbę). Wcześniej panel pokazywał np. 50 ms i zaznaczone kropki,
  // a strona kręciła co 1000 ms i kropek nie rysowała.
  const interval = clampInterval(getNum(c, "autoPlayInterval", 4000));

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
        label={text("cards")}
        items={items}
        onChange={saveItems("items", props)}
        lang={lang}
        title="title"
        fields={() => [
          { key: "title", type: "i18nText", label: text("title") },
          { key: "tag", type: "i18nText", label: text("tag") },
          { key: "desc", type: "i18nText", label: text("desc"), rows: 2 },
          { key: "href", type: "url", label: text("href") },
        ]}
        // Bez własnego klucza strona liczy go z tytułu: karta w podglądzie
        // montuje się wtedy od nowa przy każdej wpisanej literze.
        duplicate={(item) => ({ ...item, id: newItemId("card") })}
        create={() => ({
          id: newItemId("card"),
          href: "",
          tag_pl: "",
          tag_en: "",
          title_pl: `Karta ${items.length + 1}`,
          title_en: `Card ${items.length + 1}`,
          desc_pl: "",
          desc_en: "",
        })}
      />
      <PanelSection id="content.behaviour" title={text("behaviour")}>
        {SWITCHES.map((key) => (
          <PropField key={key} label={text(key)} inline>
            <Switch checked={getBool(c, key, true)} onCheckedChange={(on) => setContent(key, on)} />
          </PropField>
        ))}
        <PropField label={text("interval")}>
          <ClampedNumberInput
            value={interval}
            min={CIRCULAR_CAROUSEL_MIN_INTERVAL}
            max={CIRCULAR_CAROUSEL_MAX_INTERVAL}
            step={500}
            onCommit={(v) => {
              if (v !== undefined && v !== interval) setContent("autoPlayInterval", v);
            }}
          />
        </PropField>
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
