// Formularz opcji bloku z listy pól (`blockFields.ts`).
import { useTranslation } from "react-i18next";
import "@/lib/i18n-admin-blocks";
import { FolderOpen } from "lucide-react";
import { useState } from "react";
import { ImageSlot } from "@/components/admin/ImageSlot";
import { PanelSection } from "@/components/admin/editor-panel";
import { ItemList } from "@/components/admin/editor-panel/fields/ItemList";
import { PanelField } from "@/components/admin/editor-panel/PanelField";
import { ClampedNumberInput } from "@/components/admin/builder/ui/atoms/ClampedNumberInput";
import { LucideIconPicker } from "@/components/admin/builder/ui/molecules/LucideIconPicker";
import { PageUrlAutocomplete } from "@/components/admin/builder/ui/molecules/PageUrlAutocomplete";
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
import { toJson } from "@/lib/content-model/json";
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

/** Pola jednego bloku: najpierw bez grupy, potem zwijane grupy. */
export function BlockForm({ fields, ...props }: FormProps) {
  const { t } = useTranslation();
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
        <PanelSection key={group} id={group} title={t(group)}>
          <Fields fields={shown.filter((field) => field.group === group)} {...props} />
        </PanelSection>
      ))}
    </>
  );
}

function Fields({ fields, data, onChange }: FormProps) {
  return fields.map((field) => (
    <Field
      key={field.key}
      field={field}
      data={data}
      set={(value) => onChange({ ...data, [field.key]: value })}
    />
  ));
}

function Field({
  field,
  data,
  set,
}: {
  field: BlockField;
  data: BlockData;
  set: (value: Json) => void;
}) {
  const { t } = useTranslation();
  const docLang = useBlockEditorLang();
  const { key } = field;
  const label = t(field.label);
  const hint = field.hint ? t(field.hint) : undefined;
  const placeholder = "placeholder" in field && field.placeholder ? t(field.placeholder) : undefined;

  switch (field.type) {
    case "text":
      return (
        <PanelField label={label} hint={hint}>
          <Input
            value={str(data, key, field.default)}
            placeholder={placeholder}
            onChange={(e) => set(e.target.value)}
            className="h-8 text-xs"
          />
        </PanelField>
      );
    case "textarea":
      return (
        <PanelField label={label} hint={hint}>
          <Textarea
            value={str(data, key)}
            placeholder={placeholder}
            rows={field.rows ?? 4}
            spellCheck={field.mono ? false : undefined}
            onChange={(e) => set(e.target.value)}
            className={field.mono ? "font-mono text-xs" : "text-xs"}
          />
        </PanelField>
      );
    case "link":
      return (
        <PanelField label={label} hint={hint}>
          <PageUrlAutocomplete
            value={str(data, key)}
            placeholder={placeholder ?? t("blocks.fields.urlPh")}
            onChange={set}
            lang={docLang}
          />
        </PanelField>
      );
    case "image":
      return <ImageSlot label={label} hint={hint} value={str(data, key)} onChange={set} />;
    case "file":
      return (
        <PanelField label={label} hint={hint}>
          <FileUrl
            value={str(data, key)}
            placeholder={placeholder ?? t("blocks.fields.urlPh")}
            onChange={set}
          />
        </PanelField>
      );
    case "icon":
      return (
        <PanelField label={label} hint={hint}>
          <LucideIconPicker value={str(data, key)} onChange={(name) => set(name ?? "")} />
        </PanelField>
      );
    case "color":
      return (
        <PanelField label={label} hint={hint}>
          <AdminColorPicker
            value={str(data, key)}
            onChange={(color) => set(color ?? "")}
            allowReset
            allowTransparent
          />
        </PanelField>
      );
    case "date": {
      const Picker = field.time ? AdminDateTimePicker : AdminDatePicker;
      return (
        <PanelField label={label} hint={hint}>
          <Picker value={str(data, key)} onChange={(date) => set(date ?? "")} aria-label={label} />
        </PanelField>
      );
    }
    case "switch":
      return (
        <PanelField label={label} hint={hint} inline>
          <Switch checked={bool(data, key, field.default)} onCheckedChange={set} />
        </PanelField>
      );
    case "number": {
      const value = num(data, key, field.default ?? Number.NaN);
      return (
        <PanelField label={label} hint={hint} inline>
          <ClampedNumberInput
            value={Number.isFinite(value) ? value : undefined}
            min={field.min}
            max={field.max}
            step={field.step}
            precision={field.precision}
            allowEmpty={field.default === undefined}
            onCommit={(next) => set(next ?? null)}
            className="w-24"
          />
        </PanelField>
      );
    }
    case "select": {
      const stored = field.numeric ? String(num(data, key, Number.NaN)) : str(data, key);
      const known = field.options.some((option) => option.value === stored);
      return (
        <PanelField label={label} hint={hint}>
          <Select
            value={known ? stored : field.default}
            onValueChange={(next) => set(field.numeric ? Number(next) : next)}
          >
            <SelectTrigger className="h-8 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {field.options.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {t(option.label)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </PanelField>
      );
    }
    case "lines":
      return (
        <PanelField label={label} hint={hint}>
          <LineListTextarea
            value={strList(data, key)}
            rows={field.rows ?? 4}
            onChange={(next) => set(next)}
            className="text-xs"
          />
        </PanelField>
      );
    case "list":
      return (
        <ItemList
          label={label}
          items={objList(data, key, (item) => item)}
          onChange={(items) => set(toJson(items))}
          titleOf={(item) => str(item, field.titleKey)}
          create={() => field.create((name) => t(name, { lng: docLang }))}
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

function FileUrl({
  value,
  placeholder,
  onChange,
}: {
  value: string;
  placeholder: string;
  onChange: (url: string) => void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const library = t("editorPanel.fields.mediaLibrary");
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
