// Organism: pasek logotypów (marquee): lista logo i sposób przewijania.
import { LookSection, PanelSection } from "@/components/admin/editor-panel";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { PropField } from "../../atoms";
import { ClampedNumberInput } from "../../atoms/ClampedNumberInput";
import { EditorParts } from "../EditorParts";
import { SchemaItemList } from "./SchemaItemList";
import { itemsOf, saveItems, type EditorProps } from "./shared";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-builder";

/** Zakres prędkości, który renderer (`SimpleWidgets`, „logo-cloud") i tak wymusza. */
const SPEED_MIN = 8;
const SPEED_MAX = 180;

export function LogoCloudEditor(props: EditorProps) {
  const { c, lang, setContent } = props;
  const { t } = useTranslation();
  const text = (key: string) => t(`builder.logoCloudEditor.${key}`, { lang: lang.toUpperCase() });
  const logos = itemsOf(c, "logos");
  const heading = c[`heading_${lang}`];

  // Panel pokazuje prędkość PO klamrze renderera - inaczej 3 s z importu
  // wyglądało w panelu na „szybko", a strona i tak kręciła co 8 s.
  const speed = Math.max(
    SPEED_MIN,
    Math.min(SPEED_MAX, typeof c.speedSeconds === "number" ? c.speedSeconds : 40),
  );

  const toggle = (key: "pauseOnHover" | "fadeEdges" | "grayscale") => (
    <PropField label={text(key)} inline>
      <Switch checked={c[key] !== false} onCheckedChange={(on) => setContent(key, on)} />
    </PropField>
  );

  return (
    <EditorParts
      look={
        <LookSection>
          {toggle("fadeEdges")}
          {toggle("grayscale")}
        </LookSection>
      }
    >
      <PropField label={text("heading")}>
        <Input
          value={typeof heading === "string" ? heading : ""}
          onChange={(e) => setContent(`heading_${lang}`, e.target.value)}
          className="h-8 text-xs"
        />
      </PropField>
      <SchemaItemList
        label={text("logos")}
        items={logos}
        onChange={saveItems("logos", props)}
        lang={lang}
        title="label"
        fields={() => [
          { key: "label", type: "text", label: text("label"), hint: text("labelHint") },
          { key: "src", type: "image", label: text("src") },
          { key: "href", type: "url", label: text("href") },
          { key: "alt", type: "text", label: text("alt"), hint: text("altHint") },
        ]}
        create={() => ({ label: `Logo ${logos.length + 1}`, src: "", href: "", alt: "" })}
      />
      <PanelSection id="content.behaviour" title={text("behaviour")}>
        <PropField label={text("speed")} hint={text("speedHint")}>
          <ClampedNumberInput
            value={speed}
            min={SPEED_MIN}
            max={SPEED_MAX}
            onCommit={(v) => {
              if (v !== undefined && v !== speed) setContent("speedSeconds", v);
            }}
          />
        </PropField>
        {toggle("pauseOnHover")}
      </PanelSection>
    </EditorParts>
  );
}
