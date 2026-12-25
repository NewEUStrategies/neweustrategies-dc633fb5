// Zakładka „Szablony" biblioteki buildera: szablony startowe, zapisane sekcje
// i widgety globalne. Hook, a nie komponent, bo wspólna biblioteka pyta też
// o LICZBĘ trafień - bez niej szukanie w „Widgetach" nie umiałoby powiedzieć,
// że pasujący szablon jest obok.
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-builder";
import { toast } from "sonner";
import { Clock, Globe, LayoutDashboard, Save, Trash2 } from "@/lib/lucide-shim";
import {
  EmptyNote,
  LibrarySection,
  TemplateButton,
  useCollapsedSections,
  type LibraryTemplates,
} from "@/components/admin/editor-panel";
import { confirmDialog } from "@/lib/appDialogs";
import { useContentAccess } from "@/lib/content/contentAccess";
import { searchElements } from "@/lib/content-model/elementSearch";
import type { GlobalWidget } from "@/lib/builder/globalWidgets";
import { useGlobalWidgets } from "@/lib/builder/globalWidgetsAdmin";
import { useAdminLang, useBuilderLabel } from "@/lib/builder/labelsEn";
import { WIDGET_MAP } from "@/lib/builder/registry";
import {
  STARTER_TEMPLATES,
  starterDescription,
  starterName,
  type StarterTemplate,
} from "@/lib/builder/starterTemplates";
import {
  useSectionTemplates,
  type SectionTemplate,
  type TemplateRevision,
} from "@/lib/builder/templates";
import { GLOBAL_WIDGET_MIME } from "./builder/VisualCanvas";
import { Loading, RowButton } from "./libraryTemplateRows";
import { TemplateHistoryDialog } from "./TemplateHistoryDialog";

interface Args {
  onPickTemplate: (tpl: SectionTemplate) => void;
  onPickStarter?: (tpl: StarterTemplate) => void;
  onPickGlobal?: (g: GlobalWidget) => void;
}

const byName = <T,>(items: readonly T[], name: (item: T) => string, query: string): T[] =>
  searchElements(
    items.map((item) => ({ label: name(item), terms: [], item })),
    query,
  ).map((hit) => hit.item);

export function useLibraryTemplates({ onPickTemplate, onPickStarter, onPickGlobal }: Args): {
  templates: LibraryTemplates;
  dialog: ReactNode;
} {
  const { t } = useTranslation();
  const wl = (key: string, options?: Record<string, unknown>) =>
    t(`builder.widgetLibrary.${key}`, options);
  const lang = useAdminLang();
  const bl = useBuilderLabel();
  const saved = useSectionTemplates();
  const globals = useGlobalWidgets();
  const { canEdit: canEditGlobals } = useContentAccess();
  const { isOpen, toggle } = useCollapsedSections("builder.library.templates.collapsed");
  const [historyOf, setHistoryOf] = useState<SectionTemplate | null>(null);

  const find = (query: string) => ({
    starters: onPickStarter
      ? searchElements(
          STARTER_TEMPLATES.map((starter) => ({
            label: starterName(starter, lang),
            terms: [starterDescription(starter, lang)],
            starter,
          })),
          query,
        ).map((hit) => hit.starter)
      : [],
    sections: byName(saved.items, (item) => item.name, query),
    globals: byName(globals.items, (item) => item.name, query),
  });

  // Hooki danych zwracają wynik zapisu (odmowa bazy = false). Bez komunikatu
  // przycisk wyglądałby na martwy, a przywrócenie wersji zamykałoby historię,
  // jakby się udało.
  const restore = async (rev: TemplateRevision) => {
    if (!(await saved.update(rev.template_id, { section: rev.data, name: rev.name }))) {
      toast.error(wl("restoreFailed"));
      return;
    }
    setHistoryOf(null);
  };
  const insertRevision = (rev: TemplateRevision) => {
    onPickTemplate({
      id: rev.template_id,
      name: rev.name,
      data: rev.data,
      created_at: rev.created_at,
      created_by: rev.created_by,
    });
    setHistoryOf(null);
  };
  const confirmRemoval = (title: string) =>
    confirmDialog({ title, confirmLabel: t("builder.common.delete"), destructive: true });
  const removeSection = async (tpl: SectionTemplate) => {
    if (!(await confirmRemoval(wl("confirmDeleteTemplate", { name: tpl.name })))) return;
    if (!(await saved.remove(tpl.id))) toast.error(wl("deleteTemplateFailed"));
  };
  const removeGlobal = async (global: GlobalWidget) => {
    if (!(await confirmRemoval(wl("confirmDeleteGlobal", { name: global.name })))) return;
    if (!(await globals.remove(global.id))) toast.error(wl("deleteGlobalFailed"));
  };

  const render = (query: string) => {
    const found = find(query);
    // Przy wyszukiwaniu pusta grupa jest szumem; bez niego jej podpowiedź mówi,
    // skąd się biorą pozycje, więc wtedy zostaje.
    const show = (count: number) => !query || count > 0;
    return (
      <>
        {onPickStarter && show(found.starters.length) ? (
          <LibrarySection
            title={wl("starters")}
            icon={LayoutDashboard}
            count={found.starters.length}
            open={isOpen("starters")}
            onToggle={() => toggle("starters")}
          >
            <ul className="space-y-1.5">
              {found.starters.map((starter) => (
                <li key={starter.id}>
                  <TemplateButton
                    title={wl("insertStarter", { name: starterName(starter, lang) })}
                    name={starterName(starter, lang)}
                    description={starterDescription(starter, lang)}
                    onClick={() => onPickStarter(starter)}
                  />
                </li>
              ))}
            </ul>
          </LibrarySection>
        ) : null}

        {show(found.sections.length) ? (
          <LibrarySection
            title={wl("templates")}
            icon={Save}
            count={saved.loading || saved.error ? undefined : found.sections.length}
            open={isOpen("sections")}
            onToggle={() => toggle("sections")}
          >
            {saved.error ? (
              // Odmowa odczytu to NIE pusta biblioteka - inaczej redaktor
              // uznałby, że jego szablony zniknęły.
              <p role="alert" className="text-[12px] text-destructive">
                {wl("templatesLoadError")}
              </p>
            ) : saved.loading ? (
              <Loading />
            ) : found.sections.length === 0 ? (
              <EmptyNote>{wl("templatesEmpty")}</EmptyNote>
            ) : (
              <ul className="space-y-1.5">
                {found.sections.map((tpl) => (
                  <li key={tpl.id} className="flex items-center gap-1">
                    <TemplateButton name={tpl.name} onClick={() => onPickTemplate(tpl)} />
                    <RowButton
                      icon={Clock}
                      label={wl("versionHistory")}
                      name={tpl.name}
                      onClick={() => setHistoryOf(tpl)}
                    />
                    <RowButton
                      icon={Trash2}
                      label={wl("deleteTemplate")}
                      name={tpl.name}
                      danger
                      onClick={() => void removeSection(tpl)}
                    />
                  </li>
                ))}
              </ul>
            )}
          </LibrarySection>
        ) : null}

        {show(found.globals.length) ? (
          <LibrarySection
            title={wl("globals")}
            icon={Globe}
            count={globals.loading ? undefined : found.globals.length}
            open={isOpen("globals")}
            onToggle={() => toggle("globals")}
          >
            {globals.loading ? (
              <Loading />
            ) : found.globals.length === 0 ? (
              <EmptyNote>{wl("globalsEmpty")}</EmptyNote>
            ) : (
              <ul className="space-y-1.5">
                {found.globals.map((global) => {
                  // Typ mógł zniknąć z rejestru po zapisaniu widgetu globalnego -
                  // pozycja musi zostać, choćby po to, żeby dało się ją usunąć.
                  const def = WIDGET_MAP[global.data.type];
                  return (
                    <li key={global.id} className="flex items-center gap-1">
                      <TemplateButton
                        icon={def?.icon ?? Globe}
                        name={global.name}
                        title={wl("insertGlobal", {
                          name: global.name,
                          label: bl(def?.label) ?? global.data.type,
                        })}
                        onClick={() => onPickGlobal?.(global)}
                        onDragStart={(data) => {
                          data.setData(
                            GLOBAL_WIDGET_MIME,
                            JSON.stringify({ id: global.id, data: global.data }),
                          );
                          data.setData("application/x-widget-type", global.data.type);
                        }}
                      />
                      {canEditGlobals && (
                        <RowButton
                          icon={Trash2}
                          label={wl("deleteGlobal")}
                          name={global.name}
                          danger
                          onClick={() => void removeGlobal(global)}
                        />
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </LibrarySection>
        ) : null}
      </>
    );
  };

  return {
    templates: {
      count: (query) => {
        const found = find(query);
        return found.starters.length + found.sections.length + found.globals.length;
      },
      render,
    },
    dialog: (
      <TemplateHistoryDialog
        template={historyOf}
        open={!!historyOf}
        onOpenChange={(open) => {
          if (!open) setHistoryOf(null);
        }}
        onInsert={insertRevision}
        onRestore={(rev) => void restore(rev)}
      />
    ),
  };
}
