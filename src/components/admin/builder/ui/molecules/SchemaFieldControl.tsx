import "@/lib/i18n-builder";
// Molecule: renders a single content field based on its declarative schema entry.
// Used by ContentFields to drive simple widget editors from `WIDGET_SCHEMAS`.
import { useId, type ChangeEvent, type ReactNode } from "react";
import { toJson } from "@/lib/builder/types";
import type { Json } from "@/lib/builder/types";
import { asStrArray } from "@/lib/content-model/contentValue";
import { displayText } from "@/lib/content-model/displayText";
import { richTextHtml } from "@/lib/content-model/richTextHtml";
import type {
  ContentPatch,
  SchemaField as SchemaFieldDef,
  SchemaFieldWarning,
} from "@/lib/builder/schemas";
import { shownOption } from "@/lib/builder/shownOption";
import {
  fieldNumber,
  fieldSwitch,
  oldValueKeys,
  storedNumber,
  storedValue,
  withInherited,
} from "@/lib/builder/schemaFieldValue";
import { AltSuggest } from "@/components/admin/seo/ai/AltSuggest";
import { AddressField } from "@/components/admin/editor-panel/fields/AddressField";
import { AlignField } from "@/components/admin/editor-panel/fields/AlignField";
import { FieldNotes } from "@/components/admin/editor-panel/FieldNotes";
import { Input } from "@/components/ui/input";
import { AdminColorPicker } from "@/components/admin/blocks/AdminColorPicker";
import { AdminDatePicker } from "@/components/admin/blocks/AdminDatePicker";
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
import { ClubTopicPicker, MenuPicker } from "../organisms/widget-properties/ChoicePickers";
import { ClubPicker } from "../organisms/widget-properties/ClubPicker";
import { EventPicker } from "../organisms/widget-properties/EventPicker";
import { LineListTextarea } from "../organisms/widget-properties/LineListTextarea";
import { readLineList } from "../organisms/widget-properties/lineList";
import { PostListPicker } from "../organisms/widget-properties/PostPicker";
import { ProfilePicker } from "../organisms/widget-properties/ProfilePicker";
import { TaxonomyPicker } from "../organisms/widget-properties/TaxonomyPicker";
import { ChartDataSpreadsheetDialog } from "./ChartDataSpreadsheetDialog";
import { DynamicTagInserter } from "./DynamicTagInserter";
import { ExtraFormFields } from "./ExtraFormFields";
import { FocalPointField } from "./FocalPointField";
import { MapDataField } from "./MapDataField";
// Pola wizualizacji danych (PR2) - każde ma własny komponent, bo zapis bywa
// wielokluczowy (`setContentPatch`) i potrzebuje hooków (patrz `MapDataField`).
import { ChartSeriesColorsField } from "@/components/admin/charts/ChartSeriesColorsField";
import { ChartAccentField } from "@/components/admin/charts/ChartAccentField";
import { ChartDataTextarea } from "@/components/admin/charts/ChartDataTextarea";
import { MapFocusField } from "@/components/admin/charts/MapFocusField";
import { MapSchemeField } from "@/components/admin/charts/MapSchemeField";
// Region pola danych mapy idzie tym samym parserem, co render - porównanie
// z dwoma literałami podawało skorowidzowi nazw Europę dla każdego regionu
// spoza pary, więc kraje Azji wychodziły z importu jako NIEROZPOZNANE.
import { parseMapRegion } from "@/lib/charts/parse";
import { LucideIconPicker } from "./LucideIconPicker";
import { RichHtmlField } from "./RichHtmlField";
import { useTranslation } from "react-i18next";
import { useBuilderLabel } from "@/lib/builder/labelsEn";
import { useLang } from "@/lib/i18n/useLang";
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

/** Kierunki listy wyrównania albo `null`, gdy lista wybiera coś innego. */
function alignOptions(field: SchemaFieldDef): Array<"left" | "center" | "right" | "full"> | null {
  const values = field.options?.map((option) => option.value) ?? [];
  const sides = values.filter(
    (v) => v === "left" || v === "center" || v === "right" || v === "full",
  );
  return sides.length === values.length && sides.includes("center") ? sides : null;
}

/** Opcje zaczynają się wielką literą, jak w CMS Gutenberg. */
const optionText = (text: string): string => text.charAt(0).toLocaleUpperCase() + text.slice(1);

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
export function SchemaFieldControl({ field: schemaField, ...rest }: Props) {
  const uiLang = useLang();
  const warningId = useId();
  const { content } = rest;
  const field = withInherited(schemaField, content);
  const props = { field, ...rest };
  if (field.visibleWhen && !field.visibleWhen(content)) return null;
  // Pole, które MOŻE mieć notkę, ma stałą ramkę: gdyby pojawiała się razem
  // z notką, kontrolka montowałaby się od nowa i gubiła kursor w trakcie pisania.
  if (!field.warning && !field.notes) return <SchemaFieldInput {...props} />;
  const warningKey = schemaFieldWarningKey(field, content);
  return (
    <div className="space-y-1">
      <SchemaFieldInput {...props} describedBy={warningKey ? warningId : undefined} />
      <FieldNotes notes={field.notes?.(content, uiLang) ?? []} />
      {warningKey && (
        <div id={warningId} data-field-warning={field.warning}>
          <FieldNotes notes={[{ key: warningKey }]} />
        </div>
      )}
    </div>
  );
}

function SchemaFieldInput({
  field,
  lang,
  content,
  setContent: writeKey,
  setContentPatch,
  describedBy,
}: Props & {
  /** Identyfikator notki ostrzeżenia pod kontrolką (pole tekstowe i18n). */
  describedBy?: string;
}) {
  const { t } = useTranslation();
  // Schema copy is authored in Polish; render it in the admin's UI language.
  const bl = useBuilderLabel();
  if (field.visibleWhen && !field.visibleWhen(content)) return null;

  const langSuffix = lang.toUpperCase();
  const i18nKey = `${field.key}_${lang}`;

  const read = (key: string): unknown =>
    storedValue(field, content, key === i18nKey ? lang : undefined);
  const label = bl(field.label);
  const hint = bl(field.hint);
  const placeholder = bl(field.placeholder);
  const patchContent =
    setContentPatch ??
    ((patch: ContentPatch) => {
      for (const [key, value] of Object.entries(patch)) writeKey(key, value ?? null);
    });
  const setContent = (key: string, value: Json) => {
    // Bez tego wyczyszczone pole od razu pokazywało wartość ze starego klucza,
    // więc nie dało się jej usunąć ani z panelu, ani ze strony.
    const old = value === "" ? oldValueKeys(field, content, key) : [];
    if (old.length === 0) writeKey(key, value);
    else
      patchContent({ [key]: value, ...Object.fromEntries(old.map((name) => [name, undefined])) });
  };
  /** Pole tekstu z przyciskiem wstawiania znaczników, gdy strona je rozumie. */
  const withTags = (control: ReactNode, insert: (tag: string) => void) =>
    field.dynamicTags ? (
      <div className="flex items-start gap-1.5">
        {control}
        <DynamicTagInserter onInsert={insert} />
      </div>
    ) : (
      control
    );
  /** Przełącznik i krótka liczba stoją w wierszu etykiety, jak w CMS Gutenberg. */
  const inRow = (control: ReactNode) => (
    <PropField label={label} hint={hint} inline>
      {control}
    </PropField>
  );

  switch (field.type) {
    case "text":
      return (
        <PropField label={label} hint={hint}>
          <Input
            value={displayText(read(field.key))}
            placeholder={placeholder}
            onChange={(e) => setContent(field.key, e.target.value)}
            className="text-xs"
          />
        </PropField>
      );

    case "url":
      return (
        <PropField label={label} hint={hint}>
          <AddressField
            kind={field.address}
            value={asString(read(field.key))}
            onChange={(address) => setContent(field.key, address)}
            placeholder={placeholder}
            lang={lang}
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
      const text = displayText(read(i18nKey));
      return (
        <PropField label={`${label} (${langSuffix})`} hint={hint}>
          {withTags(
            <TextField
              rows={field.rows}
              value={text}
              placeholder={placeholder}
              onChange={(e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
                setContent(i18nKey, e.target.value)
              }
              className="text-xs"
              aria-describedby={describedBy}
            />,
            (tag) => setContent(i18nKey, [text.trimEnd(), tag].filter(Boolean).join(" ")),
          )}
          {field.describes && (
            <AltSuggest
              src={content[field.describes]}
              lang={lang}
              onUse={(alt) => setContent(i18nKey, alt)}
            />
          )}
        </PropField>
      );
    }

    case "i18nHtml":
      return (
        <PropField label={`${label} (${langSuffix})`} hint={hint}>
          <RichHtmlField
            // Zwykły tekst (import, stara treść) strona dzieli na akapity - edytor też.
            value={richTextHtml(asString(read(i18nKey)))}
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
              className="font-mono text-xs"
              placeholder={t("builder.schemaField.chartDataPlaceholder")}
              // Wklejona tabela: kolory i akcent za nazwą serii, jedną łatką.
              content={content}
              onPatch={patchContent}
              dataKey={field.key}
              lang={lang}
            />
            <ChartDataSpreadsheetDialog
              value={asString(read(field.key))}
              content={content}
              lang={lang}
              onPatch={patchContent}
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

    case "mapFocus":
      return (
        <MapFocusField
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
      const fallback = typeof field.default === "number" ? field.default : undefined;
      const stored = read(field.key);
      return inRow(
        <ClampedNumberInput
          value={fieldNumber(field, stored) ?? (field.readNumber ? undefined : fallback)}
          min={field.min}
          max={field.max}
          step={field.step}
          precision={field.precision ?? decimalsOf(field.step, fallback)}
          allowEmpty
          // Zapis, którego nie umiemy pokazać liczbą („1.2em”), zostaje widoczny.
          placeholder={
            field.unit === "px" && stored
              ? displayText(stored)
              : String(fallback ?? placeholder ?? "")
          }
          onCommit={(next) => setContent(field.key, storedNumber(field, next))}
          className="w-24"
        />,
      );
    }

    case "select": {
      const answer = fieldSwitch(field);
      if (answer) {
        return inRow(
          <Switch
            checked={answer.isOn(read(field.key))}
            onCheckedChange={(on) => setContent(field.key, answer.valueOf(on))}
          />,
        );
      }
      const shown = shownOption(field, read(field.key));
      const sides = alignOptions(field);
      if (sides && label) {
        return (
          <AlignField
            label={label}
            hint={hint}
            value={shown}
            options={sides}
            onChange={(side) => setContent(field.key, side)}
          />
        );
      }
      const EMPTY = "__default__";
      return (
        <PropField label={label} hint={hint}>
          <Select
            value={shown || EMPTY}
            onValueChange={(v) => setContent(field.key, v === EMPTY ? "" : v)}
          >
            <SelectTrigger className="h-8 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {field.options
                ?.filter((o) => !o.retired || o.value === shown)
                .map((o) => (
                  <SelectItem key={o.value || EMPTY} value={o.value || EMPTY}>
                    {optionText(bl(o.label) ?? o.value)}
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
            placeholder={placeholder ?? t("builder.schemaField.colorInherits")}
          />
        </PropField>
      );
    }

    case "bool": {
      // Prawdziwe true/false, nigdy "0"/"1": napis "0" jest w JS prawdziwy i tak
      // właśnie kilku przełączników nie dało się wyłączyć.
      const answer = fieldSwitch(field);
      return inRow(
        <Switch
          checked={answer?.isOn(read(field.key))}
          onCheckedChange={(on) => setContent(field.key, on)}
        />,
      );
    }

    case "date":
      return (
        <PropField label={label} hint={hint}>
          <AdminDatePicker
            value={asString(read(field.key))}
            onChange={(date) => setContent(field.key, date ?? "")}
            aria-label={label}
          />
        </PropField>
      );

    case "categories":
    case "tags":
      return (
        <PropField label={label} hint={hint}>
          <TaxonomyPicker
            mode={field.type}
            value={asString(read(field.key))}
            onChange={(slugs) => setContent(field.key, slugs)}
            placeholder={placeholder}
          />
        </PropField>
      );

    case "posts":
      return (
        <PropField label={label} hint={hint}>
          <PostListPicker
            ordered={field.ordered}
            value={asString(read(field.key))}
            onChange={(ids) => setContent(field.key, ids)}
            lang={lang}
          />
        </PropField>
      );

    case "profile":
      return (
        <PropField label={label} hint={hint}>
          <ProfilePicker
            value={asString(read(field.key))}
            onPick={(profile) => setContent(field.key, profile.id)}
            onClear={() => setContent(field.key, "")}
          />
        </PropField>
      );

    case "topics":
      return (
        <PropField label={label} hint={hint}>
          <TaxonomyPicker
            mode="topics"
            value={asStrArray(read(field.key)).join(",")}
            onChange={(slugs) => setContent(field.key, slugs ? slugs.split(",") : [])}
          />
        </PropField>
      );

    case "club":
      return (
        <PropField label={label} hint={hint}>
          <ClubPicker
            value={asString(read(field.key))}
            onChange={(slug) => setContent(field.key, slug)}
            lang={lang}
          />
        </PropField>
      );

    case "clubTopic":
      return (
        <PropField label={label} hint={hint}>
          <ClubTopicPicker
            value={asString(read(field.key))}
            onChange={(topic) => setContent(field.key, topic)}
            lang={lang}
          />
        </PropField>
      );

    case "menu":
      return (
        <PropField label={label} hint={hint}>
          <MenuPicker
            value={asString(read(field.key)) || asString(field.default)}
            onChange={(menu) => setContent(field.key, menu)}
          />
        </PropField>
      );

    case "focalPoint":
      return (
        <PropField label={label} hint={hint}>
          <FocalPointField
            image={asString(content[field.imageKey ?? ""])}
            value={asString(read(field.key))}
            onChange={(position) => setContent(field.key, position)}
          />
        </PropField>
      );

    case "formFields":
      return (
        <ExtraFormFields
          label={label}
          value={read(field.key)}
          onChange={(items) => setContent(field.key, toJson(items))}
          lang={lang}
        />
      );

    case "stringArray":
      return (
        <PropField label={label} hint={hint}>
          {/* Wspólny atom listy: trzyma szkic, więc Enter i spacja na końcu
              linii nie znikają przed następnym znakiem (dawniej pole
              pokazywało znormalizowaną listę i połykało je). */}
          <LineListTextarea
            rows={field.rows ?? 4}
            value={asStrArray(read(field.key))}
            onChange={(next) => setContent(field.key, next)}
            className="text-xs font-mono"
          />
        </PropField>
      );

    case "i18nStringArray": {
      const lines = readLineList(read(i18nKey));
      return (
        <PropField label={`${label} (${langSuffix})`} hint={hint}>
          {withTags(
            <LineListTextarea
              rows={field.rows ?? 4}
              value={lines}
              onChange={(next) => setContent(i18nKey, next)}
              className="text-xs font-mono"
            />,
            (tag) => setContent(i18nKey, [...lines, tag]),
          )}
        </PropField>
      );
    }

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
