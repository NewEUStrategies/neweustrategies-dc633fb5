// Opcje zaznaczonego bloku w lewym panelu: ten sam nagłówek i te same zakładki
// co w CMS Elementor (`ElementOptions`). Pola bloku pochodzą z `blockForms`,
// a położenie, odstępy i widoczność są wspólne dla wszystkich bloków.
import { useTranslation } from "react-i18next";
import "@/lib/i18n-block-forms";
import "@/lib/i18n-admin-blocks";
import { Copy } from "lucide-react";
import { toast } from "sonner";
import {
  ElementHeader,
  OptionTabs,
  PanelSection,
  type ElementAction,
  type OptionTab,
} from "@/components/admin/editor-panel";
import { AlignField } from "@/components/admin/editor-panel/fields/AlignField";
import { PanelField } from "@/components/admin/editor-panel/PanelField";
import { ClampedNumberInput } from "@/components/admin/builder/ui/atoms/ClampedNumberInput";
import { Switch } from "@/components/ui/switch";
import { blockAlignments } from "@/lib/blocks/alignment";
import type { Block, BlockStyle } from "@/lib/blocks/types";
import type { BlockFormText } from "@/lib/i18n-block-forms";
import { useBlockEditorLang } from "../BlockEditorContext";
import { useBlockText } from "../hooks/useBlockText";
import { BlockForm } from "./BlockForm";
import type { Change, OptionTabId } from "./blockFields";
import { BLOCK_EDITORS, BLOCK_FIELDS } from "./blockForms";

const MAX_MARGIN = 400;

interface Props {
  /** Droga od bloku najwyższego poziomu do zaznaczonego, z nim na końcu. */
  path: readonly Block[];
  tab: string;
  onTabChange: (tab: string) => void;
  actions: readonly ElementAction[];
  onSelect: (id: string | null) => void;
  onChange: (change: Change<Block>) => void;
}

export function BlockOptions({ path, actions, onSelect, ...props }: Props) {
  const describe = useBlockText(useBlockEditorLang());
  const block = path[path.length - 1];
  if (!block) return null;
  const { label, icon, excerpt } = describe(block);
  return (
    <div className="flex h-full min-h-0 flex-col">
      <ElementHeader
        icon={icon}
        title={label}
        subtitle={excerpt}
        crumbs={path.slice(0, -1).map((parent) => ({
          id: parent.id,
          label: describe(parent).label,
          onSelect: () => onSelect(parent.id),
        }))}
        actions={actions}
        onBack={() => onSelect(null)}
      />
      {/* `key` = nowy formularz dla każdego bloku: wpisywana, jeszcze
          niezatwierdzona wartość pola nie może przejść na blok zaznaczony
          chwilę później. */}
      <Tabs key={block.id} block={block} {...props} />
    </div>
  );
}

function Tabs({
  block,
  tab,
  onTabChange,
  onChange,
}: Pick<Props, "tab" | "onTabChange" | "onChange"> & { block: Block }) {
  const { t } = useTranslation();
  const fields = BLOCK_FIELDS[block.type] ?? [];
  const Editor = BLOCK_EDITORS[block.type];

  const form = (id: OptionTabId) => {
    const own = fields.filter((field) => (field.tab ?? "content") === id);
    return own.length > 0 ? (
      <BlockForm
        fields={own}
        data={block.data}
        onChange={(change) => onChange((now) => ({ ...now, data: change(now.data) }))}
      />
    ) : null;
  };
  const optionTab = (id: OptionTabId, content: React.ReactNode): OptionTab => ({
    id,
    label: t(`editorPanel.options.${id}`),
    content,
  });

  const content = form("content");
  const tabs = [
    // Blok edytowany w całości na kanwie (akapit) nie ma pustej zakładki „Treść".
    ...(Editor || content
      ? [
          optionTab(
            "content",
            <>
              {content}
              {Editor ? (
                <div className="px-3 py-3">
                  <Editor block={block} onChange={(next) => onChange(() => next)} />
                </div>
              ) : null}
            </>,
          ),
        ]
      : []),
    optionTab(
      "style",
      <>
        {form("style")}
        <PositionFields block={block} onChange={onChange} />
      </>,
    ),
    optionTab(
      "advanced",
      <>
        {form("advanced")}
        <CommonFields block={block} onChange={onChange} />
      </>,
    ),
  ];
  return <OptionTabs tabs={tabs} value={tab} onValueChange={onTabChange} />;
}

interface FieldsProps {
  block: Block;
  onChange: (change: Change<Block>) => void;
}

const withStyle =
  (patch: Partial<BlockStyle>): Change<Block> =>
  (now) => ({ ...now, style: { ...now.style, ...patch } });

function PositionFields({ block, onChange }: FieldsProps) {
  const { t } = useTranslation();
  const text = (key: BlockFormText) => t(`blockForm.${key}`);
  const { align, marginTop, marginBottom } = block.style ?? {};
  const alignments = blockAlignments(block.type);
  const margin = (key: "marginTop" | "marginBottom", value: number | undefined) => (
    <PanelField label={text(key)} inline>
      <ClampedNumberInput
        value={value}
        min={0}
        max={MAX_MARGIN}
        allowEmpty
        placeholder="auto"
        onCommit={(next) => onChange(withStyle({ [key]: next }))}
        className="w-20"
      />
    </PanelField>
  );
  return (
    <PanelSection
      id="blocks.position"
      title={text("position")}
      modified={
        marginTop !== undefined ||
        marginBottom !== undefined ||
        (align !== undefined && align !== "left")
      }
    >
      {alignments.length > 0 ? (
        <AlignField
          label={text("align")}
          value={align ?? "left"}
          options={alignments}
          onChange={(next) => onChange(withStyle({ align: next }))}
        />
      ) : null}
      {margin("marginTop", marginTop)}
      {margin("marginBottom", marginBottom)}
    </PanelSection>
  );
}

function CommonFields({ block, onChange }: FieldsProps) {
  const { t } = useTranslation();
  const text = (key: BlockFormText) => t(`blockForm.${key}`);
  const copyId = () =>
    void navigator.clipboard.writeText(block.id).then(
      () => toast.success(t("blocks.actions.copiedId")),
      () => toast.error(t("blocks.clipboard.copyBlocked")),
    );
  return (
    <div className="space-y-3 px-3 py-3">
      <PanelField label={text("hidden")} hint={text("hiddenHint")} inline>
        <Switch
          checked={!!block.style?.hidden}
          onCheckedChange={(hidden) => onChange(withStyle({ hidden: hidden || undefined }))}
        />
      </PanelField>
      <PanelField label={text("identifier")}>
        <div className="flex items-center gap-1.5">
          <code className="min-w-0 flex-1 truncate rounded-md border border-border bg-muted/40 px-2 py-1.5 text-[11px]">
            {block.id}
          </code>
          <button
            type="button"
            onClick={copyId}
            aria-label={text("copyIdentifier")}
            title={text("copyIdentifier")}
            className="editor-panel-icon-button shrink-0 border border-border"
          >
            <Copy className="h-4 w-4" />
          </button>
        </div>
      </PanelField>
    </div>
  );
}
