import { adminPageHead } from "@/lib/adminPageHead";
import { AdminSelect } from "@/components/admin/blocks/AdminSelect";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  useAdminPostLayoutSettings,
  useSavePostLayoutSettings,
} from "@/hooks/usePostLayoutSettingsAdmin";
import { clampNumber, draftDirty } from "@/lib/admin/panelDraft";
import type { PostLayoutSettings } from "@/lib/postLayouts";
import { createContext, useContext, useEffect, useId, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { X } from "lucide-react";
import { toast } from "sonner";
import { SettingToggle } from "@/components/admin/atoms/SettingToggle";
import { ContentAccessNotice } from "@/components/admin/content/ContentAccessNotice";
import { AdminLoadError } from "@/components/admin/molecules/AdminLoadError";
import { AdminPageHeader } from "@/components/admin/shell/AdminPageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useCanSaveSettings } from "@/lib/admin/settingsAccess";

export const Route = createFileRoute("/admin/content-area")({
  head: () =>
    adminPageHead(
      "Obszar treści wpisu",
      "Szerokości, listy, hiperłącza i podpisy obrazów w treści wpisu.",
    ),
  component: Page,
});

// ---------- helpers -----------------------------------------------------------

const HEX_RE = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

/** Pola `next`, których wartość różni się od `base` (porównanie jak `draftDirty`). */
function changedFields<T extends object>(next: T, base: T): Partial<T> {
  const out: Partial<T> = {};
  for (const key of Object.keys(next) as Array<keyof T>) {
    if (JSON.stringify(next[key]) !== JSON.stringify(base[key])) out[key] = next[key];
  }
  return out;
}

function toHexOrKeep(v: string | null | undefined): string {
  if (!v) return "#000000";
  if (HEX_RE.test(v)) return v.length === 4 ? `#${v[1]}${v[1]}${v[2]}${v[2]}${v[3]}${v[3]}` : v;
  return "#000000";
}

// ---------- shared UI atoms ---------------------------------------------------

/**
 * Id etykiety pola. Etykiety były gołymi `<span>`, więc pola liczbowe, listy
 * i pola kolorów nie miały nazwy dostępnej - czytnik ekranu ogłaszał „pole
 * edycji, 760" bez słowa, czego dotyczy liczba. `<label>` nie wchodzi w grę:
 * pole koloru to dwie kontrolki i przycisk.
 */
const FieldLabelContext = createContext<string | undefined>(undefined);

function FieldShell({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  const labelId = useId();
  return (
    <div role="group" aria-labelledby={labelId} className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <span id={labelId} className="text-xs font-medium text-foreground">
          {label}
        </span>
        {hint ? <span className="text-xs text-muted-foreground">{hint}</span> : null}
      </div>
      <FieldLabelContext.Provider value={labelId}>{children}</FieldLabelContext.Provider>
    </div>
  );
}

function NumberField({
  value,
  onChange,
  min,
  max,
  step = 1,
  unit,
}: {
  value: number;
  onChange: (n: number) => void;
  min: number;
  max: number;
  step?: number;
  unit?: string;
}) {
  // Tekst pola w trakcie edycji. Puste pole to stan przejściowy (Backspace
  // przed wpisaniem nowej liczby), a nie zero: dawne `Number("") === 0`
  // wkładało do szkicu 0 px, który po zapisie zwijał kolumnę treści KAŻDEGO
  // wpisu (`maxWidth: 0px` w PostLayoutRenderer). Do szkicu trafia tylko
  // liczba; przy opuszczeniu pola wartość wraca w granice `min`-`max`
  // i do całych pikseli (kolumny są `integer` - ułamek baza odrzuca).
  const [text, setText] = useState<string | null>(null);
  const labelId = useContext(FieldLabelContext);
  return (
    <div className="relative flex items-center">
      <Input
        type="number"
        value={text ?? (Number.isFinite(value) ? value : 0)}
        min={min}
        max={max}
        step={step}
        aria-labelledby={labelId}
        onChange={(e) => {
          const raw = e.target.value;
          setText(raw);
          if (raw.trim() !== "" && Number.isFinite(Number(raw))) onChange(Number(raw));
        }}
        onBlur={() => {
          if (text === null) return;
          setText(null);
          const next = clampNumber(value, { min, max });
          if (next !== value) onChange(next);
        }}
        className="pr-12 tabular-nums"
      />
      {unit ? (
        <span className="pointer-events-none absolute right-3 text-xs text-muted-foreground">
          {unit}
        </span>
      ) : null}
    </div>
  );
}

function SelectField({
  value,
  onChange,
  options,
}: {
  value: string;
  onChange: (v: string) => void;
  options: Array<{ value: string; label: string }>;
}) {
  const labelId = useContext(FieldLabelContext);
  return (
    <AdminSelect
      value={value}
      aria-labelledby={labelId}
      onChange={(e) => onChange(e.target.value)}
      className="w-full"
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </AdminSelect>
  );
}

function ColorField({
  value,
  onChange,
  placeholder,
}: {
  value: string | null;
  onChange: (v: string | null) => void;
  placeholder?: string;
}) {
  const { t } = useTranslation();
  const swatch = toHexOrKeep(value);
  const labelId = useContext(FieldLabelContext);
  return (
    <div className="flex items-center gap-2">
      <label
        className="relative flex size-8 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-md border border-input"
        style={{ backgroundColor: value || "transparent" }}
      >
        <input
          type="color"
          value={swatch}
          onChange={(e) => onChange(e.target.value)}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          aria-label={t("admin.contentArea.pickColor")}
        />
        {!value && (
          <span className="pointer-events-none text-[10px] text-muted-foreground">auto</span>
        )}
      </label>
      {/* Bez `trim()` w trakcie pisania: przycinanie każdego znaku zjadało
          spację na końcu, więc formatu `hsl(210 50% 40%)` z placeholdera nie
          dało się wpisać. Puste -> `null` od razu, przycięcie przy wyjściu. */}
      <Input
        type="text"
        value={value ?? ""}
        aria-labelledby={labelId}
        onChange={(e) => onChange(e.target.value.trim() ? e.target.value : null)}
        onBlur={() => {
          if (value && value !== value.trim()) onChange(value.trim());
        }}
        placeholder={placeholder ?? "#1f6feb"}
        className="font-mono"
      />
      {value ? (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={() => onChange(null)}
          aria-label={t("admin.contentArea.clearColor")}
          title={t("admin.contentArea.clearColor")}
        >
          <X aria-hidden="true" />
        </Button>
      ) : null}
    </div>
  );
}

function SectionCard({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-3 rounded-lg border border-border bg-card">
      <header className="space-y-1">
        <h2 className="m-0">{title}</h2>
        {description ? <p className="text-xs text-muted-foreground">{description}</p> : null}
      </header>
      {children}
    </section>
  );
}

// ---------- page --------------------------------------------------------------

function Page() {
  const { t } = useTranslation();
  const settings = useAdminPostLayoutSettings();
  const save = useSavePostLayoutSettings();
  const canEdit = useCanSaveSettings("editor");
  // Szkic i stan odniesienia brane w tej samej chwili (wzorzec
  // PostLayoutsSettingsPanel). Porównanie z żywym `data` zostawiało `dirty`
  // zapalone po udanym zapisie: trigger `pls_set_updated_at` zmienia
  // `updated_at`, więc odświeżony wiersz nigdy nie był równy szkicowi.
  // `stored` - wiersz najemcy już jest w bazie (patrz `onSave`).
  const [draft, setDraft] = useState<{
    local: PostLayoutSettings;
    baseline: PostLayoutSettings;
    stored: boolean;
  } | null>(null);
  // Szkic startuje WYŁĄCZNIE z odczytu edytora zakończonego po montażu: nie
  // z zasiewu korzenia (domyślne z `updatedAt: 0` na kluczu publicznym), nie
  // z domyślnych podstawionych za błąd (odczyt edytora rzuca) i nie z wpisu
  // w cache sprzed minut. Każde z nich pokazane jak stan najemcy trafiało
  // zapisem do jego wiersza.
  const fresh = settings.isSuccess && settings.isFetchedAfterMount ? settings.data : undefined;
  useEffect(() => {
    if (fresh && !draft)
      setDraft({ local: fresh, baseline: fresh, stored: Boolean(fresh.tenant_id) });
  }, [fresh, draft]);

  const dirty = useMemo(() => (draft ? draftDirty(draft.local, draft.baseline) : false), [draft]);

  if (!draft) {
    return (
      <div className="space-y-4">
        <AdminPageHeader
          className="mb-0"
          title={t("admin.contentArea.title")}
          description={t("admin.contentArea.subtitle")}
        />
        {settings.isError && !settings.isFetching ? (
          <AdminLoadError
            message={t("admin.contentArea.loadError")}
            onRetry={() => void settings.refetch()}
          />
        ) : (
          <p className="text-muted-foreground">{t("admin.loading")}</p>
        )}
      </div>
    );
  }

  const { local, baseline } = draft;
  const upd = (p: Partial<PostLayoutSettings>) => setDraft({ ...draft, local: { ...local, ...p } });
  const onSave = async () => {
    // Migawka wysłana do bazy staje się nowym odniesieniem - zmiany wpisane
    // w trakcie żądania zostają niezapisane.
    const snapshot = local;
    const { tenant_id, ...rest } = snapshot;
    // Tylko pola zmienione na tym ekranie. Ten sam wiersz zapisują też układy
    // wpisu i rozmiary czcionek (`paragraph_spacing_rem`, do których ten ekran
    // odsyła); pełny szkic cofał po cichu to, co tamten panel zapisał w innej
    // karcie. Bez wiersza w bazie (domyślne, `tenant_id: ""`) leci całość,
    // żeby pierwszy INSERT utrwalił to, co administrator widział - ale tylko
    // pierwszy: `tenant_id` szkicu zostaje pusty także po nim, a kolejne
    // pełne zapisy cofały kolumny, które inny panel zmienił w międzyczasie.
    const patch = draft.stored ? changedFields(rest, baseline) : rest;
    try {
      await save.mutateAsync(patch);
      setDraft((d) => d && { ...d, baseline: snapshot, stored: true });
      toast.success(t("admin.saved"));
    } catch {
      // Bez tego odrzucenie było nieobsłużoną obietnicą: administrator nie
      // dostawał żadnego sygnału, że zapis się nie udał.
      toast.error(t("admin.saveError"));
    }
  };

  // BEZ WŁASNEGO `<AdminShell>`: trasa jest dzieckiem layoutu `/admin`, który
  // SAM owija `<Outlet/>` w powłokę panelu. Zagnieżdżona `<AdminShell hideSidebar>`
  // dawała drugi `<main id="main-content">` i drugi przełącznik języka.
  return (
    <div className="max-w-4xl space-y-4">
      {/* Spad nagłówka = padding kolumny treści powłoki (`adminContentPaddingClass`):
          szerszy (`-mx-6`) dawał poziomy pasek przewijania kolumny. */}
      <AdminPageHeader
        className="sticky top-0 z-10 -mx-3 mb-0 border-b border-border/60 bg-background px-3 py-3 lg:-mx-5 lg:px-5"
        title={t("admin.contentArea.title")}
        description={t("admin.contentArea.subtitle")}
        actions={
          <Button onClick={onSave} disabled={!dirty || !canEdit || save.isPending}>
            {save.isPending ? t("admin.saving") : t("admin.save")}
          </Button>
        }
      />
      {canEdit ? null : <ContentAccessNotice reason="editor" />}

      <SectionCard
        title={t("admin.contentArea.width")}
        description={t("admin.contentArea.widthHint")}
      >
        <div className="grid gap-4 sm:grid-cols-3">
          <FieldShell label={t("admin.contentArea.withSidebar")} hint="600 – 900">
            <NumberField
              value={local.has_sidebar_max_width}
              onChange={(n) => upd({ has_sidebar_max_width: n })}
              min={480}
              max={1200}
              step={10}
              unit="px"
            />
          </FieldShell>
          <FieldShell label={t("admin.contentArea.noSidebar")} hint="720 – 960">
            <NumberField
              value={local.no_sidebar_max_width}
              onChange={(n) => upd({ no_sidebar_max_width: n })}
              min={520}
              max={1280}
              step={10}
              unit="px"
            />
          </FieldShell>
          <FieldShell label={t("admin.contentArea.wideMax")} hint="1200 – 1800">
            <NumberField
              value={local.wide_align_max_width}
              onChange={(n) => upd({ wide_align_max_width: n })}
              min={800}
              max={2000}
              step={20}
              unit="px"
            />
          </FieldShell>
        </div>
      </SectionCard>

      <SectionCard title={t("admin.contentArea.paragraphs")}>
        <div className="grid gap-4 sm:grid-cols-2">
          <p className="text-xs text-muted-foreground sm:col-span-2">
            <Link to="/admin/theme-options" className="underline underline-offset-2">
              {t("admin.contentArea.spacingMovedLink")}
            </Link>{" "}
            {t("admin.contentArea.spacingMovedHint")}
          </p>
          <FieldShell label={t("admin.contentArea.listStyle")}>
            <SelectField
              value={local.list_style || "disc"}
              onChange={(v) => upd({ list_style: v })}
              options={[
                { value: "disc", label: t("admin.contentArea.list.disc") },
                { value: "circle", label: t("admin.contentArea.list.circle") },
                { value: "square", label: t("admin.contentArea.list.square") },
                { value: "none", label: t("admin.contentArea.list.none") },
              ]}
            />
          </FieldShell>
        </div>
      </SectionCard>

      <SectionCard title={t("admin.contentArea.hyperlinks")}>
        <div className="grid gap-4 sm:grid-cols-2">
          <FieldShell label={t("admin.contentArea.style")}>
            <SelectField
              value={local.hyperlink_style || "normal"}
              onChange={(v) => upd({ hyperlink_style: v })}
              options={[
                { value: "normal", label: t("admin.contentArea.linkStyle.normal") },
                { value: "bold", label: t("admin.contentArea.linkStyle.bold") },
                { value: "italic", label: t("admin.contentArea.linkStyle.italic") },
                { value: "bold-italic", label: t("admin.contentArea.linkStyle.boldItalic") },
              ]}
            />
          </FieldShell>
          <FieldShell label={t("admin.contentArea.underline")}>
            <SelectField
              value={local.hyperlink_underline ? "1" : "0"}
              onChange={(v) => upd({ hyperlink_underline: v === "1" })}
              options={[
                { value: "1", label: t("admin.contentArea.on") },
                { value: "0", label: t("admin.contentArea.off") },
              ]}
            />
          </FieldShell>
          <FieldShell label={t("admin.contentArea.linkColorLight")}>
            <ColorField
              value={local.hyperlink_color}
              onChange={(v) => upd({ hyperlink_color: v })}
            />
          </FieldShell>
          <FieldShell label={t("admin.contentArea.linkColorDark")}>
            <ColorField
              value={local.hyperlink_color_dark}
              onChange={(v) => upd({ hyperlink_color_dark: v })}
            />
          </FieldShell>
          <FieldShell label={t("admin.contentArea.underlineColorLight")}>
            <ColorField
              value={local.underline_color}
              onChange={(v) => upd({ underline_color: v })}
            />
          </FieldShell>
          <FieldShell label={t("admin.contentArea.underlineColorDark")}>
            <ColorField
              value={local.underline_color_dark}
              onChange={(v) => upd({ underline_color_dark: v })}
            />
          </FieldShell>
        </div>

        {/* Live preview */}
        <div className="rounded-md border border-dashed border-border/70 bg-background p-4">
          <span className="mb-2 block text-xs text-muted-foreground">{t("admin.preview")}</span>
          <p className="text-sm">
            {t("admin.contentArea.sampleBefore")}{" "}
            <a
              href="#"
              onClick={(e) => e.preventDefault()}
              style={{
                color: local.hyperlink_color || undefined,
                // Longhand, nie skrót `textDecoration`: skrót zeruje
                // `text-decoration-color`, a React nie dopisuje go z powrotem
                // (wartość się nie zmieniła) - po „Wyłącz" -> „Włącz" podgląd
                // gubił skonfigurowany kolor podkreślenia.
                textDecorationLine: local.hyperlink_underline ? "underline" : "none",
                textDecorationColor: local.underline_color || undefined,
                textUnderlineOffset: 3,
                fontWeight:
                  local.hyperlink_style === "bold" || local.hyperlink_style === "bold-italic"
                    ? 600
                    : undefined,
                fontStyle:
                  local.hyperlink_style === "italic" || local.hyperlink_style === "bold-italic"
                    ? "italic"
                    : undefined,
              }}
            >
              {t("admin.contentArea.sampleLink")}
            </a>{" "}
            {t("admin.contentArea.sampleAfter")}
          </p>
        </div>
      </SectionCard>

      <SectionCard title={t("admin.contentArea.imageCaption")}>
        <SettingToggle
          checked={local.image_caption_left_border}
          onCheckedChange={(v) => upd({ image_caption_left_border: v })}
          label={t("admin.contentArea.imageCaptionToggle")}
          hint={t("admin.contentArea.imageCaptionHint")}
        />
      </SectionCard>

      <SectionCard title={t("admin.contentArea.quickView")}>
        <SettingToggle
          checked={local.quick_view_info}
          onCheckedChange={(v) => upd({ quick_view_info: v })}
          label={t("admin.contentArea.quickViewToggle")}
          hint={t("admin.contentArea.quickViewHint")}
        />
      </SectionCard>
    </div>
  );
}
