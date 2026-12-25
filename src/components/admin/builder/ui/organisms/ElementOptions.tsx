// Opcje zaznaczonego elementu buildera: wspólny nagłówek (nazwa, położenie,
// działania) i panel właściwy dla rodzaju elementu.
import { ElementHeader, type ElementAction } from "@/components/admin/editor-panel";
import type { NodeRef } from "@/lib/builder/nodePath";
import type { Device, Mode } from "@/lib/builder/types";
import { ColumnProperties } from "../../ColumnProperties";
import { InnerSectionProperties, SectionProperties } from "../../SectionProperties";
import { WidgetProperties } from "../../WidgetProperties";
import type { useBuilderOperations } from "../hooks/useBuilderOperations";
import type { Selection } from "./builder/types";
import { useNodeText } from "./useNodeText";

interface Props {
  /** Droga od sekcji do zaznaczonego elementu, z nim na końcu. */
  path: readonly NodeRef[];
  lang: "pl" | "en";
  device: Device;
  mode: Mode;
  onModeChange: (mode: Mode) => void;
  tab: string;
  onTabChange: (tab: string) => void;
  actions: readonly ElementAction[];
  onSelect: (selection: Selection) => void;
  operations: Pick<
    ReturnType<typeof useBuilderOperations>,
    "updateWidget" | "updateSection" | "updateInnerSection" | "updateColumn"
  >;
}

export function ElementOptions({ path, actions, onSelect, ...props }: Props) {
  const describe = useNodeText(props.device, props.lang);
  const element = path[path.length - 1];
  if (!element) return null;
  const { label, excerpt, icon } = describe(element);
  return (
    <div className="flex h-full min-h-0 flex-col">
      <ElementHeader
        icon={icon}
        title={label}
        subtitle={excerpt}
        crumbs={path.slice(0, -1).map((ref) => ({
          id: ref.node.id,
          label: describe(ref).label,
          onSelect: () => onSelect({ kind: ref.kind, id: ref.node.id }),
        }))}
        actions={actions}
        onBack={() => onSelect({ kind: null, id: null })}
      />
      <Panel element={element} {...props} />
    </div>
  );
}

function Panel({
  element,
  lang,
  device,
  mode,
  onModeChange,
  tab,
  onTabChange,
  operations,
}: Omit<Props, "path" | "actions" | "onSelect"> & { element: NodeRef }) {
  const { node } = element;
  // `key` = nowy panel dla każdego elementu: wpisywana, jeszcze niezatwierdzona
  // wartość pola nie może przejść na element zaznaczony chwilę później.
  switch (element.kind) {
    case "widget":
      return (
        <WidgetProperties
          key={node.id}
          widget={element.node}
          lang={lang}
          device={device}
          mode={mode}
          onModeChange={onModeChange}
          onChange={(mut, opts) => operations.updateWidget(node.id, mut, opts)}
          tab={tab}
          onTabChange={onTabChange}
        />
      );
    case "section":
      return (
        <SectionProperties
          key={node.id}
          section={element.node}
          lang={lang}
          device={device}
          onChange={(mut) => operations.updateSection(node.id, mut)}
          tab={tab}
          onTabChange={onTabChange}
        />
      );
    case "inner-section":
      return (
        <InnerSectionProperties
          key={node.id}
          section={element.node}
          onChange={(mut) => operations.updateInnerSection(node.id, mut)}
          tab={tab}
          onTabChange={onTabChange}
        />
      );
    case "column":
      return (
        <ColumnProperties
          key={node.id}
          column={element.node}
          device={device}
          mode={mode}
          onModeChange={onModeChange}
          onChange={(mut) => operations.updateColumn(node.id, mut)}
          tab={tab}
          onTabChange={onTabChange}
        />
      );
  }
}
