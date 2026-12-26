// Theme Options panel (Foxiz-style) - Logo + Header sections.
// Stores everything under site_settings.theme_options.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useDraft, useSettings } from "@/lib/admin/useSettings";
import { useCanSaveSettings } from "@/lib/admin/settingsAccess";
import { SettingsLoadState } from "@/components/admin/settings/SettingsLoadState";
import { ImageSlot } from "@/components/admin/ImageSlot";
import { Input } from "@/components/ui/input";
import { AdminColorPicker } from "@/components/admin/blocks/AdminColorPicker";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sun,
  Moon,
  Save,
  Image as ImageIcon,
  Smartphone,
  Eye,
  ChevronRight,
  Megaphone,
  LayoutDashboard,
  Users,
  MousePointerClick,
  Pencil,
  Brush,
  Heading1,
  Palette,
  Clock,
  SlidersHorizontal,
  PanelsTopLeft,
} from "@/lib/lucide-shim";
import { SiteSettingsHistoryDialog } from "@/components/admin/SiteSettingsHistoryDialog";
import { GlobalColorsEditor } from "@/components/admin/GlobalColorsEditor";
import { ThemeDesignPane } from "@/components/admin/theme-design";
import { ThemeFontSizesPane } from "@/components/admin/ThemeFontSizesPane";
import { ThemeBackgroundsPane } from "@/components/admin/ThemeBackgroundsPane";
import { useTheme } from "@/components/ThemeProvider";
import { cn } from "@/lib/utils";
import { measureSavedLogoIntrinsic } from "@/lib/admin/logoIntrinsic";
import type { IntrinsicSizeEntry } from "@/lib/media/intrinsicSize";
import { isRetiredIconName } from "@/lib/icons/retiredIconNames";
import {
  DEFAULT_PAGE_MAX_WIDTH_PX,
  DEFAULT_PAGE_WIDTH_PCT,
  MAX_PAGE_MAX_WIDTH_PX,
  MAX_PAGE_WIDTH_PCT,
  MIN_PAGE_MAX_WIDTH_PX,
  MIN_PAGE_WIDTH_PCT,
  PAGE_FRAME_FLOOR_PX,
  PAGE_MAX_WIDTH_MIN_VIEWPORT_PX,
  pageFrameWidthAt,
  resolvePageFrame,
} from "@/lib/layout/pageWidth";

// ---------- Defaults ----------
type AlertStyle = "info" | "warning" | "success" | "brand";
type AlertIcon =
  | "auto"
  | "none"
  | "Megaphone"
  | "Bell"
  | "Info"
  | "AlertTriangle"
  | "Check"
  | "Star"
  | "Flame"
  | "Mail";
type SocialPlacement = "topbar" | "navbar" | "both" | "hidden";
type ButtonVariant = "solid" | "outline" | "ghost" | "pill";
type InputStyle = "filled" | "outline" | "underline";
type FocusRing = "none" | "brand" | "border";
type ToggleSize = "sm" | "md" | "lg";

/** Presety rozmiaru toru przełącznika (szerokość x wysokość w px). */
export const TOGGLE_SIZE_PRESETS: Record<ToggleSize, { width: number; height: number }> = {
  sm: { width: 32, height: 18 },
  md: { width: 44, height: 24 },
  lg: { width: 56, height: 30 },
};
import type { SidebarStyle } from "@/lib/builder/sidebarStyles";

type ThemeOptions = {
  logo: {
    main: string;
    main_dark: string;
    mobile: string;
    mobile_dark: string;
    transparent: string;
    transparent_dark: string;
    sidebar_icon: string;
    sidebar_icon_dark: string;
    sidebar_expanded: string;
    sidebar_expanded_dark: string;
    /**
     * Naturalne rozmiary plików logo (`[adres, "WxH"]`), mierzone przy każdym
     * "Zapisz" - patrz `measureSavedLogoIntrinsic`. Strona dokłada z nich atrybuty
     * `width`/`height` znacznikom logo. Poza `DEFAULTS`: brak listy to
     * poprawny stan (znaczniki bez atrybutów).
     */
    intrinsic?: IntrinsicSizeEntry[];
  };
  header: {
    alert_bar: {
      enabled: boolean;
      message_pl: string;
      message_en: string;
      link_url: string;
      style: AlertStyle;
      dismissible: boolean;
      icon: AlertIcon;
      cta_label_pl: string;
      cta_label_en: string;
    };
    socials: {
      placement: SocialPlacement;
      facebook: string;
      twitter: string;
      instagram: string;
      linkedin: string;
      youtube: string;
      spotify: string;
      email: string;
      size: number;
    };
  };
  buttons: {
    default_variant: ButtonVariant;
    radius: number;
    padding_x: number;
    padding_y: number;
    font_weight: number;
    uppercase: boolean;
    letter_spacing: number;
  };
  text_fields: {
    style: InputStyle;
    radius: number;
    height: number;
    border_width: number;
    focus_ring: FocusRing;
    focus_ring_width: number;
  };
  toggles: {
    size: ToggleSize;
    width: number;
    height: number;
    radius: number;
    on_color: string;
    off_color: string;
    thumb_color: string;
    label_size: number;
    label_weight: number;
  };
  sidebars: {
    style: SidebarStyle;
  };
  /** Rama strony na desktopie - `@/lib/layout/pageWidth`. */
  page_layout: {
    limit_width: boolean;
    width_pct: number;
    max_width: number;
  };
};

const DEFAULTS: ThemeOptions = {
  logo: {
    main: "",
    main_dark: "",
    mobile: "",
    mobile_dark: "",
    transparent: "",
    transparent_dark: "",
    sidebar_icon: "",
    sidebar_icon_dark: "",
    sidebar_expanded: "",
    sidebar_expanded_dark: "",
  },
  header: {
    alert_bar: {
      enabled: false,
      message_pl: "",
      message_en: "",
      link_url: "",
      style: "brand",
      dismissible: true,
      icon: "auto",
      cta_label_pl: "",
      cta_label_en: "",
    },
    socials: {
      placement: "topbar",
      facebook: "",
      twitter: "",
      instagram: "",
      linkedin: "",
      youtube: "",
      spotify: "",
      email: "",
      size: 16,
    },
  },
  buttons: {
    default_variant: "solid",
    radius: 6,
    padding_x: 16,
    padding_y: 10,
    font_weight: 600,
    uppercase: false,
    letter_spacing: 0,
  },
  text_fields: {
    style: "outline",
    radius: 6,
    height: 35,
    border_width: 1,
    focus_ring: "brand",
    focus_ring_width: 2,
  },
  toggles: {
    size: "md",
    width: 44,
    height: 24,
    radius: 999,
    on_color: "#FA9346",
    off_color: "#d4d4d8",
    thumb_color: "#ffffff",
    label_size: 14,
    label_weight: 500,
  },
  sidebars: {
    style: "style-1",
  },
  page_layout: {
    limit_width: true,
    width_pct: DEFAULT_PAGE_WIDTH_PCT,
    max_width: DEFAULT_PAGE_MAX_WIDTH_PX,
  },
};

/** Szybkie wartości ramy strony (% szerokości ekranu). */
const PAGE_WIDTH_PCT_PRESETS = [70, 75, 80, 85, 90] as const;
/**
 * Typowe szerokości ekranów desktopowych w podglądzie ramy: laptop HD, laptop
 * 14-15", Full HD, QHD i monitor ultraszeroki.
 */
const PAGE_WIDTH_PREVIEW_SCREENS = [1280, 1440, 1920, 2560, 3440] as const;
/** Najszerszy ekran podglądu - skala długości pasków. */
const PAGE_WIDTH_PREVIEW_WIDEST = Math.max(...PAGE_WIDTH_PREVIEW_SCREENS);

const SECTIONS = [
  { id: "logo", labelKey: "themeOptions.sections.logo", icon: ImageIcon },
  { id: "page_layout", labelKey: "themeOptions.sections.pageLayout", icon: PanelsTopLeft },
  { id: "global_colors", labelKey: "themeOptions.sections.globalColors", icon: Eye },
  { id: "backgrounds", labelKey: "themeOptions.sections.backgrounds", icon: Palette },
  { id: "header.alert_bar", labelKey: "themeOptions.sections.alertBar", icon: Megaphone },
  { id: "header.socials", labelKey: "themeOptions.sections.socialIcons", icon: Users },
  { id: "buttons", labelKey: "themeOptions.sections.buttons", icon: MousePointerClick },
  { id: "text_fields", labelKey: "themeOptions.sections.textFields", icon: Pencil },
  { id: "toggles", labelKey: "themeOptions.sections.toggles", icon: SlidersHorizontal },
  { id: "input_colors", labelKey: "themeOptions.sections.inputColors", icon: Palette },
  { id: "icon_colors", labelKey: "themeOptions.sections.iconColors", icon: Palette },
  { id: "link_colors", labelKey: "themeOptions.sections.linkColors", icon: Palette },

  { id: "font_sizes", labelKey: "themeOptions.sections.fontSizes", icon: Heading1 },
  { id: "design", labelKey: "themeOptions.sections.contentStylingAdvanced", icon: Brush },
] as const;

export function ThemeOptionsPane() {
  const { t } = useTranslation(undefined, { keyPrefix: "admin" });
  const { query, save } = useSettings<ThemeOptions>("theme_options", DEFAULTS);
  const canSave = useCanSaveSettings();
  const [draft, setDraft] = useDraft(query.data);
  const [active, setActive] = useState<(typeof SECTIONS)[number]["id"]>(() => {
    if (typeof window !== "undefined") {
      const h = window.location.hash.replace(/^#/, "");
      const found = SECTIONS.find((s) => s.id === h);
      if (found) return found.id;
    }
    return "logo";
  });
  const [logoTab, setLogoTab] = useState<"default" | "mobile" | "transparent" | "sidebar">(
    "default",
  );
  const [historyOpen, setHistoryOpen] = useState(false);
  // Trwa pomiar plików logo poprzedzający zapis (patrz `withLogoIntrinsic`).
  const [measuring, setMeasuring] = useState(false);

  if (!draft) return <SettingsLoadState reads={[query]} loadingLabel={t("themeOptions.loading")} />;

  // Naturalne rozmiary plików logo są mierzone W AKCJI zapisu, a nie efektem w
  // tle: "Zapisz" kliknięte zaraz po otwarciu panelu nie może wyprzedzić
  // pomiaru i zapisać dokumentu bez rozmiarów. Pomiar nigdy nie odrzuca
  // obietnicy (limit 5 s na plik), więc zapis zawsze dochodzi do skutku.
  //
  // Mierzony jest zestaw, który po zapisie ZOSTANIE w wierszu: zapis scala
  // `next` z bieżącym wierszem i żadnego klucza nie usuwa, więc wariant logo,
  // którego `next` nie niesie (rewizja sprzed jego dodania, szkic po jej
  // przywróceniu), nadal jest rysowany na stronie - a lista rozmiarów zastępuje
  // poprzednią w całości. `query.data` to wiersz, jaki zna panel: wczytany albo
  // po własnym ostatnim zapisie.
  const withLogoIntrinsic = async (next: ThemeOptions): Promise<ThemeOptions> => {
    setMeasuring(true);
    try {
      const intrinsic = await measureSavedLogoIntrinsic(next.logo, query.data?.logo);
      return { ...next, logo: { ...next.logo, intrinsic } };
    } finally {
      setMeasuring(false);
    }
  };
  const saveDraft = async () => {
    const next = await withLogoIntrinsic(draft);
    // Szkic dostaje tylko świeżą listę rozmiarów - pola zmienione w trakcie
    // pomiaru zostają w formularzu nietknięte.
    setDraft((d) => (d ? { ...d, logo: { ...d.logo, intrinsic: next.logo.intrinsic } } : d));
    save.mutate(next);
  };

  const patchLogo = (p: Partial<ThemeOptions["logo"]>) =>
    setDraft({ ...draft, logo: { ...draft.logo, ...p } });
  const patchAlert = (p: Partial<ThemeOptions["header"]["alert_bar"]>) =>
    setDraft({
      ...draft,
      header: { ...draft.header, alert_bar: { ...draft.header.alert_bar, ...p } },
    });
  const patchSocials = (p: Partial<ThemeOptions["header"]["socials"]>) =>
    setDraft({ ...draft, header: { ...draft.header, socials: { ...draft.header.socials, ...p } } });
  const patchButtons = (p: Partial<ThemeOptions["buttons"]>) =>
    setDraft({ ...draft, buttons: { ...draft.buttons, ...p } });
  const patchInputs = (p: Partial<ThemeOptions["text_fields"]>) =>
    setDraft({ ...draft, text_fields: { ...draft.text_fields, ...p } });
  const patchToggles = (p: Partial<ThemeOptions["toggles"]>) =>
    setDraft({ ...draft, toggles: { ...draft.toggles, ...p } });
  const patchPageLayout = (p: Partial<ThemeOptions["page_layout"]>) =>
    setDraft({ ...draft, page_layout: { ...draft.page_layout, ...p } });

  return (
    <ThemeOptionsBody
      draft={draft}
      active={active}
      setActive={(id) => setActive(id as typeof active)}
    >
      {/* Panel */}
      <section className="border border-border rounded-lg bg-card p-5 space-y-5">
        {active === "global_colors" ? (
          <GlobalColorsEditor />
        ) : active === "backgrounds" ? (
          <ThemeBackgroundsPane />
        ) : active === "input_colors" ? (
          <ThemeBackgroundsPane
            groupId="input"
            title={t("themeOptions.sections.inputColors")}
            description={t("themeOptions.inputColorsDescription")}
          />
        ) : active === "icon_colors" ? (
          <ThemeBackgroundsPane
            groupId="icons"
            title={t("themeOptions.sections.iconColors")}
            description={t("themeOptions.iconColorsDescription")}
          />
        ) : active === "link_colors" ? (
          <ThemeBackgroundsPane
            groupId="links"
            title={t("themeOptions.sections.linkColors")}
            description={t("themeOptions.linkColorsDescription")}
          />
        ) : active === "font_sizes" ? (
          <ThemeFontSizesPane />
        ) : active === "design" ? (
          <ThemeDesignPane />
        ) : (
          <>
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg">
                {(() => {
                  const s = SECTIONS.find((x) => x.id === active);
                  return s ? t(s.labelKey) : "";
                })()}
              </h3>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setHistoryOpen(true)}
                  title={t("themeOptions.history.title")}
                >
                  <Clock className="w-4 h-4 mr-2" />
                  {t("themeOptions.history.button")}
                </Button>
                <Button
                  size="sm"
                  onClick={() => void saveDraft()}
                  disabled={save.isPending || measuring || !canSave}
                >
                  <Save className="w-4 h-4 mr-2" />{" "}
                  {save.isPending || measuring ? t("themeOptions.saving") : t("themeOptions.save")}
                </Button>
              </div>
            </div>

            {active === "logo" && (
              <div className="space-y-5">
                <LogoPreview logo={draft.logo} tab={logoTab} />
                <LogoTabs value={logoTab} onChange={setLogoTab} />

                {logoTab === "default" && (
                  <div className="grid md:grid-cols-2 gap-4">
                    <ImageSlot
                      label={t("themeOptions.slots.main")}
                      icon={<Sun className="w-3.5 h-3.5" />}
                      previewMode="light"
                      value={draft.logo.main}
                      onChange={(v) => patchLogo({ main: v })}
                      hint={t("themeOptions.hints.recommended120")}
                      folder="theme/logo"
                    />
                    <ImageSlot
                      label={t("themeOptions.slots.mainDark")}
                      icon={<Moon className="w-3.5 h-3.5" />}
                      previewMode="dark"
                      value={draft.logo.main_dark}
                      onChange={(v) => patchLogo({ main_dark: v })}
                      hint={t("themeOptions.hints.darkVariant")}
                      folder="theme/logo"
                    />
                  </div>
                )}

                {logoTab === "mobile" && (
                  <div className="grid md:grid-cols-2 gap-4">
                    <ImageSlot
                      label={t("themeOptions.slots.mobile")}
                      icon={<Smartphone className="w-3.5 h-3.5" />}
                      value={draft.logo.mobile}
                      onChange={(v) => patchLogo({ mobile: v })}
                      hint={t("themeOptions.hints.recommended84")}
                      folder="theme/logo"
                    />
                    <ImageSlot
                      label={t("themeOptions.slots.mobileDark")}
                      icon={<Moon className="w-3.5 h-3.5" />}
                      previewMode="dark"
                      value={draft.logo.mobile_dark}
                      onChange={(v) => patchLogo({ mobile_dark: v })}
                      folder="theme/logo"
                    />
                  </div>
                )}

                {logoTab === "transparent" && (
                  <div className="grid md:grid-cols-2 gap-4">
                    <ImageSlot
                      label={t("themeOptions.slots.transparent")}
                      icon={<Sun className="w-3.5 h-3.5" />}
                      previewMode="light"
                      value={draft.logo.transparent}
                      onChange={(v) => patchLogo({ transparent: v })}
                      hint={t("themeOptions.hints.transparent")}
                      folder="theme/logo"
                    />
                    <ImageSlot
                      label={t("themeOptions.slots.transparentDark")}
                      icon={<Moon className="w-3.5 h-3.5" />}
                      previewMode="dark"
                      value={draft.logo.transparent_dark}
                      onChange={(v) => patchLogo({ transparent_dark: v })}
                      hint={t("themeOptions.hints.darkVariant")}
                      folder="theme/logo"
                    />
                  </div>
                )}

                {logoTab === "sidebar" && (
                  <div className="space-y-4">
                    <div className="rounded-md border border-l-4 border-l-brand bg-brand/5 p-3 text-xs">
                      {t("themeOptions.banners.sidebar")}
                    </div>
                    <div>
                      <div className="text-[11px] uppercase tracking-wider font-bold text-muted-foreground mb-2">
                        {t("themeOptions.headers.sidebarCollapsed")}
                      </div>
                      <div className="grid md:grid-cols-2 gap-4">
                        <ImageSlot
                          label={t("themeOptions.slots.sidebarIcon")}
                          icon={<Sun className="w-3.5 h-3.5" />}
                          previewMode="light"
                          value={draft.logo.sidebar_icon}
                          onChange={(v) => patchLogo({ sidebar_icon: v })}
                          hint={t("themeOptions.hints.sidebarSquare")}
                          folder="theme/logo"
                        />
                        <ImageSlot
                          label={t("themeOptions.slots.sidebarIconDark")}
                          icon={<Moon className="w-3.5 h-3.5" />}
                          previewMode="dark"
                          value={draft.logo.sidebar_icon_dark}
                          onChange={(v) => patchLogo({ sidebar_icon_dark: v })}
                          folder="theme/logo"
                        />
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] uppercase tracking-wider font-bold text-muted-foreground mb-2">
                        {t("themeOptions.headers.sidebarExpanded")}
                      </div>
                      <div className="grid md:grid-cols-2 gap-4">
                        <ImageSlot
                          label={t("themeOptions.slots.sidebarExpanded")}
                          icon={<Sun className="w-3.5 h-3.5" />}
                          previewMode="light"
                          value={draft.logo.sidebar_expanded}
                          onChange={(v) => patchLogo({ sidebar_expanded: v })}
                          hint={t("themeOptions.hints.sidebarOblong")}
                          folder="theme/logo"
                        />
                        <ImageSlot
                          label={t("themeOptions.slots.sidebarExpandedDark")}
                          icon={<Moon className="w-3.5 h-3.5" />}
                          previewMode="dark"
                          value={draft.logo.sidebar_expanded_dark}
                          onChange={(v) => patchLogo({ sidebar_expanded_dark: v })}
                          folder="theme/logo"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {active === "header.alert_bar" && (
              <div className="space-y-4">
                <Row
                  label={t("themeOptions.alertBar.enable")}
                  hint={t("themeOptions.alertBar.enableHint")}
                >
                  <Switch
                    aria-label={t("themeOptions.alertBar.enable")}
                    checked={draft.header.alert_bar.enabled}
                    onCheckedChange={(v) => patchAlert({ enabled: v })}
                  />
                </Row>
                <Row label={t("themeOptions.alertBar.messagePl")}>
                  <Input
                    aria-label={t("themeOptions.alertBar.messagePl")}
                    value={draft.header.alert_bar.message_pl}
                    onChange={(e) => patchAlert({ message_pl: e.target.value })}
                    className="w-[320px] text-xs"
                    placeholder="Nowa publikacja dostępna…"
                  />
                </Row>
                <Row label={t("themeOptions.alertBar.messageEn")}>
                  <Input
                    aria-label={t("themeOptions.alertBar.messageEn")}
                    value={draft.header.alert_bar.message_en}
                    onChange={(e) => patchAlert({ message_en: e.target.value })}
                    className="w-[320px] text-xs"
                    placeholder="New publication available…"
                  />
                </Row>
                <Row
                  label={t("themeOptions.alertBar.link")}
                  hint={t("themeOptions.alertBar.linkHint")}
                >
                  <Input
                    aria-label={t("themeOptions.alertBar.link")}
                    value={draft.header.alert_bar.link_url}
                    onChange={(e) => patchAlert({ link_url: e.target.value })}
                    className="w-[320px] text-xs"
                    placeholder="/blog"
                  />
                </Row>
                <Row label={t("themeOptions.alertBar.style")}>
                  <Select
                    value={draft.header.alert_bar.style}
                    onValueChange={(v) => patchAlert({ style: v as AlertStyle })}
                  >
                    <SelectTrigger
                      aria-label={t("themeOptions.alertBar.style")}
                      className="w-[200px] h-9 text-xs"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="brand">{t("themeOptions.alertBar.styleBrand")}</SelectItem>
                      <SelectItem value="info">{t("themeOptions.alertBar.styleInfo")}</SelectItem>
                      <SelectItem value="warning">
                        {t("themeOptions.alertBar.styleWarning")}
                      </SelectItem>
                      <SelectItem value="success">
                        {t("themeOptions.alertBar.styleSuccess")}
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </Row>
                <Row
                  label={t("themeOptions.alertBar.icon")}
                  hint={t("themeOptions.alertBar.iconHint")}
                >
                  <Select
                    value={
                      isRetiredIconName(draft.header.alert_bar.icon)
                        ? "Star"
                        : draft.header.alert_bar.icon
                    }
                    onValueChange={(v) => patchAlert({ icon: v as AlertIcon })}
                  >
                    <SelectTrigger
                      aria-label={t("themeOptions.alertBar.icon")}
                      className="w-[200px] h-9 text-xs"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="auto">{t("themeOptions.alertBar.iconAuto")}</SelectItem>
                      <SelectItem value="none">{t("themeOptions.alertBar.iconNone")}</SelectItem>
                      <SelectItem value="Megaphone">Megaphone</SelectItem>
                      <SelectItem value="Bell">Bell</SelectItem>
                      <SelectItem value="Info">Info</SelectItem>
                      <SelectItem value="AlertTriangle">Warning</SelectItem>
                      <SelectItem value="Check">Check</SelectItem>
                      <SelectItem value="Star">Star</SelectItem>
                      <SelectItem value="Flame">Flame</SelectItem>
                      <SelectItem value="Mail">Mail</SelectItem>
                    </SelectContent>
                  </Select>
                </Row>
                <Row
                  label={t("themeOptions.alertBar.ctaPl")}
                  hint={t("themeOptions.alertBar.ctaHint")}
                >
                  <Input
                    aria-label={t("themeOptions.alertBar.ctaPl")}
                    value={draft.header.alert_bar.cta_label_pl}
                    onChange={(e) => patchAlert({ cta_label_pl: e.target.value })}
                    className="w-[320px] text-xs"
                    placeholder="Czytaj więcej"
                  />
                </Row>
                <Row label={t("themeOptions.alertBar.ctaEn")}>
                  <Input
                    aria-label={t("themeOptions.alertBar.ctaEn")}
                    value={draft.header.alert_bar.cta_label_en}
                    onChange={(e) => patchAlert({ cta_label_en: e.target.value })}
                    className="w-[320px] text-xs"
                    placeholder="Read more"
                  />
                </Row>
                <Row
                  label={t("themeOptions.alertBar.dismissible")}
                  hint={t("themeOptions.alertBar.dismissibleHint")}
                >
                  <Switch
                    aria-label={t("themeOptions.alertBar.dismissible")}
                    checked={draft.header.alert_bar.dismissible}
                    onCheckedChange={(v) => patchAlert({ dismissible: v })}
                  />
                </Row>
              </div>
            )}

            {active === "header.socials" && (
              <div className="space-y-4">
                <Row
                  label={t("themeOptions.socials.placement")}
                  hint={t("themeOptions.socials.placementHint")}
                >
                  <Select
                    value={draft.header.socials.placement}
                    onValueChange={(v) => patchSocials({ placement: v as SocialPlacement })}
                  >
                    <SelectTrigger
                      aria-label={t("themeOptions.socials.placement")}
                      className="w-[200px] h-9 text-xs"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="topbar">
                        {t("themeOptions.socials.placementTopbar")}
                      </SelectItem>
                      <SelectItem value="navbar">
                        {t("themeOptions.socials.placementNavbar")}
                      </SelectItem>
                      <SelectItem value="both">
                        {t("themeOptions.socials.placementBoth")}
                      </SelectItem>
                      <SelectItem value="hidden">
                        {t("themeOptions.socials.placementHidden")}
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </Row>
                <Row label={t("themeOptions.socials.size")}>
                  <Input
                    aria-label={t("themeOptions.socials.size")}
                    type="number"
                    min={12}
                    max={32}
                    className="w-[120px] text-xs"
                    value={draft.header.socials.size}
                    onChange={(e) => patchSocials({ size: Number(e.target.value) || 16 })}
                  />
                </Row>
                {(
                  [
                    "facebook",
                    "twitter",
                    "instagram",
                    "linkedin",
                    "youtube",
                    "spotify",
                    "email",
                  ] as const
                ).map((k) => (
                  <Row
                    key={k}
                    label={k.charAt(0).toUpperCase() + k.slice(1)}
                    hint={
                      k === "email"
                        ? t("themeOptions.socials.emailHint")
                        : t("themeOptions.socials.profileHint")
                    }
                  >
                    <Input
                      aria-label={k.charAt(0).toUpperCase() + k.slice(1)}
                      value={draft.header.socials[k]}
                      onChange={(e) =>
                        patchSocials({ [k]: e.target.value } as Partial<
                          ThemeOptions["header"]["socials"]
                        >)
                      }
                      className="w-[320px] text-xs"
                      placeholder={k === "email" ? "kontakt@example.com" : `https://${k}.com/...`}
                    />
                  </Row>
                ))}
              </div>
            )}

            {active === "buttons" && (
              <div className="space-y-4">
                <div className="rounded-md border border-l-4 border-l-brand bg-brand/5 p-3 text-xs">
                  {t("themeOptions.buttons.hint")}
                </div>
                <Row label={t("themeOptions.buttons.defaultVariant")}>
                  <Select
                    value={draft.buttons.default_variant}
                    onValueChange={(v) => patchButtons({ default_variant: v as ButtonVariant })}
                  >
                    <SelectTrigger
                      aria-label={t("themeOptions.buttons.defaultVariant")}
                      className="w-[200px] h-9 text-xs"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="solid">{t("themeOptions.signin.variantSolid")}</SelectItem>
                      <SelectItem value="outline">
                        {t("themeOptions.signin.variantOutline")}
                      </SelectItem>
                      <SelectItem value="ghost">Ghost</SelectItem>
                      <SelectItem value="pill">Pill</SelectItem>
                    </SelectContent>
                  </Select>
                </Row>
                <Row
                  label={t("themeOptions.buttons.radius")}
                  hint={t("themeOptions.buttons.radiusHint")}
                >
                  <Input
                    aria-label={t("themeOptions.buttons.radius")}
                    type="number"
                    min={0}
                    max={999}
                    className="w-[120px] text-xs"
                    value={draft.buttons.radius}
                    onChange={(e) => patchButtons({ radius: Number(e.target.value) || 0 })}
                  />
                </Row>
                <Row label={t("themeOptions.buttons.paddingX")}>
                  <Input
                    aria-label={t("themeOptions.buttons.paddingX")}
                    type="number"
                    min={0}
                    max={64}
                    className="w-[120px] text-xs"
                    value={draft.buttons.padding_x}
                    onChange={(e) => patchButtons({ padding_x: Number(e.target.value) || 0 })}
                  />
                </Row>
                <Row label={t("themeOptions.buttons.paddingY")}>
                  <Input
                    aria-label={t("themeOptions.buttons.paddingY")}
                    type="number"
                    min={0}
                    max={48}
                    className="w-[120px] text-xs"
                    value={draft.buttons.padding_y}
                    onChange={(e) => patchButtons({ padding_y: Number(e.target.value) || 0 })}
                  />
                </Row>
                <Row
                  label={t("themeOptions.buttons.fontWeight")}
                  hint={t("themeOptions.buttons.fontWeightHint")}
                >
                  <Select
                    value={String(draft.buttons.font_weight)}
                    onValueChange={(v) => patchButtons({ font_weight: Number(v) })}
                  >
                    <SelectTrigger
                      aria-label={t("themeOptions.buttons.fontWeight")}
                      className="w-[160px] h-9 text-xs"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="400">400 - Regular</SelectItem>
                      <SelectItem value="500">500 - Medium</SelectItem>
                      <SelectItem value="600">600 - Semibold</SelectItem>
                      <SelectItem value="700">700 - Bold</SelectItem>
                    </SelectContent>
                  </Select>
                </Row>
                <Row
                  label={t("themeOptions.buttons.uppercase")}
                  hint={t("themeOptions.buttons.uppercaseHint")}
                >
                  <Switch
                    aria-label={t("themeOptions.buttons.uppercase")}
                    checked={draft.buttons.uppercase}
                    onCheckedChange={(v) => patchButtons({ uppercase: v })}
                  />
                </Row>
                <Row label={t("themeOptions.buttons.letterSpacing")}>
                  <Input
                    aria-label={t("themeOptions.buttons.letterSpacing")}
                    type="number"
                    min={-2}
                    max={8}
                    step={0.1}
                    className="w-[120px] text-xs"
                    value={draft.buttons.letter_spacing}
                    onChange={(e) => patchButtons({ letter_spacing: Number(e.target.value) || 0 })}
                  />
                </Row>
                <ButtonPreview opts={draft.buttons} />
              </div>
            )}

            {active === "text_fields" && (
              <div className="space-y-4">
                <div className="rounded-md border border-l-4 border-l-brand bg-brand/5 p-3 text-xs">
                  {t("themeOptions.inputs.hint")}
                </div>
                <Row label={t("themeOptions.inputs.style")}>
                  <Select
                    value={draft.text_fields.style}
                    onValueChange={(v) => patchInputs({ style: v as InputStyle })}
                  >
                    <SelectTrigger
                      aria-label={t("themeOptions.inputs.style")}
                      className="w-[200px] h-9 text-xs"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="filled">{t("themeOptions.inputs.styleFilled")}</SelectItem>
                      <SelectItem value="outline">
                        {t("themeOptions.inputs.styleOutline")}
                      </SelectItem>
                      <SelectItem value="underline">
                        {t("themeOptions.inputs.styleUnderline")}
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </Row>
                <Row label={t("themeOptions.inputs.radius")}>
                  <Input
                    aria-label={t("themeOptions.inputs.radius")}
                    type="number"
                    min={0}
                    max={32}
                    className="w-[120px] text-xs"
                    value={draft.text_fields.radius}
                    onChange={(e) => patchInputs({ radius: Number(e.target.value) || 0 })}
                  />
                </Row>
                <Row label={t("themeOptions.inputs.height")}>
                  <Input
                    aria-label={t("themeOptions.inputs.height")}
                    type="number"
                    min={28}
                    max={72}
                    className="w-[120px] text-xs"
                    value={draft.text_fields.height}
                    onChange={(e) => patchInputs({ height: Number(e.target.value) || 35 })}
                  />
                </Row>
                <Row label={t("themeOptions.inputs.borderWidth")}>
                  <Input
                    aria-label={t("themeOptions.inputs.borderWidth")}
                    type="number"
                    min={0}
                    max={4}
                    className="w-[120px] text-xs"
                    value={draft.text_fields.border_width}
                    onChange={(e) => patchInputs({ border_width: Number(e.target.value) || 0 })}
                  />
                </Row>
                <Row
                  label={t("themeOptions.inputs.focusRing")}
                  hint={t("themeOptions.inputs.focusRingHint")}
                >
                  <Select
                    value={draft.text_fields.focus_ring}
                    onValueChange={(v) => patchInputs({ focus_ring: v as FocusRing })}
                  >
                    <SelectTrigger
                      aria-label={t("themeOptions.inputs.focusRing")}
                      className="w-[200px] h-9 text-xs"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">{t("themeOptions.inputs.focusNone")}</SelectItem>
                      <SelectItem value="brand">{t("themeOptions.inputs.focusBrand")}</SelectItem>
                      <SelectItem value="border">{t("themeOptions.inputs.focusBorder")}</SelectItem>
                    </SelectContent>
                  </Select>
                </Row>
                <Row label={t("themeOptions.inputs.ringWidth")}>
                  <Input
                    aria-label={t("themeOptions.inputs.ringWidth")}
                    type="number"
                    min={0}
                    max={6}
                    className="w-[120px] text-xs"
                    value={draft.text_fields.focus_ring_width}
                    onChange={(e) => patchInputs({ focus_ring_width: Number(e.target.value) || 0 })}
                  />
                </Row>
                <InputPreview opts={draft.text_fields} />
              </div>
            )}

            {active === "page_layout" && (
              <PageLayoutSection value={draft.page_layout} onChange={patchPageLayout} />
            )}

            {active === "toggles" && (
              <div className="space-y-4">
                <div className="rounded-md border border-l-4 border-l-brand bg-brand/5 p-3 text-xs">
                  {t("themeOptions.toggles.hint")}
                </div>
                <Row label={t("themeOptions.toggles.size")}>
                  <Select
                    value={draft.toggles.size}
                    onValueChange={(v) =>
                      patchToggles({
                        size: v as ToggleSize,
                        ...TOGGLE_SIZE_PRESETS[v as ToggleSize],
                      })
                    }
                  >
                    <SelectTrigger
                      aria-label={t("themeOptions.toggles.size")}
                      className="w-[200px] h-9 text-xs"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="sm">{t("themeOptions.toggles.sizeSm")}</SelectItem>
                      <SelectItem value="md">{t("themeOptions.toggles.sizeMd")}</SelectItem>
                      <SelectItem value="lg">{t("themeOptions.toggles.sizeLg")}</SelectItem>
                    </SelectContent>
                  </Select>
                </Row>
                <Row label={t("themeOptions.toggles.width")}>
                  <Input
                    aria-label={t("themeOptions.toggles.width")}
                    type="number"
                    min={24}
                    max={96}
                    className="w-[120px] text-xs"
                    value={draft.toggles.width}
                    onChange={(e) => patchToggles({ width: Number(e.target.value) || 44 })}
                  />
                </Row>
                <Row label={t("themeOptions.toggles.height")}>
                  <Input
                    aria-label={t("themeOptions.toggles.height")}
                    type="number"
                    min={14}
                    max={48}
                    className="w-[120px] text-xs"
                    value={draft.toggles.height}
                    onChange={(e) => patchToggles({ height: Number(e.target.value) || 24 })}
                  />
                </Row>
                <Row label={t("themeOptions.toggles.radius")}>
                  <Input
                    aria-label={t("themeOptions.toggles.radius")}
                    type="number"
                    min={0}
                    max={999}
                    className="w-[120px] text-xs"
                    value={draft.toggles.radius}
                    onChange={(e) => patchToggles({ radius: Number(e.target.value) || 0 })}
                  />
                </Row>
                <Row label={t("themeOptions.toggles.onColor")}>
                  <AdminColorPicker
                    value={draft.toggles.on_color}
                    onChange={(v) => patchToggles({ on_color: v })}
                  />
                </Row>
                <Row label={t("themeOptions.toggles.offColor")}>
                  <AdminColorPicker
                    value={draft.toggles.off_color}
                    onChange={(v) => patchToggles({ off_color: v })}
                  />
                </Row>
                <Row label={t("themeOptions.toggles.thumbColor")}>
                  <AdminColorPicker
                    value={draft.toggles.thumb_color}
                    onChange={(v) => patchToggles({ thumb_color: v })}
                  />
                </Row>
                <Row label={t("themeOptions.toggles.labelSize")}>
                  <Input
                    aria-label={t("themeOptions.toggles.labelSize")}
                    type="number"
                    min={10}
                    max={24}
                    className="w-[120px] text-xs"
                    value={draft.toggles.label_size}
                    onChange={(e) => patchToggles({ label_size: Number(e.target.value) || 14 })}
                  />
                </Row>
                <Row label={t("themeOptions.toggles.labelWeight")}>
                  <Input
                    aria-label={t("themeOptions.toggles.labelWeight")}
                    type="number"
                    min={300}
                    max={800}
                    step={100}
                    className="w-[120px] text-xs"
                    value={draft.toggles.label_weight}
                    onChange={(e) => patchToggles({ label_weight: Number(e.target.value) || 500 })}
                  />
                </Row>
                <TogglePreview opts={draft.toggles} />
              </div>
            )}
          </>
        )}
      </section>
      <SiteSettingsHistoryDialog
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        settingsKey="theme_options"
        currentValue={draft}
        onRestore={async (value) => {
          // Rewizja niesie rozmiary z chwili jej zapisu - mierzymy logo, które
          // BĘDZIE w wierszu po przywróceniu: pliki rewizji plus warianty,
          // których rewizja nie zna, a zapis je zostawia (`withLogoIntrinsic`).
          const restored = await withLogoIntrinsic(value as ThemeOptions);
          setDraft(restored);
          await save.mutateAsync(restored);
        }}
      />
    </ThemeOptionsBody>
  );
}

function ButtonPreview({ opts }: { opts: ThemeOptions["buttons"] }) {
  // `keyPrefix: "admin"` jak w pozostalych piu komponentach tego pliku - bez niego
  // `t("themeOptions.buttons.preview")` renderowalo GOLY KLUCZ (klucze zyja pod
  // `admin.themeOptions.*`).
  const { t } = useTranslation(undefined, { keyPrefix: "admin" });
  const radius = opts.default_variant === "pill" ? 999 : opts.radius;
  const base: React.CSSProperties = {
    borderRadius: radius,
    paddingLeft: opts.padding_x,
    paddingRight: opts.padding_x,
    paddingTop: opts.padding_y,
    paddingBottom: opts.padding_y,
    fontWeight: opts.font_weight,
    textTransform: opts.uppercase ? "uppercase" : "none",
    letterSpacing: `${opts.letter_spacing}px`,
    fontSize: 14,
  };
  return (
    <div className="rounded-md border border-border bg-background/40 p-4">
      <div className="text-[10px] uppercase tracking-wider text-muted-foreground mb-2">
        {t("themeOptions.buttons.preview")}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button
          style={{
            ...base,
            background: "var(--gc-btn-bg, var(--primary))",
            color: "var(--gc-btn-text, var(--primary-foreground))",
          }}
        >
          Solid
        </button>
        <button
          style={{
            ...base,
            background: "transparent",
            color: "var(--gc-btn-bg, var(--primary))",
            border: `2px solid var(--gc-btn-bg, var(--primary))`,
          }}
        >
          Outline
        </button>
        <button
          style={{
            ...base,
            background: "transparent",
            color: "var(--gc-btn-bg, var(--primary))",
          }}
        >
          Ghost
        </button>
      </div>
    </div>
  );
}

function InputPreview({ opts }: { opts: ThemeOptions["text_fields"] }) {
  // Jak w `ButtonPreview` wyzej: bez prefiksu dwa napisy podgladu byly golymi kluczami.
  const { t } = useTranslation(undefined, { keyPrefix: "admin" });
  const isUnderline = opts.style === "underline";
  const isFilled = opts.style === "filled";
  const style: React.CSSProperties = {
    height: opts.height,
    borderRadius: isUnderline ? 0 : opts.radius,
    borderWidth: isUnderline ? 0 : opts.border_width,
    borderBottomWidth: isUnderline ? Math.max(1, opts.border_width) : opts.border_width,
    borderStyle: "solid",
    borderColor: "var(--gc-input-border, var(--border))",
    background: isFilled
      ? "var(--gc-input-bg, var(--muted))"
      : isUnderline
        ? "transparent"
        : "var(--gc-input-bg, var(--background))",
    color: "var(--gc-input-text, inherit)",
    paddingLeft: isUnderline ? 0 : 12,
    paddingRight: isUnderline ? 0 : 12,
    width: "100%",
    fontSize: 14,
    outline: "none",
  };
  return (
    <div className="rounded-md border border-border bg-background/40 p-4 space-y-2">
      <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
        {t("themeOptions.inputs.preview")}
      </div>
      <Label className="text-xs">E-mail</Label>
      <input type="email" placeholder="twoj@email.pl" style={style} />
      <p className="text-[10px] text-muted-foreground">{t("themeOptions.inputs.hoverHint")}</p>
    </div>
  );
}

function ThemeOptionsBody({
  draft,
  active,
  setActive,
  children,
}: {
  draft: ThemeOptions;
  active: string;
  setActive: (id: string) => void;
  children: React.ReactNode;
}) {
  const { t } = useTranslation(undefined, { keyPrefix: "admin" });
  const sidebarStyle = draft.sidebars?.style ?? "style-1";
  const compact = sidebarStyle === "style-4";
  return (
    <div className="flex gap-4 min-h-[600px]">
      <aside
        data-sidebar="sidebar"
        data-sidebar-style={sidebarStyle}
        className={cn(
          compact ? "w-14" : "w-60",
          "shrink-0 border border-border rounded-lg bg-card p-2 self-start sidebar-shell",
        )}
      >
        <div
          data-sidebar="group-label"
          className="px-2 pb-2 pt-1 text-[10px] uppercase tracking-wider text-muted-foreground font-medium"
        >
          {t("nav.themeOptions")}
        </div>
        <nav className="space-y-0.5">
          {SECTIONS.map((s) => {
            const Icon = s.icon;
            const isActive = active === s.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setActive(s.id)}
                data-sidebar="menu-button"
                data-active={isActive ? "true" : "false"}
                title={t(s.labelKey)}
                className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-[6px] text-sm text-left border-l-2 transition ${
                  isActive
                    ? "border-brand bg-brand/10 text-brand font-medium"
                    : "border-transparent hover:bg-muted text-foreground"
                }`}
              >
                {Icon && <Icon className="w-4 h-4 shrink-0" />}
                <span className={cn("flex-1 truncate", compact && "hidden")}>{t(s.labelKey)}</span>
                {isActive && !compact && <ChevronRight className="w-3 h-3" />}
              </button>
            );
          })}
        </nav>
      </aside>
      <div className="flex-1 min-w-0">{children}</div>
    </div>
  );
}

function LogoTabs({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: "default" | "mobile" | "transparent" | "sidebar") => void;
}) {
  const { t } = useTranslation(undefined, { keyPrefix: "admin" });
  const tabs: {
    id: "default" | "mobile" | "transparent" | "sidebar";
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: "default", label: t("themeOptions.logoTabs.default"), icon: ImageIcon },
    { id: "mobile", label: t("themeOptions.logoTabs.mobile"), icon: Smartphone },
    { id: "transparent", label: t("themeOptions.logoTabs.transparent"), icon: Eye },
    { id: "sidebar", label: t("themeOptions.logoTabs.sidebar"), icon: LayoutDashboard },
  ];
  return (
    <div className="inline-flex flex-wrap gap-1 rounded-[6px] border border-border p-1 bg-muted/30">
      {tabs.map((tab) => {
        const Icon = tab.icon;
        const active = value === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onChange(tab.id)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs transition ${
              active
                ? "bg-brand text-brand-foreground"
                : "hover:bg-background text-muted-foreground"
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Rama strony na desktopie (Elementor: Ustawienia witryny -> Układ -> Szerokość
 * treści, ale płynna). Zapis trafia do `theme_options.page_layout`; renderer
 * przycina wartości do zakresu (`resolvePageFrame`) i liczy ramę tą samą
 * arytmetyką co `clamp()` w CSS (`pageFrameWidthAt`), więc tekst „Rama” i
 * podgląd na typowych ekranach pokazują dokładnie to, co dostanie strona.
 */
function PageLayoutSection({
  value,
  onChange,
}: {
  value: ThemeOptions["page_layout"];
  onChange: (p: Partial<ThemeOptions["page_layout"]>) => void;
}) {
  const { t } = useTranslation(undefined, { keyPrefix: "admin" });
  const frame = resolvePageFrame(value);
  const disabled = value.limit_width === false;
  return (
    <div className="space-y-4" data-testid="page-layout-section">
      <div className="rounded-md border border-l-4 border-l-brand bg-brand/5 p-3 text-xs">
        {t("themeOptions.pageLayout.hint", { breakpoint: PAGE_MAX_WIDTH_MIN_VIEWPORT_PX })}
      </div>
      <Row
        label={t("themeOptions.pageLayout.limitWidth")}
        hint={t("themeOptions.pageLayout.limitWidthHint")}
      >
        <Switch
          checked={!disabled}
          onCheckedChange={(v) => onChange({ limit_width: v })}
          aria-label={t("themeOptions.pageLayout.limitWidth")}
        />
      </Row>
      <Row
        label={t("themeOptions.pageLayout.widthPct")}
        hint={t("themeOptions.pageLayout.widthPctHint", {
          min: MIN_PAGE_WIDTH_PCT,
          max: MAX_PAGE_WIDTH_PCT,
          floor: PAGE_FRAME_FLOOR_PX,
        })}
      >
        <Input
          type="number"
          min={MIN_PAGE_WIDTH_PCT}
          max={MAX_PAGE_WIDTH_PCT}
          step={1}
          disabled={disabled}
          aria-label={t("themeOptions.pageLayout.widthPct")}
          className="w-[120px] text-xs"
          value={value.width_pct}
          onChange={(e) =>
            onChange({ width_pct: Number(e.target.value) || DEFAULT_PAGE_WIDTH_PCT })
          }
        />
      </Row>
      <Row label={t("themeOptions.pageLayout.presets")}>
        <div className="flex flex-wrap justify-end gap-1.5">
          {PAGE_WIDTH_PCT_PRESETS.map((pct) => (
            <Button
              key={pct}
              type="button"
              size="sm"
              variant={frame?.pct === pct ? "default" : "outline"}
              disabled={disabled}
              onClick={() => onChange({ width_pct: pct })}
            >
              {pct}%
            </Button>
          ))}
        </div>
      </Row>
      <Row
        label={t("themeOptions.pageLayout.maxWidth")}
        hint={t("themeOptions.pageLayout.maxWidthHint", {
          min: MIN_PAGE_MAX_WIDTH_PX,
          max: MAX_PAGE_MAX_WIDTH_PX,
        })}
      >
        <Input
          type="number"
          min={MIN_PAGE_MAX_WIDTH_PX}
          max={MAX_PAGE_MAX_WIDTH_PX}
          step={10}
          disabled={disabled}
          aria-label={t("themeOptions.pageLayout.maxWidth")}
          className="w-[120px] text-xs"
          value={value.max_width}
          onChange={(e) =>
            onChange({ max_width: Number(e.target.value) || DEFAULT_PAGE_MAX_WIDTH_PX })
          }
        />
      </Row>
      <div className="space-y-2">
        <p className="text-xs text-muted-foreground" data-testid="page-layout-effective">
          {frame === null
            ? t("themeOptions.pageLayout.effectiveNone")
            : t("themeOptions.pageLayout.effective", {
                pct: frame.pct,
                floor: frame.floorPx,
                max: frame.maxPx,
              })}
        </p>
        <p className="text-[11px] font-medium text-muted-foreground">
          {t("themeOptions.pageLayout.previewTitle")}
        </p>
        <ul className="space-y-1.5" aria-label={t("themeOptions.pageLayout.previewTitle")}>
          {PAGE_WIDTH_PREVIEW_SCREENS.map((screen) => {
            const width = pageFrameWidthAt(frame, screen) ?? screen;
            const share = Math.round((width / screen) * 1000) / 10;
            return (
              <li
                key={screen}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3"
                data-testid={`page-layout-preview-${screen}`}
              >
                <div
                  aria-hidden
                  className="relative h-6 overflow-hidden rounded-sm border border-border bg-muted/40"
                  style={{
                    width: `${Math.round((screen / PAGE_WIDTH_PREVIEW_WIDEST) * 1000) / 10}%`,
                  }}
                >
                  <div
                    className="mx-auto flex h-full gap-0.5 border-x border-dashed border-brand/60 bg-background p-0.5"
                    style={{ width: `${share}%` }}
                  >
                    <div className="h-full flex-[1] rounded-[2px] bg-muted" />
                    <div className="h-full flex-[2] rounded-[2px] bg-brand/20" />
                    <div className="h-full flex-[1] rounded-[2px] bg-muted" />
                  </div>
                </div>
                <span className="text-[11px] tabular-nums text-muted-foreground">
                  {t("themeOptions.pageLayout.previewRow", { screen, frame: width })}
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

function Row({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid grid-cols-[1fr_auto] gap-4 py-2 border-b border-border/60 last:border-0 items-center">
      <div>
        <Label className="text-sm font-medium">{label}</Label>
        {hint && <p className="text-[11px] text-muted-foreground mt-0.5">{hint}</p>}
      </div>
      <div>{children}</div>
    </div>
  );
}

type LogoState = ThemeOptions["logo"];

function useLogoLocations(): Record<string, { title: string; locations: string[] }> {
  const { t } = useTranslation(undefined, { keyPrefix: "admin" });
  const arr = (k: string) => t(k, { returnObjects: true }) as unknown as string[];
  return {
    default: {
      title: t("themeOptions.locations.mainTitle"),
      locations: arr("themeOptions.locations.mainItems"),
    },
    mobile: {
      title: t("themeOptions.locations.mobileTitle"),
      locations: arr("themeOptions.locations.mobileItems"),
    },
    transparent: {
      title: t("themeOptions.locations.transparentTitle"),
      locations: arr("themeOptions.locations.transparentItems"),
    },
    sidebar: {
      title: t("themeOptions.locations.sidebarTitle"),
      locations: arr("themeOptions.locations.sidebarItems"),
    },
  };
}

function LogoPreview({ logo, tab }: { logo: LogoState; tab: string }) {
  const { t } = useTranslation(undefined, { keyPrefix: "admin" });
  const LOGO_LOCATIONS = useLogoLocations();
  const meta = LOGO_LOCATIONS[tab] ?? LOGO_LOCATIONS.default;
  const pick = (light: string | undefined, dark: string | undefined): { l: string; d: string } => {
    const l = light || dark || "";
    const d = dark || light || "";
    return { l, d };
  };
  const sources = (() => {
    if (tab === "mobile") return pick(logo.mobile, logo.mobile_dark);
    if (tab === "transparent")
      return {
        l: logo.transparent || logo.main || "",
        d: logo.transparent_dark || logo.transparent || logo.main_dark || logo.main || "",
      };
    if (tab === "sidebar")
      return {
        l: logo.sidebar_expanded || logo.main || "",
        d: logo.sidebar_expanded_dark || logo.sidebar_expanded || logo.main_dark || logo.main || "",
      };
    return pick(logo.main, logo.main_dark);
  })();

  const Panel = ({ mode, src }: { mode: "light" | "dark"; src: string }) => {
    const isDark = mode === "dark";
    const { theme, toggle } = useTheme();
    const active = (theme === "dark") === isDark;
    return (
      <div
        className="rounded-md border p-4 flex flex-col gap-2 min-h-[110px] transition-all"
        style={{
          background: isDark ? "#141414" : "#F8F6F4",
          borderColor: active ? "#FA9346" : isDark ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.08)",
          color: isDark ? "#e5e7eb" : "#1f1f1f",
          boxShadow: active ? "0 0 0 2px rgba(250,147,70,0.25)" : undefined,
        }}
      >
        <div className="flex items-center justify-between">
          <span className="text-[9px] uppercase tracking-widest" style={{ opacity: 0.6 }}>
            {isDark ? t("themeOptions.preview.darkMode") : t("themeOptions.preview.lightMode")}
            {active ? ` • ${t("themeOptions.preview.activeSuffix")}` : ""}
          </span>
          <button
            type="button"
            onClick={() => {
              if (!active) toggle();
            }}
            title={
              active
                ? t("themeOptions.preview.activeTheme")
                : isDark
                  ? t("themeOptions.preview.switchToDark")
                  : t("themeOptions.preview.switchToLight")
            }
            aria-pressed={active}
            className="group relative w-9 h-9 rounded-full flex items-center justify-center transition-transform hover:scale-110 active:scale-95"
            style={{
              background: isDark
                ? "radial-gradient(circle at 30% 30%, #1f1f1f 0%, #141414 70%)"
                : "radial-gradient(circle at 30% 30%, #fff7e0 0%, #ffd27a 70%)",
              boxShadow: isDark
                ? "inset 0 0 8px rgba(255,255,255,0.08), 0 0 12px rgba(120,150,255,0.25)"
                : "inset 0 0 8px rgba(255,180,60,0.4), 0 0 14px rgba(250,180,70,0.5)",
              border: `1px solid ${isDark ? "rgba(255,255,255,0.15)" : "rgba(250,147,70,0.4)"}`,
            }}
          >
            {isDark ? (
              <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none">
                <path
                  d="M20 14.5A8 8 0 0 1 9.5 4a1 1 0 0 0-1.3-1.2A9.5 9.5 0 1 0 21.2 15.8a1 1 0 0 0-1.2-1.3Z"
                  fill="#e2e8f0"
                />
                <circle cx="16" cy="6" r="0.8" fill="#fff" />
                <circle cx="19" cy="9" r="0.5" fill="#fff" />
                <circle cx="14" cy="3.5" r="0.4" fill="#fff" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none">
                <circle cx="12" cy="12" r="4" fill="#FA9346" />
                <g stroke="#FA9346" strokeWidth="1.8" strokeLinecap="round">
                  <line x1="12" y1="2.5" x2="12" y2="5" />
                  <line x1="12" y1="19" x2="12" y2="21.5" />
                  <line x1="2.5" y1="12" x2="5" y2="12" />
                  <line x1="19" y1="12" x2="21.5" y2="12" />
                  <line x1="5.2" y1="5.2" x2="6.9" y2="6.9" />
                  <line x1="17.1" y1="17.1" x2="18.8" y2="18.8" />
                  <line x1="5.2" y1="18.8" x2="6.9" y2="17.1" />
                  <line x1="17.1" y1="6.9" x2="18.8" y2="5.2" />
                </g>
              </svg>
            )}
          </button>
        </div>
        <div className="flex-1 flex items-center justify-center">
          {src ? (
            <img
              src={src}
              alt={`${meta.title} ${mode}`}
              className="max-h-14 max-w-full object-contain"
            />
          ) : (
            <span className="text-[11px]" style={{ opacity: 0.5 }}>
              {t("themeOptions.preview.noImage")}
            </span>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="rounded-lg border border-border bg-card/40 overflow-hidden">
      <div
        className="rounded-t-lg text-white text-xs font-semibold px-3 py-2"
        style={{ background: "#FA9346" }}
      >
        {t("themeOptions.preview.previewOf")} {meta.title}
      </div>
      <div className="p-3 space-y-3">
        <div className="grid grid-cols-2 gap-2">
          <Panel mode="light" src={sources.l} />
          <Panel mode="dark" src={sources.d} />
        </div>
        <div className="rounded-md bg-muted/50 p-2.5">
          <div className="text-[10px] uppercase tracking-wider font-bold text-muted-foreground mb-1.5">
            {t("themeOptions.preview.locations")}
          </div>
          <ul className="text-[11px] space-y-0.5 text-foreground/80">
            {meta.locations.map((l) => (
              <li key={l} className="flex gap-1.5">
                <span className="text-brand">•</span>
                <span>{l}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

/** Podglad przelacznika - odzwierciedla dokladnie zapisywane wartosci. */
export function TogglePreview({ opts }: { opts: ThemeOptions["toggles"] }) {
  const { t } = useTranslation(undefined, { keyPrefix: "admin" });
  const thumb = Math.max(8, opts.height - 4);
  const track = (on: boolean): React.CSSProperties => ({
    width: opts.width,
    height: opts.height,
    borderRadius: opts.radius,
    background: on ? opts.on_color : opts.off_color,
    display: "inline-flex",
    alignItems: "center",
    justifyContent: on ? "flex-end" : "flex-start",
    padding: 2,
  });
  const knob: React.CSSProperties = {
    width: thumb,
    height: thumb,
    borderRadius: opts.radius >= 999 ? 999 : Math.max(0, opts.radius - 2),
    background: opts.thumb_color,
  };
  const label: React.CSSProperties = {
    fontSize: opts.label_size,
    fontWeight: opts.label_weight,
  };
  return (
    <div className="rounded-md border border-border p-4 space-y-3">
      <div className="text-xs text-muted-foreground">{t("themeOptions.toggles.preview")}</div>
      <div className="flex items-center gap-6">
        <span className="inline-flex items-center gap-2">
          <span data-preview-track="on" style={track(true)}>
            <span style={knob} />
          </span>
          <span style={label}>{t("themeOptions.toggles.previewOn")}</span>
        </span>
        <span className="inline-flex items-center gap-2">
          <span data-preview-track="off" style={track(false)}>
            <span style={knob} />
          </span>
          <span style={label}>{t("themeOptions.toggles.previewOff")}</span>
        </span>
      </div>
    </div>
  );
}
