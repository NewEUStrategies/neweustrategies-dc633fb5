// Pola schematu: grupy, wiersze i pojedyncze kontrolki.
//
// `SchemaGroups` rysuje całą listę ustawień widgetu, `SchemaFields` pola jednej
// grupy. Pola z tym samym `row` stoją w jednym zwijanym wierszu.
import { Fragment, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-editor-panel";
import { LookSection, PanelSection } from "@/components/admin/editor-panel";
import { OptionRow } from "@/components/admin/editor-panel/OptionRow";
import { useBuilderLabel } from "@/lib/builder/labelsEn";
import { fieldSwitch, storedValue } from "@/lib/builder/schemaFieldValue";
import { linkAddress } from "@/lib/content/linkAddress";
import { displayText } from "@/lib/content-model/displayText";
import type { ContentPatch, SchemaField } from "@/lib/builder/schemas";
import type { Json } from "@/lib/builder/types";
import { SchemaFieldControl } from "../molecules/SchemaFieldControl";
import { EditorParts, type EditorPart } from "./EditorParts";

interface Props {
  fields: ReadonlyArray<SchemaField>;
  content: Record<string, unknown>;
  lang: "pl" | "en";
  setContent: (key: string, value: Json) => void;
  setContentPatch?: (patch: ContentPatch) => void;
  /** Własne kontrolki wskazanych pól, np. kafelki z podglądem zamiast listy. */
  controls?: Readonly<Record<string, ReactNode>>;
}

const isVisible = (field: SchemaField, content: Record<string, unknown>): boolean =>
  !field.visibleWhen || field.visibleWhen(content);

/** Pola widoczne przy tej treści, należące do wskazanej części opcji. */
export const partFields = (
  fields: ReadonlyArray<SchemaField>,
  part: EditorPart,
  content: Record<string, unknown>,
) =>
  fields.filter(
    (field) => (part === "all" || (field.tab ?? "content") === part) && isVisible(field, content),
  );

/**
 * Ustawienia widgetu: najpierw bez grupy, potem zwijane grupy - jak w CMS Gutenberg.
 * W zakładce „Styl” pola bez grupy stoją w sekcji „Wygląd”, bo zakładka ma też
 * sekcje wspólne dla wszystkich widgetów.
 */
export function SchemaGroups({
  part = "all",
  ...props
}: Props & {
  part?: EditorPart;
  /** Wewnątrz własnego edytora widgetu, który sam daje marginesy. */
  nested?: boolean;
}) {
  return (
    <>
      <TabFields tab="content" part={part} {...props} />
      <TabFields tab="style" part={part} {...props} />
    </>
  );
}

/** Własny edytor widgetu z pól schematu; `before` i `after` to jego części treści. */
export function SchemaEditor({
  before,
  after,
  ...props
}: Props & { before?: ReactNode; after?: ReactNode }) {
  return (
    <EditorParts look={<SchemaGroups nested part="style" {...props} />}>
      {before}
      <SchemaGroups nested part="content" {...props} />
      {after}
    </EditorParts>
  );
}

function TabFields({
  tab,
  part,
  fields,
  nested = false,
  ...props
}: Props & { tab: "content" | "style"; part: EditorPart; nested?: boolean }) {
  const bl = useBuilderLabel();
  if (part !== "all" && part !== tab) return null;
  // Grupa bez widocznych pól nie zostawia pustego tytułu.
  const visible = partFields(fields, tab, props.content);
  const main = visible.filter((field) => !field.group);
  const groups = [...new Set(visible.flatMap((field) => field.group ?? []))];
  let first: ReactNode = null;
  if (main.length > 0) {
    first = <SchemaFields fields={main} {...props} />;
    if (tab === "style") first = <LookSection>{first}</LookSection>;
    else if (!nested) {
      first = <div className="space-y-3 border-b border-border p-3">{first}</div>;
    }
  }
  return (
    <>
      {first}
      {groups.map((group) => (
        <PanelSection key={group} id={`${tab}.${group}`} title={bl(group)}>
          <SchemaFields fields={visible.filter((field) => field.group === group)} {...props} />
        </PanelSection>
      ))}
    </>
  );
}

export function SchemaFields({ fields, controls, ...props }: Props): ReactNode {
  const rows = new Set<string>();
  return fields.map((field) => {
    const { row } = field;
    const own = controls?.[field.key];
    if (own) return <Fragment key={field.key}>{own}</Fragment>;
    if (!row) return <SchemaFieldControl key={field.key} field={field} {...props} />;
    if (rows.has(row)) return null;
    rows.add(row);
    return (
      <SchemaRow
        key={row}
        name={row}
        fields={fields.filter((other) => other.row === row)}
        {...props}
      />
    );
  });
}

/** Adres wpisany w wierszu, bez protokołu - widać go bez rozwijania. */
function rowAddress(fields: ReadonlyArray<SchemaField>, content: Record<string, unknown>) {
  const field = fields.find((candidate) => candidate.type === "url");
  if (!field) return undefined;
  return linkAddress(displayText(storedValue(field, content))).replace(/^https?:\/\/(www\.)?/, "");
}

function SchemaRow({ name, fields, ...props }: Props & { name: string }) {
  const { t } = useTranslation();
  const bl = useBuilderLabel();
  const visible = fields.filter((field) => isVisible(field, props.content));
  if (visible.length === 0) return null;
  const withRole = (role: SchemaField["rowRole"]) => {
    const field = visible.find((candidate) => candidate.rowRole === role);
    const answer = field && fieldSwitch(field);
    return field && answer
      ? { field, answer, on: answer.isOn(storedValue(field, props.content)) }
      : null;
  };
  const shown = withRole("show");
  return (
    <OptionRow
      id={`row.${name}`}
      title={bl(name)}
      note={
        withRole("require")?.on
          ? t("editorPanel.options.required")
          : rowAddress(visible, props.content)
      }
      toggle={
        shown
          ? {
              on: shown.on,
              onChange: (on) => props.setContent(shown.field.key, shown.answer.valueOf(on)),
            }
          : undefined
      }
    >
      {visible
        .filter((field) => field !== shown?.field)
        .map((field) => (
          <SchemaFieldControl key={field.key} field={field} {...props} />
        ))}
    </OptionRow>
  );
}
