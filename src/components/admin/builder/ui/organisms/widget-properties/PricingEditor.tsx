// Organism: pricing plan editor.
import { SegmentedControl } from "@/components/admin/editor-panel";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { asOneOf, asStr } from "@/lib/content-model/contentValue";
import { PropField } from "../../atoms";
import { ClampedNumberInput } from "../../atoms/ClampedNumberInput";
import { EditorParts } from "../EditorParts";
import { SchemaItemList } from "./SchemaItemList";
import { itemsOf, saveItems, type EditorProps } from "./shared";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-builder";

/** Cena z importu bywa liczbą; strona ją pokazuje, więc pole też musi. */
const plansOf = (c: EditorProps["c"]) =>
  itemsOf(c, "plans").map((plan) =>
    typeof plan.price === "number" ? { ...plan, price: String(plan.price) } : plan,
  );

/** Ręczne karty albo katalog planów (access_plans) - ten sam, co /pricing i checkout. */
const SOURCES = ["manual", "plans"] as const;
const INTERVALS = ["all", "two_weeks", "month", "quarter", "year", "one_time"] as const;

export function PricingEditor(props: EditorProps) {
  const { c, lang, setContent } = props;
  const { t } = useTranslation();
  const text = (key: string) => t(`builder.pricingEditor.${key}`, { lang: lang.toUpperCase() });
  const source = asOneOf(c.source, SOURCES, "manual");

  return (
    <EditorParts>
      <PropField label={text("source")} hint={text(`${source}Hint`)}>
        <SegmentedControl
          label={text("source")}
          value={source}
          options={SOURCES.map((value) => ({ value, label: text(value) }))}
          onChange={(value) => setContent("source", value)}
        />
      </PropField>
      {source === "manual" ? (
        <SchemaItemList
          label={text("title")}
          items={plansOf(c)}
          onChange={saveItems("plans", props)}
          lang={lang}
          title="name"
          fields={() => [
            { key: "name", type: "i18nText", label: text("name") },
            { key: "price", type: "text", label: text("price") },
            { key: "currency", type: "text", label: text("currency"), placeholder: "zł / €" },
            {
              key: "period",
              type: "i18nText",
              label: text("period"),
              placeholder: text("periodPh"),
            },
            {
              key: "features",
              type: "i18nStringArray",
              label: text("features"),
              hint: text("featuresHint"),
            },
            { key: "cta", type: "i18nText", label: text("cta") },
            { key: "href", type: "url", label: text("ctaLink") },
            { key: "featured", type: "bool", label: text("featured") },
          ]}
          create={() => ({
            name_pl: "Plan",
            name_en: "Plan",
            price: "0",
            currency: "zł",
            period_pl: "/mies.",
            period_en: "/mo",
            features_pl: ["Funkcja 1"],
            features_en: ["Feature 1"],
            cta_pl: "Wybierz",
            cta_en: "Choose",
            href: "",
            featured: false,
          })}
        />
      ) : (
        <>
          <PropField label={text("interval")}>
            <Select
              value={asOneOf(c.planInterval, INTERVALS, "all")}
              onValueChange={(v) => setContent("planInterval", v)}
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {INTERVALS.map((value) => (
                  <SelectItem key={value} value={value}>
                    {text(`interval_${value}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </PropField>
          <PropField label={text("tierKeys")} hint={text("tierKeysHint")}>
            <Input
              value={asStr(c.tierKeysCsv)}
              onChange={(e) => setContent("tierKeysCsv", e.target.value)}
              placeholder="plus,pro"
              className="h-8 text-xs"
            />
          </PropField>
          <PropField label={text("planLimit")} hint={text("planLimitHint")}>
            <ClampedNumberInput
              value={Math.max(0, Math.trunc(Number(c.planLimit ?? 0) || 0))}
              min={0}
              allowEmpty
              onCommit={(next) => setContent("planLimit", next ?? 0)}
            />
          </PropField>
          <PropField label={text("catalogCta")}>
            <Input
              value={asStr(c[`cta_${lang}`])}
              onChange={(e) => setContent(`cta_${lang}`, e.target.value)}
              className="h-8 text-xs"
            />
          </PropField>
        </>
      )}
    </EditorParts>
  );
}
