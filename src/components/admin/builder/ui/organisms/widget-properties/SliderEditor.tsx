// Organism: edytor slidera: skąd biorą się slajdy, wygląd slajdu i nawigacja.
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-builder";
import { ItemList } from "@/components/admin/editor-panel/fields/ItemList";
import { PanelSection, SegmentedControl } from "@/components/admin/editor-panel";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { useBuilderLabel } from "@/lib/builder/labelsEn";
import type { SchemaField } from "@/lib/builder/schemas";
import { sliderConfig, storedSlides } from "@/lib/builder/sliderContent";
import {
  SLIDER_VARIANTS,
  SliderRender,
  NAV_ARROW_VARIANTS,
  NAV_BG_STYLES,
  NAV_POSITIONS,
  SLIDER_RATIOS,
  SLIDER_ROUNDED_VALUES,
  SLIDER_VARIANT_VALUES,
  type SliderItem,
} from "@/lib/builder/sliderVariants";
import { asNum, asNumInRange, asOneOf, asStr } from "@/lib/content-model/contentValue";
import { CAROUSEL_DEFAULTS, useCarouselDefaults } from "@/lib/theme/carouselDefaults";
import { PropField } from "../../atoms";
import { AuthorDisplayControl } from "../../molecules/AuthorDisplayControl";
import { SchemaFieldControl } from "../../molecules/SchemaFieldControl";
import { PostListPicker, PostPicker } from "./PostPicker";
import { ItemFields } from "./SchemaItemList";
import { itemText, itemsOf, saveItems, type EditorProps, type Item } from "./shared";
import { TaxonomyPicker } from "./TaxonomyPicker";

/** Zaokrąglenie strzałki od tej wartości w górę to koło. */
const NAV_ROUNDED_FULL = 64;

export function SliderEditor(props: EditorProps) {
  const { c, lang, setContent } = props;
  const { t } = useTranslation();
  const bl = useBuilderLabel();
  const text = (key: string, values?: Record<string, unknown>) =>
    t(`builder.sliderEditor.${key}`, values);
  // Bez własnego ustawienia obowiązują karuzele motywu - jak w `SliderRender`.
  const { data: themeCarousel = CAROUSEL_DEFAULTS } = useCarouselDefaults();
  // Liczby czytane jak na stronie: także zapisane napisem i spoza zakresu.
  const shown = {
    ...c,
    limit: asNumInRange(c.limit, 5, 1, 20),
    columns: Math.round(asNumInRange(c.columns, 3, 1, 4)),
    intervalMs: Math.max(1500, asNum(c.intervalMs, themeCarousel.intervalMs)),
    overlayOpacity: asNumInRange(c.overlayOpacity, 0.45, 0, 1),
  };
  const field = (schema: SchemaField) => (
    <SchemaFieldControl field={schema} lang={lang} content={shown} setContent={setContent} />
  );
  const select = (key: string, label: string, values: readonly string[], fallback: string) =>
    field({
      key,
      type: "select",
      label: text(label),
      default: fallback,
      options: values.map((value) => ({ value, label: text(`${key}_${value.replace("/", "_")}`) })),
    });

  const variant = asOneOf(c.variant, SLIDER_VARIANT_VALUES, "editorial-hero");
  const source = asOneOf(c.source, ["manual", "posts"], "manual");
  const navSizePx = asNumInRange(c.navSizePx, 52, 28, 96);
  const navRoundedPx = asNum(c.navRoundedPx, 999);
  const navArrowStroke = asNumInRange(c.navArrowStroke, 2.25, 0.5, 4);

  return (
    <div className="space-y-3">
      <PropField label={text("source")}>
        <SegmentedControl
          label={text("source")}
          value={source}
          options={[
            { value: "manual", label: text("sourceManual") },
            { value: "posts", label: text("sourcePosts") },
          ]}
          onChange={(value) => setContent("source", value)}
        />
      </PropField>
      {source === "manual" ? (
        <ItemList
          label={text("slides")}
          items={itemsOf(c, "items")}
          onChange={saveItems("items", props)}
          titleOf={(slide) => itemText(slide, "title", lang)}
          create={() => ({
            image: "",
            title_pl: "",
            title_en: "",
            subtitle_pl: "",
            subtitle_en: "",
            href: "",
          })}
          duplicate={(slide) => ({ ...slide })}
        >
          {(slide, change) => <SlideFields slide={slide} onChange={change} lang={lang} />}
        </ItemList>
      ) : (
        <>
          {field({
            key: "limit",
            type: "number",
            label: text("slidesCount"),
            min: 1,
            max: 20,
            default: 5,
          })}
          {select("orderBy", "sorting", ["newest", "oldest", "title"], "newest")}
          <PropField label={text("categories")}>
            <TaxonomyPicker
              mode="categories"
              value={asStr(c.categorySlugs)}
              onChange={(v) => setContent("categorySlugs", v)}
            />
          </PropField>
          <PropField label={text("tags")}>
            <TaxonomyPicker
              mode="tags"
              value={asStr(c.tagSlugs)}
              onChange={(v) => setContent("tagSlugs", v)}
            />
          </PropField>
          <PropField label={text("excludeIds")}>
            <PostListPicker
              value={asStr(c.excludeIds)}
              lang={lang}
              onChange={(csv) => setContent("excludeIds", csv)}
            />
          </PropField>
        </>
      )}

      <PanelSection id="content.slider.variant" title={text("variant")}>
        <VariantGrid {...props} variant={variant} />
        {variant === "multi-card"
          ? field({
              key: "columns",
              type: "number",
              label: text("columnsDesktop"),
              hint: text("responsiveHint"),
              min: 1,
              max: 4,
              default: 3,
            })
          : null}
      </PanelSection>

      <PanelSection id="content.slider.display" title={text("displayTitle")}>
        {(["showCover", "showTitle", "showExcerpt"] as const).map((key) => (
          <SchemaFieldControl
            key={key}
            field={{ key, type: "bool", label: text(key), default: true }}
            lang={lang}
            content={c}
            setContent={setContent}
          />
        ))}
        {/* Autor: WSPÓLNA kontrolka buildera - dwie niezależne osie widoczności
            plus oba rozmiary (12 px / 20 px domyślnie). */}
        <AuthorDisplayControl c={c} lang={lang} setContent={setContent} />
      </PanelSection>

      <PanelSection id="content.behaviour" title={text("behaviour")}>
        {field({ key: "autoplay", type: "bool", label: text("autoplay"), default: themeCarousel.autoplay })}
        {field({
          key: "intervalMs",
          type: "number",
          label: text("interval"),
          min: 1500,
          max: 20000,
          step: 250,
          default: themeCarousel.intervalMs,
        })}
      </PanelSection>

      <PanelSection id="content.appearance" title={text("appearance")}>
        {select("ratio", "ratio", SLIDER_RATIOS, "16/9")}
        {select("rounded", "rounded", SLIDER_ROUNDED_VALUES, "md")}
        {field({
          key: "overlayOpacity",
          type: "number",
          label: text("overlay"),
          hint: text("overlayHint"),
          min: 0,
          max: 1,
          step: 0.05,
          default: 0.45,
        })}
      </PanelSection>

      <PanelSection id="content.slider.arrows" title={text("navTitle")}>
        {select("navPosition", "position", NAV_POSITIONS, "mid")}
        {field({
          key: "navArrowVariant",
          type: "select",
          label: text("arrowShape"),
          default: "chevron",
          options: NAV_ARROW_VARIANTS.map((v) => ({ value: v.value, label: bl(v.label) })),
        })}
        {select("navBgStyle", "navBgStyle", NAV_BG_STYLES, "glass")}
        {field({
          key: "navBgColor",
          type: "color",
          label: text("navBgColor"),
          inheritedValue: "#ffffff",
        })}
        {field({
          key: "navArrowColor",
          type: "color",
          label: text("navArrowColor"),
          inheritedValue: "#ffffff",
        })}
        <PropField label={text("navSize", { px: navSizePx })}>
          <Input
            type="range"
            min={28}
            max={96}
            step={2}
            value={navSizePx}
            onChange={(e) => setContent("navSizePx", Number(e.target.value))}
            className="h-8"
          />
        </PropField>
        <PropField
          label={text("navRounded", {
            val: navRoundedPx >= NAV_ROUNDED_FULL ? text("navRoundedFull") : `${navRoundedPx} px`,
          })}
        >
          <Input
            type="range"
            min={0}
            max={NAV_ROUNDED_FULL}
            step={1}
            value={Math.min(NAV_ROUNDED_FULL, navRoundedPx)}
            onChange={(e) => {
              const v = Number(e.target.value);
              setContent("navRoundedPx", v >= NAV_ROUNDED_FULL ? 999 : v);
            }}
            className="h-8"
          />
        </PropField>
        <PropField
          label={text("arrowStroke", { val: navArrowStroke.toFixed(2) })}
          hint={text("navHint")}
        >
          <Input
            type="range"
            min={0.5}
            max={4}
            step={0.25}
            value={navArrowStroke}
            onChange={(e) => setContent("navArrowStroke", Number(e.target.value))}
            className="h-8"
          />
        </PropField>
      </PanelSection>
    </div>
  );
}

function SlideFields({
  slide,
  onChange,
  lang,
}: {
  slide: Item;
  onChange: (next: (slide: Item) => Item) => void;
  lang: "pl" | "en";
}) {
  const { t } = useTranslation();
  const text = (key: string) => t(`builder.sliderEditor.${key}`);
  const postId = asStr(slide.postId);
  return (
    <>
      <PropField label={text("bindPost")} hint={text("bindPostHint")}>
        <PostPicker
          value={postId || undefined}
          onChange={(id) => onChange((current) => ({ ...current, postId: id }))}
          lang={lang}
        />
      </PropField>
      <ItemFields
        item={slide}
        onChange={onChange}
        lang={lang}
        fields={[
          { key: "image", type: "image", label: text(postId ? "imageOverride" : "image") },
          { key: "title", type: "i18nText", label: text("title") },
          { key: "subtitle", type: "i18nText", label: text("subtitle"), rows: 2 },
          { key: "href", type: "url", label: text("link") },
          { key: "category", type: "i18nText", label: text("category") },
          {
            key: "categoryColor",
            type: "color",
            label: text("categoryColor"),
            inheritedValue: "#ef6c2e",
          },
          { key: "author", type: "text", label: text("author") },
          {
            key: "readTime",
            type: "text",
            label: text("readTime"),
            placeholder: text("readTimePh"),
          },
        ]}
      />
    </>
  );
}

/** Miniatury wariantów z prawdziwymi slajdami; bez slajdów - z ostatnimi wpisami. */
function VariantGrid({
  c,
  lang,
  setContent,
  variant,
}: EditorProps & { variant: (typeof SLIDER_VARIANT_VALUES)[number] }) {
  const bl = useBuilderLabel();
  const slides = storedSlides(c).filter((slide) => slide.image || slide.postId);
  const { data: posts = [] } = useQuery({
    queryKey: ["slider-editor-demo-posts"] as const,
    enabled: slides.length === 0,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<SliderItem[]> => {
      const { data } = await supabase
        .from("posts")
        .select("slug,cover_image_url,title_pl,title_en,excerpt_pl,excerpt_en")
        .eq("status", "published")
        .is("deleted_at", null)
        .not("cover_image_url", "is", null)
        .order("published_at", { ascending: false })
        .limit(3);
      return (data ?? []).map((p) => ({
        image: p.cover_image_url ?? "",
        title_pl: p.title_pl ?? "",
        title_en: p.title_en ?? "",
        subtitle_pl: p.excerpt_pl ?? "",
        subtitle_en: p.excerpt_en ?? "",
        href: `/post/${p.slug}`,
      }));
    },
  });
  const config = sliderConfig(c, lang, slides.length ? slides.slice(0, 3) : posts);

  return (
    <div className="grid grid-cols-2 gap-2">
      {SLIDER_VARIANTS.map((v) => {
        const active = v.value === variant;
        return (
          <div
            key={v.value}
            className={`relative overflow-hidden rounded-md ring-1 ${active ? "ring-2 ring-brand" : "ring-border hover:ring-brand/60"}`}
          >
            {/* Slajd w skali 1:2, więc widać układ, a nie wycinek tytułu. */}
            <div inert className="relative aspect-video overflow-hidden bg-muted">
              <div className="absolute left-0 top-0 h-[200%] w-[200%] origin-top-left scale-50 [&>*]:!h-full [&>*]:!w-full">
                <SliderRender
                  config={{
                    ...config,
                    variant: v.value,
                    ratio: "16/9",
                    rounded: "none",
                    autoplay: false,
                  }}
                  lang={lang}
                />
              </div>
            </div>
            <button
              type="button"
              aria-pressed={active}
              onClick={() => setContent("variant", v.value)}
              className="w-full truncate border-t border-border bg-background px-2 py-1.5 text-left text-[12px] after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring"
            >
              {bl(v.label)}
            </button>
          </div>
        );
      })}
    </div>
  );
}
