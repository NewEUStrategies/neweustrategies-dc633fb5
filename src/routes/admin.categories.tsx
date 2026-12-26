import { createFileRoute } from "@tanstack/react-router";
import { useState, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { useRequiredTenant } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FloatingInput } from "@/components/ui/floating-input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter,
} from "@/components/ui/dialog";
import { Plus, Trash2, Pencil, Search, X } from "@/lib/lucide-shim";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { upsertCategory, deleteCategory } from "@/lib/content.functions";
import { toast } from "sonner";
import { LangCoverageBadges } from "@/components/admin/atoms/LangCoverageBadges";
import type { LangFilter } from "@/components/admin/molecules/AdminListToolbar";

import { ContentAccessNotice } from "@/components/admin/content/ContentAccessNotice";
import { confirmDialog } from "@/lib/appDialogs";
import { EntitySeoButton } from "@/components/admin/seo/entity/EntitySeo";
import { useContentAccess } from "@/lib/content/contentAccess";
import { adminPageHead } from "@/lib/adminPageHead";

export const Route = createFileRoute("/admin/categories")({
  head: () =>
    adminPageHead(
      "Categories",
      "Manage taxonomy categories, their dimensions and hierarchy. New European Strategies administration.",
    ),
  component: Categories,
});

type CategoryKind =
  "category" | "pub_type" | "region" | "topic" | "project" | "series" | "organization";

const KIND_ORDER: readonly CategoryKind[] = [
  "category",
  "pub_type",
  "region",
  "topic",
  "project",
  "series",
  "organization",
];

const KIND_LABEL: Record<CategoryKind, string> = {
  category: "Specjalizacja",
  pub_type: "Typ publikacji",
  region: "Region / państwo",
  topic: "Temat",
  project: "Projekt",
  series: "Seria",
  organization: "Organizacja",
};

interface CategoryRow {
  id: string;
  slug: string;
  name_pl: string;
  name_en: string;
  description_pl: string | null;
  description_en: string | null;
  logo_url: string | null;
  kind: CategoryKind;
  parent_id: string | null;
}

interface CategoryForm {
  name_pl: string;
  name_en: string;
  slug: string;
  description_pl: string;
  description_en: string;
  logo_url: string;
  kind: CategoryKind;
  parent_id: string | null;
}

const emptyForm: CategoryForm = {
  name_pl: "",
  name_en: "",
  slug: "",
  description_pl: "",
  description_en: "",
  logo_url: "",
  kind: "category",
  parent_id: null,
};

function Categories() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const tenantId = useRequiredTenant();
  // Kategorie zmienia administracja i redakcja; autor je tylko przegląda.
  const { canEdit } = useContentAccess();
  const upsert$ = useServerFn(upsertCategory);
  const delete$ = useServerFn(deleteCategory);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<CategoryRow | null>(null);
  const [form, setForm] = useState<CategoryForm>(emptyForm);
  const [search, setSearch] = useState("");
  const [langFilter, setLangFilter] = useState<LangFilter>("all");
  const [saving, setSaving] = useState(false);

  const { data, error } = useQuery({
    // Własny klucz, NIE gołe ["categories", tenantId]: pod tym kluczem edytor
    // wpisu (usePostEditorData) trzyma wiersze `id, name_pl, name_en` - bez
    // sluga, wymiaru, rodzica, opisów i logo. Przy staleTime 5 min ten ekran
    // dostawał je z cache bez pobrania, a zapis edycji z takiego wiersza kasował
    // opisy i logo NULL-ami i generował slug od nowa. Prefiks zostaje, więc
    // unieważnienia ["categories", tenantId] z edytora nadal obejmują ten ekran.
    queryKey: ["categories", tenantId, "admin"],
    queryFn: async (): Promise<CategoryRow[]> => {
      const { data, error } = await supabase
        .from("categories")
        .select(
          "id, slug, name_pl, name_en, description_pl, description_en, logo_url, kind, parent_id",
        )
        .eq("tenant_id", tenantId)
        .order("name_pl");
      if (error) throw error;
      return (data ?? []) as CategoryRow[];
    },
  });

  const filtered = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    return data.filter((c) => {
      if (q) {
        const hay = `${c.name_pl} ${c.name_en} ${c.slug}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (langFilter !== "all") {
        const pl = !!c.name_pl?.trim();
        const en = !!c.name_en?.trim();
        if (langFilter === "complete" && !(pl && en)) return false;
        if (langFilter === "missing_any" && pl && en) return false;
        if (langFilter === "pl_only" && !(pl && !en)) return false;
        if (langFilter === "en_only" && !(en && !pl)) return false;
      }
      return true;
    });
  }, [data, search, langFilter]);

  // Możliwi rodzice: kategorie tego samego wymiaru (hierarchia w obrębie kind),
  // z wykluczeniem samej edytowanej pozycji ORAZ jej potomków. Dziecko (wnuk…)
  // wybrane na rodzica zamyka pętlę A → B → A, której serwer nie łapie (pilnuje
  // tylko „rodzic ≠ ja”), a publiczne drzewa wędrujące w górę po `parent_id`
  // (lista tematów w formularzu newslettera) kręcą się w niej bez końca.
  const editingId = editing?.id;
  const parentOptions = useMemo(() => {
    const rows = data ?? [];
    const blocked = new Set<string>();
    if (editingId) {
      blocked.add(editingId);
      let grew = true;
      while (grew) {
        grew = false;
        for (const c of rows) {
          if (c.parent_id && blocked.has(c.parent_id) && !blocked.has(c.id)) {
            blocked.add(c.id);
            grew = true;
          }
        }
      }
    }
    return rows.filter((c) => c.kind === form.kind && !blocked.has(c.id));
  }, [data, form.kind, editingId]);

  const openNew = () => {
    setEditing(null);
    setForm(emptyForm);
    setOpen(true);
  };
  const openEdit = (c: CategoryRow) => {
    setEditing(c);
    setForm({
      name_pl: c.name_pl,
      name_en: c.name_en,
      slug: c.slug,
      description_pl: c.description_pl ?? "",
      description_en: c.description_en ?? "",
      logo_url: c.logo_url ?? "",
      kind: c.kind,
      parent_id: c.parent_id,
    });
    setOpen(true);
  };

  const save = async () => {
    // Blokada w locie: okno zostaje otwarte do końca żądania, więc drugie
    // kliknięcie „Zapisz” wysyłało ten sam formularz ponownie - dla nowej
    // kategorii serwer tworzył wtedy duplikat ze slugiem „-2”.
    if (saving) return;
    setSaving(true);
    try {
      await upsert$({
        data: {
          id: editing?.id,
          fields: {
            name_pl: form.name_pl,
            name_en: form.name_en,
            slug: form.slug || undefined,
            description_pl: form.description_pl || null,
            description_en: form.description_en || null,
            logo_url: form.logo_url || null,
            kind: form.kind,
            parent_id: form.parent_id,
          },
        },
      });
      toast.success(t("admin.saved"));
      setOpen(false);
      qc.invalidateQueries({ queryKey: ["categories"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  const del = async (id: string) => {
    if (
      !(await confirmDialog({
        title: t("admin.confirmDelete"),
        destructive: true,
        confirmLabel: t("admin.delete"),
      }))
    )
      return;
    try {
      await delete$({ data: { id } });
      qc.invalidateQueries({ queryKey: ["categories"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const isFiltered = !!search || langFilter !== "all";

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <div>
          <h1 className="font-display text-2xl font-bold">{t("admin.nav.categories")}</h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            {filtered.length}
            {data && data.length !== filtered.length ? ` / ${data.length}` : ""}
          </p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          {canEdit && (
            <DialogTrigger asChild>
              <Button size="sm" onClick={openNew}>
                <Plus className="w-4 h-4 mr-1.5" />
                {t("admin.new")}
              </Button>
            </DialogTrigger>
          )}
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{editing ? t("admin.edit") : t("admin.new")}</DialogTitle>
            </DialogHeader>
            <div className="space-y-3">
              <FloatingInput
                label="Nazwa (PL)"
                value={form.name_pl}
                onChange={(e) => setForm({ ...form, name_pl: e.target.value })}
              />
              <FloatingInput
                label="Name (EN)"
                value={form.name_en}
                onChange={(e) => setForm({ ...form, name_en: e.target.value })}
              />
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Wymiar</Label>
                  <Select
                    value={form.kind}
                    onValueChange={(v) =>
                      // Zmiana wymiaru unieważnia rodzica (rodzic jest per-wymiar).
                      setForm({ ...form, kind: v as CategoryKind, parent_id: null })
                    }
                  >
                    <SelectTrigger aria-label="Wymiar">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {KIND_ORDER.map((k) => (
                        <SelectItem key={k} value={k}>
                          {KIND_LABEL[k]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label>Rodzic</Label>
                  <Select
                    value={form.parent_id ?? "__none"}
                    onValueChange={(v) =>
                      setForm({ ...form, parent_id: v === "__none" ? null : v })
                    }
                    disabled={parentOptions.length === 0}
                  >
                    <SelectTrigger aria-label="Rodzic">
                      <SelectValue placeholder="—" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none">— brak —</SelectItem>
                      {parentOptions.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.name_pl || p.name_en || p.slug}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <FloatingInput
                label="Slug (auto)"
                value={form.slug}
                onChange={(e) => setForm({ ...form, slug: e.target.value })}
              />
              <FloatingInput
                label="Opis (PL)"
                value={form.description_pl}
                onChange={(e) => setForm({ ...form, description_pl: e.target.value })}
              />
              <FloatingInput
                label="Description (EN)"
                value={form.description_en}
                onChange={(e) => setForm({ ...form, description_en: e.target.value })}
              />
              <FloatingInput
                label="Logo URL"
                value={form.logo_url}
                onChange={(e) => setForm({ ...form, logo_url: e.target.value })}
              />
            </div>
            <DialogFooter>
              <Button onClick={save} disabled={saving}>
                {t("admin.save")}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      {!canEdit && (
        <div className="mb-3">
          <ContentAccessNotice reason="editor" />
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 mb-3 text-xs">
        <div className="relative flex-1 min-w-[200px] max-w-md">
          <Search className="absolute left-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label={t("admin.list.searchCategories")}
            placeholder={t("admin.list.searchCategories")}
            className="pl-8 text-xs"
          />
        </div>
        <Select value={langFilter} onValueChange={(v) => setLangFilter(v as LangFilter)}>
          <SelectTrigger className="h-8 w-[160px] text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("admin.list.lang.all")}</SelectItem>
            <SelectItem value="complete">{t("admin.list.lang.complete")}</SelectItem>
            <SelectItem value="missing_any">{t("admin.list.lang.missingAny")}</SelectItem>
            <SelectItem value="pl_only">{t("admin.list.lang.plOnly")}</SelectItem>
            <SelectItem value="en_only">{t("admin.list.lang.enOnly")}</SelectItem>
          </SelectContent>
        </Select>
        {isFiltered && (
          <Button
            variant="ghost"
            onClick={() => {
              setSearch("");
              setLangFilter("all");
            }}
            className="text-xs"
          >
            <X className="w-3.5 h-3.5 mr-1" /> {t("admin.list.clear")}
          </Button>
        )}
      </div>

      <div className="bg-card border border-border rounded-lg overflow-hidden">
        {/* Pustka tylko po wczytaniu: w trakcie ładowania i po błędzie zapytania
            „Brak elementów” kłamało, że dzierżawa nie ma żadnej kategorii. */}
        {!filtered.length ? (
          error && !data ? (
            <div role="alert" className="p-10 text-center text-destructive text-sm">
              {error.message}
            </div>
          ) : (
            <div className="p-10 text-center text-muted-foreground text-sm">
              {!data
                ? t("admin.loading")
                : data.length
                  ? t("admin.list.noResults")
                  : t("admin.empty")}
            </div>
          )
        ) : (
          <table className="w-full text-xs">
            <thead className="bg-muted/30 text-[10px] uppercase text-muted-foreground tracking-wide">
              <tr>
                <th className="text-left p-2">Nazwa (PL)</th>
                <th className="text-left p-2">Name (EN)</th>
                <th className="text-left p-2 w-[130px]">Wymiar</th>
                <th className="text-left p-2 w-[110px]" title={t("admin.list.lang.help")}>
                  {t("admin.list.lang.col")}
                </th>
                <th className="text-left p-2 w-[180px]">Slug</th>
                <th className="p-2 w-[70px]" />
              </tr>
            </thead>
            <tbody>
              {filtered.map((c) => {
                const pl = !!c.name_pl?.trim();
                const en = !!c.name_en?.trim();
                return (
                  <tr key={c.id} className="border-t border-border hover:bg-muted/20">
                    <td className="p-2 font-medium text-[13px]">
                      {c.name_pl || <span className="italic text-muted-foreground">-</span>}
                    </td>
                    <td className="p-2">
                      {c.name_en || <span className="italic text-muted-foreground">-</span>}
                    </td>
                    <td className="p-2">
                      <span className="inline-flex items-center rounded-[6px] border border-border bg-muted/40 px-1.5 py-0.5 text-[10px] text-muted-foreground">
                        {KIND_LABEL[c.kind] ?? c.kind}
                        {c.parent_id ? " ↳" : ""}
                      </span>
                    </td>
                    <td className="p-2">
                      <LangCoverageBadges pl={pl} en={en} />
                    </td>
                    <td
                      className="p-2 text-[11px] text-muted-foreground truncate max-w-[180px]"
                      title={c.slug}
                    >
                      {c.slug}
                    </td>
                    <td className="p-2 text-right">
                      {canEdit && (
                        <div className="flex items-center justify-end gap-1">
                          {/* Organizacja ma własną stronę, która tych pól nie czyta. */}
                          {c.kind !== "organization" && (
                            <EntitySeoButton type="category" id={c.id} name={c.name_pl || c.slug} />
                          )}
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 w-7 p-0"
                            aria-label={`${t("admin.list.edit")}: ${c.name_pl || c.slug}`}
                            title={`${t("admin.list.edit")}: ${c.name_pl || c.slug}`}
                            onClick={() => openEdit(c)}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 w-7 p-0"
                            aria-label={`${t("admin.delete")}: ${c.name_pl || c.slug}`}
                            title={`${t("admin.delete")}: ${c.name_pl || c.slug}`}
                            onClick={() => del(c.id)}
                          >
                            <Trash2 className="w-3.5 h-3.5 text-destructive" />
                          </Button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
