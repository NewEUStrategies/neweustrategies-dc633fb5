// Panel słowniczka pojęć (A7): /admin/glossary - CRUD terminów PL/EN.
// Mutacje przez RLS (glossary staff manage); publiczna strona /glossary
// i tooltipy we wpisach czytają tę samą tabelę.
//
// BEZ WŁASNEGO `<AdminShell>`: trasa jest dzieckiem layoutu `/admin`, który
// SAM owija `<Outlet/>` w powłokę panelu. Druga powłoka dawała drugi pasek
// boczny w kolumnie treści i drugi `<main id="main-content">` (zduplikowany
// cel linku „przejdź do treści").
//
// BEZ `tenant_id` W INSERCIE - świadomie: kolumna ma `DEFAULT current_tenant_id()`,
// a polityka „glossary staff manage" sprawdza `WITH CHECK (tenant_id =
// current_tenant_id())` (migracja 20260720134000_glossary_terms.sql).
import { createFileRoute } from "@tanstack/react-router";
import { useId, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { slugifyTaxonomy } from "@/lib/content/taxonomySlug";
import { glossaryTermsQueryOptions, type GlossaryTerm } from "@/lib/queries/glossary";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { AdminPageHeader } from "@/components/admin/shell/AdminPageHeader";
import { AdminLoadError } from "@/components/admin/molecules/AdminLoadError";
import { adminPageHead } from "@/lib/adminPageHead";
import { confirmDialog } from "@/lib/appDialogs";

export const Route = createFileRoute("/admin/glossary")({
  head: () =>
    adminPageHead("Słowniczek pojęć", "Terminy i definicje PL/EN dla wpisów i strony /glossary."),
  component: GlossaryAdmin,
});

interface Draft {
  term_pl: string;
  term_en: string;
  definition_pl: string;
  definition_en: string;
}

const EMPTY_DRAFT: Draft = { term_pl: "", term_en: "", definition_pl: "", definition_en: "" };

function GlossaryAdmin() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const termsQuery = glossaryTermsQueryOptions();
  const { data: terms, isLoading, isFetching, error, refetch } = useQuery(termsQuery);
  const fieldId = useId();

  // Klucz z tych samych opcji, które czyta lista i strona publiczna - literał
  // przepisany tutaj rozjechałby się po cichu przy zmianie klucza.
  const invalidate = () => void qc.invalidateQueries({ queryKey: termsQuery.queryKey });

  const addM = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("glossary_terms").insert({
        term_pl: draft.term_pl.trim(),
        term_en: draft.term_en.trim(),
        definition_pl: draft.definition_pl.trim(),
        definition_en: draft.definition_en.trim() || null,
        slug: slugifyTaxonomy(draft.term_pl.trim()),
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setDraft(EMPTY_DRAFT);
      invalidate();
      toast.success(t("admin.glossary.added"));
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : String(e)),
  });

  const deleteM = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("glossary_terms").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: invalidate,
    onError: (e) => toast.error(e instanceof Error ? e.message : String(e)),
  });

  const remove = async (term: GlossaryTerm) => {
    const ok = await confirmDialog({
      title: t("admin.glossary.deleteTitle"),
      description: term.term_pl,
      confirmLabel: t("admin.glossary.deleteConfirm"),
      destructive: true,
    });
    if (ok) deleteM.mutate(term.id);
  };

  return (
    <>
      <AdminPageHeader title={t("admin.glossary.title")} description={t("admin.glossary.hint")} />

      <form
        className="mb-4 space-y-3 rounded-lg border border-border bg-card"
        onSubmit={(e) => {
          e.preventDefault();
          addM.mutate();
        }}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor={`${fieldId}-term-pl`}>{t("admin.glossary.termPl")}</Label>
            <Input
              id={`${fieldId}-term-pl`}
              value={draft.term_pl}
              onChange={(e) => setDraft((d) => ({ ...d, term_pl: e.target.value }))}
              maxLength={140}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor={`${fieldId}-term-en`}>{t("admin.glossary.termEn")}</Label>
            <Input
              id={`${fieldId}-term-en`}
              value={draft.term_en}
              onChange={(e) => setDraft((d) => ({ ...d, term_en: e.target.value }))}
              maxLength={140}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor={`${fieldId}-def-pl`}>{t("admin.glossary.defPl")}</Label>
            <Textarea
              id={`${fieldId}-def-pl`}
              value={draft.definition_pl}
              onChange={(e) => setDraft((d) => ({ ...d, definition_pl: e.target.value }))}
              rows={2}
              maxLength={600}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor={`${fieldId}-def-en`}>{t("admin.glossary.defEn")}</Label>
            <Textarea
              id={`${fieldId}-def-en`}
              value={draft.definition_en}
              onChange={(e) => setDraft((d) => ({ ...d, definition_en: e.target.value }))}
              rows={2}
              maxLength={600}
            />
          </div>
        </div>
        <Button
          type="submit"
          disabled={!draft.term_pl.trim() || !draft.definition_pl.trim() || addM.isPending}
        >
          <Plus aria-hidden="true" />
          {t("admin.glossary.add")}
        </Button>
      </form>

      {isLoading ? (
        <div role="status" aria-label={t("admin.loading")} className="space-y-2">
          {[0, 1, 2].map((row) => (
            <Skeleton key={row} className="h-14 w-full" />
          ))}
        </div>
      ) : error ? (
        // Odmowa odczytu to nie pusty słowniczek - redakcja dodałaby hasła drugi raz.
        <AdminLoadError
          message={error.message}
          onRetry={() => void refetch()}
          retrying={isFetching}
        />
      ) : (
        <ul className="divide-y divide-border rounded-md border border-border bg-card">
          {(terms ?? []).map((term) => (
            <li key={term.id} className="flex items-start justify-between gap-3 p-3">
              <div className="min-w-0">
                <p className="font-medium">
                  {term.term_pl}
                  {term.term_en && term.term_en !== term.term_pl && (
                    <span className="ml-2 text-xs text-muted-foreground">EN: {term.term_en}</span>
                  )}
                </p>
                <p className="text-sm text-muted-foreground mt-0.5 break-words">
                  {term.definition_pl}
                </p>
                {term.definition_en && (
                  <p className="text-xs text-muted-foreground mt-0.5 break-words">
                    EN: {term.definition_en}
                  </p>
                )}
              </div>
              <Button
                size="icon"
                variant="ghost"
                className="shrink-0 text-destructive"
                aria-label={t("admin.glossary.deleteConfirm")}
                title={t("admin.glossary.deleteConfirm")}
                onClick={() => void remove(term)}
              >
                <Trash2 aria-hidden="true" />
              </Button>
            </li>
          ))}
          {(terms ?? []).length === 0 && (
            <li className="p-6 text-center text-muted-foreground">{t("admin.glossary.empty")}</li>
          )}
        </ul>
      )}
    </>
  );
}
