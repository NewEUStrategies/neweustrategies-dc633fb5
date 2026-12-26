// Formularz opcji bloku z listy pól (`blockFields.ts`).
import { createContext, useCallback, useContext, useRef, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-block-forms";
import "@/lib/i18n-admin-blocks";
import "@/lib/i18n-builder";
import { AltSuggest } from "@/components/admin/seo/ai/AltSuggest";
import { LookSection, PanelSection, SegmentedControl } from "@/components/admin/editor-panel";
import { AddressField } from "@/components/admin/editor-panel/fields/AddressField";
import { AlignField } from "@/components/admin/editor-panel/fields/AlignField";
import { ChoiceSelect, type Choice } from "@/components/admin/editor-panel/fields/ChoiceSelect";
import { ItemList } from "@/components/admin/editor-panel/fields/ItemList";
import { FieldNotes } from "@/components/admin/editor-panel/FieldNotes";
import { PanelField } from "@/components/admin/editor-panel/PanelField";
import { ClampedNumberInput } from "@/components/admin/builder/ui/atoms/ClampedNumberInput";
import { RichHtmlField } from "@/components/admin/builder/ui/molecules/RichHtmlField";
import { ImageSlot } from "@/components/admin/builder/ui/organisms/widget-properties/ImageSlot";
import { LineListTextarea } from "@/components/admin/builder/ui/organisms/widget-properties/LineListTextarea";
import { ExpertPicker } from "@/components/admin/experts/ExpertPicker";
import { bool, num, objList, str, strList } from "@/components/blocks/renderer/data";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { BLOCK_PALETTE_KEYS, blockPaletteVar } from "@/lib/blocks/variants";
import { readAuthFlag } from "@/lib/content-model/authFormSettings";
import { newId, toJson } from "@/lib/content-model/json";
import { richTextHtml } from "@/lib/content-model/richTextHtml";
import { useLang } from "@/lib/i18n/useLang";
import { cn } from "@/lib/utils";
import type { BlockFormText } from "@/lib/i18n-block-forms";
import type { Json } from "@/lib/blocks/types";
import { AdminColorPicker } from "../AdminColorPicker";
import { AdminDatePicker, AdminDateTimePicker } from "../AdminDatePicker";
import { useBlockEditorLang } from "../BlockEditorContext";
import type { BlockData, BlockField, BlockFieldOption, Change } from "./blockFields";
import { CategorySelect, ChecksField, IconField, MenuSelect, MonthSelect } from "./pickers";

interface FormProps {
  fields: readonly BlockField[];
  data: BlockData;
  onChange: (change: Change<BlockData>) => void;
}

/** Dane całego bloku - dla granic, opcji i uwag, które od nich zależą. */
const FormDataContext = createContext<BlockData>({});

/** Napis z zasobu `blockForm.*`. */
function useFormText(): (key: BlockFormText) => string {
  const { t } = useTranslation();
  return (key) => t(`blockForm.${key}`);
}

export const localizedKey = (key: string, lang: "pl" | "en"): string =>
  key.replace("{lang}", lang).replace("{Lang}", lang === "en" ? "En" : "Pl");

/** Bez śladów arytmetyki binarnej: 0,55 to 55%, a nie 55,00000000000001%. */
const rounded = (value: number) => Math.round(value * 1e6) / 1e6;

/** Kopia pozycji; identyfikator, na który coś może wskazywać, zostaje przy oryginale. */
const copyOf = (item: BlockData): BlockData =>
  "id" in item ? { ...item, id: newId() } : { ...item };

const itemsOf = (data: BlockData, key: string) => objList(data, key, (item) => item);

const objectOf = (data: BlockData, key: string): BlockData => {
  const stored = data[key];
  return stored && typeof stored === "object" && !Array.isArray(stored) ? stored : {};
};

const visibleFields = (fields: readonly BlockField[], data: BlockData) =>
  fields.filter((field) => !field.when || field.when(data));

/**
 * Pola jednej zakładki: najpierw bez grupy, potem zwijane grupy. W zakładce
 * „Styl” pola bez grupy stoją w sekcji „Wygląd”, tak samo jak w CMS Elementor.
 */
export function BlockForm({ fields, ...props }: FormProps) {
  const text = useFormText();
  const shown = visibleFields(fields, props.data);
  const groups = [...new Set(shown.flatMap((field) => field.group ?? []))];
  const main = shown.filter((field) => !field.group);
  const ungrouped = <Fields fields={main} {...props} />;
  return (
    <FormDataContext.Provider value={props.data}>
      {main.length === 0 ? null : main[0].tab === "style" ? (
        <LookSection>{ungrouped}</LookSection>
      ) : (
        <div className="space-y-3 px-3 py-3">{ungrouped}</div>
      )}
      {groups.map((group) => (
        <PanelSection key={group} id={group} title={text(group)}>
          <Fields fields={shown.filter((field) => field.group === group)} {...props} />
        </PanelSection>
      ))}
    </FormDataContext.Provider>
  );
}

function Fields({ fields, data, onChange }: FormProps) {
  const latest = useRef(onChange);
  latest.current = onChange;
  const change = useCallback((next: Change<BlockData>) => latest.current(next), []);
  return fields.map((field) => <Field key={field.key} field={field} data={data} change={change} />);
}

interface FieldProps {
  field: BlockField;
  data: BlockData;
  change: (next: Change<BlockData>) => void;
}

function Field(props: FieldProps) {
  const uiLang = useLang();
  const block = useContext(FormDataContext);
  const { notes } = props.field;
  // Pole, które MOŻE mieć uwagę, ma stałą ramkę: ramka pojawiająca się razem
  // z uwagą montowałaby kontrolkę od nowa i gubiła kursor w trakcie pisania.
  if (!notes) return <Control {...props} />;
  return (
    <div className="space-y-1">
      <Control {...props} />
      <FieldNotes notes={notes(block, uiLang)} />
    </div>
  );
}

function Control({ field, data, change }: FieldProps) {
  const { t } = useTranslation();
  const text = useFormText();
  const lang = useBlockEditorLang();
  const block = useContext(FormDataContext);
  const key = localizedKey(field.key, lang);
  const label = text(field.label);
  const hint = field.hint ? text(field.hint) : undefined;
  const setWith = (value: (now: BlockData) => Json) =>
    change((now) => {
      const cleared = (field.clears ?? []).filter((name) => now[name] != null);
      return {
        ...now,
        ...Object.fromEntries(cleared.map((name) => [name, null])),
        [key]: value(now),
      };
    });
  const set = (value: Json) => setWith(() => value);
  const choices = (options: readonly BlockFieldOption[]): Choice[] =>
    options.map((option) => ({
      value: String(option.value),
      label: option.label ? text(option.label) : (option.name ?? ""),
    }));
  const wrap = (control: ReactNode, inline = false) => (
    <PanelField label={label} hint={hint} inline={inline}>
      {control}
    </PanelField>
  );

  switch (field.type) {
    case "text":
      return wrap(
        <Input
          value={str(data, key, field.default)}
          placeholder={field.placeholder}
          onChange={(e) => set(e.target.value)}
          className="text-xs"
        />,
      );
    case "textarea":
      return wrap(
        <>
          <Textarea
            value={str(data, key)}
            placeholder={field.placeholder}
            rows={field.rows ?? 4}
            spellCheck={field.mono ? false : undefined}
            onChange={(e) => set(e.target.value)}
            className={field.mono ? "font-mono text-xs" : "text-xs"}
          />
          {field.describes && <AltSuggest src={data[field.describes]} lang={lang} onUse={set} />}
        </>,
      );
    case "link":
      return wrap(
        <AddressField
          kind={field.external ? "external" : "page"}
          value={str(data, key)}
          onChange={set}
          lang={lang}
        />,
      );
    case "image":
      return <ImageSlot label={label} hint={hint} value={str(data, key)} onChange={set} />;
    case "file":
      return wrap(
        <AddressField
          kind="file"
          value={str(data, key)}
          placeholder={field.placeholder}
          onChange={set}
          lang={lang}
        />,
      );
    case "richtext":
      return wrap(
        <RichHtmlField
          value={richTextHtml(str(data, key))}
          rows={field.rows ?? 4}
          ariaLabel={label}
          onChange={set}
        />,
      );
    case "icon":
      return <IconField label={label} value={str(data, key)} onChange={set} />;
    case "color":
      return wrap(
        <AdminColorPicker
          value={str(data, key)}
          placeholder={t("blockForm.fromTheme")}
          onChange={(color) => set(color ?? "")}
          allowReset
          allowTransparent
        />,
      );
    case "palette":
      return <PaletteField label={label} value={str(data, key)} onChange={set} />;
    case "date": {
      const Picker = field.time ? AdminDateTimePicker : AdminDatePicker;
      return wrap(
        <Picker value={str(data, key)} onChange={(date) => set(date ?? "")} aria-label={label} />,
      );
    }
    case "month":
      return wrap(<MonthSelect value={str(data, key)} onChange={set} />);
    case "category":
      return wrap(<CategorySelect value={str(data, key)} lang={lang} onChange={set} />);
    case "menu":
      return wrap(<MenuSelect value={str(data, key)} onChange={set} />);
    case "person":
      return wrap(
        <ExpertPicker
          lang={lang}
          value={str(data, key)}
          noneLabel={text("postAuthor")}
          onSelect={(person) => set(person.id)}
          onClear={() => set("")}
        />,
      );
    case "switch":
      return wrap(
        <Switch
          checked={
            field.aliases
              ? readAuthFlag(data, [key, ...field.aliases], field.default)
              : bool(data, key, field.default)
          }
          onCheckedChange={set}
        />,
        true,
      );
    case "number": {
      const { per = 1, offset = 0 } = field;
      const shown = (stored: number) => rounded(stored / per + offset);
      const stored = field.read ? field.read(data) : num(data, key, Number.NaN);
      const value = typeof stored === "number" && Number.isFinite(stored) ? stored : field.default;
      const max = typeof field.max === "function" ? field.max(block) : field.max;
      return wrap(
        <ClampedNumberInput
          value={value === undefined ? undefined : shown(value)}
          min={field.min === undefined ? undefined : shown(field.min)}
          max={max === undefined ? undefined : shown(max)}
          step={field.step}
          precision={field.precision}
          allowEmpty={field.default === undefined}
          onCommit={(next) => set(next === undefined ? null : rounded((next - offset) * per))}
          className="w-24"
        />,
        true,
      );
    }
    case "checks": {
      const stored = strList(data, key);
      return (
        <ChecksField
          label={label}
          hint={hint}
          value={stored.length > 0 ? stored : field.default}
          options={choices(field.options)}
          onChange={(next) => set(next)}
        />
      );
    }
    case "align":
      return (
        <AlignField
          label={label}
          value={str(data, key, field.default)}
          options={field.options ?? ["left", "center", "right"]}
          onChange={set}
        />
      );
    case "select": {
      const offered = typeof field.options === "function" ? field.options(block) : field.options;
      const options = choices(offered);
      const stored = String((field.read ? field.read(data) : data[key]) ?? "");
      const value = options.some((option) => option.value === stored)
        ? stored
        : String(field.default);
      const pick = (next: string) =>
        set(offered.find((option) => String(option.value) === next)?.value ?? next);
      if (field.segments) {
        return wrap(
          <SegmentedControl label={label} value={value} options={options} onChange={pick} />,
        );
      }
      return wrap(<ChoiceSelect value={value} options={options} onChange={pick} />);
    }
    case "lines":
      return wrap(
        <LineListTextarea
          value={strList(data, key)}
          rows={field.rows ?? 4}
          onChange={(next) => set(next)}
          className="text-xs"
        />,
      );
    case "object": {
      const value = objectOf(data, key);
      return (
        <Fields
          fields={visibleFields(field.fields, value)}
          data={value}
          onChange={(next) => setWith((now) => next(objectOf(now, key)))}
        />
      );
    }
    case "list": {
      const titleField = field.fields.find((part) => part.key === field.titleKey);
      const imageField = field.fields.find((part) => part.type === "image");
      const titleOf = (item: BlockData) => {
        const title = str(item, localizedKey(field.titleKey, lang));
        if (titleField?.type !== "select" || typeof titleField.options === "function") return title;
        return choices(titleField.options).find((option) => option.value === title)?.label ?? title;
      };
      return (
        <ItemList
          label={label}
          hint={hint}
          items={itemsOf(data, key)}
          onChange={(_items, next) => setWith((now) => toJson(next(itemsOf(now, key))))}
          titleOf={titleOf}
          imageOf={(item) => (imageField ? str(item, imageField.key) : "")}
          create={field.create}
          duplicate={copyOf}
          max={field.max}
        >
          {(item, onItemChange) => (
            <Fields
              fields={visibleFields(field.fields, item)}
              data={item}
              onChange={onItemChange}
            />
          )}
        </ItemList>
      );
    }
    case "custom": {
      const Custom = field.component;
      return (
        <Custom
          label={label}
          hint={hint}
          data={data}
          patch={(values) => change((now) => ({ ...now, ...values }))}
        />
      );
    }
  }
}

function PaletteField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation();
  const current = BLOCK_PALETTE_KEYS.find((key) => key === value) ?? "neutral";
  return (
    <PanelField label={label}>
      <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
        {BLOCK_PALETTE_KEYS.map((key) => {
          const name = t(`blocks.settings.palette.${key}`);
          return (
            <button
              key={key}
              type="button"
              aria-label={name}
              aria-pressed={key === current}
              title={name}
              onClick={() => onChange(key)}
              className={cn(
                "h-7 w-7 rounded-full border border-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                key === current && "ring-2 ring-brand ring-offset-2 ring-offset-background",
              )}
              style={{ background: blockPaletteVar(key) }}
            />
          );
        })}
      </div>
    </PanelField>
  );
}
