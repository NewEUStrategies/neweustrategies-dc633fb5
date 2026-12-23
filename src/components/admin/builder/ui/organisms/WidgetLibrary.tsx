// Biblioteka widgetów „CMS Elementor": adapter rejestru `WIDGETS` na wspólne
// menu elementów. Wyszukiwanie, kategorie, kafelki i klawiatura są w
// `editor-panel`; tutaj zostaje to, co zna wyłącznie builder - kontenery,
// układy sekcji oraz zakładka „Szablony".
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-builder";
import { LayoutDashboard, Rows } from "@/lib/lucide-shim";
import {
  ElementLibrary,
  type LibraryElement,
  type LibraryTarget,
} from "@/components/admin/editor-panel";
import type { GlobalWidget } from "@/lib/builder/globalWidgets";
import { BUILDER_LABELS_EN, useBuilderLabel } from "@/lib/builder/labelsEn";
import { WIDGETS, WIDGET_MAP } from "@/lib/builder/registry";
import type { StarterTemplate } from "@/lib/builder/starterTemplates";
import type { SectionTemplate } from "@/lib/builder/templates";
import type { WidgetType } from "@/lib/builder/types";
import { CONTAINER_MIME } from "./builder/VisualCanvas";
import { StructurePicker } from "./StructurePicker";
import { useLibraryTemplates } from "./useLibraryTemplates";

interface Props {
  onPickWidget: (t: WidgetType) => void;
  onPickStructure: (spans: number[]) => void;
  onPickTemplate: (tpl: SectionTemplate) => void;
  onPickStarter?: (tpl: StarterTemplate) => void;
  onPickGlobal?: (g: GlobalWidget) => void;
  onPickContainer?: (withTabs: boolean) => void;
  /** Dokąd trafi kliknięty element; brak = koniec dokumentu. */
  target?: LibraryTarget | null;
}

/** Kontenery nie są widgetami (nie ma ich w rejestrze), ale redaktor szuka ich tutaj. */
const CONTAINERS = [
  { id: "container", withTabs: false, key: "container", icon: LayoutDashboard },
  { id: "container-tabs", withTabs: true, key: "containerTabs", icon: Rows },
] as const;

const isWidgetType = (id: string): id is WidgetType => id in WIDGET_MAP;

export function WidgetLibrary({
  onPickWidget,
  onPickStructure,
  onPickTemplate,
  onPickStarter,
  onPickGlobal,
  onPickContainer,
  target,
}: Props) {
  const { t } = useTranslation();
  const bl = useBuilderLabel();
  const { templates, dialog } = useLibraryTemplates({
    onPickTemplate,
    onPickStarter,
    onPickGlobal,
  });

  const elements = useMemo<LibraryElement[]>(() => {
    const containers = onPickContainer
      ? CONTAINERS.map<LibraryElement>(({ id, key, icon }) => ({
          id,
          label: t(`builder.widgetLibrary.${key}`),
          category: "layout",
          icon,
          terms: [id],
          description: t(`builder.widgetLibrary.${key}Title`),
        }))
      : [];
    const widgets = WIDGETS.filter((widget) => !widget.hiddenInPalette).map<LibraryElement>(
      (widget) => ({
        id: widget.type,
        label: bl(widget.label),
        category: widget.category,
        icon: widget.icon,
        // Nazwa w obu językach i typ z rejestru: redaktor zna element pod tą
        // nazwą, pod którą widział go w drugim języku albo w dokumentacji.
        terms: [widget.type, widget.label, BUILDER_LABELS_EN[widget.label] ?? ""],
        description: t(`editorPanel.about.${widget.type}`),
      }),
    );
    return [...containers, ...widgets];
  }, [t, bl, onPickContainer]);

  const containerOf = (id: string) => CONTAINERS.find((container) => container.id === id);

  return (
    <>
      <ElementLibrary
        storageKey="builder.library"
        elements={elements}
        templates={templates}
        target={target}
        extras={[
          {
            id: "structure",
            category: "layout",
            label: t("builder.widgetLibrary.newSection"),
            terms: ["section", "sekcja", "columns", "kolumny", "structure", "struktura", "układ"],
            node: <StructurePicker onPick={onPickStructure} cols={2} />,
          },
        ]}
        onPick={({ id }) => {
          const container = containerOf(id);
          if (container) onPickContainer?.(container.withTabs);
          else if (isWidgetType(id)) onPickWidget(id);
        }}
        onDragStart={({ id }, data) => {
          const container = containerOf(id);
          if (container) {
            data.setData(CONTAINER_MIME, JSON.stringify({ withTabs: container.withTabs }));
          } else {
            data.setData("application/x-widget-type", id);
          }
        }}
      />
      {dialog}
    </>
  );
}
