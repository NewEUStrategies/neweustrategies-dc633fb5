// A/B experiment results: exposures, conversions, conversion rate per variant
// and a two-proportion z-test verdict. Experiments are created from the page
// builder (right-click a section -> "Utwórz test A/B").
import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { FlaskConical, Pause, Play, Trash2 } from "@/lib/lucide-shim";
import type { BuilderExperiment } from "@/lib/builder/experiments";
import {
  conversionRate,
  useExperimentsAdmin,
  useExperimentStats,
  zScore,
} from "@/lib/builder/experimentsAdmin";

import { confirmDialog } from "@/lib/appDialogs";
export const Route = createFileRoute("/admin/experiments")({
  component: ExperimentsPage,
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
    <div className="space-y-6">
      <header>
        <h1 className="font-display text-2xl font-bold inline-flex items-center gap-2">
          <FlaskConical className="w-6 h-6 text-brand" />
          {t("admin.experiments.title")}
        </h1>
        <p className="text-sm text-muted-foreground mt-1">{t("admin.experiments.subtitle")}</p>
      </header>

      {experiments.loading ? (
        <p className="text-sm text-muted-foreground">{t("admin.experiments.loading")}</p>
      ) : experiments.items.length === 0 ? (
        <div className="border border-dashed border-border rounded-lg p-10 text-center">
          <p className="text-sm text-muted-foreground">{t("admin.experiments.empty")}</p>
        </div>
      ) : (
        <div className="space-y-4">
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
    </div>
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
      ? "bg-emerald-500/15 text-emerald-600"
      : experiment.status === "paused"
        ? "bg-brand/15 text-brand-ink"
        : "bg-muted text-muted-foreground";

  const s = stats.data;
  const z = s ? zScore(s) : 0;
  const significant = Math.abs(z) >= 1.96;
  const winner = z > 0 ? "B" : "A";

  return (
    <div className="border border-border rounded-lg p-4 space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <h2 className="font-medium truncate">{experiment.name}</h2>
          <span
            className={`text-[10px] uppercase tracking-wide px-2 py-0.5 rounded-[6px] ${statusCls}`}
          >
            {statusLabel}
          </span>
        </div>
        <div className="flex items-center gap-1">
          {experiment.status === "running" && (
            <Button
              variant="ghost"
              size="sm"
              onClick={onPause}
              title={t("admin.experiments.pause")}
            >
              <Pause className="w-4 h-4" />
            </Button>
          )}
          {experiment.status === "paused" && (
            <Button
              variant="ghost"
              size="sm"
              onClick={onResume}
              title={t("admin.experiments.resume")}
            >
              <Play className="w-4 h-4" />
            </Button>
          )}
          <Button
            variant="ghost"
            size="sm"
            onClick={onRemove}
            title={t("admin.experiments.delete")}
          >
            <Trash2 className="w-4 h-4 text-destructive" />
          </Button>
        </div>
      </div>

      {!s ? (
        <p className="text-xs text-muted-foreground">{t("admin.experiments.loadingStats")}</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3">
            {(["a", "b"] as const).map((variant) => {
              const exposures = s.exposures[variant];
              const conversions = s.conversions[variant];
              const cr = conversionRate(exposures, conversions);
              return (
                <div
                  key={variant}
                  className="rounded border border-border bg-muted/20 p-3 space-y-1"
                >
                  <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
                    {t("admin.experiments.variant")} {variant.toUpperCase()}
                  </div>
                  <div className="text-sm">
                    {t("admin.experiments.exposures")}:{" "}
                    <span className="font-medium">{exposures}</span>
                  </div>
                  <div className="text-sm">
                    {t("admin.experiments.conversions")}:{" "}
                    <span className="font-medium">{conversions}</span>
                  </div>
                  <div className="text-sm">
                    {t("admin.experiments.cr")}:{" "}
                    <span className="font-medium">{(cr * 100).toFixed(1)}%</span>
                  </div>
                </div>
              );
            })}
          </div>
          <p className="text-xs text-muted-foreground">
            {s.exposures.a + s.exposures.b === 0
              ? t("admin.experiments.noData")
              : significant
                ? t("admin.experiments.significant", {
                    winner,
                  })
                : t("admin.experiments.notSignificant", {
                    z: Math.abs(z).toFixed(2),
                  })}
          </p>
        </>
      )}
    </div>
  );
}
