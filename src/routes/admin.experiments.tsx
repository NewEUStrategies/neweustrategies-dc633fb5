// A/B experiment results: exposures, conversions, conversion rate per variant
// and a two-proportion z-test verdict. Experiments are created from the page
// builder (right-click a section -> "Utwórz test A/B").
import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { AdminPageHeader } from "@/components/admin/shell/AdminPageHeader";
import { Button } from "@/components/ui/button";
import { Pause, Play, Trash2 } from "@/lib/lucide-shim";
import type { BuilderExperiment } from "@/lib/builder/experiments";
import {
  conversionRate,
  useExperimentsAdmin,
  useExperimentStats,
  zScore,
} from "@/lib/builder/experimentsAdmin";
import { adminPageHead } from "@/lib/adminPageHead";
import { confirmDialog } from "@/lib/appDialogs";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/admin/experiments")({
  component: ExperimentsPage,
  head: () =>
    adminPageHead(
      "Testy A/B",
      "Wyniki testów sekcji: wyświetlenia, konwersje i istotność różnicy.",
    ),
});

function ExperimentsPage() {
  const { t } = useTranslation();
  const experiments = useExperimentsAdmin();

  const removeExperiment = async (x: BuilderExperiment) => {
    const ok = await confirmDialog({
      title: t("admin.experiments.confirmDelete", {
        name: x.name,
      }),
      destructive: true,
      confirmLabel: t("admin.delete"),
    });
    if (!ok) return;
    // Odmowa bazy nie może kończyć się komunikatem sukcesu.
    if (!(await experiments.remove(x.id))) {
      toast.error(t("admin.experiments.deleteFailed"));
      return;
    }
    toast.success(t("admin.experiments.deleted"));
  };

  // Pauza i wznowienie: odmowa bazy zostawia stary status, więc karta nie
  // zmieni się - bez komunikatu wyglądałoby to na martwy przycisk.
  const changeStatus = async (id: string, status: "paused" | "running") => {
    if (!(await experiments.setStatus(id, status))) {
      toast.error(t("admin.experiments.statusFailed"));
    }
  };

  return (
    <>
      <AdminPageHeader
        title={t("admin.experiments.title")}
        description={t("admin.experiments.subtitle")}
      />

      {experiments.loading ? (
        <p className="text-sm text-muted-foreground">{t("admin.experiments.loading")}</p>
      ) : experiments.items.length === 0 ? (
        <div className="border border-dashed border-border rounded-lg p-8 text-center">
          <p className="text-sm text-muted-foreground">{t("admin.experiments.empty")}</p>
        </div>
      ) : (
        <div className="grid items-start gap-3 xl:grid-cols-2">
          {experiments.items.map((x) => (
            <ExperimentCard
              key={x.id}
              experiment={x}
              onPause={() => void changeStatus(x.id, "paused")}
              onResume={() => void changeStatus(x.id, "running")}
              onRemove={() => void removeExperiment(x)}
            />
          ))}
        </div>
      )}
    </>
  );
}

function ExperimentCard({
  experiment,
  onPause,
  onResume,
  onRemove,
}: {
  experiment: BuilderExperiment;
  onPause: () => void;
  onResume: () => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const stats = useExperimentStats(experiment.id);

  const statusLabel =
    experiment.status === "running"
      ? t("admin.experiments.statusRunning")
      : experiment.status === "paused"
        ? t("admin.experiments.statusPaused")
        : t("admin.experiments.statusCompleted");
  const statusCls =
    experiment.status === "running"
      ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
      : experiment.status === "paused"
        ? "bg-brand/15 text-brand-ink dark:text-brand"
        : "bg-muted text-muted-foreground";

  const s = stats.data;
  const z = s ? zScore(s) : 0;
  const significant = Math.abs(z) >= 1.96;
  const winner = z > 0 ? "B" : "A";

  return (
    <div className="space-y-3 rounded-lg border border-border bg-card p-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <h2 className="m-0 truncate font-medium" title={experiment.name}>
            {experiment.name}
          </h2>
          <span
            className={cn(
              "inline-flex h-5 shrink-0 items-center justify-center rounded-md px-1.5 text-[11px] font-medium leading-none",
              statusCls,
            )}
          >
            {statusLabel}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {experiment.status === "running" && (
            <Button
              variant="ghost"
              size="icon"
              onClick={onPause}
              aria-label={t("admin.experiments.pause")}
              title={t("admin.experiments.pause")}
            >
              <Pause />
            </Button>
          )}
          {experiment.status === "paused" && (
            <Button
              variant="ghost"
              size="icon"
              onClick={onResume}
              aria-label={t("admin.experiments.resume")}
              title={t("admin.experiments.resume")}
            >
              <Play />
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon"
            onClick={onRemove}
            aria-label={t("admin.experiments.delete")}
            title={t("admin.experiments.delete")}
            className="hover:text-destructive"
          >
            <Trash2 />
          </Button>
        </div>
      </div>

      {!s ? (
        <p className="m-0 text-xs text-muted-foreground">{t("admin.experiments.loadingStats")}</p>
      ) : (
        <>
          {/* Tabela, nie dwa kafle: te same miary A i B stoją jedna pod drugą,
              więc różnicę widać bez przenoszenia wzroku między kartami. */}
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  <th scope="col" className="py-1.5 pr-3 font-medium">
                    {t("admin.experiments.variant")}
                  </th>
                  <th scope="col" className="px-3 py-1.5 text-right font-medium">
                    {t("admin.experiments.exposures")}
                  </th>
                  <th scope="col" className="px-3 py-1.5 text-right font-medium">
                    {t("admin.experiments.conversions")}
                  </th>
                  <th scope="col" className="py-1.5 pl-3 text-right font-medium">
                    {t("admin.experiments.cr")}
                  </th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {(["a", "b"] as const).map((variant) => {
                  const exposures = s.exposures[variant];
                  const conversions = s.conversions[variant];
                  const leads = significant && winner === variant.toUpperCase();
                  return (
                    <tr key={variant} className="border-b border-border last:border-0">
                      <th scope="row" className="py-1.5 pr-3 text-left font-medium">
                        {variant.toUpperCase()}
                      </th>
                      <td className="px-3 py-1.5 text-right">{exposures}</td>
                      <td className="px-3 py-1.5 text-right">{conversions}</td>
                      <td className={cn("py-1.5 pl-3 text-right", leads && "font-semibold")}>
                        {(conversionRate(exposures, conversions) * 100).toFixed(1)}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="m-0 text-xs text-muted-foreground">
            {s.exposures.a + s.exposures.b === 0
              ? t("admin.experiments.noData")
              : significant
                ? t("admin.experiments.significant", { winner })
                : t("admin.experiments.notSignificant", { z: Math.abs(z).toFixed(2) })}
          </p>
        </>
      )}
    </div>
  );
}
