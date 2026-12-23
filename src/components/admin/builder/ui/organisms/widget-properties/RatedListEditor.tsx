// Organism: rated/ranked list editor (manual + dynamic source, full styling).
import { toJson } from "@/lib/builder/types";
import type { WidgetNode, Json } from "@/lib/builder/types";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import { PanelSection } from "@/components/admin/editor-panel";
import { PropField, ColorField, ItemFrame } from "../../atoms";
import { ClampedNumberInput } from "../../atoms/ClampedNumberInput";
import { AuthorDisplayControl } from "../../molecules/AuthorDisplayControl";
import { ListShell } from "./ListShell";
import { itemsOf, type Item } from "./shared";
import { asBool, asNum, asNumInRange, asOneOf, asStr } from "@/lib/content-model/contentValue";
import { AdminDatePicker } from "@/components/admin/blocks/AdminDatePicker";
import { itemDay } from "@/lib/builder/itemDate";
import { PostListPicker } from "./PostPicker";
import { TaxonomyPicker } from "./TaxonomyPicker";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-builder";

interface Props {
  c: WidgetNode["content"];
  lang: "pl" | "en";
  setContent: (k: string, v: Json) => void;
}

interface NumberRange {
  fallback: number;
  min: number;
  /** Brak = renderer domyka tylko od dołu. */
  max?: number;
}

// Zakresy pól liczbowych 1:1 z rendererem: `RatedListView` czyta każdą liczbę
// przez `asNumInRange(wartość, domyślna, min, max)`, a `ratedListQuery` tak samo
// liczbę wpisów i przesunięcie (`Math.max(0, …)`) zapytania trybu dynamicznego.
// Panel czyta tą samą klamrą i zapisuje domknięte - `Number(v) || domyślna` bez
// klamry pokazywał rozmiar numeru 500, a kanwa rysowała 240.
const RANGES = {
  numberOfPosts: { fallback: 4, min: 1, max: 50 },
  postOffset: { fallback: 0, min: 0 },
  numberSizePx: { fallback: 52, min: 12, max: 240 },
  categorySizePx: { fallback: 11, min: 8, max: 32 },
  metaSizePx: { fallback: 12, min: 8, max: 20 },
  excerptLines: { fallback: 3, min: 1, max: 10 },
  bookmarkSizePx: { fallback: 16, min: 10, max: 32 },
  columnsDesktop: { fallback: 1, min: 1, max: 6 },
  // Domyślna tabletu zależy od desktopu - podawana przy wywołaniu.
  columnsTablet: { fallback: 1, min: 1, max: 6 },
  columnsMobile: { fallback: 1, min: 1, max: 3 },
  columnGapPx: { fallback: 24, min: 0, max: 120 },
  rowGapPx: { fallback: 28, min: 0, max: 120 },
  gridBorderWidthPx: { fallback: 1, min: 0, max: 8 },
  scrollMaxHeightPx: { fallback: 400, min: 120, max: 1200 },
  pageSize: { fallback: 4, min: 1, max: 50 },
} satisfies Record<string, NumberRange>;

// Ocena pozycji: renderer rysuje pasek `Math.min(100, Math.max(0, rating * 10))`%,
// czyli skalę 0-10 z krokiem 0,1 (etykieta „na 10").
const RATING = { min: 0, max: 10, step: 0.1, precision: 1 } as const;

export function RatedListEditor({ c, lang, setContent }: Props) {
  const { t, i18n } = useTranslation();
  const items = itemsOf(c, "items");
  const update = (next: Item[]) => setContent("items", toJson(next));
  const upd = (i: number, patch: Partial<Item>) =>
    update(items.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  // Odczyty ida przez kanoniczna koercje (`contentValue`), zeby panel widzial
  // dokladnie te same wartosci co renderer - takze dla starszych dokumentow,
  // w ktorych liczby i przelaczniki bywaja zapisane jako stringi.
  const txt = (k: string, d = "") => asStr(c[k]) || d;
  const num = (k: string, d: number) => asNum(c[k], d);
  const bool = (k: string, d: boolean) => asBool(c[k], d);

  // Odczyt liczby tą samą klamrą co renderer - panel pokazuje to, co rysuje kanwa.
  const ranged = (key: keyof typeof RANGES, fallback?: number) => {
    const range: NumberRange = RANGES[key];
    return asNumInRange(
      c[key],
      fallback ?? range.fallback,
      range.min,
      range.max ?? Number.POSITIVE_INFINITY,
    );
  };
  // Pole liczbowe przez wspólny atom: szkic lokalny (pisanie wielocyfrowej
  // liczby nie jest blokowane), zapis w locie tylko w zakresie, klamra przy
  // wyjściu z pola / Enter. Zapis tylko przy realnej zmianie - wyjście z pola
  // bez edycji nie dokłada kroku historii.
  const numberProp = (label: string, key: keyof typeof RANGES, fallback?: number) => {
    const range: NumberRange = RANGES[key];
    const value = ranged(key, fallback);
    return (
      <PropField label={label}>
        <ClampedNumberInput
          value={value}
          min={range.min}
          max={range.max}
          onCommit={(v) => {
            if (v !== undefined && v !== value) setContent(key, v as Json);
          }}
        />
      </PropField>
    );
  };

  const source = asOneOf(c.source, ["manual", "dynamic"] as const, "manual");

  const numFont = txt("numberFont", "display");
  const numWeight = txt("numberWeight", "700");
  const numColor = txt("numberColor", "#000000");
  const numColorDark = txt("numberColorDark", "#ffffff");
  // Domyslna wartosc lustrzana wobec renderera (`var(--td-li-opacity, 0.18)`).
  const numOpacity = num("numberOpacity", 0.18);
  const numPos = txt("numberPosition", "behind");

  return (
    <div className="space-y-3">
      <PanelSection
        id="content.ratedList.dataSource"
        title={t("builder.ratedListEditor.dataSource")}
      >
        <PropField label={t("builder.ratedListEditor.sourceLabel")}>
          <Select value={source} onValueChange={(v) => setContent("source", v as Json)}>
            <SelectTrigger className="h-8 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="manual">{t("builder.ratedListEditor.sourceManual")}</SelectItem>
              <SelectItem value="dynamic">{t("builder.ratedListEditor.sourceDynamic")}</SelectItem>
            </SelectContent>
          </Select>
        </PropField>
        {/* visibleWhen(source === "manual"): tabela `posts` nie ma kolumny z
            ocena, wiec w trybie dynamicznym ten przelacznik niczego nie wlacza.
            Zamiast obiecywac funkcje, ktorej nie ma, chowamy go i mowimy
            dlaczego. */}
        {source === "manual" ? (
          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={bool("showRating", true)}
              onChange={(e) => setContent("showRating", e.target.checked as Json)}
            />
            {t("builder.ratedListEditor.showRating")}
          </label>
        ) : (
          <p className="text-[11px] leading-snug text-muted-foreground">
            {t("builder.ratedListEditor.ratingDynamicHint")}
          </p>
        )}
      </PanelSection>

      {source === "dynamic" && (
        <PanelSection
          id="content.ratedList.query"
          title={t("builder.ratedListEditor.querySettings")}
        >
          <PropField label={t("builder.ratedListEditor.categoriesFilter")}>
            <TaxonomyPicker
              mode="categories"
              value={txt("categoriesFilter")}
              onChange={(v) => setContent("categoriesFilter", v as Json)}
            />
          </PropField>
          <PropField label={t("builder.ratedListEditor.excludeCategories")}>
            <TaxonomyPicker
              mode="categories"
              value={txt("excludeCategories")}
              onChange={(v) => setContent("excludeCategories", v as Json)}
              placeholder={t("builder.ratedListEditor.excludeNone")}
            />
          </PropField>
          <PropField label={t("builder.ratedListEditor.tagsFilter")}>
            <TaxonomyPicker
              mode="tags"
              value={txt("tagsFilter")}
              onChange={(v) => setContent("tagsFilter", v as Json)}
            />
          </PropField>
          <PropField label={t("builder.ratedListEditor.excludeTags")}>
            <TaxonomyPicker
              mode="tags"
              value={txt("excludeTags")}
              onChange={(v) => setContent("excludeTags", v as Json)}
              placeholder={t("builder.ratedListEditor.excludeNone")}
            />
          </PropField>
          <PropField label={t("builder.ratedListEditor.postFormat")}>
            <Select
              value={txt("postFormatFilter") || "all"}
              onValueChange={(v) => setContent("postFormatFilter", v as Json)}
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t("builder.ratedListEditor.fmtAll")}</SelectItem>
                <SelectItem value="standard">{t("builder.ratedListEditor.fmtStandard")}</SelectItem>
                <SelectItem value="video">{t("builder.ratedListEditor.fmtVideo")}</SelectItem>
                <SelectItem value="gallery">{t("builder.ratedListEditor.fmtGallery")}</SelectItem>
                <SelectItem value="quote">{t("builder.ratedListEditor.fmtQuote")}</SelectItem>
                <SelectItem value="audio">{t("builder.ratedListEditor.fmtAudio")}</SelectItem>
                <SelectItem value="link">Link</SelectItem>
              </SelectContent>
            </Select>
          </PropField>
          <PropField label={t("builder.ratedListEditor.authorFilter")}>
            <Input
              value={txt("authorFilter")}
              onChange={(e) => setContent("authorFilter", e.target.value as Json)}
              className="h-8 text-xs"
              placeholder={t("builder.ratedListEditor.authorFilterPh")}
            />
          </PropField>
          <PropField
            label={t("builder.ratedListEditor.postIdsFilter")}
            hint={t("builder.ratedListEditor.postIdsHint")}
          >
            <PostListPicker
              ordered
              value={txt("postIdsFilter")}
              lang={lang}
              onChange={(csv) => setContent("postIdsFilter", csv)}
            />
          </PropField>
          <PropField label={t("builder.ratedListEditor.excludePostIds")}>
            <PostListPicker
              value={txt("excludePostIds")}
              lang={lang}
              onChange={(csv) => setContent("excludePostIds", csv)}
            />
          </PropField>
          <div className="grid grid-cols-2 gap-2">
            <PropField label={t("builder.ratedListEditor.orderBy")}>
              <Select
                value={txt("orderBy") || "last_published"}
                onValueChange={(v) => setContent("orderBy", v as Json)}
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="last_published">
                    {t("builder.ratedListEditor.orderLastPub")}
                  </SelectItem>
                  <SelectItem value="title_asc">
                    {t("builder.ratedListEditor.orderTitleAsc")}
                  </SelectItem>
                  <SelectItem value="title_desc">
                    {t("builder.ratedListEditor.orderTitleDesc")}
                  </SelectItem>
                  <SelectItem value="random">{t("builder.ratedListEditor.orderRandom")}</SelectItem>
                </SelectContent>
              </Select>
            </PropField>
            {numberProp(t("builder.ratedListEditor.numberOfPosts"), "numberOfPosts")}
            {numberProp(t("builder.ratedListEditor.postOffset"), "postOffset")}
          </div>
        </PanelSection>
      )}

      {/* ===== STYLE ===== */}
      <p className="px-3 pt-3 text-[12px] font-semibold text-muted-foreground">
        {t("builder.ratedListEditor.elementStyle")}
      </p>

      <PanelSection
        id="content.ratedList.indexCounter"
        title={t("builder.ratedListEditor.indexCounter")}
      >
        <div className="grid grid-cols-2 gap-2">
          <PropField label={t("builder.typographyControl.fontFamily")}>
            <Select value={numFont} onValueChange={(v) => setContent("numberFont", v as Json)}>
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="display">Display</SelectItem>
                <SelectItem value="sans">Sans</SelectItem>
                <SelectItem value="serif">Serif</SelectItem>
                <SelectItem value="mono">Mono</SelectItem>
              </SelectContent>
            </Select>
          </PropField>
          <PropField label={t("builder.ratedListEditor.weight")}>
            <Select value={numWeight} onValueChange={(v) => setContent("numberWeight", v as Json)}>
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {["300", "400", "500", "600", "700", "800", "900"].map((w) => (
                  <SelectItem key={w} value={w}>
                    {w}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </PropField>
          {numberProp(t("builder.ratedListEditor.sizePx"), "numberSizePx")}
          <PropField label={t("builder.ratedListEditor.position")}>
            <Select value={numPos} onValueChange={(v) => setContent("numberPosition", v as Json)}>
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="behind">{t("builder.ratedListEditor.posBehind")}</SelectItem>
                <SelectItem value="left">{t("builder.ratedListEditor.posLeft")}</SelectItem>
                <SelectItem value="top">{t("builder.ratedListEditor.posTop")}</SelectItem>
              </SelectContent>
            </Select>
          </PropField>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <PropField label={t("builder.ratedListEditor.colorLight")}>
            <ColorField
              value={numColor}
              onChange={(v) => setContent("numberColor", (v ?? "") as Json)}
            />
          </PropField>
          <PropField label={t("builder.ratedListEditor.colorDark")}>
            <ColorField
              value={numColorDark}
              onChange={(v) => setContent("numberColorDark", (v ?? "") as Json)}
            />
          </PropField>
        </div>
        <PropField
          label={t("builder.ratedListEditor.opacity", { pct: Math.round(numOpacity * 100) })}
        >
          <Input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={numOpacity}
            onChange={(e) => setContent("numberOpacity", (Number(e.target.value) || 0) as Json)}
            className="h-6"
          />
        </PropField>
      </PanelSection>

      <PanelSection
        id="content.ratedList.entryCategory"
        title={t("builder.ratedListEditor.entryCategory")}
        defaultOpen={false}
      >
        <label className="flex items-center gap-2 text-xs">
          <input
            type="checkbox"
            checked={bool("showCategory", false)}
            onChange={(e) => setContent("showCategory", e.target.checked as Json)}
          />
          {t("builder.ratedListEditor.showCategory")}
        </label>
        <div className="grid grid-cols-2 gap-2">
          <PropField label={t("builder.ratedListEditor.textColor")}>
            <ColorField
              value={txt("categoryColor", "#dc2626")}
              onChange={(v) => setContent("categoryColor", (v ?? "") as Json)}
            />
          </PropField>
          <PropField label={t("builder.ratedListEditor.colorDark")}>
            <ColorField
              value={txt("categoryColorDark", "#f87171")}
              onChange={(v) => setContent("categoryColorDark", (v ?? "") as Json)}
            />
          </PropField>
          {numberProp(t("builder.ratedListEditor.sizePx"), "categorySizePx")}
          <PropField label={t("builder.ratedListEditor.weight")}>
            <Select
              value={txt("categoryWeight", "700")}
              onValueChange={(v) => setContent("categoryWeight", v as Json)}
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {["400", "500", "600", "700", "800", "900"].map((w) => (
                  <SelectItem key={w} value={w}>
                    {w}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </PropField>
        </div>
        <label className="flex items-center gap-2 text-xs">
          <input
            type="checkbox"
            checked={bool("categoryUppercase", true)}
            onChange={(e) => setContent("categoryUppercase", e.target.checked as Json)}
          />
          {t("builder.ratedListEditor.uppercase")}
        </label>
      </PanelSection>

      <PanelSection
        id="content.ratedList.postTitle"
        title={t("builder.ratedListEditor.postTitle")}
        defaultOpen={false}
      >
        <div className="grid grid-cols-2 gap-2">
          <PropField label={t("builder.ratedListEditor.colorLight")}>
            <ColorField
              value={txt("titleColor", "")}
              onChange={(v) => setContent("titleColor", (v ?? "") as Json)}
            />
          </PropField>
          <PropField label={t("builder.ratedListEditor.colorDark")}>
            <ColorField
              value={txt("titleColorDark", "")}
              onChange={(v) => setContent("titleColorDark", (v ?? "") as Json)}
            />
          </PropField>
          <PropField label={t("builder.ratedListEditor.hover")}>
            <ColorField
              value={txt("titleHoverColor", "")}
              onChange={(v) => setContent("titleHoverColor", (v ?? "") as Json)}
            />
          </PropField>
          {/* Title size: managed in the "Style" → Typography tab (.cms-post-title). */}
          <PropField label={t("builder.ratedListEditor.weight")}>
            <Select
              value={txt("titleWeight", "700")}
              onValueChange={(v) => setContent("titleWeight", v as Json)}
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {["400", "500", "600", "700", "800", "900"].map((w) => (
                  <SelectItem key={w} value={w}>
                    {w}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </PropField>
          <PropField label={t("builder.typographyControl.fontFamily")}>
            <Select
              value={txt("titleFont", "display")}
              onValueChange={(v) => setContent("titleFont", v as Json)}
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="display">Display</SelectItem>
                <SelectItem value="sans">Sans</SelectItem>
                <SelectItem value="serif">Serif</SelectItem>
                <SelectItem value="mono">Mono</SelectItem>
              </SelectContent>
            </Select>
          </PropField>
        </div>
      </PanelSection>

      {/* Otwarta domyślnie: mieszka tu wspólna kontrolka autora, a jest to
          jedno z najczęściej zmienianych ustawień listy. */}
      <PanelSection id="content.ratedList.entryMeta" title={t("builder.ratedListEditor.entryMeta")}>
        {/* Autor: WSPÓLNA kontrolka buildera (te same klucze, co post-lista i
            slider) - dwie niezależne osie widoczności plus oba rozmiary. */}
        <AuthorDisplayControl c={c} lang={lang} setContent={setContent} />
        <label className="flex items-center gap-2 text-xs">
          <input
            type="checkbox"
            checked={bool("showDate", false)}
            onChange={(e) => setContent("showDate", e.target.checked as Json)}
          />
          {t("builder.ratedListEditor.showDate")}
        </label>
        <div className="grid grid-cols-2 gap-2">
          <PropField label={t("builder.ratedListEditor.colorLight")}>
            <ColorField
              value={txt("metaColor", "")}
              onChange={(v) => setContent("metaColor", (v ?? "") as Json)}
            />
          </PropField>
          <PropField label={t("builder.ratedListEditor.colorDark")}>
            <ColorField
              value={txt("metaColorDark", "")}
              onChange={(v) => setContent("metaColorDark", (v ?? "") as Json)}
            />
          </PropField>
          {numberProp(t("builder.ratedListEditor.sizePx"), "metaSizePx")}
        </div>
      </PanelSection>

      <PanelSection
        id="content.ratedList.excerptSection"
        title={t("builder.ratedListEditor.excerptSection")}
        defaultOpen={false}
      >
        <label className="flex items-center gap-2 text-xs">
          <input
            type="checkbox"
            checked={bool("showExcerpt", true)}
            onChange={(e) => setContent("showExcerpt", e.target.checked as Json)}
          />
          {t("builder.ratedListEditor.showExcerpt")}
        </label>
        <div className="grid grid-cols-2 gap-2">
          <PropField label={t("builder.ratedListEditor.colorLight")}>
            <ColorField
              value={txt("excerptColor", "")}
              onChange={(v) => setContent("excerptColor", (v ?? "") as Json)}
            />
          </PropField>
          <PropField label={t("builder.ratedListEditor.colorDark")}>
            <ColorField
              value={txt("excerptColorDark", "")}
              onChange={(v) => setContent("excerptColorDark", (v ?? "") as Json)}
            />
          </PropField>
          {/* Excerpt size: managed in the "Style" → Typography tab (.cms-post-excerpt). */}
          {numberProp(t("builder.ratedListEditor.excerptLines"), "excerptLines")}
        </div>
      </PanelSection>

      <PanelSection
        id="content.ratedList.readMoreSection"
        title={t("builder.ratedListEditor.readMoreSection")}
        defaultOpen={false}
      >
        <label className="flex items-center gap-2 text-xs">
          <input
            type="checkbox"
            checked={bool("showReadMore", false)}
            onChange={(e) => setContent("showReadMore", e.target.checked as Json)}
          />
          {t("builder.ratedListEditor.showReadMore")}
        </label>
        <PropField label={t("builder.ratedListEditor.text", { lang: lang.toUpperCase() })}>
          <Input
            value={txt(`readMoreText_${lang}`, lang === "pl" ? "Czytaj więcej" : "Read more")}
            onChange={(e) => setContent(`readMoreText_${lang}`, e.target.value as Json)}
            className="h-8 text-xs"
          />
        </PropField>
        <div className="grid grid-cols-2 gap-2">
          <PropField label={t("builder.ratedListEditor.colorLight")}>
            <ColorField
              value={txt("readMoreColor", "")}
              onChange={(v) => setContent("readMoreColor", (v ?? "") as Json)}
            />
          </PropField>
          <PropField label={t("builder.ratedListEditor.colorDark")}>
            <ColorField
              value={txt("readMoreColorDark", "")}
              onChange={(v) => setContent("readMoreColorDark", (v ?? "") as Json)}
            />
          </PropField>
        </div>
      </PanelSection>

      <PanelSection
        id="content.ratedList.bookmark"
        title={t("builder.ratedListEditor.bookmark")}
        defaultOpen={false}
      >
        <label className="flex items-center gap-2 text-xs">
          <input
            type="checkbox"
            checked={bool("showBookmark", false)}
            onChange={(e) => setContent("showBookmark", e.target.checked as Json)}
          />
          {t("builder.ratedListEditor.showBookmark")}
        </label>
        <div className="grid grid-cols-2 gap-2">
          <PropField label={t("builder.common.color")}>
            <ColorField
              value={txt("bookmarkColor", "")}
              onChange={(v) => setContent("bookmarkColor", (v ?? "") as Json)}
            />
          </PropField>
          {/* Wariant dark: renderer emitował dla niego regułę `.dark .rl-bookmark`
              od zawsze, ale panel oferował go tylko dla sześciu innych kolorów -
              zakładka i ikona formatu wypadły z zestawu. */}
          <PropField label={t("builder.ratedListEditor.colorDark")}>
            <ColorField
              value={txt("bookmarkColorDark", "")}
              onChange={(v) => setContent("bookmarkColorDark", (v ?? "") as Json)}
            />
          </PropField>
          {numberProp(t("builder.ratedListEditor.sizePx"), "bookmarkSizePx")}
        </div>
      </PanelSection>

      <PanelSection
        id="content.ratedList.postFormatIcon"
        title={t("builder.ratedListEditor.postFormatIcon")}
        defaultOpen={false}
      >
        <label className="flex items-center gap-2 text-xs">
          <input
            type="checkbox"
            checked={bool("showPostFormat", false)}
            onChange={(e) => setContent("showPostFormat", e.target.checked as Json)}
          />
          {t("builder.ratedListEditor.showPostFormat")}
        </label>
        <div className="grid grid-cols-2 gap-2">
          <PropField label={t("builder.ratedListEditor.iconColor")}>
            <ColorField
              value={txt("postFormatColor", "")}
              onChange={(v) => setContent("postFormatColor", (v ?? "") as Json)}
            />
          </PropField>
          <PropField label={t("builder.ratedListEditor.colorDark")}>
            <ColorField
              value={txt("postFormatColorDark", "")}
              onChange={(v) => setContent("postFormatColorDark", (v ?? "") as Json)}
            />
          </PropField>
        </div>
      </PanelSection>

      <PanelSection
        id="content.ratedList.colorSchemeSection"
        title={t("builder.ratedListEditor.colorSchemeSection")}
        defaultOpen={false}
      >
        <PropField label={t("builder.ratedListEditor.scheme")}>
          <Select
            value={txt("colorScheme", "auto")}
            onValueChange={(v) => setContent("colorScheme", v as Json)}
          >
            <SelectTrigger className="h-8 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="auto">{t("builder.ratedListEditor.schemeAuto")}</SelectItem>
              <SelectItem value="light">{t("builder.ratedListEditor.schemeLight")}</SelectItem>
              <SelectItem value="dark">{t("builder.ratedListEditor.schemeDark")}</SelectItem>
            </SelectContent>
          </Select>
        </PropField>
      </PanelSection>

      {/* ===== LAYOUT ===== */}
      <p className="px-3 pt-3 text-[12px] font-semibold text-muted-foreground">
        {t("builder.ratedListEditor.layout")}
      </p>

      <PanelSection
        id="content.ratedList.columnsSection"
        title={t("builder.ratedListEditor.columnsSection")}
        defaultOpen={false}
      >
        <div className="grid grid-cols-3 gap-2">
          {numberProp(t("builder.visibility.desktop"), "columnsDesktop")}
          {/* Ten sam default co w rendererze: min(desktop, 2). Inaczej panel
              pokazywalby 1 kolumne, a kanwa rysowala 2. */}
          {numberProp(
            t("builder.visibility.tablet"),
            "columnsTablet",
            Math.min(ranged("columnsDesktop"), 2),
          )}
          {numberProp(t("builder.visibility.mobile"), "columnsMobile")}
        </div>
        <div className="grid grid-cols-2 gap-2">
          {numberProp(t("builder.ratedListEditor.columnGap"), "columnGapPx")}
          {numberProp(t("builder.ratedListEditor.rowGap"), "rowGapPx")}
        </div>
      </PanelSection>

      <PanelSection
        id="content.ratedList.gridBorders"
        title={t("builder.ratedListEditor.gridBorders")}
        defaultOpen={false}
      >
        <PropField label={t("builder.ratedListEditor.mode")}>
          <Select
            value={txt("gridBorders", "none")}
            onValueChange={(v) => setContent("gridBorders", v as Json)}
          >
            <SelectTrigger className="h-8 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">{t("builder.ratedListEditor.borderNone")}</SelectItem>
              <SelectItem value="between">{t("builder.ratedListEditor.borderBetween")}</SelectItem>
              <SelectItem value="full">{t("builder.ratedListEditor.borderFull")}</SelectItem>
            </SelectContent>
          </Select>
        </PropField>
        <div className="grid grid-cols-2 gap-2">
          <PropField label={t("builder.common.color")}>
            <ColorField
              value={txt("gridBorderColor", "")}
              onChange={(v) => setContent("gridBorderColor", (v ?? "") as Json)}
            />
          </PropField>
          {numberProp(t("builder.ratedListEditor.widthPx"), "gridBorderWidthPx")}
        </div>
      </PanelSection>

      <PanelSection
        id="content.ratedList.spacing"
        title={t("builder.ratedListEditor.spacing")}
        defaultOpen={false}
      >
        <PropField
          label={t("builder.ratedListEditor.itemSpacing", { val: num("itemSpacingPx", 28) })}
        >
          <Input
            type="range"
            min={0}
            max={80}
            step={1}
            value={num("itemSpacingPx", 28)}
            onChange={(e) => setContent("itemSpacingPx", (Number(e.target.value) || 0) as Json)}
            className="h-6"
          />
        </PropField>
        <PropField
          label={t("builder.ratedListEditor.itemPadding", { val: num("itemPaddingPx", 0) })}
        >
          <Input
            type="range"
            min={0}
            max={40}
            step={1}
            value={num("itemPaddingPx", 0)}
            onChange={(e) => setContent("itemPaddingPx", (Number(e.target.value) || 0) as Json)}
            className="h-6"
          />
        </PropField>
      </PanelSection>

      <PanelSection
        id="content.ratedList.scrolling"
        title={t("builder.ratedListEditor.scrollingMode")}
        defaultOpen={false}
      >
        <PropField label={t("builder.ratedListEditor.mode")}>
          <Select
            value={txt("scrollingMode", "none")}
            onValueChange={(v) => setContent("scrollingMode", v as Json)}
          >
            <SelectTrigger className="h-8 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">{t("builder.ratedListEditor.scrollNone")}</SelectItem>
              <SelectItem value="scroll">{t("builder.ratedListEditor.scrollScroll")}</SelectItem>
              <SelectItem value="loadmore">
                {t("builder.ratedListEditor.scrollLoadMore")}
              </SelectItem>
              <SelectItem value="carousel">
                {t("builder.ratedListEditor.scrollCarousel")}
              </SelectItem>
            </SelectContent>
          </Select>
        </PropField>
        {txt("scrollingMode", "none") === "scroll" &&
          numberProp(t("builder.ratedListEditor.maxHeight"), "scrollMaxHeightPx")}
        {txt("scrollingMode", "none") === "loadmore" &&
          numberProp(t("builder.ratedListEditor.perPage"), "pageSize")}
      </PanelSection>

      {source === "manual" && (
        <ListShell
          title={t("builder.ratedListEditor.listItems")}
          items={items}
          onAdd={() =>
            update([
              ...items,
              {
                title_pl: "Nowa pozycja",
                title_en: "New item",
                excerpt_pl: "",
                excerpt_en: "",
                author: "",
                rating: 0,
                href: "",
              },
            ])
          }
        >
          <div className="space-y-2">
            {items.map((it, i) => (
              <ItemFrame
                key={i}
                title={t("builder.ratedListEditor.itemTitle", { n: i + 1 })}
                onRemove={() => update(items.filter((_, j) => j !== i))}
              >
                <PropField label={t("builder.ratedListEditor.title", { lang: lang.toUpperCase() })}>
                  <Input
                    value={asStr(it[`title_${lang}`])}
                    onChange={(e) => upd(i, { [`title_${lang}`]: e.target.value })}
                    className="h-8 text-xs"
                  />
                </PropField>
                <PropField
                  label={t("builder.ratedListEditor.excerptField", { lang: lang.toUpperCase() })}
                >
                  <Textarea
                    rows={2}
                    value={asStr(it[`excerpt_${lang}`])}
                    onChange={(e) => upd(i, { [`excerpt_${lang}`]: e.target.value })}
                    className="text-xs"
                  />
                </PropField>
                <PropField
                  label={t("builder.ratedListEditor.category", { lang: lang.toUpperCase() })}
                >
                  <Input
                    value={asStr(it[`category_${lang}`])}
                    onChange={(e) => upd(i, { [`category_${lang}`]: e.target.value })}
                    className="h-8 text-xs"
                    placeholder={t("builder.ratedListEditor.categoryPh")}
                  />
                </PropField>
                {/* Link pozycji. Bez niego tytul nie byl klikalny, a przycisk
                    "Czytaj wiecej" nigdy sie nie renderowal (jest bramkowany na
                    href), mimo ze cala sekcja Read More byla w panelu. */}
                <PropField label={t("builder.ratedListEditor.itemLink")}>
                  <Input
                    value={asStr(it.href)}
                    onChange={(e) => upd(i, { href: e.target.value })}
                    className="h-8 text-xs"
                    placeholder={t("builder.ratedListEditor.itemLinkPh")}
                  />
                </PropField>
                <div className="grid grid-cols-2 gap-2">
                  <PropField label={t("builder.ratedListEditor.author")}>
                    <Input
                      value={asStr(it.author)}
                      onChange={(e) => upd(i, { author: e.target.value })}
                      className="h-8 text-xs"
                    />
                  </PropField>
                  <PropField label={t("builder.ratedListEditor.rating")}>
                    {/* Wartość pokazana dosłownie (renderer pisze ją obok
                        paska bez klamry), zapis domknięty do skali paska. */}
                    <ClampedNumberInput
                      value={asNum(it.rating, 0)}
                      min={RATING.min}
                      max={RATING.max}
                      step={RATING.step}
                      precision={RATING.precision}
                      onCommit={(v) => {
                        if (v !== undefined && v !== asNum(it.rating, 0)) upd(i, { rating: v });
                      }}
                    />
                  </PropField>
                  <PropField
                    label={t("builder.ratedListEditor.date")}
                    hint={
                      asStr(it.date).trim() && !itemDay(asStr(it.date))
                        ? t("builder.ratedListEditor.dateUnreadable", { text: asStr(it.date) })
                        : undefined
                    }
                  >
                    <AdminDatePicker
                      value={itemDay(asStr(it.date))}
                      lang={i18n.language === "en" ? "en" : "pl"}
                      onChange={(date) => upd(i, { date: date ?? "" })}
                    />
                  </PropField>
                  <PropField label={t("builder.ratedListEditor.postFormat")}>
                    <Select
                      value={asStr(it.format) || "standard"}
                      onValueChange={(v) => upd(i, { format: v })}
                    >
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="standard">
                          {t("builder.ratedListEditor.fmtStandard")}
                        </SelectItem>
                        <SelectItem value="video">
                          {t("builder.ratedListEditor.fmtVideo")}
                        </SelectItem>
                        <SelectItem value="gallery">
                          {t("builder.ratedListEditor.fmtGallery")}
                        </SelectItem>
                        <SelectItem value="quote">
                          {t("builder.ratedListEditor.fmtQuote")}
                        </SelectItem>
                        <SelectItem value="audio">
                          {t("builder.ratedListEditor.fmtAudio")}
                        </SelectItem>
                        <SelectItem value="link">Link</SelectItem>
                      </SelectContent>
                    </Select>
                  </PropField>
                </div>
              </ItemFrame>
            ))}
          </div>
        </ListShell>
      )}
    </div>
  );
}
