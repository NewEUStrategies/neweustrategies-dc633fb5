// Admin panel: /admin/expert-layouts - globalne ustawienia layoutu strony
// eksperta (8 wariantów + widoczność sekcji + kolejność + kolory hero).
// Ustawienia zapisywane w `expert_layout_settings` per tenant; ekspert może
// pojedyncze pola nadpisać na własnej stronie /author/$slug inline-edytorem
// (ExpertLayoutInlineEditor) - merge robi `mergeExpertLayout`.
//
// BEZ WŁASNEGO `<AdminShell>`: trasa jest dzieckiem layoutu `/admin`, który
// SAM owija `<Outlet/>` w powłokę panelu. Zagnieżdżona `<AdminShell hideSidebar>`
// dawała drugi `<main id="main-content">` w kolumnie treści i pływający drugi
// przełącznik języka (`AdminLangBar`).
import { createFileRoute } from "@tanstack/react-router";
import { ArrowDown, ArrowUp, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { adminToast } from "@/lib/adminToasts";
import { ensureI18n as ensureAdminLayoutsI18n } from "@/lib/i18n-admin-layouts";
import { ensureI18n as ensureEditorI18n } from "@/lib/i18n-expert-layout-editor";
import { ExpertLayoutPreview } from "@/components/admin/ExpertLayoutPreview";
import { SettingToggle } from "@/components/admin/atoms/SettingToggle";
import { AdminLoadError } from "@/components/admin/molecules/AdminLoadError";
import { AdminPageHeader } from "@/components/admin/shell/AdminPageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useCanSaveSettings } from "@/lib/admin/settingsAccess";
import { adminPageHead } from "@/lib/adminPageHead";
import { ExpertPresetThumb } from "@/components/experts/ExpertPresetThumb";
import {
  useExpertLayoutSettings,
  useSaveExpertLayoutSettings,
} from "@/hooks/useExpertLayoutSettings";
import {
  DEFAULT_EXPERT_SECTION_ORDER,
  EXPERT_LAYOUT_PRESETS,
  EXPERT_SECTIONS,
  type ExpertLayoutSettings,
  type ExpertSectionKey,
} from "@/lib/expertLayouts";

export const Route = createFileRoute("/admin/expert-layouts")({
  head: () =>
    adminPageHead(
      "Layouty stron ekspertów",
      "Domyślny układ strony eksperta: sekcje, kolejność, szerokość i kolory.",
    ),
  component: Page,
});

function Page() {
  // Rejestracja słowników w chunku trasy (nie w entry) - patrz lib/i18n-*.
  // Etykiety współdzielone z publicznym inline-edytorem eksperta (sekcje,
  // strzałki, wycentrowanie, akcent) mają właściciela w słowniku edytora.
  ensureAdminLayoutsI18n();
  ensureEditorI18n();
  const { t, i18n } = useTranslation();
  const query = useExpertLayoutSettings();
  const { data } = query;
  const canSave = useCanSaveSettings("admin");
  const save = useSaveExpertLayoutSettings();
  const [local, setLocal] = useState<ExpertLayoutSettings | null>(null);
  const [savedAt, setSavedAt] = useState(0);

  useEffect(() => {
    if (data && !local) setLocal(data);
  }, [data, local]);

  if (!local) {
    return (
      <div className="space-y-4">
        <AdminPageHeader
          className="mb-0"
          title={t("adminLayouts.expertLayouts.pageTitle")}
          description={t("adminLayouts.expertLayouts.intro")}
        />
        {query.isError ? (
          <AdminLoadError retrying={query.isFetching} onRetry={() => void query.refetch()} />
        ) : (
          <p className="text-muted-foreground">{t("adminLayouts.expertLayouts.loading")}</p>
        )}
      </div>
    );
  }

  const isEn = i18n.language === "en";

  const upd = (p: Partial<ExpertLayoutSettings>) => setLocal({ ...local, ...p });

  const onSave = async () => {
    const { tenant_id: _t, ...rest } = local;
    void _t;
    try {
      await save.mutateAsync(rest);
      setSavedAt(Date.now());

      toast.success(adminToast.layoutSaved());
    } catch (e) {
      const msg = e instanceof Error ? e.message : t("adminLayouts.expertLayouts.saveFailed");
      toast.error(t("adminLayouts.expertLayouts.saveErrorToast", { msg }));
      console.error("[expert-layouts] save failed", e);
    }
  };

  const setVisibility = (key: ExpertSectionKey, value: boolean) => {
    const map: Record<ExpertSectionKey, keyof ExpertLayoutSettings> = {
      hero_cover: "show_hero_cover",
      expertise_bar: "show_expertise_bar",
      details: "show_details",
      social_row: "show_social_row",
      contact_card: "show_contact_card",
      media_mentions: "show_media_mentions",
      podcast_strip: "show_podcast_strip",
      materials: "show_materials",
      cv: "show_cv",
      programs: "show_programs",
    };
    upd({ [map[key]]: value } as Partial<ExpertLayoutSettings>);
  };

  const isVisible = (key: ExpertSectionKey): boolean => {
    const map: Record<ExpertSectionKey, boolean> = {
      hero_cover: local.show_hero_cover,
      expertise_bar: local.show_expertise_bar,
      details: local.show_details,
      social_row: local.show_social_row,
      contact_card: local.show_contact_card,
      media_mentions: local.show_media_mentions,
      podcast_strip: local.show_podcast_strip,
      materials: local.show_materials,
      cv: local.show_cv,
      programs: local.show_programs,
    };
    return map[key];
  };

  const order = local.section_order?.length ? local.section_order : DEFAULT_EXPERT_SECTION_ORDER;

  const moveSection = (idx: number, dir: -1 | 1) => {
    const next = [...order];
    const target = idx + dir;
    if (target < 0 || target >= next.length) return;
    [next[idx], next[target]] = [next[target], next[idx]];
    upd({ section_order: next });
  };

  return (
    <div className="space-y-6">
      <AdminPageHeader
        className="mb-0"
        title={t("adminLayouts.expertLayouts.pageTitle")}
        description={t("adminLayouts.expertLayouts.intro")}
        actions={
          <Button onClick={onSave} disabled={save.isPending || !canSave}>
            {save.isPending ? t("adminLayouts.expertLayouts.saving") : t("common.save")}
          </Button>
        }
      />

      {/* Presety - 8 wariantów */}
      <section className="space-y-2">
        <div className="flex items-baseline justify-between gap-3 flex-wrap">
          <h2 className="m-0">{t("adminLayouts.expertLayouts.defaultPreset")}</h2>
          <span className="text-xs text-muted-foreground">
            {t("adminLayouts.expertLayouts.selectedPrefix")}{" "}
            <b>
              {(() => {
                const sel = EXPERT_LAYOUT_PRESETS.find((p) => p.id === local.default_preset);
                return isEn ? sel?.label_en : sel?.label_pl;
              })()}
            </b>
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {EXPERT_LAYOUT_PRESETS.map((p) => {
            const active = local.default_preset === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => upd({ default_preset: p.id })}
                aria-pressed={active}
                className={`rounded-md border p-3 text-left transition-colors ${
                  active
                    ? "border-brand ring-1 ring-brand/40"
                    : "border-border hover:border-brand/60 bg-card"
                }`}
              >
                <ExpertPresetThumb id={p.id} />
                <p className="m-0 mt-2.5 font-medium text-foreground">
                  {isEn ? p.label_en : p.label_pl}
                </p>
                <p className="text-xs text-muted-foreground leading-snug mt-1">
                  {isEn ? p.description_en : p.description_pl}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Widoczność + kolejność sekcji */}
      <section className="space-y-2">
        <h2 className="m-0">{t("adminLayouts.expertLayouts.sectionsHeading")}</h2>
        <p className="text-xs text-muted-foreground">
          {t("adminLayouts.expertLayouts.sectionsHint")}
        </p>
        <ul className="m-0 max-w-4xl list-none divide-y divide-border rounded-md border border-border bg-card p-0">
          {order.map((key, idx) => (
            <li key={key} className="flex items-center justify-between gap-3 px-3 py-1.5">
              <div className="flex items-center gap-2 min-w-0">
                <span className="tabular-nums text-muted-foreground w-5 shrink-0">{idx + 1}.</span>
                <span className="truncate">{t(`adminLayouts.expertLayouts.sections.${key}`)}</span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => moveSection(idx, -1)}
                  disabled={idx === 0}
                  aria-label={t("adminLayouts.expertLayouts.moveUp")}
                  title={t("adminLayouts.expertLayouts.moveUp")}
                >
                  <ArrowUp aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => moveSection(idx, 1)}
                  disabled={idx === order.length - 1}
                  aria-label={t("adminLayouts.expertLayouts.moveDown")}
                  title={t("adminLayouts.expertLayouts.moveDown")}
                >
                  <ArrowDown aria-hidden="true" />
                </Button>
                <Switch
                  checked={isVisible(key)}
                  onCheckedChange={(v) => setVisibility(key, v)}
                  aria-label={t(`adminLayouts.expertLayouts.sections.${key}`)}
                />
              </div>
            </li>
          ))}
        </ul>
        {order.length !== EXPERT_SECTIONS.length && (
          <Button
            type="button"
            variant="outline"
            onClick={() => upd({ section_order: DEFAULT_EXPERT_SECTION_ORDER })}
          >
            {t("adminLayouts.expertLayouts.restoreOrder")}
          </Button>
        )}
      </section>

      {/* Wycentrowanie + szerokość */}
      <section className="grid max-w-4xl gap-6 md:grid-cols-2">
        <div className="space-y-1">
          <h2 className="mb-2 mt-0">{t("adminLayouts.expertLayouts.centeringHeading")}</h2>
          <SettingToggle
            label={t("adminLayouts.expertLayouts.centerHero")}
            checked={local.center_hero}
            onCheckedChange={(v) => upd({ center_hero: v })}
          />
          <SettingToggle
            label={t("adminLayouts.expertLayouts.centerDetails")}
            checked={local.center_details}
            onCheckedChange={(v) => upd({ center_details: v })}
          />
        </div>

        <div className="space-y-1">
          <h2 className="mb-2 mt-0">{t("adminLayouts.expertLayouts.widthTypoHeading")}</h2>
          <label className="block text-xs">
            <span className="text-muted-foreground">
              {t("adminLayouts.expertLayouts.maxWidth")}
            </span>
            <Input
              type="number"
              min={880}
              max={1600}
              value={local.max_width}
              onChange={(e) =>
                upd({ max_width: Math.max(880, Math.min(1600, Number(e.target.value) || 1200)) })
              }
              className="mt-1"
            />
          </label>
          <div className="grid grid-cols-2 gap-2 pt-1">
            <label className="text-xs">
              <span className="text-muted-foreground">
                {t("adminLayouts.expertLayouts.nameMobile")}
              </span>
              <Input
                type="number"
                min={20}
                max={80}
                value={local.name_size_base}
                onChange={(e) => upd({ name_size_base: Number(e.target.value) || 36 })}
                className="mt-1"
              />
            </label>
            <label className="text-xs">
              <span className="text-muted-foreground">
                {t("adminLayouts.expertLayouts.nameDesktop")}
              </span>
              <Input
                type="number"
                min={24}
                max={96}
                value={local.name_size_lg}
                onChange={(e) => upd({ name_size_lg: Number(e.target.value) || 48 })}
                className="mt-1"
              />
            </label>
          </div>
        </div>
      </section>

      {/* Kolory */}
      <section className="space-y-2">
        <h2 className="m-0">{t("adminLayouts.expertLayouts.colorsHeading")}</h2>
        <p className="text-xs text-muted-foreground">
          {t("adminLayouts.expertLayouts.colorsHint")}
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <ColorField
            label={t("adminLayouts.expertLayouts.heroBgLight")}
            value={local.hero_bg_color}
            onChange={(v) => upd({ hero_bg_color: v })}
          />
          <ColorField
            label={t("adminLayouts.expertLayouts.heroBgDark")}
            value={local.hero_bg_color_dark}
            onChange={(v) => upd({ hero_bg_color_dark: v })}
          />
          <ColorField
            label={t("adminLayouts.expertLayouts.heroTextLight")}
            value={local.hero_text_color}
            onChange={(v) => upd({ hero_text_color: v })}
          />
          <ColorField
            label={t("adminLayouts.expertLayouts.heroTextDark")}
            value={local.hero_text_color_dark}
            onChange={(v) => upd({ hero_text_color_dark: v })}
          />
          <ColorField
            label={t("adminLayouts.expertLayouts.accentLight")}
            value={local.accent_color}
            onChange={(v) => upd({ accent_color: v })}
          />
          <ColorField
            label={t("adminLayouts.expertLayouts.accentDark")}
            value={local.accent_color_dark}
            onChange={(v) => upd({ accent_color_dark: v })}
          />
          <ColorField
            label={t("adminLayouts.expertLayouts.bioBulletLight")}
            value={local.bio_bullet_color}
            onChange={(v) => upd({ bio_bullet_color: v })}
          />
          <ColorField
            label={t("adminLayouts.expertLayouts.bioBulletDark")}
            value={local.bio_bullet_color_dark}
            onChange={(v) => upd({ bio_bullet_color_dark: v })}
          />
        </div>
      </section>

      <ExpertLayoutPreview settings={local} savedAt={savedAt} />
    </div>
  );
}

function ColorField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string | null;
  onChange: (v: string | null) => void;
}) {
  const { t } = useTranslation();
  const isSet = Boolean(value);
  return (
    <label className="block space-y-1.5 text-xs">
      <span className="block font-medium text-foreground">{label}</span>
      <div className="flex items-center gap-2">
        <div
          className="relative size-8 shrink-0 overflow-hidden rounded-md border border-border"
          style={{
            backgroundColor: isSet ? (value as string) : "transparent",
            backgroundImage: isSet
              ? undefined
              : "repeating-conic-gradient(var(--muted) 0% 25%, var(--background) 0% 50%)",
            backgroundSize: isSet ? undefined : "10px 10px",
          }}
        >
          <input
            type="color"
            value={value ?? "#3366cc"}
            onChange={(e) => onChange(e.target.value)}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            aria-label={label}
          />
        </div>
        <Input
          type="text"
          placeholder={t("adminLayouts.expertLayouts.colorAutoPlaceholder")}
          value={value ?? ""}
          onChange={(e) => onChange(e.target.value.trim() || null)}
          className="min-w-0 flex-1 font-mono"
          aria-label={label}
        />
        {isSet && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="shrink-0"
            onClick={() => onChange(null)}
            aria-label={t("adminLayouts.expertLayouts.clear")}
            title={t("adminLayouts.expertLayouts.clearTitle")}
          >
            <X aria-hidden="true" />
          </Button>
        )}
      </div>
    </label>
  );
}
