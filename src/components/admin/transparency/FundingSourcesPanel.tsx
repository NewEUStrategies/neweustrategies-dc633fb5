// Zakładka „Finansowanie" panelu /admin/transparency: źródła finansowania
// publikowane na /finansowanie. Zapis przez RLS (polityka „transparency
// funding editors manage", migracja 20261125120000) - `tenant_id` dopisuje
// DEFAULT kolumny, a WITH CHECK pilnuje tenanta sesji.
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { uiLang } from "@/lib/i18n/format";
import {
  adminFundingSourcesQueryOptions,
  fundingSourcesQueryOptions,
} from "@/lib/transparency/queries";
import {
  FUNDING_SOURCE_TYPES,
  FUNDING_SOURCE_TYPE_LABELS,
  formatPln,
  groupFundingByYear,
  type FundingSource,
  type FundingSourceType,
} from "@/lib/transparency/model";
import {
  TRANSPARENCY_LIMITS,
  emptyFundingDraft,
  fundingDraftFromRow,
  toFundingPayload,
  type FundingDraft,
} from "@/lib/transparency/forms";
import { AreaField, CheckField, SelectField, TextField } from "./fields";
import { FormCard, RowActions, StatusBadge } from "./shared";
import { AdminLoadError } from "@/components/admin/molecules/AdminLoadError";
import { assertWritten } from "@/lib/content/confirmedWrite";
import { errorMessage } from "./errorMessage";

interface Editing {
  id: string | null;
  draft: FundingDraft;
}

export function FundingSourcesPanel({ defaultYear }: { defaultYear: number }) {
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const qc = useQueryClient();
  const adminQuery = adminFundingSourcesQueryOptions();
  const { data: rows, isPending, isError, isFetching, refetch } = useQuery(adminQuery);
  const [editing, setEditing] = useState<Editing | null>(null);

  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: adminQuery.queryKey });
    void qc.invalidateQueries({ queryKey: fundingSourcesQueryOptions().queryKey });
  };

  const saveM = useMutation({
    mutationFn: async (current: Editing) => {
      const result = toFundingPayload(current.draft);
      if (!result.ok) throw new Error(t(`adminTransparency.errors.${result.error}`));
      if (current.id) {
        assertWritten(
          await supabase
            .from("transparency_funding_sources")
            .update(result.payload)
            .eq("id", current.id)
            .select("id"),
        );
      } else {
        const { error } = await supabase
          .from("transparency_funding_sources")
          .insert(result.payload);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      setEditing(null);
      invalidate();
      toast.success(t("adminTransparency.common.saved"));
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const publishM = useMutation({
    mutationFn: async (row: FundingSource) => {
      assertWritten(
        await supabase
          .from("transparency_funding_sources")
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
        await supabase.from("transparency_funding_sources").delete().eq("id", id).select("id"),
      );
    },
    onSuccess: () => {
      invalidate();
      toast.success(t("adminTransparency.common.deleted"));
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const busy = saveM.isPending || publishM.isPending || deleteM.isPending;
  const set = <K extends keyof FundingDraft>(key: K, value: FundingDraft[K]) =>
    setEditing((current) =>
      current ? { ...current, draft: { ...current.draft, [key]: value } } : current,
    );
  const typeOptions = FUNDING_SOURCE_TYPES.map((type) => ({
    value: type,
    label: FUNDING_SOURCE_TYPE_LABELS[type][lang],
  }));
  const years = groupFundingByYear(rows ?? []);

  return (
    <div className="space-y-4">
      {editing ? (
        <FormCard
          title={
            editing.id
              ? t("adminTransparency.funding.editTitle")
              : t("adminTransparency.funding.newTitle")
          }
          busy={saveM.isPending}
          onSubmit={() => saveM.mutate(editing)}
          onCancel={() => setEditing(null)}
        >
          <div className="grid gap-3 sm:grid-cols-3">
            <TextField
              label={t("adminTransparency.common.year")}
              value={editing.draft.fiscal_year}
              onChange={(v) => set("fiscal_year", v)}
              inputMode="numeric"
              maxLength={4}
              required
            />
            <SelectField<FundingSourceType>
              label={t("adminTransparency.funding.sourceType")}
              value={editing.draft.source_type}
              onChange={(v) => set("source_type", v)}
              options={typeOptions}
              className="space-y-1 sm:col-span-2"
            />
          </div>
          <CheckField
            label={t("adminTransparency.funding.anonymous")}
            checked={editing.draft.is_anonymous}
            onChange={(v) => set("is_anonymous", v)}
          />
          {!editing.draft.is_anonymous && (
            <TextField
              label={t("adminTransparency.funding.funderName")}
              value={editing.draft.funder_name}
              onChange={(v) => set("funder_name", v)}
              maxLength={TRANSPARENCY_LIMITS.funderName}
              required
            />
          )}
          <div className="grid gap-3 sm:grid-cols-3">
            <TextField
              label={t("adminTransparency.funding.amount")}
              hint={t("adminTransparency.funding.amountHint")}
              value={editing.draft.amount_pln}
              onChange={(v) => set("amount_pln", v)}
              inputMode="decimal"
              className="space-y-1 sm:col-span-2"
            />
            <TextField
              label={t("adminTransparency.common.sortOrder")}
              value={editing.draft.sort_order}
              onChange={(v) => set("sort_order", v)}
              inputMode="numeric"
            />
          </div>
          <AreaField
            label={t("adminTransparency.funding.purposePl")}
            value={editing.draft.purpose_pl}
            onChange={(v) => set("purpose_pl", v)}
            maxLength={TRANSPARENCY_LIMITS.purpose}
            rows={2}
          />
          <AreaField
            label={t("adminTransparency.funding.purposeEn")}
            value={editing.draft.purpose_en}
            onChange={(v) => set("purpose_en", v)}
            maxLength={TRANSPARENCY_LIMITS.purpose}
            rows={2}
          />
          <TextField
            label={t("adminTransparency.funding.sourceUrl")}
            hint={t("adminTransparency.common.urlHint")}
            value={editing.draft.source_url}
            onChange={(v) => set("source_url", v)}
            maxLength={TRANSPARENCY_LIMITS.url}
            inputMode="url"
          />
          <CheckField
            label={t("adminTransparency.common.published")}
            checked={editing.draft.is_published}
            onChange={(v) => set("is_published", v)}
          />
        </FormCard>
      ) : (
        <Button
          type="button"
          onClick={() => setEditing({ id: null, draft: emptyFundingDraft(defaultYear) })}
        >
          <Plus aria-hidden="true" />
          {t("adminTransparency.common.add")}
        </Button>
      )}

      {isPending ? (
        <p className="text-sm text-muted-foreground">{t("adminTransparency.common.loading")}</p>
      ) : isError && !rows ? (
        <AdminLoadError retrying={isFetching} onRetry={() => void refetch()} />
      ) : years.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("adminTransparency.common.empty")}</p>
      ) : (
        years.map((year) => (
          <section key={year.year} className="space-y-2">
            <h3 className="m-0">
              {year.year} · {formatPln(year.disclosedTotal, lang)}
            </h3>
            <ul className="divide-y divide-border rounded-md border border-border bg-card">
              {year.sources.map((row) => {
                const name = row.is_anonymous
                  ? `${FUNDING_SOURCE_TYPE_LABELS[row.source_type][lang]} (${t("adminTransparency.funding.anonymousName")})`
                  : (row.funder_name ?? "");
                return (
                  <li key={row.id} className="flex items-start justify-between gap-3 p-3">
                    <div className="min-w-0 space-y-0.5">
                      <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                        {name}
                        <StatusBadge published={row.is_published} />
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {FUNDING_SOURCE_TYPE_LABELS[row.source_type][lang]} ·{" "}
                        {row.amount_pln == null
                          ? t("adminTransparency.funding.undisclosed")
                          : formatPln(row.amount_pln, lang)}
                      </p>
                    </div>
                    <RowActions
                      published={row.is_published}
                      busy={busy}
                      deleteLabel={`${year.year}: ${name}`}
                      onTogglePublish={() => publishM.mutate(row)}
                      onEdit={() => setEditing({ id: row.id, draft: fundingDraftFromRow(row) })}
                      onDelete={() => deleteM.mutate(row.id)}
                    />
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}
