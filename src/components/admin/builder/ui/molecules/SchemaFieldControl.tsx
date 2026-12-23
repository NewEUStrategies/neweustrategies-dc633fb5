import "@/lib/i18n-builder";
// Molecule: renders a single content field based on its declarative schema entry.
// Used by ContentFields to drive simple widget editors from `WIDGET_SCHEMAS`.
import { useId, useState, type ChangeEvent } from "react";
import { toJson } from "@/lib/builder/types";
import type { Json } from "@/lib/builder/types";
import { asBool } from "@/lib/content-model/contentValue";
import type {
  ContentPatch,
  SchemaField as SchemaFieldDef,
  SchemaFieldWarning,
} from "@/lib/builder/schemas";
import { Input } from "@/components/ui/input";
import { AdminColorPicker } from "@/components/admin/blocks/AdminColorPicker";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import { PropField } from "../atoms/PropField";
import { ClampedNumberInput } from "../atoms/ClampedNumberInput";
import { decimalsOf } from "../atoms/numberPrecision";
import { ImageSlot } from "../organisms/widget-properties/ImageSlot";
import { EventPicker } from "../organisms/widget-properties/EventPicker";
import { LineListTextarea } from "../organisms/widget-properties/LineListTextarea";
import { ChartDataSpreadsheetDialog } from "./ChartDataSpreadsheetDialog";
import { MapDataField } from "./MapDataField";
// Pola wizualizacji danych (PR2) - każde ma własny komponent, bo zapis bywa
// wielokluczowy (`setContentPatch`) i potrzebuje hooków (patrz `MapDataField`).
import { ChartSeriesColorsField } from "@/components/admin/charts/ChartSeriesColorsField";
import { ChartAccentField } from "@/components/admin/charts/ChartAccentField";
import { DataVizNote } from "@/components/admin/charts/DataVizNote";
import { ChartDataTextarea } from "@/components/admin/charts/ChartDataTextarea";
import { MapSchemeField } from "@/components/admin/charts/MapSchemeField";
// Region pola danych mapy idzie tym samym parserem, co render - porównanie
// z dwoma literałami podawało skorowidzowi nazw Europę dla każdego regionu
// spoza pary, więc kraje Azji wychodziły z importu jako NIEROZPOZNANE.
import { parseMapRegion } from "@/lib/charts/parse";
import { MediaPickerDialog } from "@/components/admin/media/MediaPickerDialog";
import { LucideIconPicker } from "./LucideIconPicker";
import { PageUrlAutocomplete } from "./PageUrlAutocomplete";
import { RichHtmlField } from "./RichHtmlField";
import { AlertTriangle, Image as ImageIcon, FolderOpen } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useBuilderLabel } from "@/lib/builder/labelsEn";
import { newsletterConsentMentionsMeasurement } from "@/components/admin/newsletter/measurement/consentTextRules";

interface Props {
  field: SchemaFieldDef;
  lang: "pl" | "en";
  content: Record<string, unknown>;
  setContent: (key: string, value: Json) => void;
  /**
   * Zapis WIELU kluczy jako JEDEN krok historii buildera (`undefined` usuwa
   * klucz). Podaje go panel właściwości; wołający bez historii (edytory
   * niestandardowe, testy) mogą go pominąć - wtedy klucze idą kolejnymi
   * `setContent`, a usunięcie zapisuje `null`.
   */
  setContentPatch?: (patch: ContentPatch) => void;
}

const asString = (v: unknown): string => (typeof v === "string" ? v : "");

const asStringArray = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];

/**
 * Reguły ostrzeżeń pól (`SchemaField.warning`): test wartości i klucz napisu.
 * `newsletterConsentMentionsMeasurement` - R1.24 (I9d-Y2b; przegląd R1 -
 * ui-r1-2): ta sama reguła co karta treści zgody i zakładka „Pola" popupu,
 * więc panel newslettera, inspektor buildera i kontrola Y2b-K5b runbooka
 * wskazują te same teksty.
 */
const FIELD_WARNINGS: Record<
  SchemaFieldWarning,
  { test: (value: string) => boolean; key: string }
> = {
  newsletterConsentMentionsMeasurement: {
    test: newsletterConsentMentionsMeasurement,
    key: "builder.schemaField.consentMentionsMeasurement",
  },
};

const I18N_FIELD_TYPES: ReadonlySet<SchemaFieldDef["type"]> = new Set([
  "i18nText",
  "i18nHtml",
  "i18nStringArray",
]);

/**
 * Czy ostrzeżenie pola się zapala. Pole i18n sprawdzamy w OBU językach -
 * inspektor pokazuje jeden naraz, a tekst EN z opisem pomiaru wprowadza
 * w błąd tak samo jak PL.
 */
function schemaFieldWarningKey(
  field: SchemaFieldDef,
  content: Record<string, unknown>,
): string | null {
  if (!field.warning) return null;
  const rule = FIELD_WARNINGS[field.warning];
  const keys = I18N_FIELD_TYPES.has(field.type)
    ? [`${field.key}_pl`, `${field.key}_en`]
    : [field.key];
  return keys.some((key) => {
    const value = content[key];
    return typeof value === "string" && rule.test(value);
  })
    ? rule.key
    : null;
}

/**
 * Kontrolka pola ze schematu + (opcjonalnie) ostrzeżenie liczone z wartości.
 * Notka stoi POD kontrolką, w tym samym bloku, i nie blokuje zapisu.
 */
export function SchemaFieldControl(props: Props) {
  const { t } = useTranslation();
  const warningId = useId();
  const { field, content } = props;
  if (field.visibleWhen && !field.visibleWhen(content)) return null;
  // Pole, które MOŻE mieć notkę, ma stałą ramkę: gdyby pojawiała się razem
  // z notką, kontrolka montowałaby się od nowa i gubiła kursor w trakcie pisania.
  if (!field.warning && !field.note) return <SchemaFieldInput {...props} />;
  const warningKey = schemaFieldWarningKey(field, content);
  return (
    <div className="space-y-1">
      <SchemaFieldInput {...props} describedBy={warningKey ? warningId : undefined} />
      <DataVizNote noteKey={field.note?.(content) ?? null} />
      {warningKey && (
        <p
          id={warningId}
          role="note"
          data-field-warning={field.warning}
          className="flex items-start gap-1 text-[10px] leading-snug text-destructive"
        >
          <AlertTriangle className="mt-px h-3 w-3 shrink-0" aria-hidden="true" />
          {t(warningKey)}
        </p>
      )}
    </div>
  );
}

function SchemaFieldInput({
  field,
  lang,
  content,
  setContent,
  setContentPatch,
  describedBy,
}: Props & {
  /** Identyfikator notki ostrzeżenia pod kontrolką (pole tekstowe i18n). */
  describedBy?: string;
}) {
  const { t } = useTranslation();
  // Schema copy is authored in Polish; render it in the admin's UI language.
  const bl = useBuilderLabel();
  const [urlPickerOpen, setUrlPickerOpen] = useState(false);
  if (field.visibleWhen && !field.visibleWhen(content)) return null;

  const langSuffix = lang.toUpperCase();
  const i18nKey = `${field.key}_${lang}`;

  /**
   * Odczyt wartości pola z uwzględnieniem kluczy HISTORYCZNYCH.
   *
   * Bez tego zmiana nazwy klucza w schemacie kosztowała cudzą treść: renderer
   * dalej rozumiał stary klucz (alias), ale panel pokazywał PUSTE pole, więc
   * redaktor widział "nieustawione" nad działającym ustawieniem - i pierwsza
   * edycja czegokolwiek innego utrwalała tę pustkę. Zapisujemy WYŁĄCZNIE klucz
   * kanoniczny, więc treść migruje sama przy pierwszej zmianie pola.
   */
  const read = (key: string): unknown => {
    const primary = content[key];
    if (primary !== undefined && primary !== null && primary !== "") return primary;
    for (const legacy of field.legacyKeys ?? []) {
      // Pole i18n ma klucz bazowy: alias dostaje ten sam sufiks języka.
      const candidate = key === i18nKey ? `${legacy}_${lang}` : legacy;
      const value = content[candidate];
      if (value !== undefined && value !== null && value !== "") return value;
    }
    return primary;
  };
  const label = bl(field.label);
  const hint = bl(field.hint);
  const placeholder = bl(field.placeholder);
  const patchContent =
    setContentPatch ??
    ((patch: ContentPatch) => {
      for (const [key, value] of Object.entries(patch)) setContent(key, value ?? null);
    });

  switch (field.type) {
    case "text":
      return (
        <PropField label={label} hint={hint}>
          <Input
            value={asString(read(field.key))}
            placeholder={placeholder}
            onChange={(e) => setContent(field.key, e.target.value)}
            className="h-8 text-xs"
          />
        </PropField>
      );

    case "url":
      return (
        <PropField label={label} hint={hint}>
          <div className="flex flex-col gap-1.5">
            <PageUrlAutocomplete
              value={asString(read(field.key))}
              onChange={(v) => setContent(field.key, v)}
              placeholder={placeholder}
              lang={lang}
            />

            <button
              type="button"
              onClick={() => setUrlPickerOpen(true)}
              className="inline-flex h-8 items-center justify-center gap-1 rounded-[6px] border border-border px-2 text-[11px] text-muted-foreground hover:border-brand hover:bg-muted/30 hover:text-foreground"
              title={t("builder.imageSlot.pickFromLibrary")}
              aria-label={t("builder.imageSlot.pickFromLibrary")}
            >
              <FolderOpen className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{t("builder.imageSlot.mediaLibrary")}</span>
            </button>
          </div>
          <MediaPickerDialog
            open={urlPickerOpen}
            onOpenChange={setUrlPickerOpen}
            onPick={(url) => {
              setContent(field.key, url);
              setUrlPickerOpen(false);
            }}
            title={t("builder.imageSlot.pickFromLibrary")}
          />
        </PropField>
      );

    case "icon":
      return (
        <PropField label={label} hint={hint}>
          <LucideIconPicker
            value={asString(read(field.key))}
            onChange={(v) => setContent(field.key, v ?? "")}
            placeholder={placeholder}
          />
        </PropField>
      );

    case "image":
      return (
        <ImageSlot
          label={label}
          icon={<ImageIcon className="w-3 h-3" />}
          value={asString(read(field.key))}
          onChange={(v) => setContent(field.key, v)}
          hint={hint}
          // Rekomendacja rozmiaru liczy się z BIEŻĄCEJ treści widgetu (kadr,
          // szerokość karty), więc zmiana proporcji od razu zmienia liczbę
          // pokazaną przy polu - statyczna podpowiedź by tego nie umiała.
          recommendedSize={field.recommendedSize?.(content) ?? null}
        />
      );

    // Wybór wydarzenia z WEWNĘTRZNEGO modułu wydarzeń. Zapisujemy identyfikator
    // (nie adres), więc zmiana daty czy slugu wydarzenia przechodzi na stronę
    // sama, bez ruszania treści widgetu.
    case "eventPicker":
      return (
        <PropField label={label} hint={hint}>
          <EventPicker
            value={asString(read(field.key))}
            onChange={(id) => setContent(field.key, id)}
            lang={lang}
          />
        </PropField>
      );

    case "i18nText": {
      const TextField = field.rows ? Textarea : Input;
      return (
        <PropField label={`${label} (${langSuffix})`} hint={hint}>
          <TextField
            rows={field.rows}
            value={asString(read(i18nKey))}
            placeholder={placeholder}
            onChange={(e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
              setContent(i18nKey, e.target.value)
            }
            className={field.rows ? "text-xs" : "h-8 text-xs"}
            // Nazwa dostępna jak w `i18nStringArray` (etykieta `PropField`
            // nie jest powiązana z kontrolką) i notka ostrzeżenia jako opis.
            aria-label={`${label} (${langSuffix})`}
            aria-describedby={describedBy}
          />
        </PropField>
      );
    }

    case "i18nHtml":
      return (
        <PropField label={`${label} (${langSuffix})`} hint={hint}>
          <RichHtmlField
            value={asString(read(i18nKey))}
            onChange={(html: string) => setContent(i18nKey, html)}
            rows={field.rows ?? 4}
            ariaLabel={`${label} (${langSuffix})`}
          />
        </PropField>
      );

    case "textarea":
      return (
        <PropField label={label} hint={hint}>
          <Textarea
            rows={field.rows ?? 4}
            value={asString(read(field.key))}
            onChange={(e) => setContent(field.key, e.target.value)}
            className="text-xs"
          />
        </PropField>
      );

    case "chartData":
      return (
        <PropField label={label} hint={hint}>
          <div className="space-y-2">
            {/* Zakres wklejony z arkusza zamienia się na format średnikowy. */}
            <ChartDataTextarea
              rows={field.rows ?? 6}
              value={asString(read(field.key))}
              onChange={(v) => setContent(field.key, v)}
              className="text-xs font-mono"
              placeholder={t("builder.schemaField.chartDataPlaceholder")}
              // Wklejona tabela: kolory i akcent za nazwą serii, jedną łatką.
              content={content}
              onPatch={patchContent}
              dataKey={field.key}
              lang={lang}
            />
            <ChartDataSpreadsheetDialog
              value={asString(read(field.key))}
              onChange={(v) => setContent(field.key, v)}
              kind={asString(content["kind"])}
              unit={asString(content["unit"])}
              title={asString(content[`title_${lang}`]) || asString(content["title_pl"])}
              // Bez tego podgląd w arkuszu ignorował legendę, siatkę,
              // skumulowanie i wysokość - czyli pokazywał INNY wykres niż
              // kanwa, wbrew temu, co deklaruje nagłówek samego dialogu.
              content={content}
              lang={lang}
              setContent={setContent}
              setContentPatch={patchContent}
            />
          </div>
        </PropField>
      );

    case "mapData":
      return (
        <PropField label={label} hint={hint}>
          <MapDataField
            value={asString(read(field.key))}
            onChange={(v) => setContent(field.key, v)}
            region={parseMapRegion(asString(content["region"]))}
            rows={field.rows}
            placeholder={t("builder.schemaField.mapDataPlaceholder")}
            content={content}
            lang={lang}
            setContent={setContent}
            setContentPatch={patchContent}
          />
        </PropField>
      );

    case "chartSeriesColors":
      return (
        <ChartSeriesColorsField
          field={field}
          content={content}
          lang={lang}
          setContent={setContent}
          setContentPatch={patchContent}
        />
      );

    case "chartAccent":
      return (
        <ChartAccentField
          field={field}
          content={content}
          lang={lang}
          setContent={setContent}
          setContentPatch={patchContent}
        />
      );

    case "mapScheme":
      return (
        <MapSchemeField
          field={field}
          content={content}
          lang={lang}
          setContent={setContent}
          setContentPatch={patchContent}
        />
      );

    case "number": {
      const raw = read(field.key);
      const fallback = typeof field.default === "number" ? field.default : undefined;
      return (
        <PropField label={label} hint={hint}>
          <ClampedNumberInput
            value={typeof raw === "number" && Number.isFinite(raw) ? raw : fallback}
            min={field.min}
            max={field.max}
            step={field.step}
            precision={decimalsOf(field.step, fallback)}
            allowEmpty
            placeholder={fallback === undefined ? undefined : String(fallback)}
            onCommit={(next) => setContent(field.key, toJson(next ?? null))}
          />
        </PropField>
      );
    }

    case "select": {
      const EMPTY = "__default__";
      const raw = asString(read(field.key));
      const current = raw === "" ? EMPTY : raw || field.options?.[0]?.value || EMPTY;
      return (
        <PropField label={label} hint={hint}>
          <Select
            value={current}
            onValueChange={(v) => setContent(field.key, v === EMPTY ? "" : v)}
          >
            <SelectTrigger className="h-8 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {field.options?.map((o) => (
                <SelectItem key={o.value || EMPTY} value={o.value === "" ? EMPTY : o.value}>
                  {bl(o.label) ?? o.value}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </PropField>
      );
    }

    case "color": {
      const value = asString(read(field.key));
      return (
        <PropField label={label} hint={hint}>
          <AdminColorPicker
            value={value}
            onChange={(v) => setContent(field.key, v ?? "")}
            ariaLabel={label}
            allowTransparent={true}
            allowReset={true}
            inheritedValue={field.inheritedValue}
            placeholder={field.placeholder ?? t("builder.schemaField.colorInherits")}
          />
        </PropField>
      );
    }

    case "bool": {
      // Real booleans, never "0"/"1" strings: a string "0" is truthy, which is
      // exactly how several auth-form toggles ended up being impossible to
      // switch off. Readers still coerce via `asBool` for legacy content.
      const checked = asBool(read(field.key), field.default === true);
      return (
        <PropField label={label} hint={hint}>
          <div className="flex h-8 items-center">
            <Switch
              checked={checked}
              onCheckedChange={(next) => setContent(field.key, next)}
              aria-label={label}
            />
          </div>
        </PropField>
      );
    }

    case "stringArray":
      return (
        <PropField label={label} hint={hint}>
          {/* Wspólny atom listy: trzyma szkic, więc Enter i spacja na końcu
              linii nie znikają przed następnym znakiem (dawniej pole
              pokazywało znormalizowaną listę i połykało je). */}
          <LineListTextarea
            rows={field.rows ?? 4}
            value={asStringArray(read(field.key))}
            onChange={(next) => setContent(field.key, next)}
            className="text-xs font-mono"
          />
        </PropField>
      );

    case "i18nStringArray":
      return (
        <PropField label={`${label} (${langSuffix})`} hint={hint}>
          <LineListTextarea
            rows={field.rows ?? 4}
            value={asStringArray(read(i18nKey))}
            onChange={(next) => setContent(i18nKey, next)}
            className="text-xs font-mono"
            aria-label={`${label} (${langSuffix})`}
          />
        </PropField>
      );

    default: {
      // WYCZERPANIE UNII. Typ pola dopisany do `FieldType` bez gałęzi tutaj
      // NIE SKOMPILUJE SIĘ - zamiast rysować w panelu pustkę nad ustawieniem,
      // którego redakcja nie ma jak zmienić. W czasie wykonania (schemat
      // spoza typów) pole po prostu się nie rysuje, jak dotąd.
      const unhandled: never = field.type;
      void unhandled;
      return null;
    }
  }
}
