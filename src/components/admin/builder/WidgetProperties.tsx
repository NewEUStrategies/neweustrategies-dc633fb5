// Opcje widgetu: zakładki „Treść / Styl / Zaawansowane" wspólnego panelu
// edytorów (`components/admin/editor-panel`). Nagłówek z nazwą i działaniami
// rysuje edytor (`ElementHeader`) - taki sam dla sekcji, kolumny i bloku.
import { useEffect, useState, type ReactElement } from "react";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-builder";
import type {
  WidgetNode,
  WidgetType,
  CommonStyle,
  AdvancedSettings,
  Device,
  Json,
  WidgetTypography,
  Mode,
  Themed,
  HoverStyle,
} from "@/lib/builder/types";
import { contentPatchMutation } from "@/lib/builder/contentPatch";
import { pickMode, pickShared } from "@/lib/builder/themed";
import {
  setMode as setThemedMode,
  pickInvertibleOverride,
  setInvertibleMode,
  resetInvertibleMode,
  isInvertibleModeOverridden,
} from "@/lib/builder/themedWrites";
import { resolveColorForMode } from "@/lib/builder/autoInvertColor";
import { broadcastWidgetTypography } from "@/lib/builder/liveTypographyBroadcast";
import { Undo as RotateCcw, Globe, Link2Off, Minus, Plus, MoveVertical } from "@/lib/lucide-shim";
import { useGlobalWidgetMeta } from "@/lib/builder/globalWidgetsAdmin";
import { needsSharedAuthorControl, widgetAuthorDisplayDefaults } from "@/lib/builder/authorDisplay";

import {
  OptionTabs,
  PanelSection,
  SegmentedControl,
  StyleContextBar,
  setPanelSectionOpen,
} from "@/components/admin/editor-panel";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import { PropField, ColorField, StepperInput } from "./ui/atoms";
import { ClampedNumberInput } from "./ui/atoms/ClampedNumberInput";
import { PositionAnchor } from "./ui/atoms/PositionAnchor";
import { SpacingControl } from "./ui/molecules/SpacingControl";
import { TypographyControl } from "./ui/molecules/TypographyControl";
import { HoverControl } from "./ui/molecules/HoverControl";
import { SchemaFieldControl } from "./ui/molecules/SchemaFieldControl";
import { AuthorDisplayControl } from "./ui/molecules/AuthorDisplayControl";
import { AdvancedSections } from "./ui/organisms/AdvancedSections";
import { WidgetLivePreview } from "./ui/organisms/WidgetLivePreview";
import { LinkPicker } from "./ui/molecules/LinkPicker";

import { WIDGET_SCHEMAS, type ContentPatch, type SchemaField } from "@/lib/builder/schemas";
import {
  readDesktopHeight,
  writeDesktopHeight,
  clampWidgetHeight,
  readActiveWidgetWidth,
  widgetWidthMode as widgetWidthModeOf,
  widgetWidthValue as widgetWidthValueOf,
  seedWidthForMode,
  writeWidgetWidth,
  bumpSize,
  type WidgetWidthMode,
  type DesktopHeight,
} from "@/lib/builder/widgetPanelValues";
import { useBuilderLabel } from "@/lib/builder/labelsEn";
import { FIT_CONTENT_WIDGETS } from "@/components/builder/organisms/widget-view/frame";
import {
  EDIT_TARGET_META,
  FOCUS_SIZE_FIELD_EVENT,
  FORM_SIZE_FIELDS,
  escapeAttrSelector,
  measureEditTargetPx,
} from "@/lib/builder/editTargets";
import {
  AccordionEditor,
  TabsEditor,
  TimelineEditor,
  LogoCloudEditor,
  ProgressCarouselEditor,
  CircularCarouselEditor,
  PricingEditor,
  RatedListEditor,
  ImageEditor,
  SectionLabelEditor,
  SliderEditor,
  AnimatedHeadingEditor,
  TextRotateEditor,
  PostListEditor,
  MegaMenuEditor,
  RichTextEditor,
  AccountLinkEditor,
  HeadingFallbackPreview,
  DonationsModuleNote,
  TeamMemberEditor,
  TeamMemberGridEditor,
  AuthorProfileCardEditor,
  InteractiveCircleEditor,
  SpeakersEditor,
  EventScheduleEditor,
  EventCountdownEditor,
  EventCountdownCardEditor,
  MeetingBookingEditor,
  SponsorsEditor,
  WorldMapEditor,
  IMAGE_EDITOR_HANDLED_KEYS,
  PROGRESS_CAROUSEL_EDITOR_HANDLED_KEYS,
  CIRCULAR_CAROUSEL_EDITOR_HANDLED_KEYS,
  WORLD_MAP_EDITOR_HANDLED_KEYS,
} from "./ui/organisms/widget-properties";
import {
  useImageIntrinsicCapture,
  type ImageIntrinsicCapture,
} from "./ui/organisms/widget-properties/useImageIntrinsicCapture";
import type { UpdateContent } from "./ui/organisms/widget-properties/shared";

/** Wymiar w pikselach; dokument dopuszcza też dowolną wartość CSS, której pole liczbowe nie pokaże. */
const pixels = (value: number | string | undefined): number | undefined =>
  typeof value === "number" ? value : undefined;

interface Props {
  widget: WidgetNode;
  lang: "pl" | "en";
  device: Device;
  mode?: Mode;
  onModeChange?: (m: Mode) => void;
  /**
   * Zapis zmiany widgetu. `coalesce: false` prosi o WŁASNY krok historii
   * (bez zwijania z poprzednią edycją tego widgetu) - patrz `setContentPatch`.
   */
  onChange: (mut: (w: WidgetNode) => void, opts?: { coalesce?: boolean }) => void;
  /** Zakładka opcji trzymana przez edytor - ta sama przy kolejnych elementach. */
  tab?: string;
  onTabChange?: (tab: string) => void;
}

export function WidgetProperties({
  widget,
  lang,
  device,
  mode = "light",
  onModeChange,
  onChange,
  tab,
  onTabChange,
}: Props) {
  const { t } = useTranslation();
  const bl = useBuilderLabel();
  /** Nazwa z trybem, którego dotyczy ustawienie, np. „Kolory (jasny)". */
  const withMode = (label: string) =>
    `${label} (${t(`builder.widgetProps.${mode === "dark" ? "modeDark" : "modeLight"}`)})`;
  const updateContent: UpdateContent = (mut) =>
    onChange((w) => {
      w.content = w.content ?? {};
      mut(w.content);
    });
  const setContent = (k: string, v: Json) =>
    updateContent((content) => {
      content[k] = v;
    });
  // Zapis WIELU kluczy treści w JEDNYM `onChange`, czyli jednym kroku historii
  // buildera (`updateWidget` -> jeden `history.set`). Edytory wykresu i mapy
  // zmieniają dane razem z kolorami i akcentem serii - kolejne `setContent`
  // zostawiałyby po cofnięciu dokument w stanie pośrednim.
  //
  // WŁASNY KROK, NIE ZWIJANY. Edycje widgetu zwijają się kluczem `w:<id>`
  // (seria naciśnięć w polu to jeden krok), ale łatka to DZIAŁANIE arkusza
  // (zatwierdzona komórka, wklejony zakres, wstawiony wiersz): zwinięta
  // z poprzednią, sprawiała, że Ctrl+Z w arkuszu cofał naraz wszystkie
  // edycje arkusza i jeszcze wcześniejszą zmianę tytułu.
  const setContentPatch = (patch: ContentPatch) =>
    onChange(contentPatchMutation(patch), { coalesce: false });
  // Pomiar naturalnego rozmiaru plików widgetu obrazu stoi TUTAJ, nad
  // zakładkami: działa przez całe zaznaczenie, także gdy zakładka "Treść" z
  // edytorem obrazu jest zamknięta (i odmontowana). Zapis idzie przez
  // `setContent`, czyli `onChange` zaznaczonego widgetu. Dla każdego innego typu
  // widgetu hak jest wyłączony.
  const imageCapture = useImageIntrinsicCapture({
    enabled: widget.type === "image",
    c: widget.content,
    setContent,
    widgetId: widget.id,
    isGlobal: !!widget.globalId,
  });
  const setOptionalNumberContent = (k: string, v: number | null) =>
    onChange((w) => {
      const content = { ...(w.content ?? {}) } as Record<string, Json>;
      if (v === null) delete content[k];
      else content[k] = v;
      w.content = content;
    });
  const setStyle = (mut: (s: CommonStyle) => void) =>
    onChange((w) => {
      w.style = w.style ?? {};
      mut(w.style);
    });
  const setAdvanced = (mut: (a: AdvancedSettings) => void) =>
    onChange((w) => {
      w.advanced = w.advanced ?? {};
      mut(w.advanced);
    });

  // Reguły odczytu/zapisu szerokości żyją w `lib/builder/widgetPanelValues` -
  // czystym module, który da się przetestować bez renderu całego panelu.
  const activeWidgetWidth = readActiveWidgetWidth(widget.advanced?.width, device);
  const widgetWidthMode = widgetWidthModeOf(activeWidgetWidth);
  const widgetWidthValue = widgetWidthValueOf(activeWidgetWidth, widgetWidthMode);
  const canFitContent = FIT_CONTENT_WIDGETS.has(widget.type);
  const setWidgetWidth = (value: number | "auto" | `${number}%` | undefined) =>
    setAdvanced((a) => {
      a.width = writeWidgetWidth(a.width, device, value);
    });
  const setWidgetWidthMode = (nextMode: WidgetWidthMode) =>
    setWidgetWidth(seedWidthForMode(nextMode));

  // ---- Themed (light/dark) helpers for color-style fields ----
  // Te kolory rysuje ramka widgetu przez `resolveColorForMode`: wartość płaska
  // to zapis trybu jasnego, a ciemny bez własnej wartości dostaje ją
  // ODWRÓCONĄ. Zapis i odczyt idą więc rodziną `*Invertible*` - ogólne
  // `setMode` stemplowało przy edycji jasnego ciemny starą wartością i ramka
  // przestawała odwracać. Pole pokazuje tylko wartość jawną trybu, a kolor
  // wyliczony przez odwrócenie jako dziedziczony (tak, jak rysuje go kanwa).
  type ColorKey =
    "bgColor" | "textColor" | "borderColor" | "iconColor" | "iconHoverColor" | "iconActiveColor";
  const storedColor = (key: ColorKey): Themed<string> | undefined =>
    widget.style?.[key] as Themed<string> | undefined;
  const getColor = (key: ColorKey): string | undefined =>
    pickInvertibleOverride<string>(storedColor(key), mode);
  /** Kolor, który ramka rysuje w bieżącym trybie, gdy ten tryb nie ma własnego. */
  const derivedColor = (key: ColorKey): string | undefined =>
    getColor(key) == null ? resolveColorForMode(storedColor(key), mode) : undefined;
  const writeColor = (s: CommonStyle, key: ColorKey, next: Themed<string> | undefined) => {
    if (next == null) delete (s as Record<string, unknown>)[key];
    else (s[key] as Themed<string> | undefined) = next;
  };
  const setColor = (key: ColorKey, v: string | undefined) =>
    setStyle((s) =>
      writeColor(s, key, setInvertibleMode<string>(s[key] as Themed<string> | undefined, mode, v)),
    );
  const isOverridden = (key: ColorKey): boolean =>
    isInvertibleModeOverridden(storedColor(key), mode);
  // Reset zdejmuje tylko jawną wartość trybu: w jasnym wartość płaska znika
  // cała (ciemny był z niej wyliczany), w ciemnym kolor wraca do odwracania.
  const resetColor = (key: ColorKey) =>
    setStyle((s) => {
      const prev = s[key] as Themed<string> | undefined;
      if (prev == null) return;
      writeColor(s, key, resetInvertibleMode<string>(prev, mode));
    });

  // Geometry is shared by light and dark. Legacy themed values are collapsed
  // on the next edit, while color fields remain independently themeable.
  type StringStyleKey = "borderRadius" | "borderWidth" | "boxShadow";
  const getFlatStr = (key: StringStyleKey): string => {
    const v = widget.style?.[key] as Themed<string> | string | undefined;
    return pickShared<string>(v as Themed<string> | undefined) ?? "";
  };
  const setFlatStr = (key: StringStyleKey, v: string | undefined) =>
    setStyle((s) => {
      s[key] = v && v.length ? v : undefined;
    });
  const getFlatBorderStyle = (): string => {
    const v = widget.style?.borderStyle as Themed<string> | string | undefined;
    return pickShared<string>(v as Themed<string> | undefined) ?? "none";
  };
  const setFlatBorderStyle = (v: CommonStyle["borderStyle"] | undefined) =>
    setStyle((s) => {
      s.borderStyle = v;
    });

  // Typography is shared: light/dark can change colors, never text geometry.
  const getThemedTypography = (): WidgetTypography | undefined =>
    pickShared<WidgetTypography>(widget.style?.typography as Themed<WidgetTypography> | undefined);
  const setThemedTypography = (t: WidgetTypography | undefined) => {
    const next = t && Object.keys(t).length ? t : undefined;
    broadcastWidgetTypography(widget.id, next);
    setStyle((s) => {
      s.typography = next;
    });
  };

  // ---- Themed hover colors ----
  const hoverValue: HoverStyle | undefined = (() => {
    const h = widget.style?.hover;
    if (!h) return undefined;
    return {
      ...h,
      bgColor: pickMode<string>(h.bgColor as Themed<string> | undefined, mode),
      textColor: pickMode<string>(h.textColor as Themed<string> | undefined, mode),
    };
  })();
  const onHoverChange = (next: HoverStyle | undefined) =>
    setStyle((s) => {
      if (!next) {
        s.hover = undefined;
        return;
      }
      const prev = s.hover ?? {};
      const merged: HoverStyle = { ...prev, ...next };
      // Re-wrap themed color fields so they preserve the other mode's value.
      // Hover czyta kolor przez `pickMode` BEZ odwracania (`hoverCss`), więc
      // zostaje przy ogólnym `setMode`: płaska wartość obowiązuje w obu trybach.
      if ("bgColor" in next) {
        const v = setThemedMode<string>(
          prev.bgColor as Themed<string> | undefined,
          mode,
          next.bgColor,
        );
        (merged.bgColor as Themed<string> | undefined) = v;
      }
      if ("textColor" in next) {
        const v = setThemedMode<string>(
          prev.textColor as Themed<string> | undefined,
          mode,
          next.textColor,
        );
        (merged.textColor as Themed<string> | undefined) = v;
      }
      s.hover = merged;
    });

  // Resolve inherited colors from the actually rendered widget DOM (global colors cascade).
  const inherited = useInheritedColors(widget.id, mode, widget.style);

  const highlightPreviewTarget = (key: string) => {
    if (typeof document === "undefined") return;
    const root = document.querySelector<HTMLElement>(
      `[data-widget-id="${escapeAttrSelector(widget.id)}"]`,
    );
    const targets = root?.querySelectorAll<HTMLElement>(
      `[data-edit-target="${escapeAttrSelector(key)}"]`,
    );
    if (!targets?.length) return;
    targets.forEach((el) => {
      el.classList.add("cms-preview-field-focus");
      window.setTimeout(() => el.classList.remove("cms-preview-field-focus"), 900);
    });
  };

  const [ownTab, setOwnTab] = useState("content");
  const activeTab = tab ?? ownTab;
  const setActiveTab = onTabChange ?? setOwnTab;

  // Effective (computed) px per size key, measured from the live canvas DOM.
  // Shown as the stepper placeholder so the CURRENT font size is always
  // visible even when no override is stored ("auto").
  const sizeFields = FORM_SIZE_FIELDS[widget.type];
  const effectiveSizes = useEffectiveSizes(widget.id, sizeFields, widget.content);

  // Przycisk „Panel" na pasku rozmiaru w kanwie: otwórz „Styl", rozwiń grupę
  // rozmiarów i pokaż odpowiadające pole.
  useEffect(() => {
    const onFocusField = (e: Event) => {
      const key = (e as CustomEvent<{ key?: string }>).detail?.key;
      if (!key) return;
      setActiveTab("style");
      setPanelSectionOpen("style.formSizes", true);
      window.requestAnimationFrame(() => {
        const el = document.querySelector<HTMLElement>(
          `[data-field-key="${escapeAttrSelector(key)}"]`,
        );
        if (!el) return;
        el.scrollIntoView({ block: "center", behavior: "smooth" });
        el.classList.add("cms-panel-field-focus");
        window.setTimeout(() => el.classList.remove("cms-panel-field-focus"), 1600);
      });
    };
    window.addEventListener(FOCUS_SIZE_FIELD_EVENT, onFocusField);
    return () => window.removeEventListener(FOCUS_SIZE_FIELD_EVENT, onFocusField);
  }, [setActiveTab]);

  // Kropka „zmienione" przy grupach, których warunek jest dłuższy niż pole.
  const hasTypography = Object.keys(getThemedTypography() ?? {}).length > 0;
  const hasSpacing =
    [widget.style?.padding, widget.style?.margin].some(
      (sides) => !!sides && Object.keys(sides).length > 0,
    ) ||
    !!widget.style?.align ||
    !!widget.style?.selfJustify ||
    !!widget.style?.selfAlign;
  const hasInnerLayout =
    widget.advanced?.contentMaxWidth !== undefined ||
    widget.advanced?.contentGap !== undefined ||
    !!widget.advanced?.contentAlign;

  const preview = <WidgetLivePreview widget={widget} lang={lang} device={device} mode={mode} />;

  return (
    <OptionTabs
      value={activeTab}
      onValueChange={setActiveTab}
      notice={
        widget.globalId ? (
          <GlobalWidgetBanner
            globalId={widget.globalId}
            onUnlink={() =>
              onChange((w) => {
                delete w.globalId;
              })
            }
          />
        ) : null
      }
      tabs={[
        {
          id: "content",
          label: t("editorPanel.options.content"),
          content: (
            <>
              {preview}
              <WidgetContentFields
                widget={widget}
                lang={lang}
                setContent={setContent}
                updateContent={updateContent}
                setContentPatch={setContentPatch}
                imageCapture={imageCapture}
              />
            </>
          ),
        },
        {
          id: "style",
          label: t("editorPanel.options.style"),
          content: (
            <>
              <StyleContextBar device={device} mode={mode} onModeChange={onModeChange} />
              {preview}
              <PanelSection
                id="style.typography"
                title={t("builder.widgetProps.typography")}
                modified={hasTypography}
              >
                <TypographyControl
                  value={getThemedTypography()}
                  device={device}
                  onChange={(typography: WidgetTypography) => setThemedTypography(typography)}
                />
              </PanelSection>

              {sizeFields && (
                <PanelSection
                  id="style.formSizes"
                  title={t("builder.widgetProps.formSizes")}
                  hint={t("builder.widgetProps.formSizesHint")}
                  modified={sizeFields.some((f) => typeof widget.content?.[f.key] === "number")}
                >
                  <div className="grid grid-cols-2 gap-2">
                    {sizeFields.map((f) => {
                      const meta = EDIT_TARGET_META[f.key];
                      const raw = (widget.content as Record<string, Json> | undefined)?.[f.key];
                      const v = typeof raw === "number" ? raw : "";
                      return (
                        <div key={f.key} data-field-key={f.key}>
                          <FormElementSizeField
                            label={bl(meta.label)}
                            value={v}
                            min={meta.min}
                            max={meta.max}
                            effectivePx={effectiveSizes[f.key] ?? meta.fallbackPx}
                            onPreview={() => highlightPreviewTarget(f.key)}
                            onChange={(next) => {
                              setOptionalNumberContent(f.key, next);
                              highlightPreviewTarget(f.key);
                            }}
                          />
                        </div>
                      );
                    })}
                  </div>
                </PanelSection>
              )}

              <PanelSection
                id="style.colors"
                title={withMode(t("builder.widgetProps.colors"))}
                modified={isOverridden("bgColor") || isOverridden("textColor")}
              >
                <ThemedColorField
                  label={t("builder.widgetProps.bg")}
                  value={getColor("bgColor")}
                  onChange={(v) => setColor("bgColor", v)}
                  overridden={isOverridden("bgColor")}
                  onReset={() => resetColor("bgColor")}
                  placeholderHint={t("builder.widgetProps.inheritGlobal")}
                  inheritedValue={derivedColor("bgColor") ?? inherited.bgColor}
                />
                <ThemedColorField
                  label={t("builder.widgetProps.text")}
                  value={getColor("textColor")}
                  onChange={(v) => setColor("textColor", v)}
                  overridden={isOverridden("textColor")}
                  onReset={() => resetColor("textColor")}
                  placeholderHint={t("builder.widgetProps.inheritGlobal")}
                  inheritedValue={derivedColor("textColor") ?? inherited.textColor}
                />
              </PanelSection>

              <PanelSection
                id="style.icons"
                title={withMode(t("builder.widgetProps.icons"))}
                hint={t("builder.widgetProps.iconsHint")}
                defaultOpen={false}
                modified={
                  isOverridden("iconColor") ||
                  isOverridden("iconHoverColor") ||
                  isOverridden("iconActiveColor")
                }
              >
                <ThemedColorField
                  label={t("builder.widgetProps.iconDefault")}
                  value={getColor("iconColor")}
                  onChange={(v) => setColor("iconColor", v)}
                  overridden={isOverridden("iconColor")}
                  onReset={() => resetColor("iconColor")}
                  placeholderHint={t("builder.widgetProps.iconInheritText")}
                  inheritedValue={derivedColor("iconColor")}
                />
                <ThemedColorField
                  label={t("builder.widgetProps.iconHover")}
                  value={getColor("iconHoverColor")}
                  onChange={(v) => setColor("iconHoverColor", v)}
                  overridden={isOverridden("iconHoverColor")}
                  onReset={() => resetColor("iconHoverColor")}
                  placeholderHint={t("builder.widgetProps.iconInheritDefault")}
                  inheritedValue={derivedColor("iconHoverColor")}
                />
                <ThemedColorField
                  label={t("builder.widgetProps.iconActive")}
                  value={getColor("iconActiveColor")}
                  onChange={(v) => setColor("iconActiveColor", v)}
                  overridden={isOverridden("iconActiveColor")}
                  onReset={() => resetColor("iconActiveColor")}
                  placeholderHint={t("builder.widgetProps.iconInheritHover")}
                  inheritedValue={derivedColor("iconActiveColor")}
                />
              </PanelSection>

              {widget.type === "dark-featured-card" && (
                <PanelSection id="style.badge" title={t("builder.widgetProps.badgeLabel")}>
                  <div className="grid grid-cols-2 gap-2">
                    <PropField label={t("builder.widgetProps.variant")}>
                      <Select
                        value={(widget.content?.badgeVariant as string) || "solid-red"}
                        onValueChange={(v) => setContent("badgeVariant", v)}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {[
                            { v: "solid-red", l: t("builder.widgetProps.badgeSolidRed") },
                            { v: "solid-brand", l: t("builder.widgetProps.badgeSolidBrand") },
                            { v: "solid-dark", l: t("builder.widgetProps.badgeSolidDark") },
                            { v: "outline", l: t("builder.widgetProps.badgeOutline") },
                            { v: "ghost", l: t("builder.widgetProps.badgeGhost") },
                            { v: "gradient", l: "Gradient" },
                          ].map((o) => (
                            <SelectItem key={o.v} value={o.v} className="text-xs">
                              {o.l}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </PropField>
                    <PropField label={t("builder.widgetProps.rounding")}>
                      <Select
                        value={(widget.content?.badgeRadius as string) || "none"}
                        onValueChange={(v) => setContent("badgeRadius", v)}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {[
                            { v: "none", l: t("builder.widgetProps.radiusNone") },
                            { v: "sm", l: t("builder.widgetProps.radiusSm") },
                            { v: "md", l: t("builder.widgetProps.radiusMd") },
                            { v: "lg", l: t("builder.widgetProps.radiusLg") },
                            { v: "full", l: "Pill" },
                          ].map((o) => (
                            <SelectItem key={o.v} value={o.v} className="text-xs">
                              {o.l}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </PropField>
                    <PropField label={t("builder.widgetProps.size")}>
                      <Select
                        value={(widget.content?.badgeSize as string) || "xs"}
                        onValueChange={(v) => setContent("badgeSize", v)}
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {[
                            { v: "xs", l: "XS" },
                            { v: "sm", l: "S" },
                            { v: "md", l: "M" },
                          ].map((o) => (
                            <SelectItem key={o.v} value={o.v} className="text-xs">
                              {o.l}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </PropField>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <PropField label={t("builder.widgetProps.badgeBg")}>
                      <ColorField
                        value={(widget.content?.badgeBg as string) || ""}
                        onChange={(v) => setContent("badgeBg", v || "")}
                      />
                    </PropField>
                    <PropField label={t("builder.widgetProps.badgeText")}>
                      <ColorField
                        value={(widget.content?.badgeText as string) || ""}
                        onChange={(v) => setContent("badgeText", v || "")}
                      />
                    </PropField>
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    {t("builder.widgetProps.badgeHint")}
                  </div>
                </PanelSection>
              )}

              <PanelSection
                id="style.radius"
                title={t("builder.widgetProps.cornerRounding")}
                defaultOpen={false}
                modified={getFlatStr("borderRadius") !== ""}
              >
                <PropField label={t("builder.widgetProps.radiusPx")}>
                  <StepperInput
                    value={getFlatStr("borderRadius")}
                    placeholder="8px"
                    min={0}
                    onChange={(v) => setFlatStr("borderRadius", v ?? "")}
                  />
                </PropField>
              </PanelSection>

              <PanelSection
                id="style.border"
                title={t("builder.widgetProps.border")}
                defaultOpen={false}
                modified={getFlatBorderStyle() !== "none" || isOverridden("borderColor")}
              >
                <div className="grid grid-cols-2 gap-2">
                  <PropField label={t("builder.widgetProps.style")}>
                    <Select
                      value={getFlatBorderStyle()}
                      onValueChange={(v) =>
                        setFlatBorderStyle(
                          v === "none" ? undefined : (v as CommonStyle["borderStyle"]),
                        )
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {[
                          { v: "none", l: t("builder.widgetProps.radiusNone") },
                          { v: "solid", l: t("builder.widgetProps.borderSolid") },
                          { v: "dashed", l: t("builder.widgetProps.borderDashed") },
                          { v: "dotted", l: t("builder.widgetProps.borderDotted") },
                          { v: "double", l: t("builder.widgetProps.borderDouble") },
                        ].map((o) => (
                          <SelectItem key={o.v} value={o.v} className="text-xs">
                            {o.l}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </PropField>
                  <PropField label={t("builder.widgetProps.thickness")}>
                    <StepperInput
                      value={getFlatStr("borderWidth")}
                      placeholder="1px"
                      min={0}
                      onChange={(v) => setFlatStr("borderWidth", v ?? "")}
                    />
                  </PropField>
                </div>
                <ThemedColorField
                  label={withMode(t("builder.widgetProps.color"))}
                  value={getColor("borderColor")}
                  onChange={(v) => setColor("borderColor", v)}
                  overridden={isOverridden("borderColor")}
                  onReset={() => resetColor("borderColor")}
                  placeholderHint={t("builder.widgetProps.inheritGlobal")}
                  inheritedValue={derivedColor("borderColor") ?? inherited.borderColor}
                />
              </PanelSection>

              <PanelSection
                id="style.hover"
                title={withMode(t("builder.widgetProps.hover"))}
                defaultOpen={false}
                modified={!!widget.style?.hover}
              >
                <HoverControl value={hoverValue} onChange={onHoverChange} />
              </PanelSection>

              <PanelSection
                id="style.spacing"
                title={t("builder.widgetProps.spacing")}
                modified={hasSpacing}
              >
                <SpacingControl style={widget.style} device={device} onChange={setStyle} />
                <PropField label={t("builder.widgetProps.cellPosition")}>
                  <PositionAnchor
                    horizontal={
                      canFitContent || widgetWidthMode !== "full" || !!widget.style?.maxWidth
                    }
                    justify={widget.style?.selfJustify}
                    align={widget.style?.selfAlign}
                    onChange={({ justify, align }) =>
                      setStyle((s) => {
                        s.selfJustify = justify;
                        s.selfAlign = align;
                      })
                    }
                  />
                </PropField>
              </PanelSection>
            </>
          ),
        },
        {
          id: "advanced",
          label: t("editorPanel.options.advanced"),
          content: (
            <>
              <PanelSection
                id="advanced.width"
                title={t("builder.widgetProps.widgetWidth")}
                modified={widgetWidthMode !== "full"}
              >
                <SegmentedControl
                  label={t("builder.widgetProps.widgetWidth")}
                  columns={2}
                  value={widgetWidthMode}
                  onChange={setWidgetWidthMode}
                  options={[
                    { value: "full", label: t("builder.widgetProps.widthFull") },
                    { value: "percent", label: t("builder.widgetProps.widthPercent") },
                    { value: "px", label: t("builder.widgetProps.widthPixels") },
                    // Zapisany wybór zostaje na liście także tam, gdzie nic nie daje.
                    ...(canFitContent || widgetWidthMode === "wrapped"
                      ? [
                          {
                            value: "wrapped" as const,
                            label: t("builder.widgetProps.widthWrapped"),
                          },
                        ]
                      : []),
                  ]}
                />
                {(widgetWidthMode === "percent" || widgetWidthMode === "px") && (
                  <PropField
                    label={
                      widgetWidthMode === "percent"
                        ? t("builder.widgetProps.widthPercentValue")
                        : t("builder.widgetProps.widthPixelValue")
                    }
                  >
                    <ClampedNumberInput
                      value={widgetWidthValue}
                      min={widgetWidthMode === "percent" ? 1 : 8}
                      max={widgetWidthMode === "percent" ? 100 : 4000}
                      precision={2}
                      stepper
                      onCommit={(next) => {
                        if (next === undefined) return;
                        setWidgetWidth(widgetWidthMode === "percent" ? `${next}%` : next);
                      }}
                    />
                  </PropField>
                )}
                <p className="text-[11px] text-muted-foreground">
                  {t("builder.widgetProps.widthDeviceHint", {
                    device: t(`builder.devices.${device}`),
                  })}
                </p>
              </PanelSection>

              <PanelSection
                id="advanced.position"
                title={t("builder.widgetProps.positionRelative")}
                modified={widget.advanced?.layout === "inline"}
              >
                <SegmentedControl
                  label={t("builder.widgetProps.positionRelative")}
                  value={widget.advanced?.layout ?? "block"}
                  onChange={(layout) =>
                    setAdvanced((a) => {
                      a.layout = layout === "inline" ? "inline" : undefined;
                    })
                  }
                  options={[
                    {
                      value: "block",
                      label: t("builder.widgetProps.blockFull"),
                      title: t("builder.widgetProps.blockLayoutTitle"),
                    },
                    {
                      value: "inline",
                      label: t("builder.widgetProps.inlineRow"),
                      title: t("builder.widgetProps.inlineLayoutTitle"),
                    },
                  ]}
                />
                <p className="text-[11px] text-muted-foreground">
                  {t("builder.widgetProps.adjacentHint")}
                </p>
              </PanelSection>

              <PanelSection
                id="advanced.contentInside"
                title={t("builder.widgetProps.contentInside")}
                defaultOpen={false}
                modified={hasInnerLayout}
              >
                <PropField label={t("builder.widgetProps.maxContentWidth")}>
                  <ClampedNumberInput
                    value={pixels(widget.advanced?.contentMaxWidth)}
                    min={0}
                    step={10}
                    allowEmpty
                    placeholder={t("builder.widgetProps.fullWidth")}
                    onCommit={(next) =>
                      setAdvanced((a) => {
                        // Szerokość 0 schowałaby treść - znaczy „bez ograniczenia".
                        a.contentMaxWidth = next || undefined;
                      })
                    }
                  />
                </PropField>
                <PropField label={t("builder.widgetProps.contentAlign")}>
                  <SegmentedControl
                    label={t("builder.widgetProps.contentAlign")}
                    value={widget.advanced?.contentAlign ?? "start"}
                    onChange={(align) =>
                      setAdvanced((a) => {
                        a.contentAlign = align === "start" ? undefined : align;
                      })
                    }
                    options={[
                      { value: "start", label: t("builder.common.left") },
                      { value: "center", label: t("builder.common.center") },
                      { value: "end", label: t("builder.common.right") },
                    ]}
                  />
                </PropField>
                <PropField label={t("builder.widgetProps.itemGap")}>
                  <ClampedNumberInput
                    value={pixels(widget.advanced?.contentGap)}
                    min={0}
                    allowEmpty
                    placeholder={t("builder.widgetProps.defaultPh")}
                    onCommit={(next) =>
                      setAdvanced((a) => {
                        a.contentGap = next;
                      })
                    }
                  />
                </PropField>
                <p className="text-[11px] text-muted-foreground">
                  {t("builder.widgetProps.contentInsideHint")}
                </p>
              </PanelSection>

              <PanelSection
                id="advanced.height"
                title={t("builder.widgetProps.dimensions")}
                hint={t("builder.widgetProps.dimensionsHint")}
                defaultOpen={false}
                modified={readDesktopHeight(widget.advanced?.height) !== undefined}
              >
                <WidgetHeightControl
                  value={readDesktopHeight(widget.advanced?.height)}
                  onChange={(next) =>
                    setAdvanced((a) => {
                      a.height = writeDesktopHeight(a.height, next);
                    })
                  }
                  disabledReason={(() => {
                    if (widget.type !== "image") return undefined;
                    const r = typeof widget.content?.ratio === "string" ? widget.content.ratio : "";
                    if (!r || r === "auto") return undefined;
                    return t("builder.widgetProps.dimensionsRatioLock", {
                      ratio: r,
                    });
                  })()}
                />
              </PanelSection>

              <PanelSection
                id="advanced.link"
                title={t("builder.widgetProps.widgetLink")}
                hint={t("builder.widgetProps.widgetLinkHint")}
                defaultOpen={false}
                modified={!!widget.advanced?.link}
              >
                <LinkPicker
                  value={widget.advanced?.link}
                  lang={lang}
                  onChange={(link) =>
                    setAdvanced((a) => {
                      a.link = link;
                    })
                  }
                />
              </PanelSection>
              <AdvancedSections value={widget.advanced} onChange={setAdvanced} customCss />
            </>
          ),
        },
      ]}
    />
  );
}

// Helpery wysokości desktopowej mieszkają w `lib/builder/widgetPanelValues`
// (czysty modul, testowany bez renderu panelu).

function WidgetHeightControl({
  value,
  onChange,
  disabledReason,
}: {
  value: DesktopHeight;
  onChange: (next: DesktopHeight) => void;
  disabledReason?: string;
}) {
  const { t } = useTranslation();
  const isAuto = value === "auto";
  const setFixedHeight = (next: number) => onChange(clampWidgetHeight(next));
  const disabled = !!disabledReason;
  return (
    <>
      <div
        className={`space-y-2 ${disabled ? "opacity-60 pointer-events-none select-none" : ""}`}
        aria-disabled={disabled || undefined}
      >
        <div
          className="relative h-20 overflow-hidden rounded-md border border-border bg-muted/30 p-2"
          aria-label={t("builder.widgetProps.dimensionsPreview")}
        >
          <div className="absolute inset-x-2 top-2 flex items-center justify-between text-[9px] text-muted-foreground">
            <span>{t("builder.widgetProps.preview")}</span>
            <span className="inline-flex items-center gap-1 font-medium text-foreground">
              <MoveVertical className="size-3" />
              {typeof value === "number"
                ? `${value}px`
                : value === "auto"
                  ? t("builder.widgetProps.dimensionsHug")
                  : t("builder.widgetProps.dimensionsAuto")}
            </span>
          </div>
          <div className="absolute inset-x-2 bottom-2 top-7 flex items-center justify-center border-x border-dashed border-brand/50">
            <div
              className="w-full rounded-[5px] border border-brand bg-brand/10 transition-[height] duration-200"
              style={{
                height:
                  typeof value === "number"
                    ? `${Math.max(12, Math.min(34, value / 24))}px`
                    : value === "auto"
                      ? "18px"
                      : "26px",
              }}
            />
          </div>
        </div>
        <SegmentedControl
          label={t("builder.widgetProps.dimensions")}
          value={isAuto ? "hug" : typeof value === "number" ? "fixed" : "auto"}
          onChange={(next) =>
            onChange(
              next === "hug"
                ? "auto"
                : next === "fixed"
                  ? typeof value === "number"
                    ? value
                    : 480
                  : undefined,
            )
          }
          options={[
            { value: "auto", label: t("builder.widgetProps.dimensionsAuto") },
            { value: "fixed", label: t("builder.widgetProps.dimensionsFixed") },
            { value: "hug", label: t("builder.widgetProps.dimensionsHug") },
          ]}
        />
        {typeof value === "number" && (
          <PropField label={t("builder.widgetProps.dimensionsDesktopPx")}>
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="size-8 shrink-0 rounded-md"
                onClick={() => setFixedHeight(value - 10)}
                aria-label={t("builder.widgetProps.decreaseHeight")}
                title={t("builder.widgetProps.decreaseHeight")}
              >
                <Minus className="size-3.5" />
              </Button>
              <div className="relative min-w-0 flex-1">
                <ClampedNumberInput
                  value={value}
                  min={40}
                  max={2400}
                  step={10}
                  onCommit={(next) => next !== undefined && setFixedHeight(next)}
                  className="pr-7"
                />
                <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[11px] text-muted-foreground">
                  px
                </span>
              </div>
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="size-8 shrink-0 rounded-md"
                onClick={() => setFixedHeight(value + 10)}
                aria-label={t("builder.widgetProps.increaseHeight")}
                title={t("builder.widgetProps.increaseHeight")}
              >
                <Plus className="size-3.5" />
              </Button>
            </div>
          </PropField>
        )}
      </div>
      {disabledReason ? (
        <p className="mt-2 rounded-md border border-brand/30 bg-brand/5 px-2 py-1.5 text-[10.5px] leading-snug text-foreground/80">
          {disabledReason}
        </p>
      ) : null}
    </>
  );
}

function ThemedColorField({
  label,
  value,
  onChange,
  overridden,
  onReset,
  placeholderHint,
  inheritedValue,
}: {
  label: string;
  value: string | undefined;
  onChange: (v: string | undefined) => void;
  overridden: boolean;
  onReset: () => void;
  placeholderHint?: string;
  inheritedValue?: string;
}) {
  const { t } = useTranslation();
  return (
    <PropField
      label={
        <span className="inline-flex items-center gap-1.5">
          {label}
          {overridden && (
            <span
              className="inline-block w-1.5 h-1.5 rounded-full bg-brand"
              aria-label={t("builder.widgetProps.overridden")}
              title={t("builder.widgetProps.overriddenTitle")}
            />
          )}
          {overridden && (
            <button
              type="button"
              onClick={onReset}
              title={t("builder.widgetProps.restoreGlobal")}
              className="inline-flex items-center text-muted-foreground hover:text-foreground"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          )}
        </span>
      }
    >
      <ColorField
        value={value}
        onChange={onChange}
        placeholder={placeholderHint ?? "#000 / var(--brand) / transparent"}
        inheritedValue={inheritedValue}
      />
    </PropField>
  );
}

function FormElementSizeField({
  label,
  value,
  min,
  max,
  effectivePx,
  onChange,
  onPreview,
}: {
  label: string;
  value: number | "";
  min: number;
  max: number;
  /** Computed size measured from the canvas - the visible "auto" value. */
  effectivePx: number;
  onChange: (next: number | null) => void;
  onPreview: () => void;
}) {
  const { t } = useTranslation();
  const numericValue = typeof value === "number" ? value : null;
  const isAuto = numericValue === null;
  const bump = (delta: number) => onChange(bumpSize(numericValue, effectivePx, delta, min, max));

  return (
    <PropField
      label={
        <span className="inline-flex items-center gap-1">
          {label}
          {isAuto && (
            <span
              className="rounded bg-muted px-1 py-px text-[10px] font-medium text-muted-foreground"
              title={t("builder.widgetProps.noOverridePx", { px: effectivePx })}
            >
              auto
            </span>
          )}
        </span>
      }
    >
      <div className="flex items-center gap-1" onFocus={onPreview} onMouseEnter={onPreview}>
        <button
          type="button"
          onClick={() => bump(-1)}
          className="inline-flex h-8 w-7 shrink-0 items-center justify-center rounded border border-input text-muted-foreground hover:bg-accent hover:text-foreground"
          aria-label={t("builder.widgetProps.decreaseLabel", { label })}
        >
          <Minus className="h-3 w-3" />
        </button>
        <ClampedNumberInput
          value={numericValue ?? undefined}
          min={min}
          max={max}
          allowEmpty
          emptyStart={effectivePx}
          placeholder={String(effectivePx)}
          onCommit={(next) => onChange(next ?? null)}
          className="text-center tabular-nums"
        />
        <button
          type="button"
          onClick={() => bump(1)}
          className="inline-flex h-8 w-7 shrink-0 items-center justify-center rounded border border-input text-muted-foreground hover:bg-accent hover:text-foreground"
          aria-label={t("builder.widgetProps.increaseLabel", { label })}
        >
          <Plus className="h-3 w-3" />
        </button>
      </div>
    </PropField>
  );
}

// Measures the computed font-size of each edit-target inside the rendered
// canvas widget. Re-measures after content changes (next frame, so the DOM
// already reflects the edit).
function useEffectiveSizes(
  widgetId: string,
  fields: Array<{ key: string }> | undefined,
  content: unknown,
): Record<string, number | null> {
  const [sizes, setSizes] = useState<Record<string, number | null>>({});
  const keys = (fields ?? []).map((f) => f.key).join("|");
  useEffect(() => {
    if (!keys || typeof window === "undefined") return;
    let raf = 0;
    raf = window.requestAnimationFrame(() => {
      const next: Record<string, number | null> = {};
      for (const key of keys.split("|")) next[key] = measureEditTargetPx(widgetId, key);
      setSizes(next);
    });
    return () => window.cancelAnimationFrame(raf);
  }, [widgetId, keys, content]);
  return sizes;
}

// Reads the actually-rendered widget element (data-widget-id="...") and returns
// the inherited bg / text / border colors via getComputedStyle. Recomputes when
// the widget id, mode or style changes (next animation frame, to let DOM update).
function useInheritedColors(
  widgetId: string,
  mode: Mode,
  style: CommonStyle | undefined,
): { bgColor?: string; textColor?: string; borderColor?: string } {
  const [v, setV] = useState<{ bgColor?: string; textColor?: string; borderColor?: string }>({});
  useEffect(() => {
    if (typeof window === "undefined") return;
    let raf = 0;
    const measure = () => {
      const el = document.querySelector<HTMLElement>(`[data-widget-id="${CSS.escape(widgetId)}"]`);
      if (!el) {
        setV({});
        return;
      }
      const textTarget =
        el.querySelector<HTMLElement>(
          "h1,h2,h3,h4,h5,h6,p,span,a,button,li,blockquote,figcaption,[contenteditable='true']",
        ) ?? el;
      const cs = window.getComputedStyle(el);
      const tcs = window.getComputedStyle(textTarget);
      setV({
        bgColor: cs.backgroundColor || undefined,
        textColor: tcs.color || cs.color || undefined,
        borderColor: cs.borderColor || cs.borderTopColor || undefined,
      });
    };
    raf = window.requestAnimationFrame(measure);
    return () => window.cancelAnimationFrame(raf);
    // Re-run whenever style or mode changes so the preview reflects fresh cascade.
  }, [widgetId, mode, style]);
  return v;
}

/**
 * Zakładka "Treść" panelu właściwości - JEDYNA powierzchnia, na której redakcja
 * edytuje `widget.content` w sposób zależny od typu widgetu (schemat + edytory
 * niestandardowe). Wyjątki, czyli kontrolki treści narysowane poza tą zakładką,
 * są wymienione w `PANEL_EXTRA_CONTENT_KEYS`.
 *
 * Eksportowana, bo to właśnie ten komponent mierzy bramka wierności ustawień
 * (`settingsFidelity.gate.test.tsx`): zbiór kluczy, o które ON odpytuje treść,
 * jest definicją "co panel oferuje". Całego `WidgetProperties` mierzyć nie
 * można - renderuje `WidgetLivePreview`, czyli renderer, więc oba końce
 * inwariantu zlałyby się w jeden.
 */
export function WidgetContentFields({
  widget,
  lang,
  setContent,
  updateContent,
  setContentPatch,
  imageCapture,
}: {
  widget: WidgetNode;
  lang: "pl" | "en";
  setContent: (k: string, v: Json) => void;
  /** Zmiana liczona z bieżącej treści - patrz `SliderEditor`. */
  updateContent?: UpdateContent;
  /** Zapis wielu kluczy jako jeden krok historii - patrz `WidgetProperties`. */
  setContentPatch?: (patch: ContentPatch) => void;
  /**
   * Zapisy edytora obrazu idące przez pomiar rozmiaru pliku, trzymane przez
   * panel nad zakładkami. Bez nich (zakładka renderowana poza panelem) edytor
   * obrazu prowadzi pomiar sam.
   */
  imageCapture?: ImageIntrinsicCapture;
}) {
  const { t } = useTranslation();
  const bl = useBuilderLabel();
  const c = widget.content;

  // Prezentacja autora: JEDNA kontrolka dla wszystkich widgetów z bylinem,
  // które nie mają własnego edytora (post-lista, slider i lista z oceną wpinają
  // ją same w swojej sekcji „Wyświetlanie"). Dzięki temu rozmiar nazwiska i
  // zdjęcia oraz niezależne chowanie obu osi są edytowalne w KAŻDYM takim
  // widgecie, a nie tylko w sliderze.
  const authorSection = needsSharedAuthorControl(widget.type) ? (
    <PanelSection id="content.author" title={t("builder.authorDisplay.section")}>
      <AuthorDisplayControl
        c={c}
        lang={lang}
        setContent={setContent}
        defaults={widgetAuthorDisplayDefaults(widget.type, c)}
      />
    </PanelSection>
  ) : null;

  // Custom (list-style) editors for complex widgets. Fields of the widget's
  // schema that the custom editor does NOT claim are rendered below it, so a
  // schema entry can never be silently swallowed by the custom branch.
  const fields = (list: ReadonlyArray<SchemaField>) =>
    list.map((f) => (
      <SchemaFieldControl
        key={f.key}
        field={f}
        lang={lang}
        content={c}
        setContent={setContent}
        setContentPatch={setContentPatch}
      />
    ));
  const custom = customContentEditor(widget, lang, setContent, updateContent, imageCapture);
  if (custom) {
    const leftover = unhandledSchemaFields(widget.type);
    return (
      <>
        <div className="editor-panel-fields space-y-3 border-b border-border p-3">{custom}</div>
        {authorSection}
        {leftover.length > 0 ? (
          <PanelSection id="content.other" title={t("builder.widgetProps.otherSettings")}>
            {fields(leftover)}
          </PanelSection>
        ) : null}
      </>
    );
  }

  // Schema-driven render for simple widgets.
  const schema = WIDGET_SCHEMAS[widget.type];
  if (!schema || schema.length === 0) {
    return (
      authorSection ?? (
        <p className="p-3 text-xs text-muted-foreground">
          {t("builder.widgetProps.noEditableFields")}
        </p>
      )
    );
  }
  // Group fields by their `group` label, preserving declaration order.
  const groups: Array<{ name: string | null; fields: typeof schema }> = [];
  for (const f of schema) {
    const gname = f.group ?? null;
    const last = groups[groups.length - 1];
    if (last && last.name === gname) last.fields = [...last.fields, f];
    else groups.push({ name: gname, fields: [f] });
  }
  return (
    <>
      {authorSection}
      {widget.type === "donations" ? (
        <div className="border-b border-border p-3">
          <DonationsModuleNote />
        </div>
      ) : null}
      {groups.map((g, gi) =>
        g.name ? (
          <PanelSection key={`g-${gi}`} id={`content.${g.name}`} title={bl(g.name)}>
            {fields(g.fields)}
          </PanelSection>
        ) : (
          <div key={`g-${gi}`} className="space-y-3 border-b border-border p-3">
            {fields(g.fields)}
          </div>
        ),
      )}

      {widget.type === "heading" ? (
        <div className="p-3">
          <HeadingFallbackPreview
            titleWeight={typeof c.titleWeight === "string" ? c.titleWeight : ""}
            subtitleWeight={typeof c.subtitleWeight === "string" ? c.subtitleWeight : ""}
            sizePx={typeof c.sizePx === "number" ? c.sizePx : 0}
            subtitleSizePx={typeof c.subtitleSizePx === "number" ? c.subtitleSizePx : 0}
            sizePreset={typeof c.sizePreset === "string" ? c.sizePreset : ""}
            titleSample={
              ((typeof c[`text_${lang}`] === "string" && c[`text_${lang}`]) as string) ||
              (typeof c.text_pl === "string" ? (c.text_pl as string) : "") ||
              t("builder.widgetProps.sampleHeading")
            }
            subtitleSample={
              ((typeof c[`subtitle_${lang}`] === "string" && c[`subtitle_${lang}`]) as string) ||
              (typeof c.subtitle_pl === "string" ? (c.subtitle_pl as string) : "") ||
              t("builder.widgetProps.sampleSubtitle")
            }
          />
        </div>
      ) : null}
    </>
  );
}

/**
 * Kontrolki TREŚCI narysowane POZA zakładką "Treść" (`WidgetContentFields`).
 *
 * Dziś jest jedna taka sekcja: plakietka `dark-featured-card` żyje w zakładce
 * "Styl", bo to w praktyce zestaw kolorów. Bramka wierności ustawień mierzy
 * tylko zakładkę treści, więc bez tej deklaracji te pięć kluczy wyglądałoby na
 * "czytane przez renderer, nieedytowalne w panelu".
 *
 * Deklaracja NIE MOŻE się rozjechać z kodem: test bramki wyciąga z tego pliku
 * wszystkie literały `setContent("…")` i wymaga, żeby każdy był albo polem
 * schematu, albo wymieniony tutaj.
 */
export const PANEL_EXTRA_CONTENT_KEYS: Partial<Record<WidgetType, ReadonlySet<string>>> = {
  "dark-featured-card": new Set([
    "badgeVariant",
    "badgeRadius",
    "badgeSize",
    "badgeBg",
    "badgeText",
  ]),
};

/**
 * OPT-IN: custom editors that agreed to CO-OPERATE with the declarative schema.
 *
 * A custom editor short-circuits the schema branch, so every schema field the
 * editor does not draw itself used to disappear from the panel without a trace
 * (the image widget lost `caption` / `variant` / `objectFit` / `ratio` that way,
 * although the renderer honoured all four). Editors listed here publish the set
 * of content keys they own; `unhandledSchemaFields` returns the rest and the
 * panel renders it under the editor with the generic `SchemaFieldControl`.
 *
 * Deliberately opt-in: an editor that is NOT listed keeps today's behaviour, so
 * adding the mechanism cannot spring surprise controls on editors whose custom
 * UI intentionally supersedes the schema (for example the slider or the auth
 * forms, whose schemas carry fields their editors reshape).
 *
 * How to opt in: export a `<EDITOR>_HANDLED_KEYS` set next to the editor
 * (base keys, without the `_pl` / `_en` suffix) and register it below.
 */
const CUSTOM_EDITOR_HANDLED_KEYS: Partial<Record<WidgetType, ReadonlySet<string>>> = {
  image: IMAGE_EDITOR_HANDLED_KEYS,
  "progress-carousel": PROGRESS_CAROUSEL_EDITOR_HANDLED_KEYS,
  "circular-carousel": CIRCULAR_CAROUSEL_EDITOR_HANDLED_KEYS,
  "world-map": WORLD_MAP_EDITOR_HANDLED_KEYS,
};

/**
 * Schema fields of an opted-in custom editor that the editor itself does not
 * render. Empty for every widget outside `CUSTOM_EDITOR_HANDLED_KEYS`.
 * `schema` is injectable so the guarantee stays testable without a live schema.
 */
export function unhandledSchemaFields(
  type: WidgetType,
  schema: ReadonlyArray<SchemaField> = WIDGET_SCHEMAS[type] ?? [],
): ReadonlyArray<SchemaField> {
  const handled = CUSTOM_EDITOR_HANDLED_KEYS[type];
  if (!handled) return [];
  return schema.filter((f) => !handled.has(f.key));
}

/** The custom (non-schema) editor for a widget type, or `null` when there is none. */
function customContentEditor(
  widget: WidgetNode,
  lang: "pl" | "en",
  setContent: (k: string, v: Json) => void,
  updateContent: UpdateContent | undefined,
  imageCapture: ImageIntrinsicCapture | undefined,
): ReactElement | null {
  const c = widget.content;
  // Listy pozycji zapisują się zmianą liczoną z bieżącej treści.
  const editor = { c, lang, setContent, updateContent };
  switch (widget.type) {
    case "accordion":
      return <AccordionEditor {...editor} />;
    case "tabs":
      return <TabsEditor {...editor} />;
    case "timeline":
      return <TimelineEditor {...editor} />;
    case "logo-cloud":
      return <LogoCloudEditor {...editor} />;
    case "progress-carousel":
      return <ProgressCarouselEditor {...editor} />;
    case "circular-carousel":
      return <CircularCarouselEditor {...editor} />;
    case "pricing":
      return <PricingEditor {...editor} />;
    case "image":
      return (
        <ImageEditor
          c={c}
          lang={lang}
          setContent={setContent}
          capture={imageCapture}
          widgetId={widget.id}
          isGlobal={!!widget.globalId}
        />
      );
    case "rated-list":
      return <RatedListEditor {...editor} />;
    case "section-label":
      return <SectionLabelEditor c={c} lang={lang} setContent={setContent} />;
    case "slider":
      return <SliderEditor {...editor} />;
    case "animated-heading":
      return <AnimatedHeadingEditor c={c} lang={lang} setContent={setContent} />;
    case "text-rotate":
      return <TextRotateEditor c={c} lang={lang} setContent={setContent} />;
    case "post-list":
    case "carousel":
      // `widgetType` MUSI tu trafić: edytor pokazuje sekcję karuzeli (autoplay,
      // czas slajdu) tylko dla typu "carousel", a bez tego propsu domyślał się
      // "post-list" - kontrolki autoodtwarzania nie dawały się pokazać w ogóle,
      // choć renderer je honorował.
      return <PostListEditor c={c} lang={lang} setContent={setContent} widgetType={widget.type} />;
    case "mega-menu":
      return <MegaMenuEditor {...editor} />;
    case "rich-text":
      return <RichTextEditor c={c} lang={lang} setContent={setContent} />;
    case "account-link":
      return <AccountLinkEditor {...editor} />;
    case "ad-slot":
      return <AdSlotEditor c={c} setContent={setContent} />;
    case "team-member":
      return <TeamMemberEditor c={c} lang={lang} setContent={setContent} />;
    case "team-member-grid":
      return <TeamMemberGridEditor {...editor} />;
    case "author-profile-card":
      return <AuthorProfileCardEditor c={c} lang={lang} setContent={setContent} />;
    case "interactive-circle":
      return <InteractiveCircleEditor {...editor} />;
    case "speakers":
      return <SpeakersEditor {...editor} />;
    case "event-schedule":
      return <EventScheduleEditor {...editor} />;
    case "event-countdown":
      return <EventCountdownEditor c={c} lang={lang} setContent={setContent} />;
    case "event-countdown-card":
      return <EventCountdownCardEditor c={c} lang={lang} setContent={setContent} />;
    case "meeting-booking":
      return <MeetingBookingEditor c={c} lang={lang} setContent={setContent} />;
    case "event-sponsors":
      return <SponsorsEditor {...editor} />;
    case "world-map":
      return <WorldMapEditor c={c} lang={lang} setContent={setContent} />;
  }
  return null;
}

function AdSlotEditor({
  c,
  setContent,
}: {
  c: Record<string, Json>;
  setContent: (k: string, v: Json) => void;
}) {
  const { t } = useTranslation();
  const [slots, setSlots] = useState<
    Array<{ id: string; name: string; kind: string; status: string }>
  >([]);
  const [status, setStatus] = useState<"loading" | "failed" | "ready">("loading");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setStatus("loading");
    import("@/integrations/supabase/client")
      .then(({ supabase }) =>
        supabase.from("ad_slots").select("id, name, kind, status").order("name"),
      )
      .then(({ data, error }) => {
        if (cancelled) return;
        if (!error) setSlots(data ?? []);
        setStatus(error ? "failed" : "ready");
      })
      .catch(() => {
        if (!cancelled) setStatus("failed");
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);
  const value = typeof c.slotId === "string" ? c.slotId : "";
  return (
    <PropField label={t("builder.widgetProps.adSlot")}>
      <Select value={value} onValueChange={(v) => setContent("slotId", v)}>
        <SelectTrigger>
          <SelectValue placeholder={t("builder.widgetProps.pickSlot")} />
        </SelectTrigger>
        <SelectContent>
          {status !== "failed" && slots.length === 0 && (
            <div className="px-3 py-2 text-xs text-muted-foreground">
              {t(
                status === "loading"
                  ? "builder.widgetProps.slotsLoading"
                  : "builder.widgetProps.noSlots",
              )}
            </div>
          )}
          {slots.map((s) => (
            <SelectItem key={s.id} value={s.id}>
              {s.name} {s.status !== "active" ? t("builder.widgetProps.paused") : ""}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {/* Pod polem, nie na rozwijanej liście: awarię widać bez otwierania. */}
      {status === "failed" && (
        <p role="alert" className="mt-1 text-xs text-destructive">
          {t("builder.widgetProps.slotsFailed")}{" "}
          <button type="button" className="underline" onClick={() => setAttempt((n) => n + 1)}>
            {t("builder.widgetProps.slotsRetry")}
          </button>
        </p>
      )}
    </PropField>
  );
}

/**
 * Banner shown for global-widget instances: every edit below synchronizes to
 * all pages referencing the global; "Odłącz" turns the instance into a local
 * copy (the snapshot stays, the reference is removed).
 */
function GlobalWidgetBanner({ globalId, onUnlink }: { globalId: string; onUnlink: () => void }) {
  const { t } = useTranslation();
  const meta = useGlobalWidgetMeta(globalId);
  return (
    <div className="space-y-1 rounded-md border border-brand/50 bg-brand/10 px-2.5 py-2">
      <div className="flex items-center gap-1.5 text-[11px] font-medium text-brand-ink dark:text-brand">
        <Globe className="w-3.5 h-3.5 shrink-0" />
        <span className="truncate">{meta?.name ?? t("builder.widgetProps.globalWidget")}</span>
      </div>
      <p className="text-[10px] leading-snug text-muted-foreground">
        {t("builder.widgetProps.globalWidgetHint")}
      </p>
      <button
        type="button"
        onClick={onUnlink}
        className="inline-flex items-center gap-1 text-[10px] font-medium text-brand-ink dark:text-brand hover:underline"
      >
        <Link2Off className="w-3 h-3" /> {t("builder.widgetProps.unlink")}
      </button>
    </div>
  );
}
