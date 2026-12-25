// Panel czasu czytania (/admin/reading-time).
//
// Steruje WSZYSTKIMI parametrami algorytmu z lib/readingTime.ts poprzez
// site_settings["reading_time"]: strona publiczna, JSON-LD, blok reading-time
// i podgląd w edytorze liczą tym samym rdzeniem, więc zapis tutaj natychmiast
// rzutuje na wpisy (`useSettings` publikuje zapisaną wartość w zbiorczym cache).
//
// Podział uprawnień:
//   - admin: włącznik, wpm PL/EN, minimum, zaokrąglanie,
//   - super admin: dodatkowo parametry zaawansowane (krzywa obrazów, mnożnik
//     kodu) - sekcja ukryta dla zwykłego admina.
// Podgląd na żywo liczy PL i EN SYMULTANICZNIE na bieżących (niezapisanych)
// wartościach, żeby było widać skutek zmiany zanim trafi do czytelników.
import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/hooks/useAuth";
import { useCanSaveSettings } from "@/lib/admin/settingsAccess";
import { useValidatedSettings } from "@/lib/admin/useValidatedSettings";
import {
  computeBilingualReadingStats,
  DEFAULT_READING_TIME_SETTINGS,
  READING_TIME_SETTINGS_KEY,
  readingTimeSettingsSchema,
  type ReadingTimeSettings,
} from "@/lib/readingTime";
import { AdminPageHeader } from "@/components/admin/shell/AdminPageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { SettingsLoadState } from "@/components/admin/settings/SettingsLoadState";
import { ShieldAlert } from "lucide-react";
import { activeLang } from "@/lib/seo/head";
import { getRequestUrl } from "@/lib/seo/request";
import { RestoreDefaultsButton } from "@/components/admin/atoms/RestoreDefaultsButton";

export const Route = createFileRoute("/admin/reading-time")({
  head: () => {
    // head() biegnie POZA drzewem Reacta i poza dostawcą i18next, więc `t()` tu
    // nie istnieje - język bierzemy z adresu przez `activeLang`. Trasy /admin są
    // w NON_LOCALIZED_PREFIXES, więc w praktyce rozstrzyga ciasteczko języka; to
    // jednak ta sama wartość, którą widzi ciało strony, a o zgodność karty
    // przeglądarki z interfejsem tu właśnie chodzi.
    const lang = activeLang(getRequestUrl() || "/admin/reading-time");
    return {
      meta: [
        { name: "robots", content: "noindex, nofollow" },
        { title: lang === "en" ? "Reading time - admin" : "Czas czytania - admin" },
      ],
    };
  },
  component: ReadingTimeAdmin,
});

const SAMPLE_PL =
  "Wklej tu fragment artykułu, aby zobaczyć wyliczenie. Ten przykładowy akapit " +
  "pokazuje, jak zmiana prędkości czytania lub zaokrąglania wpływa na wynik dla " +
  "polskiej wersji tekstu.";
const SAMPLE_EN =
  "Paste an article fragment here to preview the calculation. This sample " +
  "paragraph shows how changing the reading speed or rounding affects the " +
  "result for the English version.";

function NumberField({
  id,
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  hint,
}: {
  id: string;
  label: string;
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  step?: number;
  hint?: string;
}) {
  return (
    // `content-start`: przy wyższym sąsiedzie siatka rozsunęłaby etykietę i pole.
    <div className="grid content-start gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type="number"
        value={value}
        min={min}
        max={max}
        step={step}
        onChange={(e) => {
          const n = Number(e.target.value);
          if (!Number.isNaN(n)) onChange(n);
        }}
      />
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function ReadingTimeAdmin() {
  const { t } = useTranslation();
  const { isSuperAdmin } = useAuth();
  const canSave = useCanSaveSettings("admin");
  const {
    query,
    save,
    draft: loadedDraft,
    setDraft,
    patchDraft,
  } = useValidatedSettings<ReadingTimeSettings>(
    READING_TIME_SETTINGS_KEY,
    DEFAULT_READING_TIME_SETTINGS,
    readingTimeSettingsSchema,
  );
  // Do czasu odczytu formularza nie ma - wartość służy tylko podglądowi.
  const draft = loadedDraft ?? DEFAULT_READING_TIME_SETTINGS;
  const [samplePl, setSamplePl] = useState(SAMPLE_PL);
  const [sampleEn, setSampleEn] = useState(SAMPLE_EN);
  const [sampleImages, setSampleImages] = useState(0);

  const set = <K extends keyof ReadingTimeSettings>(k: K, v: ReadingTimeSettings[K]) =>
    patchDraft((d) => ({ ...d, [k]: v }));

  // Walidacja draftu na żywo - zapisujemy tylko wartości przechodzące schemat.
  const parsed = readingTimeSettingsSchema.safeParse(draft);

  // Symultaniczny podgląd PL/EN na BIEŻĄCYCH wartościach draftu.
  const preview = useMemo(() => {
    const settings = parsed.success ? parsed.data : DEFAULT_READING_TIME_SETTINGS;
    return computeBilingualReadingStats(
      {
        pl: { extraText: samplePl, images: sampleImages },
        en: { extraText: sampleEn, images: sampleImages },
      },
      settings,
    );
  }, [parsed, samplePl, sampleEn, sampleImages]);

  const resetDefaults = () => setDraft(DEFAULT_READING_TIME_SETTINGS);

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title={t("admin.readingTime.title")}
        description={t("admin.readingTime.subtitle")}
        actions={
          <RestoreDefaultsButton
            onRestore={resetDefaults}
            label={t("admin.readingTime.reset")}
            disabled={!loadedDraft || !canSave}
          />
        }
      />

      {!loadedDraft ? (
        <SettingsLoadState reads={[query]} />
      ) : (
        <>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">{t("admin.readingTime.basic")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="flex items-center gap-3">
                <Switch
                  id="rt-enabled"
                  checked={draft.enabled}
                  onCheckedChange={(v) => set("enabled", !!v)}
                />
                <Label htmlFor="rt-enabled">{t("admin.readingTime.enabled")}</Label>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <NumberField
                  id="rt-wpm-pl"
                  label={t("admin.readingTime.wpmPl")}
                  value={draft.wpm_pl}
                  onChange={(v) => set("wpm_pl", v)}
                  min={60}
                  max={1200}
                  hint={t("admin.readingTime.wpmPlHint")}
                />
                <NumberField
                  id="rt-wpm-en"
                  label={t("admin.readingTime.wpmEn")}
                  value={draft.wpm_en}
                  onChange={(v) => set("wpm_en", v)}
                  min={60}
                  max={1200}
                  hint={t("admin.readingTime.wpmEnHint")}
                />
                <NumberField
                  id="rt-min"
                  label={t("admin.readingTime.min")}
                  value={draft.min_minutes}
                  onChange={(v) => set("min_minutes", v)}
                  min={0}
                  max={10}
                />
                <div className="grid content-start gap-1.5">
                  <Label htmlFor="rt-rounding">{t("admin.readingTime.rounding")}</Label>
                  <Select
                    value={draft.rounding}
                    onValueChange={(v) => set("rounding", v as ReadingTimeSettings["rounding"])}
                  >
                    <SelectTrigger id="rt-rounding">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="round">{t("admin.readingTime.roundingRound")}</SelectItem>
                      <SelectItem value="ceil">{t("admin.readingTime.roundingCeil")}</SelectItem>
                      <SelectItem value="floor">{t("admin.readingTime.roundingFloor")}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </CardContent>
          </Card>

          {isSuperAdmin && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <ShieldAlert className="h-4 w-4 text-brand-ink" aria-hidden />
                  {t("admin.readingTime.advanced")}
                </CardTitle>
              </CardHeader>
              <CardContent className="grid gap-4 sm:grid-cols-2">
                <NumberField
                  id="rt-img-head"
                  label={t("admin.readingTime.imgHead")}
                  value={draft.image_seconds_head}
                  onChange={(v) => set("image_seconds_head", v)}
                  min={0}
                  max={60}
                />
                <NumberField
                  id="rt-img-tail"
                  label={t("admin.readingTime.imgTail")}
                  value={draft.image_seconds_tail}
                  onChange={(v) => set("image_seconds_tail", v)}
                  min={0}
                  max={60}
                />
                <NumberField
                  id="rt-img-count"
                  label={t("admin.readingTime.imgCount")}
                  value={draft.image_head_count}
                  onChange={(v) => set("image_head_count", v)}
                  min={0}
                  max={50}
                />
                <NumberField
                  id="rt-code"
                  label={t("admin.readingTime.codeFactor")}
                  value={draft.code_wpm_factor}
                  onChange={(v) => set("code_wpm_factor", v)}
                  min={0.1}
                  max={1}
                  step={0.05}
                  hint={t("admin.readingTime.codeFactorHint")}
                />
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle className="text-base">{t("admin.readingTime.preview")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="grid gap-1.5">
                  <Label htmlFor="rt-sample-pl">{t("admin.readingTime.samplePl")}</Label>
                  <Textarea
                    id="rt-sample-pl"
                    rows={5}
                    value={samplePl}
                    onChange={(e) => setSamplePl(e.target.value)}
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="rt-sample-en">{t("admin.readingTime.sampleEn")}</Label>
                  <Textarea
                    id="rt-sample-en"
                    rows={5}
                    value={sampleEn}
                    onChange={(e) => setSampleEn(e.target.value)}
                  />
                </div>
              </div>
              <div className="grid max-w-xs gap-1.5">
                <Label htmlFor="rt-sample-images">{t("admin.readingTime.sampleImages")}</Label>
                <Input
                  id="rt-sample-images"
                  type="number"
                  min={0}
                  max={100}
                  value={sampleImages}
                  onChange={(e) => setSampleImages(Math.max(0, Number(e.target.value) || 0))}
                />
              </div>
              <div
                className="flex flex-wrap gap-6 rounded-lg border border-border bg-muted/30 px-4 py-3 text-sm"
                role="status"
                aria-live="polite"
              >
                <span>
                  <strong>PL:</strong>{" "}
                  {t("admin.readingTime.previewValue", {
                    min: preview.pl.minutes,
                    words: preview.pl.words,
                  })}
                </span>
                <span>
                  <strong>EN:</strong>{" "}
                  {t("admin.readingTime.previewValue", {
                    min: preview.en.minutes,
                    words: preview.en.words,
                  })}
                </span>
                {!draft.enabled && (
                  <span className="text-muted-foreground">
                    {t("admin.readingTime.disabledNote")}
                  </span>
                )}
              </div>
            </CardContent>
          </Card>

          <div className="flex flex-wrap items-center justify-end gap-3">
            <Button
              onClick={() => parsed.success && save.mutate(parsed.data)}
              disabled={save.isPending || !parsed.success || !canSave}
            >
              {save.isPending ? t("admin.saving") : t("admin.save")}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
