// Organism: Mega menu editor - trigger + columns (links/category/featured).
import { toJson } from "@/lib/builder/types";
import { useQuery } from "@tanstack/react-query";
import type { WidgetNode, Json } from "@/lib/builder/types";
import { Input } from "@/components/ui/input";
import { AdminColorPicker } from "@/components/admin/blocks/AdminColorPicker";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import { Image as ImageIcon } from "@/lib/lucide-shim";
import { supabase } from "@/integrations/supabase/client";
import { PropField, ItemFrame, NumberInput, FocalPointPicker } from "../../atoms";
import { ClampedNumberInput } from "../../atoms/ClampedNumberInput";
import { ListShell } from "./ListShell";
import { ImageSlot } from "./ImageSlot";
import { PagePicker } from "./PagePicker";
import { itemsOf, type Item } from "./shared";
import { MEGA_MENU_ICON_NAMES } from "@/lib/megaMenu/showcaseIcons";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-builder";

interface Props {
  c: WidgetNode["content"];
  lang: "pl" | "en";
  setContent: (k: string, v: Json) => void;
}

const str = (v: unknown): string => (typeof v === "string" ? v : "");

export function MegaMenuEditor({ c, lang, setContent }: Props) {
  const { t } = useTranslation();
  const columns = itemsOf(c, "columns");
  const updateCols = (next: Item[]): void => setContent("columns", toJson(next));
  const triggerOn = (str(c.triggerOn) || "hover") as "hover" | "click";
  const width = (str(c.width) || "container") as "container" | "fluid" | "fixed";
  const widthPx = typeof c.widthPx === "number" ? c.widthPx : 1140;
  const layout = (str(c.layout) || "classic") as "classic" | "showcase";

  return (
    <div className="space-y-3">
      <PropField label={t("builder.megaMenuEditor.triggerLabel", { lang: lang.toUpperCase() })}>
        <Input
          value={str(c[`trigger_${lang}`])}
          onChange={(e) => setContent(`trigger_${lang}`, e.target.value)}
          className="h-8 text-xs"
          placeholder={lang === "pl" ? "Produkty" : "Products"}
        />
      </PropField>
      <PropField label={t("builder.megaMenuEditor.labelUrl")}>
        <Input
          value={str(c.href)}
          onChange={(e) => setContent("href", e.target.value)}
          className="h-8 text-xs"
          placeholder={t("builder.megaMenuEditor.labelUrlPh")}
        />
      </PropField>
      <div className="grid grid-cols-2 gap-2">
        <PropField label={t("builder.megaMenuEditor.opening")}>
          <Select value={triggerOn} onValueChange={(v) => setContent("triggerOn", v)}>
            <SelectTrigger className="h-8 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="hover">{t("builder.megaMenuEditor.openHover")}</SelectItem>
              <SelectItem value="click">{t("builder.megaMenuEditor.openClick")}</SelectItem>
            </SelectContent>
          </Select>
        </PropField>
        <PropField label={t("builder.megaMenuEditor.panelWidth")}>
          <Select value={width} onValueChange={(v) => setContent("width", v)}>
            <SelectTrigger className="h-8 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="container">
                {t("builder.megaMenuEditor.widthContainer")}
              </SelectItem>
              <SelectItem value="fluid">{t("builder.megaMenuEditor.widthFluid")}</SelectItem>
              <SelectItem value="fixed">{t("builder.megaMenuEditor.widthFixed")}</SelectItem>
            </SelectContent>
          </Select>
        </PropField>
      </div>
      <PropField label={t("builder.megaMenuEditor.layout")}>
        <Select value={layout} onValueChange={(v) => setContent("layout", v)}>
          <SelectTrigger className="h-8 text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="classic">{t("builder.megaMenuEditor.layoutClassic")}</SelectItem>
            <SelectItem value="showcase">{t("builder.megaMenuEditor.layoutShowcase")}</SelectItem>
          </SelectContent>
        </Select>
        <p className="mt-1 text-[11px] text-muted-foreground">
          {t("builder.megaMenuEditor.layoutHint")}
        </p>
      </PropField>
      {width === "fixed" && (
        <PropField label={t("builder.megaMenuEditor.widthPx")}>
          <NumberInput
            value={widthPx}
            min={320}
            max={1920}
            step={20}
            onChange={(n) => setContent("widthPx", typeof n === "number" ? n : 1140)}
          />
        </PropField>
      )}

      <ListShell
        title={t("builder.megaMenuEditor.columns")}
        items={columns}
        onAdd={() =>
          updateCols([
            ...columns,
            {
              title_pl: "Nowa kolumna",
              title_en: "New column",
              links: [{ label_pl: "Nowy link", label_en: "New link", href: "#" }],
            },
          ])
        }
      >
        <div className="space-y-2">
          {columns.map((col, i) => (
            <ColumnEditor
              key={i}
              col={col}
              lang={lang}
              onChange={(next) => updateCols(columns.map((x, j) => (j === i ? next : x)))}
              onRemove={() => updateCols(columns.filter((_, j) => j !== i))}
              index={i}
            />
          ))}
        </div>
      </ListShell>
    </div>
  );
}

function ColumnEditor({
  col,
  lang,
  onChange,
  onRemove,
  index,
}: {
  col: Item;
  lang: "pl" | "en";
  onChange: (next: Item) => void;
  onRemove: () => void;
  index: number;
}) {
  const { t } = useTranslation();
  const links = Array.isArray(col.links) ? (col.links as Item[]) : [];
  const featured = (col.featured ?? null) as Item | null;
  const set = (k: string, v: unknown): void => onChange({ ...col, [k]: toJson(v) });
  const updateLinks = (next: Item[]): void => set("links", next);

  // Jak `MegaMenu`: każdy rodzaj inny niż „category" to kolumna linków.
  // Nieznany rodzaj (stary/importowany zapis) nie może zostawić kolumny bez
  // żadnych pól.
  const kind: "links" | "category" = str(col.kind) === "category" ? "category" : "links";

  return (
    <ItemFrame
      title={t("builder.megaMenuEditor.columnTitle", { n: index + 1 })}
      onRemove={onRemove}
    >
      <PropField label={t("builder.megaMenuEditor.columnType")}>
        <Select value={kind} onValueChange={(v) => set("kind", v)}>
          <SelectTrigger className="h-8 text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="links">{t("builder.megaMenuEditor.typeLinks")}</SelectItem>
            <SelectItem value="category">{t("builder.megaMenuEditor.typeCategory")}</SelectItem>
          </SelectContent>
        </Select>
      </PropField>

      <PropField label={t("builder.megaMenuEditor.columnHeading", { lang: lang.toUpperCase() })}>
        <Input
          value={str(col[`title_${lang}`])}
          onChange={(e) => set(`title_${lang}`, e.target.value)}
          className="h-8 text-xs"
          placeholder={
            kind === "category"
              ? lang === "pl"
                ? "(zostaw puste = nazwa kategorii)"
                : "(empty = category name)"
              : ""
          }
        />
      </PropField>

      <PropField label={t("builder.megaMenuEditor.headerLink")}>
        <PagePicker
          value={str(col.href) || undefined}
          onChange={(v) => set("href", v ?? "")}
          lang={lang}
        />
        <Input
          value={str(col.href)}
          onChange={(e) => set("href", e.target.value)}
          className="h-7 text-xs mt-1"
          placeholder={lang === "pl" ? "lub własny URL (np. /o-nas)" : "or custom URL"}
        />
      </PropField>

      {kind === "category" && (
        <CategoryColumnFields
          slug={str(col.categorySlug)}
          // Ta sama klamra co w `MegaMenu` (1-8, domyślnie 4; liczba w napisie
          // z importu też się liczy).
          postCount={Math.min(Math.max(Number(col.postCount) || 4, 1), 8)}
          viewAllHref={str(col.viewAllHref)}
          onSlug={(v) => set("categorySlug", v)}
          onCount={(n) => set("postCount", n)}
          onViewAll={(v) => set("viewAllHref", v)}
        />
      )}

      {kind === "links" && (
        <>
          <div className="space-y-1">
            <div className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
              {t("builder.megaMenuEditor.links")}
            </div>
            {links.map((l, i) => (
              <div key={i} className="rounded-md border border-border p-2 space-y-1">
                <div className="grid grid-cols-2 gap-1">
                  <Input
                    aria-label={t("builder.megaMenuEditor.linkLabel", { lang: lang.toUpperCase() })}
                    placeholder={t("builder.megaMenuEditor.linkLabel", {
                      lang: lang.toUpperCase(),
                    })}
                    value={str(l[`label_${lang}`])}
                    onChange={(e) =>
                      updateLinks(
                        links.map((x, j) =>
                          j === i ? { ...x, [`label_${lang}`]: e.target.value } : x,
                        ),
                      )
                    }
                    className="h-7 text-xs"
                  />
                  <Input
                    placeholder="URL"
                    value={str(l.href)}
                    onChange={(e) =>
                      updateLinks(
                        links.map((x, j) => (j === i ? { ...x, href: e.target.value } : x)),
                      )
                    }
                    className="h-7 text-xs"
                  />
                </div>
                <Select
                  value={str(l.icon) || "none"}
                  onValueChange={(v) =>
                    updateLinks(
                      links.map((x, j) => (j === i ? { ...x, icon: v === "none" ? "" : v } : x)),
                    )
                  }
                >
                  <SelectTrigger className="h-7 text-xs">
                    <SelectValue placeholder={t("builder.megaMenuEditor.icon")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">{t("builder.megaMenuEditor.none")}</SelectItem>
                    {MEGA_MENU_ICON_NAMES.map((n) => (
                      <SelectItem key={n} value={n}>
                        {t(`builder.megaMenuEditor.icons.${n}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Input
                  placeholder={lang === "pl" ? "Opis (opcjonalnie)" : "Description (optional)"}
                  value={str(l[`desc_${lang}`])}
                  onChange={(e) =>
                    updateLinks(
                      links.map((x, j) =>
                        j === i ? { ...x, [`desc_${lang}`]: e.target.value } : x,
                      ),
                    )
                  }
                  className="h-7 text-xs"
                />
                <button
                  type="button"
                  className="text-[11px] text-destructive hover:underline"
                  onClick={() => updateLinks(links.filter((_, j) => j !== i))}
                >
                  {t("builder.megaMenuEditor.removeLink")}
                </button>
              </div>
            ))}
            <button
              type="button"
              className="text-xs text-brand hover:underline"
              onClick={() =>
                updateLinks([...links, { label_pl: "Nowy link", label_en: "New link", href: "#" }])
              }
            >
              {t("builder.megaMenuEditor.addLink")}
            </button>
          </div>

          <div className="space-y-1 pt-2 border-t border-border">
            <div className="flex items-center justify-between">
              <div className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                {t("builder.megaMenuEditor.featuredCard")}
              </div>
              {featured ? (
                <button
                  type="button"
                  className="text-[11px] text-destructive hover:underline"
                  onClick={() => set("featured", null)}
                >
                  {t("builder.megaMenuEditor.remove")}
                </button>
              ) : (
                <button
                  type="button"
                  className="text-[11px] text-brand hover:underline"
                  onClick={() => set("featured", { title_pl: "Tytuł", title_en: "Title" })}
                >
                  {t("builder.megaMenuEditor.add")}
                </button>
              )}
            </div>
            {featured && (
              <div className="rounded-md border border-border p-2 space-y-2">
                <ImageSlot
                  label={t("builder.megaMenuEditor.image")}
                  icon={<ImageIcon className="w-4 h-4" />}
                  value={str(featured.image)}
                  onChange={(v) => set("featured", { ...featured, image: v })}
                />
                {/* Focal point picker: drag to choose the visible center on every crop. */}
                <PropField label={t("builder.megaMenuEditor.focalPoint")}>
                  <FocalPointPicker
                    image={str(featured.image)}
                    x={typeof featured.focalX === "number" ? featured.focalX : 50}
                    y={typeof featured.focalY === "number" ? featured.focalY : 50}
                    aspectCls={aspectClassFor(str(featured.aspectRatio) || "16/10")}
                    placeholderColor={str(featured.placeholderColor) || undefined}
                    onChange={(x, y) => set("featured", { ...featured, focalX: x, focalY: y })}
                  />
                  <div className="grid grid-cols-2 gap-1 mt-1">
                    <ClampedNumberInput
                      value={typeof featured.focalX === "number" ? featured.focalX : 50}
                      min={0}
                      max={100}
                      allowEmpty
                      onCommit={(next) => set("featured", { ...featured, focalX: next ?? 50 })}
                      ariaLabel="X (%)"
                    />
                    <ClampedNumberInput
                      value={typeof featured.focalY === "number" ? featured.focalY : 50}
                      min={0}
                      max={100}
                      allowEmpty
                      onCommit={(next) => set("featured", { ...featured, focalY: next ?? 50 })}
                      ariaLabel="Y (%)"
                    />
                  </div>
                </PropField>
                <div className="grid grid-cols-2 gap-1">
                  <PropField label={t("builder.megaMenuEditor.aspect")}>
                    <Select
                      value={str(featured.aspectRatio) || "16/10"}
                      onValueChange={(v) => set("featured", { ...featured, aspectRatio: v })}
                    >
                      <SelectTrigger className="h-7 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="16/10">16:10</SelectItem>
                        <SelectItem value="16/9">16:9</SelectItem>
                        <SelectItem value="4/3">4:3</SelectItem>
                        <SelectItem value="1/1">1:1</SelectItem>
                        <SelectItem value="3/4">3:4</SelectItem>
                      </SelectContent>
                    </Select>
                  </PropField>
                  <PropField label={t("builder.megaMenuEditor.placeholderBg")}>
                    <AdminColorPicker
                      value={str(featured.placeholderColor) || "#e5e7eb"}
                      onChange={(v) =>
                        set("featured", { ...featured, placeholderColor: v ?? "#e5e7eb" })
                      }
                      allowTransparent={false}
                      allowReset={false}
                    />
                  </PropField>
                </div>
                <Input
                  placeholder={t("builder.megaMenuEditor.titlePh", { lang: lang.toUpperCase() })}
                  value={str(featured[`title_${lang}`])}
                  onChange={(e) =>
                    set("featured", { ...featured, [`title_${lang}`]: e.target.value })
                  }
                  className="h-7 text-xs"
                />
                <Textarea
                  placeholder={t("builder.megaMenuEditor.descPh", { lang: lang.toUpperCase() })}
                  rows={2}
                  value={str(featured[`excerpt_${lang}`])}
                  onChange={(e) =>
                    set("featured", { ...featured, [`excerpt_${lang}`]: e.target.value })
                  }
                  className="text-xs"
                />
                <div className="grid grid-cols-2 gap-1">
                  <Input
                    placeholder="URL"
                    value={str(featured.href)}
                    onChange={(e) => set("featured", { ...featured, href: e.target.value })}
                    className="h-7 text-xs"
                  />
                  <Input
                    placeholder={`CTA ${lang.toUpperCase()}`}
                    value={str(featured[`cta_${lang}`])}
                    onChange={(e) =>
                      set("featured", { ...featured, [`cta_${lang}`]: e.target.value })
                    }
                    className="h-7 text-xs"
                  />
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </ItemFrame>
  );
}

function CategoryColumnFields({
  slug,
  postCount,
  viewAllHref,
  onSlug,
  onCount,
  onViewAll,
}: {
  slug: string;
  postCount: number;
  viewAllHref: string;
  onSlug: (v: string) => void;
  onCount: (n: number) => void;
  onViewAll: (v: string) => void;
}) {
  const { t } = useTranslation();
  const { data: cats = [] } = useQuery({
    queryKey: ["mega-menu-cats"],
    staleTime: 60_000,
    queryFn: async () => {
      const { data } = await supabase.from("categories").select("slug, name_pl").order("name_pl");
      return (data ?? []) as Array<{ slug: string; name_pl: string }>;
    },
  });
  return (
    <div className="space-y-2 rounded-md border border-dashed border-border p-2 bg-muted/30">
      <PropField label={t("builder.megaMenuEditor.category")}>
        <Select value={slug || "__none"} onValueChange={(v) => onSlug(v === "__none" ? "" : v)}>
          <SelectTrigger className="h-8 text-xs">
            <SelectValue placeholder={t("builder.megaMenuEditor.choose")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__none">{t("builder.megaMenuEditor.none")}</SelectItem>
            {cats.map((c) => (
              <SelectItem key={c.slug} value={c.slug}>
                {c.name_pl}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </PropField>
      <div className="grid grid-cols-2 gap-2">
        <PropField label={t("builder.megaMenuEditor.postCount")}>
          <NumberInput
            value={postCount}
            min={1}
            max={8}
            step={1}
            onChange={(n) => onCount(typeof n === "number" ? n : 4)}
          />
        </PropField>
        <PropField label={t("builder.megaMenuEditor.viewAllLink")}>
          <Input
            value={viewAllHref}
            onChange={(e) => onViewAll(e.target.value)}
            className="h-8 text-xs"
            placeholder={slug ? `/category/${slug}` : "/category/..."}
          />
        </PropField>
      </div>
    </div>
  );
}

function aspectClassFor(r: string): string {
  if (r === "16/9") return "aspect-[16/9]";
  if (r === "4/3") return "aspect-[4/3]";
  if (r === "1/1") return "aspect-square";
  if (r === "3/4") return "aspect-[3/4]";
  return "aspect-[16/10]";
}
