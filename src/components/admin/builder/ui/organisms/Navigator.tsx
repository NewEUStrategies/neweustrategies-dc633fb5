// Struktura dokumentu buildera: sekcje, sekcje wewnętrzne, kolumny i widgety.
// Klik zaznacza element, „oko" ukrywa go na edytowanym urządzeniu.
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-builder";
import { StructureRow, StructureTree } from "@/components/admin/editor-panel";
import { childNodes, nodePath, rootNodes, type NodeRef } from "@/lib/builder/nodePath";
import { safeParseBuilderDoc } from "@/lib/builder/schema";
import type { BuilderDocument, Device } from "@/lib/builder/types";
import type { Selection, SelectionKind } from "./builder/types";
import { useNodeText } from "./useNodeText";

interface Props {
  doc: BuilderDocument;
  selection: Selection;
  device: Device;
  /** Język treści - fragmenty przy widgetach są w wersji, którą widać na kanwie. */
  lang: "pl" | "en";
  onSelect: (sel: Selection) => void;
  onToggleHidden: (id: string, kind: NonNullable<SelectionKind>) => void;
}

interface FlatRow {
  ref: NodeRef;
  level: number;
  /** `undefined` = nie ma czego rozwijać. */
  expanded: boolean | undefined;
}

export function Navigator({ doc: raw, selection, device, lang, onSelect, onToggleHidden }: Props) {
  const { t } = useTranslation();
  const describe = useNodeText(device, lang);
  const doc = safeParseBuilderDoc(raw);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set());

  // Element zaznaczony na stronie ma być w drzewie WIDOCZNY - zwinięci
  // przodkowie rozwijają się sami.
  const ancestors = nodePath(doc, selection.kind, selection.id)
    .slice(0, -1)
    .map((ref) => ref.node.id)
    .join(" ");
  useEffect(() => {
    if (!ancestors) return;
    const open = new Set(ancestors.split(" "));
    setCollapsed((prev) =>
      [...prev].some((id) => open.has(id))
        ? new Set([...prev].filter((id) => !open.has(id)))
        : prev,
    );
  }, [ancestors]);

  const toggle = (id: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const rows: FlatRow[] = [];
  const walk = (refs: readonly NodeRef[], level: number) => {
    for (const ref of refs) {
      const children = childNodes(ref);
      const expanded = children.length > 0 ? !collapsed.has(ref.node.id) : undefined;
      rows.push({ ref, level, expanded });
      if (expanded) walk(children, level + 1);
    }
  };
  walk(rootNodes(doc), 1);

  if (rows.length === 0) {
    return <p className="p-3 text-[12px] text-muted-foreground">{t("builder.navigator.empty")}</p>;
  }

  // Rodzaj jest częścią tożsamości: po imporcie sekcja i kolumna bywają
  // o tym samym identyfikatorze.
  const isSelected = ({ kind, node }: NodeRef) =>
    kind === selection.kind && node.id === selection.id;
  const tabStop = rows.find((row) => isSelected(row.ref)) ?? rows[0];
  return (
    <StructureTree label={t("editorPanel.structure.title")}>
      {rows.map((row) => {
        const { ref, level, expanded } = row;
        const { label, excerpt, icon } = describe(ref);
        return (
          <StructureRow
            key={`${ref.kind}:${ref.node.id}`}
            id={ref.node.id}
            level={level}
            icon={icon}
            label={label}
            excerpt={excerpt}
            selected={isSelected(ref)}
            focusable={row === tabStop}
            expanded={expanded}
            onToggle={() => toggle(ref.node.id)}
            onSelect={() => onSelect({ kind: ref.kind, id: ref.node.id })}
            hidden={!!ref.node.advanced?.hideOn?.[device]}
            onToggleHidden={() => onToggleHidden(ref.node.id, ref.kind)}
          />
        );
      })}
    </StructureTree>
  );
}
