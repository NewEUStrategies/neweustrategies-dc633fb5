// Organism: post list / carousel query + display editor (Elementor-style).
// Owns query settings (categories, tags, exclusions, author, formats, order,
// limit, offset) plus display options (variant, columns). Persists everything
// on the widget content so PostListView can render the matching posts.
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { WidgetNode, Json } from "@/lib/builder/types";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { PanelSection } from "@/components/admin/editor-panel";
import { PropField, ColorField } from "../../atoms";
import { ClampedNumberInput } from "../../atoms/ClampedNumberInput";
import { AdminDatePicker } from "@/components/admin/blocks/AdminDatePicker";
import { IndexColorPreview } from "./IndexColorPreview";
import { DisplayLivePreview } from "./DisplayLivePreview";
import { AuthorDisplayControl } from "../../molecules/AuthorDisplayControl";
import { TaxonomyPicker } from "./TaxonomyPicker";
import { PostListPicker } from "./PostPicker";
import { ImageSlot } from "./ImageSlot";
import { readThumbnailOverrides, setThumbnailOverride } from "@/lib/builder/thumbnailOverrides";
import { Image as ImageIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import { asBool, asNum, asStr } from "@/lib/content-model/contentValue";
import {
  POST_LIST_ORDER_BY,
  fetchPostListMatchCount,
  postListDisplayLimit,
  postListQueryOptions,
  postListVariantHasByline,
  type PostRow,
} from "@/lib/builder/postListQuery";
import {
  postListVariant,
  postListVariantUses,
  postListVariants,
  type PostListField,
  type PostListVariant,
  type PostListWidgetType,
} from "@/lib/builder/postListVariants";
import {
  CAROUSEL_AUTOPLAY_DEFAULT_MS,
  CAROUSEL_AUTOPLAY_MAX_MS,
  CAROUSEL_AUTOPLAY_MIN_MS,
  carouselAutoplayEnabled,
  carouselAutoplayIntervalMs,
} from "@/lib/builder/postListCarousel";
import "@/lib/i18n-builder";

interface Props {
  c: WidgetNode["content"];
  lang: "pl" | "en";
  setContent: (k: string, v: Json) => void;
  /** Typ widgetu obslugiwanego przez ten edytor. Panel uzywa go dla obu
   *  wariantow ("post-list" i "carousel"), a ustawienia karuzeli maja sens
   *  wylacznie dla tego drugiego - inaczej byloby to kolejne martwe pole. */
  widgetType?: PostListWidgetType;
}

const VARIANT_KEY: Record<PostListVariant, string> = {
  card: "varCard",
  "boxed-grid": "varBoxedGrid",
  minimal: "varMinimal",
  classic: "varClassic",
  "flex-grid": "varFlexGrid",
  overlay: "varOverlay",
  list: "varList",
  "boxed-list": "varBoxedList",
  numbered: "varNumbered",
  ranked: "varRanked",
};

// Lista sortowan pochodzi z warstwy zapytania - edytor NIE moze oferowac
// sortowania, ktorego zapytanie nie realizuje (tak powstal martwy "created_at").
const ORDER_BY = POST_LIST_ORDER_BY;
const ORDER_KEY: Record<(typeof ORDER_BY)[number], string> = {
  published_at: "obPublished",
  created_at: "obCreated",
  title: "obTitle",
  popular: "obPopular",
  random: "obRandom",
};

const POST_FORMATS = ["", "standard", "video", "audio", "gallery", "quote"] as const;
const FORMAT_KEY: Record<string, string> = {
  "": "fmtAll",
  standard: "fmtStandard",
  video: "fmtVideo",
  audio: "fmtAudio",
  gallery: "fmtGallery",
  quote: "fmtQuote",
};

// Odczyt tresci przechodzi przez kanoniczna koercje (`contentValue`), zeby
// edytor widzial DOKLADNIE te same wartosci co renderer.
function str(c: WidgetNode["content"], k: string, dflt = ""): string {
  const v = asStr(c[k]);
  return v === "" ? dflt : v;
}
function num(c: WidgetNode["content"], k: string, dflt: number): number {
  return asNum(c[k], dflt);
}

/**
 * Ustawienia karuzeli - WYDZIELONE do własnego komponentu, nie tylko dla
 * porządku.
 *
 * Wcześniej `autoplay` / `autoplayIntervalMs` były czytane na górze
 * `PostListEditor`, czyli także dla widgetu `post-list`, który karuzelą nie jest
 * i tych kluczy nigdy nie renderuje. Odczyt bez kontrolki to dokładnie ten sam
 * rodzaj kłamstwa, co kontrolka bez odczytu - panel "wiedział" o ustawieniu,
 * którego nie oferował. Teraz oba klucze są czytane wyłącznie tam, gdzie
 * istnieje ich kontrolka i ich konsument.
 */
function CarouselSection({
  c,
  setContent,
}: {
  c: WidgetNode["content"];
  setContent: (k: string, v: Json) => void;
}) {
  const { t } = useTranslation();
  const autoplay = carouselAutoplayEnabled(c);
  const autoplayIntervalMs = carouselAutoplayIntervalMs(c);
  return (
    <PanelSection
      id="content.postList.carouselTitle"
      title={t("builder.postListEditor.carouselTitle")}
    >
      <div className="space-y-2">
        <PropField
          label={t("builder.postListEditor.autoplay")}
          hint={t("builder.postListEditor.autoplayHint")}
        >
          <div className="flex h-8 items-center">
            <Switch
              checked={autoplay}
              onCheckedChange={(next) => setContent("autoplay", next)}
              aria-label={t("builder.postListEditor.autoplay")}
            />
          </div>
        </PropField>
        {autoplay && (
          <PropField label={t("builder.postListEditor.autoplayInterval")}>
            <ClampedNumberInput
              value={autoplayIntervalMs}
              min={CAROUSEL_AUTOPLAY_MIN_MS}
              max={CAROUSEL_AUTOPLAY_MAX_MS}
              step={500}
              allowEmpty
              onCommit={(next) =>
                setContent("autoplayIntervalMs", next ?? CAROUSEL_AUTOPLAY_DEFAULT_MS)
              }
              className="h-8 text-xs"
            />
          </PropField>
        )}
      </div>
    </PanelSection>
  );
}

/**
 * Grubości czcionki oferowane dla tytułu i zajawki (spójne z rated-list).
 *
 * `INHERIT` jest wartownikiem kontrolki, nie wartością treści: Radix Select nie
 * przyjmuje pustego stringa jako wartości pozycji (puste znaczy "brak wyboru"),
 * a w treści widgetu "grubość domyślna" to właśnie pusty string.
 */
const WEIGHT_INHERIT = "inherit";
const WEIGHT_OPTIONS: ReadonlyArray<string> = ["300", "400", "500", "600", "700", "800"];

export function PostListEditor({ c, lang, setContent, widgetType = "post-list" }: Props) {
  const { t } = useTranslation();
  const variant = postListVariant(c, widgetType);
  const uses = (field: PostListField) => postListVariantUses(widgetType, variant, field);
  const columns = num(c, "columns", 3);
  const limit = num(c, "limit", 6);
  const offset = num(c, "offset", 0);
  const orderBy = str(c, "orderBy", "published_at");
  const orderDir = str(c, "orderDir", "desc");
  const postFormat = str(c, "postFormat", "");
  const authorId = str(c, "authorId", "");
  const dateFrom = str(c, "dateFrom", "");
  const dateTo = str(c, "dateTo", "");
  const popularDays = num(c, "popularDays", 30);
  const uniqueOnPage = asBool(c["uniqueOnPage"], false);
  const mobileHScroll = asBool(c["mobileHorizontalScroll"], false);
  // Ustawienia autora pokazujemy WYLACZNIE dla wariantow, ktore rysuja byline
  // i dla ktorych zapytanie dociaga profil autora (jedna lista, wspoldzielona
  // z warstwa zapytania). Wczesniej pole wisialo w kazdym wariancie, a w
  // czesci z nich nie robilo nic.
  const supportsByline = postListVariantHasByline(variant);

  const categoriesCsv = str(c, "categoriesCsv", "");
  const excludeCategoriesCsv = str(c, "excludeCategoriesCsv", "");
  const tagsCsv = str(c, "tagsCsv", "");
  const excludeTagsCsv = str(c, "excludeTagsCsv", "");
  const includeIdsCsv = str(c, "includeIdsCsv", "");
  const excludeIdsCsv = str(c, "excludeIdsCsv", "");

  const { data: authors = [] } = useQuery({
    queryKey: ["post-list-authors"],
    staleTime: 60_000,
    queryFn: async () => {
      // No `email` here: the profiles column grant excludes it (PII); the
      // picker labels fall back to the public author slug.
      const { data } = await supabase
        .from("profiles")
        .select("id, display_name, slug")
        .order("display_name", { ascending: true });
      return (data ?? []) as { id: string; display_name: string | null; slug: string | null }[];
    },
  });

  const authorLabel = (a: { display_name: string | null; slug: string | null }) =>
    (a.display_name && a.display_name.trim()) || a.slug || "-";

  // Licznik i podgląd idą przez zapytanie widgetu, a nie przez własną kopię
  // filtrów - druga kopia rozjeżdżała się z tym, co widget naprawdę pokazuje.
  const count = useQuery({
    queryKey: [
      "post-list-editor-count",
      {
        categoriesCsv,
        excludeCategoriesCsv,
        tagsCsv,
        excludeTagsCsv,
        includeIdsCsv,
        excludeIdsCsv,
        postFormat,
        authorId,
        dateFrom,
        dateTo,
      },
    ],
    staleTime: 30_000,
    queryFn: () => fetchPostListMatchCount(c, lang),
  });

  return (
    <div className="space-y-2">
      {/* ── Display ─────────────────────────────────────────── */}
      <PanelSection id="content.postList.display" title={t("builder.postListEditor.display")}>
        <div className="grid grid-cols-2 gap-2">
          <PropField label={t("builder.postListEditor.variant")}>
            <Select value={variant} onValueChange={(v) => setContent("variant", v)}>
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {postListVariants(widgetType).map((o) => (
                  <SelectItem key={o} value={o} className="text-xs">
                    {t(`builder.postListEditor.${VARIANT_KEY[o]}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </PropField>
          {uses("columns") && (
            <PropField label={t("builder.postListEditor.columns")}>
              <ClampedNumberInput
                value={columns}
                min={1}
                max={6}
                allowEmpty
                onCommit={(next) => setContent("columns", next ?? 3)}
              />
            </PropField>
          )}
          {uses("imageAspect") && (
            <PropField label={t("builder.postListEditor.imageAspect")}>
              <Select
                value={str(c, "imageAspect", "4/3")}
                onValueChange={(v) => setContent("imageAspect", v)}
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="4/3" className="text-xs">
                    {t("builder.postListEditor.aspH43")}
                  </SelectItem>
                  <SelectItem value="3/4" className="text-xs">
                    {t("builder.postListEditor.aspV34")}
                  </SelectItem>
                  <SelectItem value="1/1" className="text-xs">
                    {t("builder.postListEditor.aspSq11")}
                  </SelectItem>
                  <SelectItem value="16/9" className="text-xs">
                    {t("builder.postListEditor.aspW169")}
                  </SelectItem>
                </SelectContent>
              </Select>
            </PropField>
          )}
        </div>
        <div className="mt-2 grid grid-cols-3 gap-2">
          {uses("cover") && (
            <PropField label={t("builder.postListEditor.showCover")}>
              <Select
                value={str(c, "showCover", "1") === "0" ? "0" : "1"}
                onValueChange={(v) => setContent("showCover", v)}
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="1" className="text-xs">
                    {t("builder.postListEditor.yes")}
                  </SelectItem>
                  <SelectItem value="0" className="text-xs">
                    {t("builder.postListEditor.no")}
                  </SelectItem>
                </SelectContent>
              </Select>
            </PropField>
          )}
          <PropField label={t("builder.postListEditor.showTitle")}>
            <Select
              value={str(c, "showTitle", "1") === "0" ? "0" : "1"}
              onValueChange={(v) => setContent("showTitle", v)}
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="1" className="text-xs">
                  {t("builder.postListEditor.yes")}
                </SelectItem>
                <SelectItem value="0" className="text-xs">
                  {t("builder.postListEditor.no")}
                </SelectItem>
              </SelectContent>
            </Select>
          </PropField>
          {uses("excerpt") && (
            <PropField label={t("builder.postListEditor.showExcerpt")}>
              <Select
                value={str(c, "showExcerpt", "1") === "0" ? "0" : "1"}
                onValueChange={(v) => setContent("showExcerpt", v)}
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="1" className="text-xs">
                    {t("builder.postListEditor.yes")}
                  </SelectItem>
                  <SelectItem value="0" className="text-xs">
                    {t("builder.postListEditor.no")}
                  </SelectItem>
                </SelectContent>
              </Select>
            </PropField>
          )}
          {/* Grubości: renderer honorował `titleWeight` / `excerptWeight` (mają
              pierwszeństwo nad typografią współdzieloną), ale panel nie dawał na
              nie kontrolki - jedyną drogą było ręczne grzebanie w treści. */}
          {(
            [
              ["titleWeight", "builder.postListEditor.titleWeight", "Grubość tytułu"],
              ["excerptWeight", "builder.postListEditor.excerptWeight", "Grubość opisu"],
            ] as const
          ).map(([key, i18nKey, fallback]) => (
            <PropField key={key} label={t(i18nKey, { defaultValue: fallback })}>
              <Select
                value={str(c, key, "") || WEIGHT_INHERIT}
                onValueChange={(v) => setContent(key, v === WEIGHT_INHERIT ? "" : v)}
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={WEIGHT_INHERIT} className="text-xs">
                    {t("builder.postListEditor.weightInherit")}
                  </SelectItem>
                  {WEIGHT_OPTIONS.map((weight) => (
                    <SelectItem key={weight} value={weight} className="text-xs">
                      {weight}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </PropField>
          ))}
        </div>
        {/* Autor: WSPÓLNA kontrolka (te same klucze i ten sam rezolwer, co
            slider, lista z oceną i metadane wpisu). Wcześniej post-lista miała
            własny trójstanowy select, który nie potrafił wyrazić „samo zdjęcie"
            ani zmienić rozmiaru bylinu. */}
        {supportsByline && (
          <div className="mt-2 space-y-1.5 border-t border-border/60 pt-2">
            <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
              {t("builder.postListEditor.authorDisplay")}
            </p>
            <p className="text-[9px] leading-snug text-muted-foreground/60">
              {t("builder.postListEditor.authorDisplayHint")}
            </p>
            <AuthorDisplayControl c={c} lang={lang} setContent={setContent} />
          </div>
        )}
        <DisplayLivePreview c={c} lang={lang} />
      </PanelSection>
      {/* anchor */}

      {/* ── Carousel ───────────────────────────────────────── */}
      {widgetType === "carousel" && <CarouselSection c={c} setContent={setContent} />}

      {/* ── Query ──────────────────────────────────────────── */}
      <PanelSection
        id="content.postList.queryFilters"
        title={t("builder.postListEditor.queryFilters")}
      >
        <div className="space-y-2">
          <PropField label={t("builder.postListEditor.catsInclude")}>
            <TaxonomyPicker
              mode="categories"
              value={categoriesCsv}
              onChange={(v) => setContent("categoriesCsv", v)}
            />
          </PropField>
          <PropField label={t("builder.postListEditor.catsExclude")}>
            <TaxonomyPicker
              mode="categories"
              value={excludeCategoriesCsv}
              onChange={(v) => setContent("excludeCategoriesCsv", v)}
              placeholder={t("builder.postListEditor.none")}
            />
          </PropField>
          <PropField label={t("builder.postListEditor.tagsInclude")}>
            <TaxonomyPicker
              mode="tags"
              value={tagsCsv}
              onChange={(v) => setContent("tagsCsv", v)}
            />
          </PropField>
          <PropField label={t("builder.postListEditor.tagsExclude")}>
            <TaxonomyPicker
              mode="tags"
              value={excludeTagsCsv}
              onChange={(v) => setContent("excludeTagsCsv", v)}
              placeholder={t("builder.postListEditor.none")}
            />
          </PropField>

          <div className="grid grid-cols-2 gap-2">
            <PropField label={t("builder.postListEditor.postFormat")}>
              <Select
                value={postFormat || "__all__"}
                onValueChange={(v) => setContent("postFormat", v === "__all__" ? "" : v)}
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {POST_FORMATS.map((o) => (
                    <SelectItem key={o || "__all__"} value={o || "__all__"} className="text-xs">
                      {t(`builder.postListEditor.${FORMAT_KEY[o]}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </PropField>
            <PropField label={t("builder.postListEditor.author")}>
              <Select
                value={authorId || "__all__"}
                onValueChange={(v) => setContent("authorId", v === "__all__" ? "" : v)}
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue placeholder={t("builder.postListEditor.allAuthors")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__all__" className="text-xs">
                    {t("builder.postListEditor.allAuthors")}
                  </SelectItem>
                  {authors.map((a) => (
                    <SelectItem key={a.id} value={a.id} className="text-xs">
                      {authorLabel(a)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </PropField>
          </div>

          <PropField
            label={t("builder.postListEditor.includeIds")}
            hint={t("builder.postListEditor.includeIdsHint")}
          >
            <PostListPicker
              ordered
              value={includeIdsCsv}
              lang={lang}
              onChange={(csv) => setContent("includeIdsCsv", csv)}
            />
          </PropField>
          <PropField label={t("builder.postListEditor.excludeIds")}>
            <PostListPicker
              value={excludeIdsCsv}
              lang={lang}
              onChange={(csv) => setContent("excludeIdsCsv", csv)}
            />
          </PropField>

          <div className="grid grid-cols-2 gap-2">
            <PropField label={t("builder.postListEditor.dateFrom")}>
              <AdminDatePicker value={dateFrom} onChange={(v) => setContent("dateFrom", v ?? "")} />
            </PropField>
            <PropField label={t("builder.postListEditor.dateTo")}>
              <AdminDatePicker value={dateTo} onChange={(v) => setContent("dateTo", v ?? "")} />
            </PropField>
          </div>
        </div>
      </PanelSection>

      {/* ── Behaviour ──────────────────────────────────────── */}
      <PanelSection
        id="content.postList.behaviour"
        title={t("builder.postListEditor.behaviour")}
        defaultOpen={false}
      >
        <div className="space-y-2">
          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={uniqueOnPage}
              onChange={(e) => setContent("uniqueOnPage", e.target.checked)}
              className="h-3.5 w-3.5"
            />
            <span>{t("builder.postListEditor.uniqueOnPage")}</span>
          </label>
          {uses("mobileScroll") && (
            <>
              <label className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={mobileHScroll}
                  onChange={(e) => setContent("mobileHorizontalScroll", e.target.checked)}
                  className="h-3.5 w-3.5"
                />
                <span>{t("builder.postListEditor.mobileScroll")}</span>
              </label>
              <div className="text-[10px] text-muted-foreground">
                {t("builder.postListEditor.mobileScrollHint")}
              </div>
            </>
          )}
        </div>
      </PanelSection>

      {/* ── Sort / paging ──────────────────────────────────── */}
      <PanelSection id="content.postList.sortPaging" title={t("builder.postListEditor.sortPaging")}>
        <div className="grid grid-cols-2 gap-2">
          <PropField label={t("builder.postListEditor.sortBy")}>
            <Select value={orderBy} onValueChange={(v) => setContent("orderBy", v)}>
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ORDER_BY.map((o) => (
                  <SelectItem key={o} value={o} className="text-xs">
                    {t(`builder.postListEditor.${ORDER_KEY[o]}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </PropField>
          <PropField label={t("builder.postListEditor.direction")}>
            <Select value={orderDir} onValueChange={(v) => setContent("orderDir", v)}>
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="desc" className="text-xs">
                  {t("builder.postListEditor.descending")}
                </SelectItem>
                <SelectItem value="asc" className="text-xs">
                  {t("builder.postListEditor.ascending")}
                </SelectItem>
              </SelectContent>
            </Select>
          </PropField>
          <PropField label={t("builder.postListEditor.limit")}>
            <ClampedNumberInput
              value={limit}
              min={1}
              max={100}
              allowEmpty
              onCommit={(next) => setContent("limit", next ?? 6)}
            />
          </PropField>
          <PropField label={t("builder.postListEditor.offset")}>
            <ClampedNumberInput
              value={offset}
              min={0}
              max={1000}
              allowEmpty
              onCommit={(next) => setContent("offset", next ?? 0)}
            />
          </PropField>
          {orderBy === "popular" && (
            <PropField label={t("builder.postListEditor.popularDays")}>
              <ClampedNumberInput
                value={popularDays}
                min={1}
                max={365}
                allowEmpty
                onCommit={(next) => setContent("popularDays", next ?? 30)}
              />
            </PropField>
          )}
        </div>
        <div className="mt-2 text-[10px] text-muted-foreground">
          {count.isError ? (
            <LoadFailed
              message={t("builder.postListEditor.countFailed")}
              onRetry={() => void count.refetch()}
            />
          ) : count.data === undefined ? (
            t("builder.postListEditor.counting")
          ) : (
            t("builder.postListEditor.matchCount", {
              count: count.data,
              lang: lang.toUpperCase(),
            })
          )}
        </div>
      </PanelSection>

      <PerPostThumbnailsSection c={c} lang={lang} setContent={setContent} widgetType={widgetType} />

      {/* Title / excerpt typography: managed only in the "Style" → Typography tab
          (single source of truth, works via `.cms-post-title` / `.cms-post-excerpt`).
          No duplicates here. */}

      {uses("numbering") && (
        <PanelSection
          id="content.postList.numberingTitle"
          title={t("builder.postListEditor.numberingTitle")}
        >
          <div className="grid grid-cols-2 gap-2">
            <PropField label={t("builder.postListEditor.sizePx")}>
              <ClampedNumberInput
                value={num(c, "indexSizePx", 52)}
                min={12}
                max={240}
                allowEmpty
                onCommit={(next) => setContent("indexSizePx", next ?? 52)}
              />
            </PropField>
            <PropField label={t("builder.postListEditor.weight")}>
              <Select
                value={str(c, "indexWeight", "800")}
                onValueChange={(v) => setContent("indexWeight", v)}
              >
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
            <PropField label={t("builder.postListEditor.hPosition")}>
              <Select
                value={str(c, "indexSide", "right")}
                onValueChange={(v) => setContent("indexSide", v)}
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="left">{t("builder.postListEditor.left")}</SelectItem>
                  <SelectItem value="right">{t("builder.postListEditor.right")}</SelectItem>
                </SelectContent>
              </Select>
            </PropField>
            <PropField label={t("builder.postListEditor.vPosition")}>
              <Select
                value={str(c, "indexVAlign", "top")}
                onValueChange={(v) => setContent("indexVAlign", v)}
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="top">{t("builder.postListEditor.vTop")}</SelectItem>
                  <SelectItem value="middle">{t("builder.postListEditor.vMiddle")}</SelectItem>
                  <SelectItem value="bottom">{t("builder.postListEditor.vBottom")}</SelectItem>
                </SelectContent>
              </Select>
            </PropField>
          </div>

          <div className="grid grid-cols-1 gap-3 mt-3 p-2.5 rounded-md border border-border/60 bg-muted/30">
            <PropField label={t("builder.postListEditor.colorLight")}>
              <ColorField
                value={str(c, "indexColor", "")}
                onChange={(v) => setContent("indexColor", v ?? "")}
              />
            </PropField>
            <PropField label={t("builder.postListEditor.colorDark")}>
              <ColorField
                value={str(c, "indexColorDark", "")}
                onChange={(v) => setContent("indexColorDark", v ?? "")}
              />
            </PropField>
          </div>
          <PropField
            label={t("builder.postListEditor.opacity", {
              pct: Math.round(
                (num(c, "indexOpacity", -1) < 0 ? 0.05 : num(c, "indexOpacity", 0.05)) * 100,
              ),
            })}
          >
            <Input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={num(c, "indexOpacity", -1) < 0 ? 0.05 : num(c, "indexOpacity", 0.05)}
              onChange={(e) => setContent("indexOpacity", Number(e.target.value))}
              className="h-6"
            />
          </PropField>
          <div className="mt-1 text-[10px] text-muted-foreground">
            {t("builder.postListEditor.opacityHint")}
          </div>
          <IndexColorPreview
            indexColor={str(c, "indexColor", "")}
            indexColorDark={str(c, "indexColorDark", "")}
            indexOpacity={num(c, "indexOpacity", -1)}
            indexSizePx={num(c, "indexSizePx", 52)}
            indexWeight={str(c, "indexWeight", "800")}
          />
        </PanelSection>
      )}
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────────────────
// Per-post thumbnail overrides
// ──────────────────────────────────────────────────────────────────────────────

function LoadFailed({ message, onRetry }: { message: string; onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <span role="alert" className="flex flex-wrap items-center gap-2 text-xs text-destructive">
      {message}
      <button type="button" onClick={onRetry} className="underline underline-offset-2">
        {t("builder.postListEditor.retry")}
      </button>
    </span>
  );
}

function PerPostThumbnailsSection({ c, lang, setContent, widgetType = "post-list" }: Props) {
  const { t } = useTranslation();
  const overrides = readThumbnailOverrides(c);
  // To samo zapytanie (i ten sam wpis cache) co widget na kanwie, więc panel
  // pokazuje dokładnie te wpisy, które widać obok - także przy sortowaniu po
  // popularności i losowym.
  const posts = useQuery(
    postListQueryOptions(c, lang, widgetType === "carousel" ? "carousel" : "list"),
  );
  const rows = (posts.data ?? []).slice(0, postListDisplayLimit(c));

  const updateOverride = (postId: string, url: string) => {
    const next = setThumbnailOverride(overrides, postId, url);
    setContent("thumbnailOverrides", next as unknown as import("@/lib/builder/types").Json);
  };

  const titleOf = (p: PostRow) =>
    (lang === "pl" ? p.title_pl : p.title_en) || p.title_pl || p.title_en || p.slug;

  const variant = postListVariant(c, widgetType);
  const isRanked = variant === "ranked";
  const byLabel = lang === "pl" ? "Autor" : "By";

  return (
    <PanelSection
      id="content.postList.rankPreview"
      title={
        isRanked
          ? t("builder.postListEditor.rankPreview")
          : t("builder.postListEditor.thumbOverrides")
      }
      defaultOpen={false}
    >
      <div className="space-y-3">
        <div className="text-[10px] text-muted-foreground">
          {isRanked ? t("builder.postListEditor.rankHint") : t("builder.postListEditor.thumbHint")}
        </div>
        {posts.isPending && (
          <div className="text-xs text-muted-foreground">{t("builder.postListEditor.loading")}</div>
        )}
        {posts.isError && (
          <LoadFailed
            message={t("builder.postListEditor.previewFailed")}
            onRetry={() => void posts.refetch()}
          />
        )}
        {posts.isSuccess && rows.length === 0 && (
          <div className="text-xs text-muted-foreground">{t("builder.postListEditor.noPosts")}</div>
        )}

        {isRanked &&
          rows.map((p, i) => {
            const authorName = p.author_display_name ?? "";
            const side = str(c, "indexSide", "right") === "left" ? "left" : "right";
            const vAlignRaw = str(c, "indexVAlign", "top");
            const vAlign = vAlignRaw === "middle" || vAlignRaw === "bottom" ? vAlignRaw : "top";
            const sizePx = (() => {
              const raw = c["indexSizePx"];
              const n = typeof raw === "number" ? raw : Number(raw);
              return Number.isFinite(n) && n > 0 ? n : 96;
            })();
            // Cap preview size so it fits the narrow sidebar without clipping.
            const previewSize = Math.min(sizePx, 64);
            const vStyle: React.CSSProperties =
              vAlign === "top"
                ? { top: "0.5rem", bottom: "auto" }
                : vAlign === "bottom"
                  ? { top: "auto", bottom: "0.5rem" }
                  : { top: "50%", transform: "translateY(-50%)" };
            return (
              <div
                key={p.id}
                className="relative isolate overflow-hidden rounded-md border border-border bg-card px-3 py-3"
              >
                <span
                  aria-hidden
                  className="pointer-events-none absolute font-display tabular-nums leading-none select-none"
                  style={
                    {
                      left: side === "left" ? "0.5rem" : "auto",
                      right: side === "right" ? "0.5rem" : "auto",
                      ...vStyle,
                      textAlign: side,
                      fontSize: `${previewSize}px`,
                      fontWeight: 800,
                      color: "rgb(250,147,70)",
                      opacity: 0.18,
                      zIndex: 0,
                    } as React.CSSProperties
                  }
                >
                  {String(i + 1).padStart(2, "0")}
                </span>
                <div className="relative z-10 w-full">
                  <div className="text-xs font-semibold leading-snug line-clamp-2">
                    {titleOf(p)}
                  </div>
                  {authorName && (
                    <div className="mt-1.5 text-[11px] text-muted-foreground">
                      <span className="opacity-70">{byLabel}</span>{" "}
                      <span className="font-medium text-foreground">{authorName}</span>
                    </div>
                  )}
                  <div className="mt-1 text-[10px] text-muted-foreground/70 truncate font-mono">
                    {p.slug}
                  </div>
                </div>
              </div>
            );
          })}

        {!isRanked &&
          rows.map((p) => {
            const current = overrides[p.id] || "";
            const preview = current || p.cover_image_url || "";
            return (
              <div key={p.id} className="rounded-md border border-border p-2 space-y-2">
                <div className="flex items-center gap-2">
                  <div className="relative w-14 aspect-[4/3] shrink-0 overflow-hidden rounded-sm bg-muted">
                    {preview && (
                      <img
                        src={preview}
                        alt=""
                        className="absolute inset-0 h-full w-full object-cover"
                      />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-medium truncate">{titleOf(p)}</div>
                    <div className="text-[10px] text-muted-foreground truncate font-mono">
                      {p.slug}
                    </div>
                  </div>
                </div>
                <ImageSlot
                  label={t("builder.postListEditor.thumbLabel")}
                  icon={<ImageIcon className="w-3 h-3" />}
                  value={current}
                  onChange={(v) => updateOverride(p.id, v)}
                  hint={
                    current
                      ? t("builder.postListEditor.thumbActive")
                      : t("builder.postListEditor.thumbEmpty")
                  }
                />
              </div>
            );
          })}
      </div>
    </PanelSection>
  );
}
