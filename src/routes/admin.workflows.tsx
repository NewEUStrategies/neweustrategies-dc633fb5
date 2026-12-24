// /admin/workflows - panel „Automatyzacje": UI silnika przepisów „gdy X ->
// zrób Y" (workflow_definitions / workflow_runs / workflow_templates z
// migracji 20260711204000) plus diagnostyczny ślad korelacji
// (get_correlated_events + workflow_runs + integration_deliveries).
//
// Zakładka i kontekst (correlation_id, filtr przepisu) żyją w search params,
// więc widoki są linkowalne: /admin/workflows?tab=trace&correlation=<uuid>.
// UWAGA: bez side-effect importu "@/lib/i18n-admin-workflows" na poziomie
// trasy - config trasy jest w EAGER grafie routera i taki import wciągnąłby
// słownik do chunka wejściowego. Overlay rejestrują komponenty panelu
// (ten sam lazy chunk co komponent strony).
//
// HUB „PRZYCHÓD I LEJEK" (I9, SPEC §2.7): pod nagłówkiem drogowskaz
// „Wieloetapowe ścieżki są w hubie" (rola z zakładką Ścieżki) i pasek
// Diagnostyki obszarów automatyzacji i ścieżek (lekkie opakowanie, leniwa
// treść, rola huba).
import { useMemo, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, History, PackageCheck, PlusCircle, Zap } from "lucide-react";
import { adminPageHead } from "@/lib/adminPageHead";
import { AdminLoadError } from "@/components/admin/molecules/AdminLoadError";
import { AdminMetricTile } from "@/components/admin/molecules/AdminMetricTile";
import { AdminPageHeader } from "@/components/admin/shell/AdminPageHeader";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  aggregateRunStats,
  draftFromDefinition,
  emptyWorkflowDraft,
  type WorkflowDefinitionRow,
  type WorkflowDraft,
} from "@/lib/admin/workflows";
import {
  WORKFLOW_RUNS_WINDOW,
  useDeleteWorkflowDefinition,
  useSaveWorkflowDefinition,
  useSetWorkflowEnabled,
  workflowDefinitionsQueryOptions,
  workflowRunsWindowQueryOptions,
  workflowTemplatesQueryOptions,
} from "@/lib/admin/workflowQueries";
import { RevenueHubHint } from "@/components/admin/revenue/molecules/RevenueHubHint";
import { RevenueSignalChip } from "@/components/admin/revenue/molecules/RevenueSignalChip";
import { WorkflowDefinitionsPanel } from "@/components/admin/workflows/WorkflowDefinitionsPanel";
import { WorkflowEditorDialog } from "@/components/admin/workflows/WorkflowEditorDialog";
import { WorkflowRunsPanel } from "@/components/admin/workflows/WorkflowRunsPanel";
import { WorkflowTemplatesPanel } from "@/components/admin/workflows/WorkflowTemplatesPanel";
import { CorrelationTracePanel } from "@/components/admin/workflows/CorrelationTracePanel";

const TABS = ["definitions", "runs", "templates", "trace"] as const;
type WorkflowsTab = (typeof TABS)[number];

interface WorkflowsSearch {
  tab?: WorkflowsTab;
  correlation?: string;
  workflow?: string;
}

// Okno statystyk na liście przepisów i w KPI (ostatnie N przebiegów).
const RUNS_WINDOW = WORKFLOW_RUNS_WINDOW;

// Lokalna kopia walidacji uuid: validateSearch żyje w eager configu trasy,
// a import isUuid z @/lib/admin/workflows wciągnąłby całą warstwę danych
// (łącznie z klientem Supabase) do chunka wejściowego.
const SEARCH_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function searchUuid(value: unknown): string | undefined {
  return typeof value === "string" && SEARCH_UUID_RE.test(value) ? value : undefined;
}

export const Route = createFileRoute("/admin/workflows")({
  // D14: tytuł sekcji zamiast generycznego „Admin" - karta przeglądarki
  // i historia odróżniają automatyzacje od reszty panelu.
  head: () =>
    adminPageHead(
      "Automatyzacje",
      "Przepisy „gdy zdarzenie - wykonaj akcje”, historia przebiegów, katalog szablonów i ślad korelacji.",
    ),
  validateSearch: (s: Record<string, unknown>): WorkflowsSearch => ({
    tab: TABS.includes(s.tab as WorkflowsTab) ? (s.tab as WorkflowsTab) : undefined,
    correlation: searchUuid(s.correlation),
    workflow: searchUuid(s.workflow),
  }),
  component: AdminWorkflowsPage,
});

function AdminWorkflowsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate({ from: Route.fullPath });
  const search = Route.useSearch();

  const tab: WorkflowsTab = search.tab ?? "definitions";
  const [runStatusFilter, setRunStatusFilter] = useState<"succeeded" | "failed" | null>(null);
  const [editorDraft, setEditorDraft] = useState<WorkflowDraft | null>(null);

  const setSearch = (patch: Partial<WorkflowsSearch>) =>
    void navigate({
      search: (prev: WorkflowsSearch) => ({ ...prev, ...patch }),
      replace: true,
    });

  const definitionsQuery = useQuery(workflowDefinitionsQueryOptions());
  const recentRunsQuery = useQuery(workflowRunsWindowQueryOptions(RUNS_WINDOW));
  const templatesQuery = useQuery(workflowTemplatesQueryOptions());

  // Fallbacki w useMemo (nie `?? []` inline): świeża tablica przy każdym
  // renderze unieważniałaby zależne useMemo poniżej.
  const definitions = useMemo(() => definitionsQuery.data ?? [], [definitionsQuery.data]);
  const recentRuns = useMemo(() => recentRunsQuery.data ?? [], [recentRunsQuery.data]);
  const templates = templatesQuery.data ?? [];
  const stats = useMemo(() => aggregateRunStats(recentRuns), [recentRuns]);

  const onError = (e: unknown) => {
    const message = e instanceof Error ? e.message : String(e);
    toast.error(t("adminWorkflows.common.error", { message }));
  };

  const save = useSaveWorkflowDefinition({
    onSaved: () => {
      toast.success(t("adminWorkflows.common.saved"));
      setEditorDraft(null);
    },
    onError,
  });
  const toggle = useSetWorkflowEnabled({ onError });
  const remove = useDeleteWorkflowDefinition({
    onDeleted: () => toast.success(t("adminWorkflows.common.deleted")),
    onError,
  });

  const showTrace = (correlationId: string) =>
    setSearch({ tab: "trace", correlation: correlationId });

  const kpis = useMemo(() => {
    const failed = recentRuns.filter((r) => r.status === "failed").length;
    return {
      active: definitions.filter((d) => d.enabled).length,
      runs: recentRuns.length,
      failed,
      installed: definitions.filter((d) => d.template_key !== null).length,
    };
  }, [definitions, recentRuns]);

  const jumpToFailed = () => {
    setRunStatusFilter("failed");
    setSearch({ tab: "runs", workflow: undefined });
  };

  return (
    <div className="space-y-4">
      <AdminPageHeader
        title={t("adminWorkflows.title")}
        description={t("adminWorkflows.subtitle")}
        actions={
          <Button onClick={() => setEditorDraft(emptyWorkflowDraft())}>
            <PlusCircle aria-hidden />
            {t("adminWorkflows.definitions.newRecipe")}
          </Button>
        }
      />

      <RevenueHubHint
        tab="journeys"
        hint={t("adminWorkflows.hubBanner.hint")}
        action={t("adminWorkflows.hubBanner.action")}
      />
      <RevenueSignalChip surface="workflows" variant="bar" />

      {/* Bez odczytu kafel pokazuje „-", bo „0" byłoby twierdzeniem o danych. */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <AdminMetricTile
          icon={Zap}
          label={t("adminWorkflows.kpi.activeDefinitions")}
          value={definitionsQuery.data ? kpis.active : null}
        />
        <AdminMetricTile
          icon={PackageCheck}
          label={t("adminWorkflows.kpi.templatesInstalled")}
          value={definitionsQuery.data ? kpis.installed : null}
        />
        <AdminMetricTile
          icon={History}
          label={t("adminWorkflows.kpi.runsWindow", { count: RUNS_WINDOW })}
          value={recentRunsQuery.data ? kpis.runs : null}
        />
        <div className="relative">
          <AdminMetricTile
            icon={AlertTriangle}
            label={t("adminWorkflows.kpi.failuresWindow", { count: RUNS_WINDOW })}
            value={recentRunsQuery.data ? kpis.failed : null}
            tone={kpis.failed > 0 ? "danger" : "neutral"}
            className={kpis.failed > 0 ? "transition-colors hover:border-foreground/30" : undefined}
          />
          {kpis.failed > 0 ? (
            <button
              type="button"
              onClick={jumpToFailed}
              aria-label={t("adminWorkflows.kpi.showFailures", { count: kpis.failed })}
              title={t("adminWorkflows.kpi.showFailures", { count: kpis.failed })}
              className="absolute inset-0 cursor-pointer rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          ) : null}
        </div>
      </div>

      <Tabs value={tab} onValueChange={(value) => setSearch({ tab: value as WorkflowsTab })}>
        <TabsList>
          <TabsTrigger value="definitions">{t("adminWorkflows.tabs.definitions")}</TabsTrigger>
          <TabsTrigger value="templates">{t("adminWorkflows.tabs.templates")}</TabsTrigger>
          <TabsTrigger value="runs">{t("adminWorkflows.tabs.runs")}</TabsTrigger>
          <TabsTrigger value="trace">{t("adminWorkflows.tabs.trace")}</TabsTrigger>
        </TabsList>

        <TabsContent value="definitions" className="mt-4">
          {definitionsQuery.isError ? (
            <AdminLoadError
              className="rounded-lg border border-border bg-card p-4 text-sm"
              message={t("adminWorkflows.common.loadError")}
              retrying={definitionsQuery.isFetching}
              onRetry={() => void definitionsQuery.refetch()}
            />
          ) : (
            <WorkflowDefinitionsPanel
              definitions={definitions}
              stats={stats}
              loading={definitionsQuery.isLoading}
              onCreate={() => setEditorDraft(emptyWorkflowDraft())}
              onEdit={(row: WorkflowDefinitionRow) => setEditorDraft(draftFromDefinition(row))}
              onDelete={(row: WorkflowDefinitionRow) => remove.mutate(row.id)}
              onToggle={(row: WorkflowDefinitionRow, enabled: boolean) =>
                toggle.mutate({ id: row.id, enabled })
              }
              onShowRuns={(row: WorkflowDefinitionRow) =>
                setSearch({ tab: "runs", workflow: row.id })
              }
            />
          )}
        </TabsContent>

        <TabsContent value="templates" className="mt-4">
          {templatesQuery.isError ? (
            <AdminLoadError
              className="rounded-lg border border-border bg-card p-4 text-sm"
              message={t("adminWorkflows.common.loadError")}
              retrying={templatesQuery.isFetching}
              onRetry={() => void templatesQuery.refetch()}
            />
          ) : (
            <WorkflowTemplatesPanel
              templates={templates}
              definitions={definitions}
              loading={templatesQuery.isLoading}
            />
          )}
        </TabsContent>

        <TabsContent value="runs" className="mt-4">
          <WorkflowRunsPanel
            definitions={definitions}
            filter={{ workflowId: search.workflow ?? null, status: runStatusFilter }}
            onFilterChange={(next) => {
              setRunStatusFilter(next.status);
              setSearch({ workflow: next.workflowId ?? undefined });
            }}
            onShowTrace={showTrace}
          />
        </TabsContent>

        <TabsContent value="trace" className="mt-4">
          <CorrelationTracePanel
            correlationId={search.correlation ?? null}
            onCorrelationIdChange={(id) => setSearch({ correlation: id ?? undefined })}
          />
        </TabsContent>
      </Tabs>

      <WorkflowEditorDialog
        open={editorDraft !== null}
        initial={editorDraft ?? emptyWorkflowDraft()}
        saving={save.isPending}
        onClose={() => setEditorDraft(null)}
        onSave={(draft) => save.mutate(draft)}
      />
    </div>
  );
}
