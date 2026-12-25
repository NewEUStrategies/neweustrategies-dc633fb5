// Zakładka „Raporty roczne" panelu /admin/transparency: dane publikowane na
// /raport-roczny. Jeden raport na rok obrotowy w tenancie (więz UNIQUE
// `transparency_annual_reports_tenant_year_key`) - konflikt roku dostaje
// własny komunikat zamiast surowego błędu 23505.
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { uiLang } from "@/lib/i18n/format";
import {
  adminAnnualReportsQueryOptions,
  annualReportsQueryOptions,
} from "@/lib/transparency/queries";
import { formatPln, type AnnualReport } from "@/lib/transparency/model";
import {
  TRANSPARENCY_LIMITS,
  emptyReportDraft,
  reportDraftFromRow,
  toReportPayload,
  type ReportDraft,
} from "@/lib/transparency/forms";
import { AreaField, CheckField, DateField, TextField } from "./fields";
import { FormCard, RowActions, StatusBadge } from "./shared";
import { AdminLoadError } from "@/components/admin/molecules/AdminLoadError";
import { assertWritten } from "@/lib/content/confirmedWrite";
import { errorMessage } from "./errorMessage";

interface Editing {
  id: string | null;
  draft: ReportDraft;
}

function isUniqueViolation(error: unknown): boolean {
  return !!error && typeof error === "object" && (error as { code?: unknown }).code === "23505";
}

export function AnnualReportsPanel({ defaultYear }: { defaultYear: number }) {
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const qc = useQueryClient();
  const adminQuery = adminAnnualReportsQueryOptions();
  const { data: rows, isPending, isError, isFetching, refetch } = useQuery(adminQuery);
  const [editing, setEditing] = useState<Editing | null>(null);

  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: adminQuery.queryKey });
    void qc.invalidateQueries({ queryKey: annualReportsQueryOptions().queryKey });
  };

  const saveM = useMutation({
    mutationFn: async (current: Editing) => {
      const result = toReportPayload(current.draft);
      if (!result.ok) throw new Error(t(`adminTransparency.errors.${result.error}`));
      const written = current.id
        ? await supabase
            .from("transparency_annual_reports")
            .update(result.payload)
            .eq("id", current.id)
            .select("id")
        : await supabase.from("transparency_annual_reports").insert(result.payload).select("id");
      if (isUniqueViolation(written.error)) {
        throw new Error(t("adminTransparency.reports.duplicateYear"));
      }
      assertWritten(written);
    },
    onSuccess: () => {
      setEditing(null);
      invalidate();
      toast.success(t("adminTransparency.common.saved"));
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const publishM = useMutation({
    mutationFn: async (row: AnnualReport) => {
      assertWritten(
        await supabase
          .from("transparency_annual_reports")
          .update({ is_published: !row.is_published })
          .eq("id", row.id)
          .select("id"),
      );
    },
    onSuccess: invalidate,
    onError: (error) => toast.error(errorMessage(error)),
  });

  const deleteM = useMutation({
    mutationFn: async (id: string) => {
      assertWritten(
        await supabase.from("transparency_annual_reports").delete().eq("id", id).select("id"),
      );
    },
    onSuccess: () => {
      invalidate();
      toast.success(t("adminTransparency.common.deleted"));
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const busy = saveM.isPending || publishM.isPending || deleteM.isPending;
  const set = <K extends keyof ReportDraft>(key: K, value: ReportDraft[K]) =>
    setEditing((current) =>
      current ? { ...current, draft: { ...current.draft, [key]: value } } : current,
    );
  const reports = rows ?? [];

  return (
    <div className="space-y-4">
      {editing ? (
        <FormCard
          title={
            editing.id
              ? t("adminTransparency.reports.editTitle")
              : t("adminTransparency.reports.newTitle")
          }
          busy={saveM.isPending}
          onSubmit={() => saveM.mutate(editing)}
          onCancel={() => setEditing(null)}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField
              label={t("adminTransparency.common.year")}
              value={editing.draft.fiscal_year}
              onChange={(v) => set("fiscal_year", v)}
              inputMode="numeric"
              maxLength={4}
              required
            />
            <DateField
              label={t("adminTransparency.reports.approvedOn")}
              value={editing.draft.approved_on}
              onChange={(v) => set("approved_on", v)}
            />
            <TextField
              label={t("adminTransparency.reports.revenue")}
              value={editing.draft.revenue_total_pln}
              onChange={(v) => set("revenue_total_pln", v)}
              inputMode="decimal"
            />
            <TextField
              label={t("adminTransparency.reports.expenses")}
              value={editing.draft.expenses_total_pln}
              onChange={(v) => set("expenses_total_pln", v)}
              inputMode="decimal"
            />
          </div>
          <AreaField
            label={t("adminTransparency.reports.summaryPl")}
            value={editing.draft.summary_pl}
            onChange={(v) => set("summary_pl", v)}
            maxLength={TRANSPARENCY_LIMITS.summary}
            rows={4}
          />
          <AreaField
            label={t("adminTransparency.reports.summaryEn")}
            value={editing.draft.summary_en}
            onChange={(v) => set("summary_en", v)}
            maxLength={TRANSPARENCY_LIMITS.summary}
            rows={4}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField
              label={t("adminTransparency.reports.financialStatementUrl")}
              hint={t("adminTransparency.common.urlHint")}
              value={editing.draft.financial_statement_url}
              onChange={(v) => set("financial_statement_url", v)}
              maxLength={TRANSPARENCY_LIMITS.url}
              inputMode="url"
            />
            <TextField
              label={t("adminTransparency.reports.activityReportUrl")}
              hint={t("adminTransparency.common.urlHint")}
              value={editing.draft.activity_report_url}
              onChange={(v) => set("activity_report_url", v)}
              maxLength={TRANSPARENCY_LIMITS.url}
              inputMode="url"
            />
          </div>
          <CheckField
            label={t("adminTransparency.common.published")}
            checked={editing.draft.is_published}
            onChange={(v) => set("is_published", v)}
          />
        </FormCard>
      ) : (
        <Button
          type="button"
          onClick={() => setEditing({ id: null, draft: emptyReportDraft(defaultYear) })}
        >
          <Plus aria-hidden="true" />
          {t("adminTransparency.common.add")}
        </Button>
      )}

      {isPending ? (
        <p className="text-sm text-muted-foreground">{t("adminTransparency.common.loading")}</p>
      ) : isError && !rows ? (
        <AdminLoadError retrying={isFetching} onRetry={() => void refetch()} />
      ) : reports.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("adminTransparency.common.empty")}</p>
      ) : (
        <ul className="divide-y divide-border rounded-md border border-border bg-card">
          {reports.map((row) => (
            <li key={row.id} className="flex items-start justify-between gap-3 p-3">
              <div className="min-w-0 space-y-0.5">
                <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                  {row.fiscal_year}
                  <StatusBadge published={row.is_published} />
                </p>
                <p className="text-xs text-muted-foreground">
                  {row.revenue_total_pln == null ? "-" : formatPln(row.revenue_total_pln, lang)} /{" "}
                  {row.expenses_total_pln == null ? "-" : formatPln(row.expenses_total_pln, lang)}
                </p>
              </div>
              <RowActions
                published={row.is_published}
                busy={busy}
                deleteLabel={String(row.fiscal_year)}
                onTogglePublish={() => publishM.mutate(row)}
                onEdit={() => setEditing({ id: row.id, draft: reportDraftFromRow(row) })}
                onDelete={() => deleteM.mutate(row.id)}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
