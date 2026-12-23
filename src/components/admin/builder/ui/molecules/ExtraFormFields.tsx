// Własne pola formularza: lista zamiast zapisu JSON, po jednym obiekcie w wierszu.
//
// Formularz przyjmuje pole dopiero z niepustą i niepowtarzalną nazwą (`id`) - pod
// nią odpowiedź trafia do CRM. Nazwa powstaje sama z etykiety, ale tylko do
// zamknięcia pola: późniejsza poprawka literówki nie może rozdzielić odpowiedzi
// na dwa pola w CRM. Tak samo powstaje wartość opcji na liście wyboru.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-builder";
import { ItemList } from "@/components/admin/editor-panel/fields/ItemList";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { slugifyTaxonomy } from "@/lib/content/taxonomySlug";
import { asBool, asNum, asStr } from "@/lib/content-model/contentValue";
import type { CustomFieldType } from "@/lib/content-model/formFields";
import { CONTACT_FIELD_LIMITS } from "@/lib/forms/contactLimits";
import { ClampedNumberInput } from "../atoms/ClampedNumberInput";
import { PropField } from "../atoms/PropField";

type Entry = Record<string, unknown>;

const TYPES: readonly CustomFieldType[] = [
  "text",
  "textarea",
  "email",
  "tel",
  "url",
  "select",
  "checkbox",
];

const isEntry = (value: unknown): value is Entry =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Pola zapisane obiektami albo wierszami JSON; nieczytelny wiersz zostaje jako etykieta. */
function readEntries(raw: unknown): Entry[] {
  const read = (item: unknown): Entry[] => {
    if (typeof item !== "string") return isEntry(item) ? [item] : [];
    if (!item.trim()) return [];
    try {
      const parsed: unknown = JSON.parse(item);
      return (Array.isArray(parsed) ? parsed : [parsed]).filter(isEntry);
    } catch {
      return [{ labelPl: item }];
    }
  };
  return (Array.isArray(raw) ? raw : [raw]).flatMap(read);
}

/** Nazwa z etykiety; zajęta dostaje numer, bo formularz odrzuca powtórzenia. */
function freeName(label: string, taken: ReadonlySet<string>): string {
  const base = slugifyTaxonomy(label).slice(0, 60);
  let name = base;
  for (let n = 2; base && taken.has(name); n++) name = `${base}-${n}`;
  return name;
}

interface Props {
  label: string;
  value: unknown;
  onChange: (fields: Entry[]) => void;
  lang: "pl" | "en";
}

export function ExtraFormFields({ label, value, onChange, lang }: Props) {
  const { t } = useTranslation();
  const entries = readEntries(value);
  return (
    <ItemList
      label={label}
      items={entries}
      onChange={onChange}
      titleOf={(entry) => entryLabel(entry, lang) || asStr(entry.id)}
      create={(): Entry => ({ type: "text" })}
      duplicate={(entry) => ({ ...entry, id: freeName(asStr(entry.id), namesOf(entries, "id")) })}
    >
      {(entry, change, index) => (
        <>
          <NamedLabel
            entry={entry}
            nameKey="id"
            taken={namesOf(entries, "id", index)}
            onChange={change}
            lang={lang}
          />
          <FieldOptions entry={entry} onChange={change} lang={lang} />
          <PropField label={t("builder.extraFields.name")} hint={t("builder.extraFields.nameHint")}>
            <Input
              value={asStr(entry.id)}
              maxLength={64}
              onChange={(e) => change({ ...entry, id: e.target.value })}
              className="h-8 text-xs"
            />
          </PropField>
        </>
      )}
    </ItemList>
  );
}

const suffix = (lang: "pl" | "en") => (lang === "en" ? "En" : "Pl");

const entryLabel = (entry: Entry, lang: "pl" | "en"): string =>
  asStr(entry[`label${suffix(lang)}`]) || asStr(entry.labelPl) || asStr(entry.labelEn);

const namesOf = (entries: readonly Entry[], key: "id" | "value", except?: number) =>
  new Set(entries.filter((_, i) => i !== except).map((entry) => asStr(entry[key])));

/** Etykieta, która do zamknięcia wiersza nadaje też nazwę nowemu polu albo opcji. */
function NamedLabel({
  entry,
  nameKey,
  taken,
  onChange,
  lang,
}: {
  entry: Entry;
  nameKey: "id" | "value";
  taken: ReadonlySet<string>;
  onChange: (next: Entry) => void;
  lang: "pl" | "en";
}) {
  const { t } = useTranslation();
  const [unnamed] = useState(() => !asStr(entry[nameKey]));
  const key = `label${suffix(lang)}`;
  return (
    <PropField label={`${t("builder.extraFields.label")} (${lang.toUpperCase()})`}>
      <Input
        value={asStr(entry[key])}
        maxLength={200}
        onChange={(e) =>
          onChange({
            ...entry,
            [key]: e.target.value,
            ...(unnamed ? { [nameKey]: freeName(e.target.value, taken) } : {}),
          })
        }
        className="h-8 text-xs"
      />
    </PropField>
  );
}

function FieldOptions({
  entry,
  onChange,
  lang,
}: {
  entry: Entry;
  onChange: (next: Entry) => void;
  lang: "pl" | "en";
}) {
  const { t } = useTranslation();
  const type = TYPES.find((known) => known === entry.type) ?? "text";
  const promptKey = `placeholder${suffix(lang)}`;
  const options = readEntries(entry.options ?? []);
  return (
    <>
      <PropField label={t("builder.extraFields.type")}>
        <Select value={type} onValueChange={(next) => onChange({ ...entry, type: next })}>
          <SelectTrigger className="h-8 text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {TYPES.map((known) => (
              <SelectItem key={known} value={known}>
                {t(`builder.extraFields.types.${known}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </PropField>
      {type === "select" ? (
        <ItemList
          label={t("builder.extraFields.options")}
          items={options}
          onChange={(next) => onChange({ ...entry, options: next })}
          titleOf={(option) => entryLabel(option, lang) || asStr(option.value)}
          create={(): Entry => ({})}
        >
          {(option, changeOption, index) => (
            <NamedLabel
              entry={option}
              nameKey="value"
              taken={namesOf(options, "value", index)}
              onChange={changeOption}
              lang={lang}
            />
          )}
        </ItemList>
      ) : null}
      {type === "checkbox" ? null : (
        <PropField label={`${t("builder.extraFields.prompt")} (${lang.toUpperCase()})`}>
          <Input
            value={asStr(entry[promptKey])}
            maxLength={200}
            onChange={(e) => onChange({ ...entry, [promptKey]: e.target.value })}
            className="h-8 text-xs"
          />
        </PropField>
      )}
      <PropField label={t("builder.extraFields.required")} inline>
        <Switch
          checked={asBool(entry.required, false)}
          onCheckedChange={(required) => onChange({ ...entry, required })}
        />
      </PropField>
      {type === "text" || type === "textarea" ? (
        <PropField label={t("builder.extraFields.maxLength")} inline>
          <ClampedNumberInput
            value={asNum(entry.maxLength, 0) || undefined}
            min={1}
            max={CONTACT_FIELD_LIMITS.custom}
            allowEmpty
            placeholder={String(CONTACT_FIELD_LIMITS.custom)}
            onCommit={(maxLength) => onChange({ ...entry, maxLength: maxLength ?? null })}
            className="w-24"
          />
        </PropField>
      ) : null}
    </>
  );
}
