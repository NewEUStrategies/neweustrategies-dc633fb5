import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import type { Block, BlockStyle, BlocksDoc } from "@/lib/blocks/types";
import { BLOCK_SPECS, type BlockSpec } from "@/lib/blocks/registry";
import { BlockListView } from "./molecules/BlockListView";
import { ChevronLeft, ChevronRight, FileText, Pencil } from "@/lib/lucide-shim";
import "@/lib/i18n-admin-blocks";

interface Props {
  doc: BlocksDoc;
  activeBlock: Block | null;
  activeId: string | null;
  onSelect: (id: string | null) => void;
  onChangeBlock: (next: Block) => void;
  /** Zaznaczenie wielokrotne (dzielone z kanwą) - konsumuje List View. */
  selectedIds: readonly string[];
  onSelectedIdsChange: (ids: readonly string[]) => void;
  /** Zmiana kolejności bloków top-level z poziomu List View (DnD). */
  onReorder: (fromIdx: number, toIdx: number) => void;
  documentPane: React.ReactNode;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
}

export function BlockSidebar({
  doc,
  activeBlock,
  activeId,
  onSelect,
  onChangeBlock,
  selectedIds,
  onSelectedIdsChange,
  onReorder,
  documentPane,
  collapsed,
  onToggleCollapse,
}: Props) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<"block" | "document">("document");

  // Zaznaczenie bloku W KANWIE (przejście z „nic” na blok) przełącza panel na
  // zakładkę „Blok” - redaktor klika blok, żeby ustawić mu metadane.
  // Przełączenie dzieje się w renderze (wzorzec „stan z poprzedniego propsa”),
  // więc nie ma klatki z listą dokumentu ani efektu. Wybór z LISTY dokumentu
  // zakładki nie rusza: lista jest jedyną drogą do bloków w kontenerach i nie
  // może znikać spod kursora. Zmiana bloku na INNY blok też jej nie rusza.
  const [pickedInList, setPickedInList] = useState(false);
  const hasBlock = activeBlock !== null;
  const [hadBlock, setHadBlock] = useState(hasBlock);
  if (hasBlock !== hadBlock) {
    setHadBlock(hasBlock);
    if (hasBlock && !pickedInList) setTab("block");
  }
  if (pickedInList) setPickedInList(false);

  const selectFromList = (id: string | null) => {
    setPickedInList(id !== null);
    onSelect(id);
  };

  // Bez bloku inspektor nie ma czego pokazać - panel stoi na dokumencie.
  const effectiveTab = activeBlock ? tab : "document";

  const expandTo = (nextTab: "block" | "document") => {
    setTab(nextTab);
    onToggleCollapse?.();
  };

  return (
    <TooltipProvider delayDuration={200}>
      {collapsed ? (
        <div className="h-full flex flex-col items-center py-2 gap-2">
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={onToggleCollapse}
                className="flex items-center justify-center w-8 h-8 rounded-md hover:bg-muted/60 text-muted-foreground transition-colors"
                aria-label={t("blocks.sidebar.expand")}
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            </TooltipTrigger>
            <TooltipContent side="left">{t("blocks.sidebar.expand")}</TooltipContent>
          </Tooltip>

          <div className="w-6 h-px bg-border" />

          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={() => expandTo("block")}
                disabled={!activeBlock}
                className={cn(
                  "flex items-center justify-center w-8 h-8 rounded-md transition-colors",
                  activeBlock
                    ? "hover:bg-muted/60 text-muted-foreground"
                    : "text-muted-foreground/30 cursor-not-allowed",
                )}
                aria-label={t("blocks.sidebar.block")}
              >
                <Pencil className="w-4 h-4" />
              </button>
            </TooltipTrigger>
            <TooltipContent side="left">{t("blocks.sidebar.block")}</TooltipContent>
          </Tooltip>

          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={() => expandTo("document")}
                className="flex items-center justify-center w-8 h-8 rounded-md hover:bg-muted/60 text-muted-foreground transition-colors"
                aria-label={t("blocks.sidebar.document")}
              >
                <FileText className="w-4 h-4" />
              </button>
            </TooltipTrigger>
            <TooltipContent side="left">{t("blocks.sidebar.document")}</TooltipContent>
          </Tooltip>
        </div>
      ) : (
        <Tabs
          value={effectiveTab}
          onValueChange={(v) => setTab(v as "block" | "document")}
          className="h-full flex flex-col min-h-0"
        >
          <div className="flex items-center justify-between m-3 mb-0">
            <TabsList className="grid grid-cols-2 flex-1">
              <TabsTrigger value="block" disabled={!activeBlock}>
                {t("blocks.sidebar.block")}
              </TabsTrigger>
              <TabsTrigger value="document">{t("blocks.sidebar.document")}</TabsTrigger>
            </TabsList>
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={onToggleCollapse}
                  className="ml-2 flex items-center justify-center w-8 h-8 rounded-md hover:bg-muted/60 text-muted-foreground transition-colors shrink-0"
                  aria-label={t("blocks.sidebar.collapse")}
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="left">{t("blocks.sidebar.collapse")}</TooltipContent>
            </Tooltip>
          </div>

          <TabsContent value="block" className="flex-1 overflow-y-auto p-3 space-y-3 mt-0">
            {/* Zakładka „Blok” jest aktywna wyłącznie z blokiem (`effectiveTab`). */}
            {activeBlock ? <BlockSettings block={activeBlock} onChange={onChangeBlock} /> : null}
          </TabsContent>

          <TabsContent value="document" className="flex-1 overflow-y-auto p-3 space-y-4 mt-0">
            {/* Zachęta stoi tam, gdzie redaktor JEST bez zaznaczenia - obok
                wyłączonej zakładki „Blok”, którą tłumaczy. */}
            {activeBlock ? null : (
              <p className="text-xs text-muted-foreground italic">
                {t("blocks.sidebar.selectBlock")}
              </p>
            )}
            <BlockListView
              doc={doc}
              activeId={activeId}
              selectedIds={selectedIds}
              onSelect={selectFromList}
              onSelectedIdsChange={onSelectedIdsChange}
              onReorder={onReorder}
            />
            <div className="pt-2 border-t border-border">{documentPane}</div>
          </TabsContent>
        </Tabs>
      )}
    </TooltipProvider>
  );
}

type AlignValue = NonNullable<BlockStyle["align"]>;

/** Górna granica odstępu - ta sama co `BlockStyleSchema` (`schema.ts`: int, 0..400). */
const MARGIN_MAX = 400;

/**
 * Wartość pola odstępu w kształcie, który przyjmie schemat dokumentu: pusty
 * napis (i nie-liczba) to BRAK odstępu, reszta jest zaokrąglana do liczby
 * całkowitej i klamrowana do 0..400. `min`/`max` na `<input type="number">`
 * to walidacja FORMULARZA, którego tu nie ma - bez klamry wartość spoza
 * zakresu wywracała walidację całego dokumentu, a tryb ratunkowy
 * `safeParseBlocks` zrzucał blok z opublikowanej strony.
 */
function toMarginValue(raw: string): number | undefined {
  if (raw.trim() === "") return undefined;
  const n = Number(raw);
  if (!Number.isFinite(n)) return undefined;
  return Math.min(MARGIN_MAX, Math.max(0, Math.round(n)));
}

// Block types with dedicated, hand-built inspector controls below. Every other
// block type still gets the shared Layout section (align/spacing/visibility)
// plus a "edited in the canvas" hint, so unconfigured blocks no longer look
// broken with a lone alignment select.
const HANDLED_TYPES = new Set([
  "heading",
  "image",
  "list",
  "quote",
  "embed",
  "video",
  "callout",
  "button",
  "separator",
  "code",
  "html",
]);

function BlockSettings({ block, onChange }: { block: Block; onChange: (n: Block) => void }) {
  const { t, i18n } = useTranslation();
  // Typ spoza rejestru (dokument z nowszej wersji edytora) nie może wywrócić
  // panelu - lista dokumentu pokazuje taki blok, więc da się go zaznaczyć.
  const spec: BlockSpec | undefined = BLOCK_SPECS[block.type];
  const Icon = spec?.icon;
  // Nazwa typu przez słownik - tak samo jak lista dokumentu, inserter i kanwa.
  const typeLabel = spec ? t(`blocks.types.${block.type}`) : block.type;
  // Opis z rejestru jest napisany WYŁĄCZNIE po polsku (bez kluczy słownika),
  // więc w panelu w innym języku znika, zamiast pokazywać polskie zdanie.
  const showDescription = Boolean(spec) && (i18n.resolvedLanguage ?? i18n.language) === "pl";

  const set = (key: string, value: string | number | boolean) => {
    onChange({ ...block, data: { ...block.data, [key]: value } });
  };

  const setStyle = (key: keyof BlockStyle, value: number | boolean | undefined) => {
    onChange({ ...block, style: { ...block.style, [key]: value } });
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 pb-2 border-b border-border">
        {Icon ? <Icon className="w-4 h-4 text-muted-foreground" /> : null}
        <div>
          <h3 className="text-sm font-semibold">{typeLabel}</h3>
          {showDescription ? (
            <p className="text-[10px] text-muted-foreground">{spec?.description}</p>
          ) : null}
        </div>
      </div>

      {!HANDLED_TYPES.has(block.type) && (
        <p className="text-[11px] text-muted-foreground italic">{t("blocks.sidebar.canvasEdit")}</p>
      )}

      {block.type === "heading" && (
        <>
          <div>
            <Label className="text-xs">{t("blocks.settings.level")}</Label>
            <Select
              value={String(block.data.level ?? 2)}
              onValueChange={(v) => set("level", Number(v))}
            >
              <SelectTrigger aria-label={t("blocks.settings.level")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="2">H2</SelectItem>
                <SelectItem value="3">H3</SelectItem>
                <SelectItem value="4">H4</SelectItem>
                <SelectItem value="5">H5</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label className="text-xs">{t("blocks.settings.anchor")}</Label>
            <Input
              aria-label={t("blocks.settings.anchor")}
              value={String(block.data.anchor ?? "")}
              onChange={(e) => set("anchor", e.target.value)}
              placeholder={t("blocks.settings.anchorPh")}
            />
          </div>
        </>
      )}

      {block.type === "image" && (
        <>
          <div>
            <Label className="text-xs">{t("blocks.settings.imageUrl")}</Label>
            <Input
              aria-label={t("blocks.settings.imageUrl")}
              value={String(block.data.url ?? "")}
              onChange={(e) => set("url", e.target.value)}
              placeholder={t("blocks.settings.urlPh")}
            />
          </div>
          <div>
            <Label className="text-xs">{t("blocks.settings.alt")}</Label>
            <Input
              aria-label={t("blocks.settings.alt")}
              value={String(block.data.alt ?? "")}
              onChange={(e) => set("alt", e.target.value)}
              placeholder={t("blocks.settings.altPh")}
            />
          </div>
          <div>
            <Label className="text-xs">{t("blocks.settings.link")}</Label>
            <Input
              aria-label={t("blocks.settings.link")}
              value={String(block.data.href ?? "")}
              onChange={(e) => set("href", e.target.value)}
              placeholder={t("blocks.settings.urlPh")}
            />
          </div>
        </>
      )}

      {block.type === "list" && (
        <div>
          <Label className="text-xs">{t("blocks.settings.listType")}</Label>
          <Select
            value={block.data.ordered ? "ordered" : "unordered"}
            onValueChange={(v) => set("ordered", v === "ordered")}
          >
            <SelectTrigger aria-label={t("blocks.settings.listType")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="unordered">{t("blocks.settings.listUnordered")}</SelectItem>
              <SelectItem value="ordered">{t("blocks.settings.listOrdered")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
      )}

      {block.type === "quote" && (
        <div>
          <Label className="text-xs">{t("blocks.settings.cite")}</Label>
          <Input
            aria-label={t("blocks.settings.cite")}
            value={String(block.data.cite ?? "")}
            onChange={(e) => set("cite", e.target.value)}
            placeholder={t("blocks.settings.citePh")}
          />
        </div>
      )}

      {block.type === "embed" && (
        <div>
          <Label className="text-xs">{t("blocks.settings.embedUrl")}</Label>
          <Input
            aria-label={t("blocks.settings.embedUrl")}
            value={String(block.data.url ?? "")}
            onChange={(e) => set("url", e.target.value)}
            placeholder={t("blocks.settings.embedUrlPh")}
          />
        </div>
      )}

      {block.type === "video" && (
        <>
          <div>
            <Label className="text-xs">{t("blocks.settings.fileUrl")}</Label>
            <Input
              aria-label={t("blocks.settings.fileUrl")}
              value={String(block.data.url ?? "")}
              onChange={(e) => set("url", e.target.value)}
              placeholder={t("blocks.settings.fileUrlPh")}
            />
          </div>
          <div>
            <Label className="text-xs">{t("blocks.settings.poster")}</Label>
            <Input
              aria-label={t("blocks.settings.poster")}
              value={String(block.data.poster ?? "")}
              onChange={(e) => set("poster", e.target.value)}
              placeholder={t("blocks.settings.posterPh")}
            />
          </div>
        </>
      )}

      {block.type === "callout" && (
        <div>
          <Label className="text-xs">{t("blocks.settings.variant")}</Label>
          <Select
            value={String(block.data.variant ?? "info")}
            onValueChange={(v) => set("variant", v)}
          >
            <SelectTrigger aria-label={t("blocks.settings.variant")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="info">{t("blocks.settings.calloutInfo")}</SelectItem>
              <SelectItem value="warning">{t("blocks.settings.calloutWarning")}</SelectItem>
              <SelectItem value="success">{t("blocks.settings.calloutSuccess")}</SelectItem>
              <SelectItem value="danger">{t("blocks.settings.calloutDanger")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
      )}

      {block.type === "button" && (
        <>
          <div>
            <Label className="text-xs">{t("blocks.settings.label")}</Label>
            <Input
              aria-label={t("blocks.settings.label")}
              value={String(block.data.label ?? "")}
              onChange={(e) => set("label", e.target.value)}
            />
          </div>
          <div>
            <Label className="text-xs">{t("blocks.settings.href")}</Label>
            <Input
              aria-label={t("blocks.settings.href")}
              value={String(block.data.href ?? "")}
              onChange={(e) => set("href", e.target.value)}
              placeholder={t("blocks.settings.urlPh")}
            />
          </div>
          <div>
            <Label className="text-xs">{t("blocks.settings.variant")}</Label>
            <Select
              value={String(block.data.variant ?? "default")}
              onValueChange={(v) => set("variant", v)}
            >
              <SelectTrigger aria-label={t("blocks.settings.variant")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="default">{t("blocks.settings.buttonFilled")}</SelectItem>
                <SelectItem value="outline">{t("blocks.settings.buttonOutline")}</SelectItem>
                <SelectItem value="ghost">{t("blocks.settings.buttonGhost")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </>
      )}

      {block.type === "separator" && (
        <div>
          <Label className="text-xs">{t("blocks.settings.variant")}</Label>
          <Select
            value={String(block.data.variant ?? "line")}
            onValueChange={(v) => set("variant", v)}
          >
            <SelectTrigger aria-label={t("blocks.settings.variant")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="line">{t("blocks.settings.sepLine")}</SelectItem>
              <SelectItem value="wide">{t("blocks.settings.sepGradient")}</SelectItem>
              <SelectItem value="dots">{t("blocks.settings.sepDots")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
      )}

      {block.type === "code" && (
        <div>
          <Label className="text-xs">{t("blocks.settings.codeLang")}</Label>
          <Input
            aria-label={t("blocks.settings.codeLang")}
            value={String(block.data.lang ?? "")}
            onChange={(e) => set("lang", e.target.value)}
            placeholder={t("blocks.settings.codeLangPh")}
          />
        </div>
      )}

      {block.type === "html" && (
        <div>
          <Label className="text-xs">{t("blocks.settings.rawHtml")}</Label>
          <textarea
            aria-label={t("blocks.settings.rawHtml")}
            value={String(block.data.html ?? "")}
            onChange={(e) => set("html", e.target.value)}
            spellCheck={false}
            placeholder="<div>…</div>"
            className="w-full font-mono text-xs p-2 rounded-md border border-border bg-muted/40 min-h-[240px] outline-none focus:ring-1 focus:ring-foreground resize-y"
          />
          <p className="mt-1 text-[10px] text-muted-foreground">
            {t("blocks.settings.rawHtmlNote")}
          </p>
        </div>
      )}

      {/* Shared Layout section — renders for EVERY block type so unconfigured
          blocks show a full inspector (alignment + spacing + visibility). */}
      <div className="pt-2 border-t border-border space-y-3">
        <div>
          <Label className="text-xs">{t("blocks.settings.align")}</Label>
          <Select
            value={block.style?.align ?? "left"}
            onValueChange={(v) =>
              onChange({ ...block, style: { ...block.style, align: v as AlignValue } })
            }
          >
            <SelectTrigger aria-label={t("blocks.settings.align")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="left">{t("blocks.settings.alignLeft")}</SelectItem>
              <SelectItem value="center">{t("blocks.settings.alignCenter")}</SelectItem>
              <SelectItem value="right">{t("blocks.settings.alignRight")}</SelectItem>
              <SelectItem value="wide">{t("blocks.settings.alignWide")}</SelectItem>
              <SelectItem value="full">{t("blocks.settings.alignFull")}</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div>
          <Label className="text-xs">{t("blocks.settings.spacing")}</Label>
          <div className="grid grid-cols-2 gap-2 mt-1">
            <div>
              <Label className="text-[10px] text-muted-foreground">
                {t("blocks.settings.marginTop")}
              </Label>
              <Input
                aria-label={t("blocks.settings.marginTop")}
                type="number"
                min={0}
                max={400}
                value={block.style?.marginTop ?? ""}
                onChange={(e) => setStyle("marginTop", toMarginValue(e.target.value))}
              />
            </div>
            <div>
              <Label className="text-[10px] text-muted-foreground">
                {t("blocks.settings.marginBottom")}
              </Label>
              <Input
                aria-label={t("blocks.settings.marginBottom")}
                type="number"
                min={0}
                max={400}
                value={block.style?.marginBottom ?? ""}
                onChange={(e) => setStyle("marginBottom", toMarginValue(e.target.value))}
              />
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between">
          <Label className="text-xs">{t("blocks.settings.visibility")}</Label>
          <label className="flex items-center gap-2 text-[11px] text-muted-foreground">
            {t("blocks.settings.hideOnPublish")}
            <Switch
              checked={block.style?.hidden ?? false}
              onCheckedChange={(checked) => setStyle("hidden", checked ? true : undefined)}
            />
          </label>
        </div>
      </div>
    </div>
  );
}
