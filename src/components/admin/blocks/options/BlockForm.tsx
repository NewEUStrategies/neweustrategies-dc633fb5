// Formularz opcji bloku z listy pól (`blockFields.ts`).
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-block-forms";
import "@/lib/i18n-admin-blocks";
import "@/lib/i18n-builder";
import { AlignCenter, AlignLeft, AlignRight, FolderOpen } from "lucide-react";
import { PanelSection, SegmentedControl } from "@/components/admin/editor-panel";
import { ItemList } from "@/components/admin/editor-panel/fields/ItemList";
import { PanelField } from "@/components/admin/editor-panel/PanelField";
import { ClampedNumberInput } from "@/components/admin/builder/ui/atoms/ClampedNumberInput";
import { LucideIconPicker } from "@/components/admin/builder/ui/molecules/LucideIconPicker";
import { PageUrlAutocomplete } from "@/components/admin/builder/ui/molecules/PageUrlAutocomplete";
import { ImageSlot } from "@/components/admin/builder/ui/organisms/widget-properties/ImageSlot";
import { LineListTextarea } from "@/components/admin/builder/ui/organisms/widget-properties/LineListTextarea";
import { MediaPickerDialog } from "@/components/admin/media/MediaPickerDialog";
import { bool, num, objList, str, strList } from "@/components/blocks/renderer/data";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { BLOCK_PALETTE_KEYS, blockPaletteVar } from "@/lib/blocks/variants";
import { linkAddress } from "@/lib/content/linkAddress";
import { toJson } from "@/lib/content-model/json";
import type { BlockFormText } from "@/lib/i18n-block-forms";
import { measureIntrinsicSize } from "@/lib/media/measureIntrinsicSize";
import type { Json } from "@/lib/blocks/types";
import { AdminColorPicker } from "../AdminColorPicker";
import { AdminDatePicker, AdminDateTimePicker } from "../AdminDatePicker";
import { useBlockEditorLang } from "../BlockEditorContext";
import type { BlockData, BlockField } from "./blockFields";

interface FormProps {
  fields: readonly BlockField[];
  data: BlockData;
  onChange: (next: BlockData) => void;
}

/** Napis z zasobu `blockForm.*`. */
function useFormText(): (key: BlockFormText) => string {
  const { t } = useTranslation();
  return (key) => t(`blockForm.${key}`);
}

/** Pola jednej zakładki: najpierw bez grupy, potem zwijane grupy. */
export function BlockForm({ fields, ...props }: FormProps) {
  const text = useFormText();
  const shown = fields.filter((field) => !field.when || field.when(props.data));
  const groups = [...new Set(shown.flatMap((field) => field.group ?? []))];
  const main = shown.filter((field) => !field.group);
  return (
    <>
      {main.length > 0 ? (
        <div className="space-y-3 px-3 py-3">
          <Fields fields={main} {...props} />
        </div>
      ) : null}
      {groups.map((group) => (
        <PanelSection key={group} id={group} title={text(group)}>
          <Fields fields={shown.filter((field) => field.group === group)} {...props} />
        </PanelSection>
      ))}
    </>
  );
}

function Fields({ fields, data, onChange }: FormProps) {
  const latest = useRef({ data, onChange });
  latest.current = { data, onChange };
  // Dopisuje do NAJŚWIEŻSZYCH danych: pomiar obrazu wraca po chwili, w której
  // redaktor mógł już zmienić inne pole.
  const patch = useCallback((values: BlockData) => {
    latest.current.onChange({ ...latest.current.data, ...values });
  }, []);
  return fields.map((field) => <Field key={field.key} field={field} data={data} patch={patch} />);
}

function Field({
  field,
  data,
  patch,
}: {
  field: BlockField;
  data: BlockData;
  patch: (values: BlockData) => void;
}) {
  const { t } = useTranslation();
  const text = useFormText();
  const lang = useBlockEditorLang();
  const { key } = field;
  const label = text(field.label);
  const hint = field.hint ? text(field.hint) : undefined;
  const set = (value: Json) =>
    patch({
      ...Object.fromEntries((field.clears ?? []).map((name) => [name, null])),
      [key]: value,
    });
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
          className="h-8 text-xs"
        />,
      );
    case "textarea":
      return wrap(
        <Textarea
          value={str(data, key)}
          placeholder={field.placeholder}
          rows={field.rows ?? 4}
          spellCheck={field.mono ? false : undefined}
          onChange={(e) => set(e.target.value)}
          className={field.mono ? "font-mono text-xs" : "text-xs"}
        />,
      );
    case "link":
      return wrap(
        <FixAddress value={str(data, key)} onFix={set}>
          <PageUrlAutocomplete
            value={str(data, key)}
            placeholder={t("blocks.fields.urlPh")}
            onChange={set}
            lang={lang}
          />
        </FixAddress>,
      );
    case "image":
      return field.measured ? (
        <MeasuredImage label={label} hint={hint} name={key} data={data} patch={patch} />
      ) : (
        <ImageSlot label={label} hint={hint} value={str(data, key)} onChange={set} />
      );
    case "file":
      return wrap(
        <FixAddress value={str(data, key)} onFix={set}>
          <FileUrl value={str(data, key)} placeholder={field.placeholder} onChange={set} />
        </FixAddress>,
      );
    case "icon":
      return wrap(
        <LucideIconPicker value={str(data, key)} onChange={(name) => set(name ?? "")} />,
      );
    case "color":
      return wrap(
        <AdminColorPicker
          value={str(data, key)}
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
    case "switch":
      return wrap(
        <Switch checked={bool(data, key, field.default)} onCheckedChange={set} />,
        true,
      );
    case "number": {
      const value = num(data, key, field.default ?? Number.NaN);
      return wrap(
        <ClampedNumberInput
          value={Number.isFinite(value) ? value : undefined}
          min={field.min}
          max={field.max}
          step={field.step}
          precision={field.precision}
          allowEmpty={field.default === undefined}
          onCommit={(next) => set(next ?? null)}
          className="w-24"
        />,
        true,
      );
    }
    case "align":
      return (
        <AlignField
          label={label}
          value={str(data, key, field.default)}
          options={["left", "center", "right"]}
          onChange={set}
        />
      );
    case "select": {
      const options = field.options.map((option) => ({
        value: String(option.value),
        label: text(option.label),
      }));
      const stored = String(data[key] ?? "");
      const value = options.some((option) => option.value === stored)
        ? stored
        : String(field.default);
      const pick = (next: string) =>
        set(field.options.find((option) => String(option.value) === next)?.value ?? next);
      if (field.segments) {
        return wrap(
          <SegmentedControl label={label} value={value} options={options} onChange={pick} />,
        );
      }
      return wrap(
        <Select value={value} onValueChange={pick}>
          <SelectTrigger className="h-8 text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {options.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>,
      );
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
    case "list":
      return (
        <ItemList
          label={label}
          items={objList(data, key, (item) => item)}
          onChange={(items) => set(toJson(items))}
          titleOf={(item) => str(item, field.titleKey)}
          create={field.create}
          max={field.max}
        >
          {(item, onItemChange) => (
            <Fields
              fields={field.fields.filter((part) => !part.when || part.when(item))}
              data={item}
              onChange={onItemChange}
            />
          )}
        </ItemList>
      );
  }
}

/** Domyka adres po wyjściu z pola: „example.org" bez schematu nie prowadzi nigdzie. */
function FixAddress({
  value,
  onFix,
  children,
}: {
  value: string;
  onFix: (address: string) => void;
  children: ReactNode;
}) {
  return (
    <div
      onBlur={() => {
        const address = linkAddress(value);
        if (address !== value) onFix(address);
      }}
    >
      {children}
    </div>
  );
}

function FileUrl({
  value,
  placeholder,
  onChange,
}: {
  value: string;
  placeholder?: string;
  onChange: (url: string) => void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const library = t("builder.imageSlot.pickFromLibrary");
  return (
    <div className="flex gap-1.5">
      <Input
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className="h-8 min-w-0 flex-1 text-xs"
      />
      <button
        type="button"
        aria-label={library}
        title={library}
        onClick={() => setOpen(true)}
        className="editor-panel-icon-button shrink-0 border border-border"
      >
        <FolderOpen className="h-4 w-4" />
      </button>
      <MediaPickerDialog
        open={open}
        onOpenChange={setOpen}
        accept="all"
        onPick={(url) => {
          onChange(url);
          setOpen(false);
        }}
        title={library}
      />
    </div>
  );
}

/**
 * Obraz z wymiarami pliku obok adresu. Pomiar rusza po zmianie adresu i raz przy
 * otwarciu opcji, gdy wymiarów brakuje (treść z importu) - nie jako efekt adresu,
 * bo cofnięcie zmiany zapisywałoby je od nowa.
 */
function MeasuredImage({
  label,
  hint,
  name,
  data,
  patch,
}: {
  label: string;
  hint?: string;
  name: string;
  data: BlockData;
  patch: (values: BlockData) => void;
}) {
  const url = str(data, name);
  const shown = useRef(url);
  shown.current = url;
  const mounted = useRef(false);

  const measure = useCallback(
    async (address: string) => {
      const { size } = await measureIntrinsicSize(address);
      const [width, height] = size.split("x").map(Number);
      const current = mounted.current && shown.current === address;
      if (current && width && height) patch({ width, height });
    },
    [patch],
  );

  const missing = useRef(url && !data.width ? url : "");
  useEffect(() => {
    mounted.current = true;
    if (missing.current) void measure(missing.current);
    return () => {
      mounted.current = false;
    };
  }, [measure]);

  return (
    <ImageSlot
      label={label}
      hint={hint}
      value={url}
      onChange={(next) => {
        patch({ [name]: next, width: null, height: null });
        void measure(next);
      }}
    />
  );
}

const ALIGN_ICONS = { left: AlignLeft, center: AlignCenter, right: AlignRight } as const;

type AlignOption = "left" | "center" | "right" | "wide" | "full";

export function AlignField<V extends AlignOption>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: readonly V[];
  onChange: (value: V) => void;
}) {
  const text = useFormText();
  return (
    <PanelField label={label}>
      <SegmentedControl
        label={label}
        value={options.find((option) => option === value) ?? null}
        options={options.map((option) => {
          const name = text(option);
          return option === "wide" || option === "full"
            ? { value: option, label: name }
            : { value: option, label: name, icon: ALIGN_ICONS[option as "left"], iconOnly: true };
        })}
        onChange={onChange}
      />
    </PanelField>
  );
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
              className="h-7 w-7 rounded-full border border-border aria-pressed:ring-2 aria-pressed:ring-brand aria-pressed:ring-offset-2 aria-pressed:ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              style={{ background: blockPaletteVar(key) }}
            />
          );
        })}
      </div>
    </PanelField>
  );
}
