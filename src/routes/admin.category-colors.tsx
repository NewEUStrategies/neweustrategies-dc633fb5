// Admin: kolorystyka pigułek (badge) głównych obszarów tematycznych.
// - Renderuje 12 rekomendowanych obszarów + wszystkie inne kategorie tenanta.
// - Edycja koloru HEX (color input + tekst), podgląd live, i18n PL/EN.
// - Zapis przez server fn `updateCategoryColor` (RLS + tenant izolacja): wąska
//   ścieżka pisząca WYŁĄCZNIE kolumnę `color`, bo ten ekran nie wczytuje opisów
//   ani logo kategorii.
// - Brakujące obszary można dodać jednym klikiem (batch insert).
import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useRequiredTenant } from "@/hooks/useAuth";
import { updateCategoryColor } from "@/lib/content.functions";
import { AdminLoadError } from "@/components/admin/molecules/AdminLoadError";
import { ContentAccessNotice } from "@/components/admin/content/ContentAccessNotice";
import { AdminPageHeader } from "@/components/admin/shell/AdminPageHeader";
import { useCanSaveSettings } from "@/lib/admin/settingsAccess";
import { Button } from "@/components/ui/button";
import { AdminColorPicker } from "@/components/admin/blocks/AdminColorPicker";
import { CORE_CATEGORY_AREAS, type CoreCategoryArea } from "@/lib/categoryAreas";
import { adminPageHead } from "@/lib/adminPageHead";

export const Route = createFileRoute("/admin/category-colors")({
  head: () => adminPageHead("Kolory kategorii", "Kolor pigułki kategorii przy wpisach."),
  component: CategoryColorsPage,
});

interface CategoryRow {
  id: string;
  slug: string;
  name_pl: string;
  name_en: string;
  color: string | null;
}

type Draft = Record<string, string>; // slug -> color

function CategoryColorsPage() {
  const { t, i18n } = useTranslation();
  const lang: "pl" | "en" = i18n.language === "en" ? "en" : "pl";
  const tenantId = useRequiredTenant();
  const qc = useQueryClient();
  const saveColor$ = useServerFn(updateCategoryColor);
  const [draft, setDraft] = useState<Draft>({});
  const [busy, setBusy] = useState(false);
  // Zapis i dodawanie kategorii baza przyjmuje od administratora i redaktora.
  const canEdit = useCanSaveSettings("editor");

  const {
    data,
    error: loadError,
    isSuccess: loaded,
    isFetching,
    refetch,
  } = useQuery({
    queryKey: ["categories", tenantId, "with-color"],
    queryFn: async (): Promise<CategoryRow[]> => {
      const { data, error } = await supabase
        .from("categories")
        .select("id, slug, name_pl, name_en, color")
        .eq("tenant_id", tenantId)
        .order("name_pl");
      if (error) throw error;
      return data ?? [];
    },
  });
  const rows = useMemo(() => data ?? [], [data]);

  // Sortuj: najpierw core areas w podanej kolejności, potem reszta alfabetycznie.
  const ordered = useMemo(() => {
    const bySlug = new Map(rows.map((r) => [r.slug, r] as const));
    const core: CategoryRow[] = [];
    for (const area of CORE_CATEGORY_AREAS) {
      const r = bySlug.get(area.slug);
      if (r) core.push(r);
    }
    const coreSet = new Set(CORE_CATEGORY_AREAS.map((a) => a.slug));
    const rest = rows.filter((r) => !coreSet.has(r.slug));
    return [...core, ...rest];
  }, [rows]);

  // Braki liczone WYŁĄCZNIE z wczytanej listy. Przed odpowiedzią (i po błędzie
  // zapytania) `rows` jest puste, więc „brakowało” wszystkich dwunastu obszarów:
  // przycisk uzupełniania wstawiał je wtedy ponownie i wpadał na unikalność
  // (tenant_id, slug) na kategoriach, które już istnieją.
  const missing = useMemo(
    () => (loaded ? CORE_CATEGORY_AREAS.filter((a) => !rows.some((r) => r.slug === a.slug)) : []),
    [loaded, rows],
  );

  const colorFor = (r: CategoryRow) => draft[r.slug] ?? r.color ?? "#111827";
  const recommendedFor = (slug: string): string | null =>
    CORE_CATEGORY_AREAS.find((a) => a.slug === slug)?.color ?? null;

  const setColor = (slug: string, color: string) => setDraft((d) => ({ ...d, [slug]: color }));

  const saveAll = async () => {
    const changed = ordered.filter(
      (r) => draft[r.slug] && draft[r.slug].toLowerCase() !== (r.color ?? "").toLowerCase(),
    );
    if (!changed.length) {
      toast.info(t("admin.categoryColors.saved"));
      return;
    }
    setBusy(true);
    const savedSlugs: string[] = [];
    try {
      for (const r of changed) {
        await saveColor$({ data: { id: r.id, color: draft[r.slug] } });
        savedSlugs.push(r.slug);
      }
      toast.success(t("admin.categoryColors.saved"));
      setDraft({});
      qc.invalidateQueries({ queryKey: ["categories"] });
    } catch (e) {
      // Zapis idzie wiersz po wierszu, więc porażka w środku zostawia wcześniejsze
      // wiersze JUŻ zapisane w bazie. Schodzą ze szkicu (bez znacznika „●”) i
      // lista się odświeża; w szkicu zostaje tylko to, czego nie zapisano.
      if (savedSlugs.length) {
        setDraft((d) => {
          const next = { ...d };
          for (const slug of savedSlugs) delete next[slug];
          return next;
        });
        qc.invalidateQueries({ queryKey: ["categories"] });
      }
      toast.error(
        `${t("admin.categoryColors.saveError")}: ${e instanceof Error ? e.message : String(e)}`,
      );
    } finally {
      setBusy(false);
    }
  };

  const addMissing = async (list: readonly CoreCategoryArea[]) => {
    if (!list.length) return;
    setBusy(true);
    try {
      const { error } = await supabase.from("categories").insert(
        list.map((a) => ({
          tenant_id: tenantId,
          slug: a.slug,
          name_pl: a.name_pl,
          name_en: a.name_en,
          color: a.color,
        })),
      );
      // Błąd PostgREST to zwykły obiekt, nie `Error` - rzucony wprost dawał
      // w komunikacie „[object Object]” zamiast powodu z bazy.
      if (error) throw new Error(error.message);
      toast.success(t("admin.categoryColors.addedMissing"));
      qc.invalidateQueries({ queryKey: ["categories"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <AdminPageHeader
        className="mb-0"
        title={t("admin.categoryColors.title")}
        description={t("admin.categoryColors.subtitle")}
        actions={
          canEdit && (
            <>
              {missing.length > 0 && (
                <Button variant="outline" disabled={busy} onClick={() => addMissing(missing)}>
                  {t("admin.categoryColors.addMissing")} ({missing.length})
                </Button>
              )}
              <Button onClick={saveAll} disabled={busy || !Object.keys(draft).length}>
                {t("admin.categoryColors.save")}
              </Button>
            </>
          )
        }
      />
      {!canEdit && <ContentAccessNotice reason="editor" />}

      <div className="overflow-x-auto rounded-md border border-border bg-card">
        {/* Pustka tylko po wczytaniu: w trakcie ładowania i po błędzie zapytania
            „Brak elementów” kłamało, że dzierżawa nie ma kategorii. */}
        {!ordered.length ? (
          loadError ? (
            <AdminLoadError
              message={loadError.message}
              retrying={isFetching}
              onRetry={() => void refetch()}
            />
          ) : (
            <div className="p-4 text-muted-foreground">
              {loaded ? t("admin.empty") : t("admin.loading")}
            </div>
          )
        ) : (
          <table className="w-full min-w-[640px] text-sm">
            <thead className="border-b border-border text-xs text-muted-foreground">
              <tr>
                <th className="text-left p-2 w-[140px]">
                  {t("admin.categoryColors.column.preview")}
                </th>
                <th className="text-left p-2">{t("admin.categoryColors.column.name")}</th>
                <th className="text-left p-2 w-[200px]">{t("admin.categoryColors.column.slug")}</th>
                <th className="text-left p-2 w-[260px]">
                  {t("admin.categoryColors.column.color")}
                </th>
              </tr>
            </thead>
            <tbody>
              {ordered.map((r) => {
                const c = colorFor(r);
                const label = lang === "en" ? r.name_en || r.name_pl : r.name_pl || r.name_en;
                const recommended = recommendedFor(r.slug);
                const dirty =
                  draft[r.slug] && draft[r.slug].toLowerCase() !== (r.color ?? "").toLowerCase();
                return (
                  <tr key={r.id} className="border-t border-border hover:bg-muted/20">
                    <td className="p-2">
                      <span
                        className="inline-flex items-center rounded-sm px-2.5 py-1 text-xs font-semibold"
                        style={{ backgroundColor: c, color: pickText(c) }}
                      >
                        {label}
                      </span>
                    </td>
                    <td className="p-2">
                      <div className="font-medium">{r.name_pl}</div>
                      <div className="text-xs text-muted-foreground">{r.name_en}</div>
                    </td>
                    <td
                      className="max-w-[200px] truncate p-2 text-xs text-muted-foreground"
                      title={r.slug}
                    >
                      {r.slug}
                    </td>
                    <td className="p-2">
                      <div className="flex items-center gap-2">
                        <AdminColorPicker
                          value={c}
                          onChange={(v) => setColor(r.slug, v ?? "#111827")}
                          ariaLabel={`${t("admin.categoryColors.column.color")}: ${label}`}
                          allowTransparent={false}
                          allowReset={false}
                          className="flex-1"
                        />
                        {recommended && recommended.toLowerCase() !== c.toLowerCase() && (
                          <Button
                            type="button"
                            variant="ghost"
                            className="shrink-0"
                            onClick={() => setColor(r.slug, recommended)}
                            title={recommended}
                          >
                            {t("admin.categoryColors.reset")}
                          </Button>
                        )}
                        {dirty && (
                          <span
                            className="text-xs text-brand-ink"
                            title={t("admin.categoryColors.unsaved")}
                          >
                            <span aria-hidden="true">●</span>
                            <span className="sr-only">{t("admin.categoryColors.unsaved")}</span>
                          </span>
                        )}
                      </div>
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

function pickText(hex: string): string {
  const m = hex.replace("#", "");
  if (m.length !== 6) return "#ffffff";
  const r = parseInt(m.slice(0, 2), 16);
  const g = parseInt(m.slice(2, 4), 16);
  const b = parseInt(m.slice(4, 6), 16);
  const l = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  return l > 0.6 ? "#0b0b0d" : "#ffffff";
}
