// Edytor wpisu - trasa-orkiestrator (atomic design). Cienki korzeń kompozycji:
//   * dane:       usePostEditorData (RPC get_post_for_edit + taksonomie, w
//                 pełni tenant-scoped - obszar jednej firmy nie widzi danych
//                 innej),
//   * formularz:  usePostEditorForm (undo/redo + autosave + zapisy ze zmianą
//                 statusu + miękka bramka checklisty publikacji),
//   * krok:       usePostEditorStep (details -> content, content-first),
//   * czas czyt.: useBilingualReadingStats (podgląd PL/EN),
//   * layout:     readLayoutOverrides / nextLayoutOverrides / resolvePostFormat
//                 / layoutSetFor (czyste helpery z ./lib),
//   * widok:      PostEditorHeader / PostDetailsPanel / PostContentEditor
//                 (+ PostLayoutCard) z drzewa atoms / molecules / organisms.
// Zachowanie 1:1 z monolitem ~1550 linii - to refactor bez zmian funkcji.
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { TooltipProvider } from "@/components/ui/tooltip";
import { EditPresenceBanner } from "@/components/admin/molecules/EditPresenceBanner";
import { usePostLayoutSettings } from "@/hooks/usePostLayoutSettings";
import type { LayoutOverrides } from "@/lib/postLayouts";
import {
  usePostEditorData,
  usePostEditorForm,
  useInlineTaxonomy,
  usePostEditorStep,
  useBilingualReadingStats,
  readLayoutOverrides,
  nextLayoutOverrides,
  resolvePostFormat,
  layoutSetFor,
  PostEditorHeader,
  PostDetailsPanel,
  PostContentEditor,
  PostLayoutCard,
  type DetailsTab,
} from "@/components/admin/post-editor";
import {
  parsePostEditorSearch,
  resolveEditorLang,
  type PostLang,
} from "@/components/admin/post-editor/lib/postRouteParams";
import { showInText } from "@/lib/content/showInText";
import { ensureI18n as ensureAdminPostPanesI18n } from "@/lib/i18n-admin-post-panes";

export const Route = createFileRoute("/admin/posts/$slug")({
  component: EditPost,
  // Inny wpis = świeży edytor. Bez tego przejście z wpisu A na B (link,
  // historia przeglądarki) zostawiało stan A w hookach i organizmach:
  // zaznaczenia taksonomii, bazę autozapisu, lokalne stany kart. Zmiana sluga
  // tego samego wpisu też przemontowuje edytor - wczytuje się wtedy z bazy
  // zapisany właśnie stan (historia cofania zaczyna się od nowa).
  remountDeps: ({ params }) => params.slug,
  // Lista admina przekazuje `?lang=pl|en` - edytor otwiera się w tej wersji
  // językowej, spójnie z filtrem językowym listy.
  validateSearch: (search: Record<string, unknown>): { lang?: PostLang } =>
    parsePostEditorSearch(search),
});

function EditPost() {
  // Rejestracja słownika w chunku KOMPONENTU trasy (nie w entry) - patrz
  // komentarz przy ensureI18n w lib/i18n-admin-post-panes.ts.
  ensureAdminPostPanesI18n();
  const { slug: routeSlug } = Route.useParams();
  const { lang: langSearch } = Route.useSearch();
  const { i18n } = useTranslation();
  const uiLang = resolveEditorLang(langSearch, i18n.language);
  const { data: globalLayout } = usePostLayoutSettings();

  const data = usePostEditorData(routeSlug);
  const formApi = usePostEditorForm(routeSlug, data);
  const { form, set } = formApi;
  const taxonomy = useInlineTaxonomy({
    tenantId: data.tenantId,
    onCategoryCreated: (catId) => formApi.setSelectedCats((s) => [...s, catId]),
    onTagCreated: (tagId) => formApi.setSelectedTags((s) => [...s, tagId]),
  });

  const { step, setStep } = usePostEditorStep(form);
  const [detailsTab, setDetailsTab] = useState<DetailsTab>("general");
  const [textLang, setTextLang] = useState<"pl" | "en">();
  const autoReadMinutes = useBilingualReadingStats(form);

  if (data.isLoading || !form) return <div className="text-sm text-muted-foreground">...</div>;

  const ov = readLayoutOverrides(form);
  const setOv = (patch: Partial<LayoutOverrides>) =>
    set("layout_overrides", nextLayoutOverrides(ov, patch));
  const currentFormat = resolvePostFormat(ov, form);
  const layoutSet = layoutSetFor(currentFormat);

  const layoutCard = (
    <PostLayoutCard
      formApi={formApi}
      ov={ov}
      onOverridesChange={setOv}
      currentFormat={currentFormat}
      layoutSet={layoutSet}
      globalLayout={globalLayout}
    />
  );

  return (
    <TooltipProvider delayDuration={200}>
      <div className="space-y-6">
        <PostEditorHeader step={step} onStepChange={setStep} formApi={formApi} />

        <EditPresenceBanner entityType="post" entityId={data.id} />

        {step === "details" ? (
          <PostDetailsPanel
            formApi={formApi}
            data={data}
            routeSlug={routeSlug}
            uiLang={uiLang}
            autoReadMinutes={autoReadMinutes}
            taxonomy={taxonomy}
            layoutCard={layoutCard}
            detailsTab={detailsTab}
            onDetailsTabChange={setDetailsTab}
            onGoToContent={() => setStep("content")}
            onShowText={(text, lang) => {
              setTextLang(lang);
              setStep("content");
              return showInText(text, lang);
            }}
          />
        ) : (
          <PostContentEditor
            formApi={formApi}
            data={data}
            routeSlug={routeSlug}
            uiLang={uiLang}
            autoReadMinutes={autoReadMinutes}
            taxonomy={taxonomy}
            globalLayout={globalLayout}
            ov={ov}
            currentFormat={currentFormat}
            layoutCard={layoutCard}
            initialLang={textLang}
          />
        )}
      </div>
    </TooltipProvider>
  );
}
