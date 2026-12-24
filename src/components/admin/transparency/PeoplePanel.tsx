// Zakładka „Organy i rada programowa" panelu /admin/transparency: skład
// Zarządu, Rady Fundacji i rady programowej publikowany na /rada-programowa.
// Zapis przez RLS (polityka „transparency people editors manage").
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { uiLang } from "@/lib/i18n/format";
import {
  adminTransparencyPeopleQueryOptions,
  transparencyPeopleQueryOptions,
} from "@/lib/transparency/queries";
import {
  TRANSPARENCY_BODIES,
  TRANSPARENCY_BODY_LABELS,
  groupPeopleByBody,
  type TransparencyBody,
  type TransparencyPerson,
} from "@/lib/transparency/model";
import {
  TRANSPARENCY_LIMITS,
  emptyPersonDraft,
  personDraftFromRow,
  toPersonPayload,
  type PersonDraft,
} from "@/lib/transparency/forms";
import { AreaField, CheckField, DateField, SelectField, TextField } from "./fields";
import { FormCard, RowActions, StatusBadge } from "./shared";
import { AdminLoadError } from "@/components/admin/molecules/AdminLoadError";
import { assertWritten } from "@/lib/content/confirmedWrite";
import { errorMessage } from "./errorMessage";

interface Editing {
  id: string | null;
  draft: PersonDraft;
}

export function PeoplePanel() {
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const qc = useQueryClient();
  const adminQuery = adminTransparencyPeopleQueryOptions();
  const { data: rows, isPending, isError, isFetching, refetch } = useQuery(adminQuery);
  const [editing, setEditing] = useState<Editing | null>(null);

  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: adminQuery.queryKey });
    void qc.invalidateQueries({ queryKey: transparencyPeopleQueryOptions().queryKey });
  };

  const saveM = useMutation({
    mutationFn: async (current: Editing) => {
      const result = toPersonPayload(current.draft);
      if (!result.ok) throw new Error(t(`adminTransparency.errors.${result.error}`));
      if (current.id) {
        assertWritten(
          await supabase
            .from("transparency_people")
            .update(result.payload)
            .eq("id", current.id)
            .select("id"),
        );
      } else {
        const { error } = await supabase.from("transparency_people").insert(result.payload);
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
    mutationFn: async (row: TransparencyPerson) => {
      assertWritten(
        await supabase
          .from("transparency_people")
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
      assertWritten(await supabase.from("transparency_people").delete().eq("id", id).select("id"));
    },
    onSuccess: () => {
      invalidate();
      toast.success(t("adminTransparency.common.deleted"));
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const busy = saveM.isPending || publishM.isPending || deleteM.isPending;
  const set = <K extends keyof PersonDraft>(key: K, value: PersonDraft[K]) =>
    setEditing((current) =>
      current ? { ...current, draft: { ...current.draft, [key]: value } } : current,
    );
  const bodyOptions = TRANSPARENCY_BODIES.map((body) => ({
    value: body,
    label: TRANSPARENCY_BODY_LABELS[body][lang],
  }));
  const groups = groupPeopleByBody(rows ?? []);

  return (
    <div className="space-y-4">
      {editing ? (
        <FormCard
          title={
            editing.id
              ? t("adminTransparency.people.editTitle")
              : t("adminTransparency.people.newTitle")
          }
          busy={saveM.isPending}
          onSubmit={() => saveM.mutate(editing)}
          onCancel={() => setEditing(null)}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <SelectField<TransparencyBody>
              label={t("adminTransparency.people.body")}
              value={editing.draft.body}
              onChange={(v) => set("body", v)}
              options={bodyOptions}
            />
            <TextField
              label={t("adminTransparency.people.fullName")}
              value={editing.draft.full_name}
              onChange={(v) => set("full_name", v)}
              maxLength={TRANSPARENCY_LIMITS.fullName}
              required
            />
            <TextField
              label={t("adminTransparency.people.rolePl")}
              value={editing.draft.role_pl}
              onChange={(v) => set("role_pl", v)}
              maxLength={TRANSPARENCY_LIMITS.role}
            />
            <TextField
              label={t("adminTransparency.people.roleEn")}
              value={editing.draft.role_en}
              onChange={(v) => set("role_en", v)}
              maxLength={TRANSPARENCY_LIMITS.role}
            />
            <TextField
              label={t("adminTransparency.people.affiliationPl")}
              value={editing.draft.affiliation_pl}
              onChange={(v) => set("affiliation_pl", v)}
              maxLength={TRANSPARENCY_LIMITS.affiliation}
            />
            <TextField
              label={t("adminTransparency.people.affiliationEn")}
              value={editing.draft.affiliation_en}
              onChange={(v) => set("affiliation_en", v)}
              maxLength={TRANSPARENCY_LIMITS.affiliation}
            />
            <DateField
              label={t("adminTransparency.people.termStart")}
              value={editing.draft.term_start}
              onChange={(v) => set("term_start", v)}
            />
            <DateField
              label={t("adminTransparency.people.termEnd")}
              value={editing.draft.term_end}
              onChange={(v) => set("term_end", v)}
            />
          </div>
          <AreaField
            label={t("adminTransparency.people.bioPl")}
            value={editing.draft.bio_pl}
            onChange={(v) => set("bio_pl", v)}
            maxLength={TRANSPARENCY_LIMITS.bio}
          />
          <AreaField
            label={t("adminTransparency.people.bioEn")}
            value={editing.draft.bio_en}
            onChange={(v) => set("bio_en", v)}
            maxLength={TRANSPARENCY_LIMITS.bio}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField
              label={t("adminTransparency.people.photoUrl")}
              hint={t("adminTransparency.common.urlHint")}
              value={editing.draft.photo_url}
              onChange={(v) => set("photo_url", v)}
              maxLength={TRANSPARENCY_LIMITS.url}
              inputMode="url"
            />
            <TextField
              label={t("adminTransparency.people.profileUrl")}
              hint={t("adminTransparency.common.urlHint")}
              value={editing.draft.profile_url}
              onChange={(v) => set("profile_url", v)}
              maxLength={TRANSPARENCY_LIMITS.url}
              inputMode="url"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <TextField
              label={t("adminTransparency.common.sortOrder")}
              value={editing.draft.sort_order}
              onChange={(v) => set("sort_order", v)}
              inputMode="numeric"
            />
          </div>
          <CheckField
            label={t("adminTransparency.common.published")}
            checked={editing.draft.is_published}
            onChange={(v) => set("is_published", v)}
          />
        </FormCard>
      ) : (
        <Button type="button" onClick={() => setEditing({ id: null, draft: emptyPersonDraft() })}>
          <Plus aria-hidden="true" />
          {t("adminTransparency.common.add")}
        </Button>
      )}

      {isPending ? (
        <p className="text-sm text-muted-foreground">{t("adminTransparency.common.loading")}</p>
      ) : isError && !rows ? (
        <AdminLoadError retrying={isFetching} onRetry={() => void refetch()} />
      ) : groups.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("adminTransparency.common.empty")}</p>
      ) : (
        groups.map((group) => (
          <section key={group.body} className="space-y-2">
            <h3 className="m-0">{TRANSPARENCY_BODY_LABELS[group.body][lang]}</h3>
            <ul className="divide-y divide-border rounded-md border border-border bg-card">
              {group.people.map((row) => (
                <li key={row.id} className="flex items-start justify-between gap-3 p-3">
                  <div className="min-w-0 space-y-0.5">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                      {row.full_name}
                      <StatusBadge published={row.is_published} />
                    </p>
                    {row.role_pl && <p className="text-xs text-muted-foreground">{row.role_pl}</p>}
                  </div>
                  <RowActions
                    published={row.is_published}
                    busy={busy}
                    deleteLabel={row.full_name}
                    onTogglePublish={() => publishM.mutate(row)}
                    onEdit={() => setEditing({ id: row.id, draft: personDraftFromRow(row) })}
                    onDelete={() => deleteM.mutate(row.id)}
                  />
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}
