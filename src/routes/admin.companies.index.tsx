// Admin: indeks listy firm CRM (`crm_companies`) w stylu HubSpot z pełnym zestawem:
// zakładki zapisanych widoków (`saved_views`), menedżer kolumn, chip-filtry,
// sortowanie kolumn i eksport CSV. Klik w wiersz przenosi do pełnego widoku
// `/admin/companies/:id` renderowanego przez nadrzędny layout.
// RLS scope'uje po tenancie (server functions używają `requireStaff`).
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import {
  listCrmCompanies,
  bulkUpdateCrmCompanies,
  bulkDeleteCrmCompanies,
} from "@/lib/crm-companies.functions";
import { BulkActionBar } from "@/components/molecules/BulkActionBar";
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { listSavedViews, upsertSavedView, deleteSavedView } from "@/lib/crm-saved-views.functions";

import { NewCompanyDialog } from "@/components/admin/crm/NewCompanyDialog";
import { CompanyViewTabs, type SavedViewRow } from "@/components/admin/crm/CompanyViewTabs";
import { CompanyColumnManager } from "@/components/admin/crm/CompanyColumnManager";
import { CompanyFilterChips } from "@/components/admin/crm/CompanyFilterChips";
import { AdminPageHeader } from "@/components/admin/shell/AdminPageHeader";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { uiLocale } from "@/lib/i18n/format";
import {
  Building2,
  Search,
  ExternalLink,
  Globe,
  Users,
  Target,
  MapPin,
  ArrowUpDown,
  Download,
  Phone,
  Plus,
  ChevronRight,
} from "lucide-react";
import {
  BUILTIN_COMPANY_VIEWS,
  COMPANY_COLUMNS,
  DEFAULT_COMPANY_VIEW_CONFIG,
  applyCompanyFilter,
  applyCompanySort,
  parseCompanyViewConfig,
  rowsToCsv,
  type CompanyColumnKey,
  type CompanyFilter,
  type CompanySort,
  type CompanyViewConfig,
} from "@/lib/crm/companyViews";
import { crmKeys } from "@/lib/crm/keys";
import { adminPageHead } from "@/lib/adminPageHead";

type CompanyRow = {
  id: string;
  name: string;
  domain: string | null;
  country: string | null;
  branch: string | null;
  city: string | null;
  address: string | null;
  postal_code: string | null;
  website: string | null;
  phone: string | null;
  created_at: string;
  updated_at: string;
  leads_count: number;
  contacts_count: number;
  last_lead_activity_at: string | null;
};

export const Route = createFileRoute("/admin/companies/")({
  // D14: tytuł sekcji zamiast generycznego „Admin".
  head: () =>
    adminPageHead(
      "Firmy CRM",
      "Kartoteka firm CRM: kontakty, właściciele, zapisane widoki i synchronizacja z członkostwem organizacji.",
    ),
  validateSearch: (search: Record<string, unknown>): { company?: string; view?: string } => {
    const company =
      typeof search.company === "string" && /^[0-9a-f-]{36}$/i.test(search.company)
        ? search.company
        : undefined;
    const view =
      typeof search.view === "string" && search.view.length < 80 ? search.view : undefined;
    const out: { company?: string; view?: string } = {};
    if (company) out.company = company;
    if (view) out.view = view;
    return out;
  },
  component: AdminCompaniesPage,
});

/** Tyle wierszy dokłada „Pokaż więcej" - filtry, liczby i eksport obejmują wszystkie. */
const ROWS_STEP = 100;

const HUE_PALETTE = [210, 340, 32, 165, 262, 12, 195, 285, 55, 130];

function companyAccent(name: string) {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  const hue = HUE_PALETTE[h % HUE_PALETTE.length];
  return {
    background: `hsl(${hue} 78% 96%)`,
    color: `hsl(${hue} 55% 32%)`,
    ring: `hsl(${hue} 60% 45% / 0.25)`,
  };
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function formatRelative(iso: string | null, lang: "pl" | "en"): string {
  if (!iso) return "-";
  const d = new Date(iso);
  const diff = Date.now() - d.getTime();
  const day = 86_400_000;
  if (diff < day) return lang === "pl" ? "dzisiaj" : "today";
  if (diff < 2 * day) return lang === "pl" ? "wczoraj" : "yesterday";
  if (diff < 30 * day) {
    const n = Math.floor(diff / day);
    return lang === "pl" ? `${n} d temu` : `${n}d ago`;
  }
  return d.toLocaleDateString(uiLocale(lang), {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function LogoCell({ name, domain }: { name: string; domain: string | null }) {
  const accent = companyAccent(name);
  const [imgOk, setImgOk] = useState(true);
  const src = domain
    ? `https://www.google.com/s2/favicons?sz=64&domain=${encodeURIComponent(domain)}`
    : null;
  return (
    <div
      className="relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-md text-[11px] font-semibold ring-1"
      style={{
        background: accent.background,
        color: accent.color,
        boxShadow: `0 0 0 1px ${accent.ring}`,
      }}
      aria-hidden
    >
      {src && imgOk ? (
        <img
          src={src}
          alt=""
          className="h-5 w-5 object-contain"
          onError={() => setImgOk(false)}
          loading="lazy"
        />
      ) : (
        <span>{initials(name)}</span>
      )}
    </div>
  );
}

function AdminCompaniesPage() {
  const { i18n } = useTranslation();
  const lang: "pl" | "en" = i18n.language?.startsWith("en") ? "en" : "pl";
  const t = (pl: string, en: string) => (lang === "pl" ? pl : en);
  const { view: urlView } = Route.useSearch();
  const navigate = Route.useNavigate();
  const qc = useQueryClient();

  const listFn = useServerFn(listCrmCompanies);
  const listSavedFn = useServerFn(listSavedViews);
  const upsertFn = useServerFn(upsertSavedView);
  const deleteFn = useServerFn(deleteSavedView);

  const [search, setSearch] = useState("");
  // Zapytanie po przerwie w pisaniu, a nie po każdej literze: odczyt obejmuje
  // całą kartotekę.
  const phrase = useDebouncedValue(search.trim(), 250);
  const [shown, setShown] = useState(ROWS_STEP);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [config, setConfig] = useState<CompanyViewConfig>(DEFAULT_COMPANY_VIEW_CONFIG);
  const [activeViewId, setActiveViewId] = useState<string>(urlView ?? "builtin:all");

  // Widok z adresu nakładamy RAZ. Lista widoków odświeża się po każdym zapisie
  // i bez tego cofała ekran do konfiguracji z adresu, kasując bieżące filtry.
  const appliedView = useRef<string | null>(null);

  const setActive = (id: string, cfg: CompanyViewConfig) => {
    appliedView.current = id;
    setActiveViewId(id);
    setConfig(cfg);
    return navigate({
      search: (prev: { company?: string; view?: string }) => ({ ...prev, view: id }),
      replace: true,
    });
  };

  const companiesQuery = useQuery({
    queryKey: crmKeys.companiesList(phrase),
    queryFn: async () => {
      const res = await listFn({ data: { search: phrase || undefined } });
      return JSON.parse(res.json) as CompanyRow[];
    },
    staleTime: 30_000,
  });

  const savedQuery = useQuery({
    queryKey: ["admin", "saved-views", "company"],
    queryFn: async () => {
      const res = await listSavedFn({ data: { entity: "company" } });
      return JSON.parse(res.json) as SavedViewRow[];
    },
    staleTime: 60_000,
  });

  const saved = useMemo(() => savedQuery.data ?? [], [savedQuery.data]);

  // Podnieś aktywny widok z URL jeśli udostępniony link zawiera zapisany id.
  useEffect(() => {
    if (!urlView || appliedView.current === urlView) return;
    const builtin = BUILTIN_COMPANY_VIEWS.find((v) => v.id === urlView);
    if (builtin) {
      appliedView.current = builtin.id;
      setActiveViewId(builtin.id);
      setConfig(builtin.config);
      return;
    }
    const s = saved.find((v) => v.id === urlView);
    if (s) {
      appliedView.current = s.id;
      setActiveViewId(s.id);
      setConfig(parseCompanyViewConfig(s.config));
    }
  }, [urlView, saved]);

  const createView = useMutation({
    mutationFn: async (view: { name: string; isShared: boolean; config: CompanyViewConfig }) =>
      upsertFn({
        data: {
          entity: "company",
          name: view.name,
          config: view.config,
          is_shared: view.isShared,
        },
      }),
    onSuccess: async (res, view) => {
      toast.success(t("Widok zapisany", "View saved"));
      // Zapisany widok staje się aktywny razem ze swoimi filtrami i adresem.
      if (res.id) await setActive(res.id, view.config);
      await qc.invalidateQueries({ queryKey: ["admin", "saved-views", "company"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const renameView = useMutation({
    mutationFn: async ({ id, name }: { id: string; name: string }) => {
      const v = saved.find((s) => s.id === id);
      if (!v) throw new Error("not_found");
      return upsertFn({
        data: {
          id,
          entity: "company",
          name,
          config: v.config,
          is_shared: v.is_shared,
        },
      });
    },
    onSuccess: async () => {
      toast.success(t("Nazwa zmieniona", "Renamed"));
      await qc.invalidateQueries({ queryKey: ["admin", "saved-views", "company"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const toggleShared = useMutation({
    mutationFn: async ({ id, next }: { id: string; next: boolean }) => {
      const v = saved.find((s) => s.id === id);
      if (!v) throw new Error("not_found");
      return upsertFn({
        data: { id, entity: "company", name: v.name, config: v.config, is_shared: next },
      });
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["admin", "saved-views", "company"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const removeView = useMutation({
    mutationFn: async (id: string) => deleteFn({ data: { id } }),
    onSuccess: async () => {
      toast.success(t("Widok usunięty", "View deleted"));
      await qc.invalidateQueries({ queryKey: ["admin", "saved-views", "company"] });
      await setActive("builtin:all", DEFAULT_COMPANY_VIEW_CONFIG);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  // ---- Zbiorcze operacje na firmach -----------------------------------
  const bulkUpdate = useMutation({
    mutationFn: async (patch: { country?: string | null; branch?: string | null }) => {
      const ids = Array.from(selected);
      return bulkUpdateCrmCompanies({ data: { ids, ...patch } });
    },
    onSuccess: async () => {
      toast.success(t("Zapisano zmiany", "Changes saved"));
      setSelected(new Set());
      await qc.invalidateQueries({ queryKey: crmKeys.companies() });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const bulkDelete = useMutation({
    mutationFn: async () => {
      const ids = Array.from(selected);
      return bulkDeleteCrmCompanies({ data: { ids } });
    },
    onSuccess: async () => {
      toast.success(t("Usunięto firmy", "Companies deleted"));
      setSelected(new Set());
      await qc.invalidateQueries({ queryKey: crmKeys.companies() });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const rows = useMemo(() => companiesQuery.data ?? [], [companiesQuery.data]);

  const countries = useMemo(() => {
    const set = new Set<string>();
    for (const r of rows) if (r.country) set.add(r.country);
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [rows]);

  const branches = useMemo(() => {
    const set = new Set<string>();
    for (const r of rows) if (r.branch) set.add(r.branch);
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [rows]);

  const filtered = useMemo(
    () => applyCompanySort(applyCompanyFilter(rows, config.filter), config.sort),
    [rows, config.filter, config.sort],
  );

  const stats = useMemo(() => {
    const withLeads = rows.filter((r) => r.leads_count > 0).length;
    const totalContacts = rows.reduce((s, r) => s + r.contacts_count, 0);
    const totalLeads = rows.reduce((s, r) => s + r.leads_count, 0);
    const now = Date.now();
    const newThisMonth = rows.filter(
      (r) => now - new Date(r.created_at).getTime() < 30 * 86_400_000,
    ).length;
    return { total: rows.length, withLeads, totalContacts, totalLeads, newThisMonth };
  }, [rows]);

  const setFilter = (f: CompanyFilter) => setConfig((c) => ({ ...c, filter: f }));
  const setColumns = (cols: CompanyColumnKey[]) => setConfig((c) => ({ ...c, columns: cols }));

  const toggleSort = (key: CompanySort["key"]) => {
    setConfig((c) => {
      if (c.sort.key === key) {
        return { ...c, sort: { key, dir: c.sort.dir === "asc" ? "desc" : "asc" } };
      }
      const dir: "asc" | "desc" =
        key === "name" || key === "branch" || key === "country" ? "asc" : "desc";
      return { ...c, sort: { key, dir } };
    });
  };

  const allChecked = filtered.length > 0 && filtered.every((r) => selected.has(r.id));
  const toggleAll = () => {
    setSelected((prev) => {
      if (allChecked) return new Set();
      const s = new Set(prev);
      for (const r of filtered) s.add(r.id);
      return s;
    });
  };

  const exportCsv = () => {
    const csv = rowsToCsv(filtered, config.columns, lang);
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `companies-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(
      t(`Wyeksportowano ${filtered.length} firm`, `Exported ${filtered.length} companies`),
    );
  };

  const visibleCols = COMPANY_COLUMNS.filter((c) => config.columns.includes(c.key));

  return (
    <div className="mx-auto w-full max-w-[92rem] space-y-4 p-4 lg:p-6">
      <AdminPageHeader
        title={t("Firmy", "Companies")}
        description={t(
          "Baza firm CRM z powiązanymi kontaktami i leadami",
          "CRM company database with linked contacts and leads",
        )}
        className="mb-0"
        actions={
          <>
            <Button asChild variant="outline">
              <Link to="/admin/crm">
                <Users className="size-3.5" aria-hidden />
                {t("Kontakty CRM", "CRM contacts")}
              </Link>
            </Button>
            <Button variant="outline" onClick={exportCsv} disabled={filtered.length === 0}>
              <Download className="size-3.5" aria-hidden />
              {t("Eksport CSV", "Export CSV")}
            </Button>
            <NewCompanyDialog
              lang={lang}
              onCreated={(id) => void navigate({ to: "/admin/companies/$id", params: { id } })}
            />
          </>
        }
      />

      {/* Stats */}
      <section className="grid grid-cols-2 gap-2 md:grid-cols-4 lg:grid-cols-5">
        <StatCard
          label={t("Wszystkie firmy", "Total companies")}
          value={companiesQuery.isError ? "-" : stats.total}
          icon={<Building2 className="h-3.5 w-3.5" aria-hidden />}
        />
        <StatCard
          label={t("Kontakty", "Contacts")}
          value={companiesQuery.isError ? "-" : stats.totalContacts}
          icon={<Users className="h-3.5 w-3.5" aria-hidden />}
          tone="sky"
        />
        <StatCard
          label={t("Leady", "Leads")}
          value={companiesQuery.isError ? "-" : stats.totalLeads}
          icon={<Target className="h-3.5 w-3.5" aria-hidden />}
          tone="amber"
        />
        <StatCard
          label={t("Z leadami", "With leads")}
          value={companiesQuery.isError ? "-" : stats.withLeads}
          icon={<Target className="h-3.5 w-3.5" aria-hidden />}
          tone="emerald"
        />
        <StatCard
          label={t("Nowe (30 dni)", "New (30d)")}
          value={companiesQuery.isError ? "-" : stats.newThisMonth}
          icon={<Plus className="h-3.5 w-3.5" aria-hidden />}
          tone="violet"
        />
      </section>

      {/* Saved view tabs */}
      <CompanyViewTabs
        lang={lang}
        activeId={activeViewId}
        onSelect={(id, cfg) => void setActive(id, cfg)}
        saved={saved}
        currentConfig={config}
        onCreate={async (name, isShared) => {
          await createView.mutateAsync({ name, isShared, config });
        }}
        onRename={async (id, name) => {
          await renameView.mutateAsync({ id, name });
        }}
        onDelete={async (id) => {
          await removeView.mutateAsync(id);
        }}
        onToggleShared={async (id, next) => {
          await toggleShared.mutateAsync({ id, next });
        }}
      />

      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1 sm:max-w-sm">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("Szukaj firmy, domeny, miasta…", "Search company, domain, city…")}
            className="h-8 pl-8 text-[12px]"
            aria-label={t("Szukaj firmy", "Search company")}
          />
        </div>
        <CompanyFilterChips
          lang={lang}
          value={config.filter}
          onChange={setFilter}
          countries={countries}
          branches={branches}
        />
        <div className="ml-auto flex items-center gap-2">
          <CompanyColumnManager lang={lang} active={config.columns} onChange={setColumns} />
        </div>
      </div>

      {/* Results meta */}
      <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
        {selected.size > 0 ? (
          <span className="rounded bg-primary/10 px-2 py-1 font-medium text-primary">
            {t(`${selected.size} zaznaczono`, `${selected.size} selected`)}
          </span>
        ) : (
          <span>
            {t(
              `${filtered.length} z ${rows.length} firm`,
              `${filtered.length} of ${rows.length} companies`,
            )}
          </span>
        )}
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-md border bg-card">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-[13px]">
            <thead>
              <tr className="border-b bg-muted/40 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                <th className="w-9 px-3 py-2 text-left">
                  <Checkbox
                    checked={allChecked}
                    onCheckedChange={toggleAll}
                    aria-label={t("Zaznacz wszystkie", "Select all")}
                  />
                </th>
                {visibleCols.map((c) => (
                  <ColumnHeader
                    key={c.key}
                    column={c.key}
                    label={lang === "pl" ? c.labelPl : c.labelEn}
                    active={config.sort.key === c.key}
                    dir={config.sort.dir}
                    align={c.align}
                    sortable={c.sortable}
                    onClick={() => c.sortable && toggleSort(c.key as CompanySort["key"])}
                  />
                ))}
                <th className="w-8" />
              </tr>
            </thead>
            <tbody>
              {companiesQuery.isLoading ? (
                Array.from({ length: 6 }).map((_, i) => (
                  <tr key={i} className="border-b last:border-b-0">
                    <td colSpan={visibleCols.length + 2} className="px-3 py-3">
                      <div className="h-9 animate-pulse rounded bg-muted/60" />
                    </td>
                  </tr>
                ))
              ) : companiesQuery.isError ? (
                <tr>
                  <td
                    colSpan={visibleCols.length + 2}
                    role="alert"
                    className="px-6 py-12 text-center text-sm text-muted-foreground"
                  >
                    {t(
                      "Nie udało się wczytać firm. Odśwież stronę.",
                      "Could not load the companies. Reload the page.",
                    )}
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td
                    colSpan={visibleCols.length + 2}
                    className="px-6 py-12 text-center text-sm text-muted-foreground"
                  >
                    <Building2 className="mx-auto mb-2 h-8 w-8 opacity-40" aria-hidden />
                    {t("Brak firm spełniających kryteria.", "No companies match your filters.")}
                  </td>
                </tr>
              ) : (
                filtered.slice(0, shown).map((c) => {
                  const checked = selected.has(c.id);
                  return (
                    <tr
                      key={c.id}
                      className="group cursor-pointer border-b transition-colors last:border-b-0 hover:bg-muted/40 data-[selected=true]:bg-primary/5"
                      data-selected={checked || undefined}
                      onClick={() =>
                        void navigate({ to: "/admin/companies/$id", params: { id: c.id } })
                      }
                    >
                      <td className="px-3 py-2.5" onClick={(e) => e.stopPropagation()}>
                        <Checkbox
                          checked={checked}
                          onCheckedChange={(v) => {
                            setSelected((prev) => {
                              const s = new Set(prev);
                              if (v) s.add(c.id);
                              else s.delete(c.id);
                              return s;
                            });
                          }}
                          aria-label={c.name}
                        />
                      </td>
                      {visibleCols.map((col) => (
                        <td
                          key={col.key}
                          className={`px-3 py-2.5 ${
                            col.align === "right" ? "text-right tabular-nums" : "text-left"
                          }`}
                          onClick={
                            col.key === "website" || col.key === "phone"
                              ? (e) => e.stopPropagation()
                              : undefined
                          }
                        >
                          <Cell row={c} col={col.key} lang={lang} />
                        </td>
                      ))}
                      <td className="px-3 py-2.5 text-right" onClick={(e) => e.stopPropagation()}>
                        <Link
                          to="/admin/companies/$id"
                          params={{ id: c.id }}
                          className="inline-flex h-6 w-6 items-center justify-center rounded text-muted-foreground opacity-0 transition-opacity hover:bg-muted hover:text-foreground group-hover:opacity-100"
                          aria-label={t("Otwórz firmę", "Open company")}
                        >
                          <ChevronRight className="h-3.5 w-3.5" aria-hidden />
                        </Link>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        {filtered.length > shown && (
          <div className="flex items-center justify-center gap-3 border-t px-3 py-2.5">
            <span className="text-[12px] text-muted-foreground">
              {t(
                `Pokazano ${shown} z ${filtered.length}`,
                `Showing ${shown} of ${filtered.length}`,
              )}
            </span>
            <Button variant="outline" size="sm" onClick={() => setShown((n) => n + ROWS_STEP)}>
              {t("Pokaż więcej", "Show more")}
            </Button>
          </div>
        )}
      </div>

      <BulkActionBar
        count={selected.size}
        onClear={() => setSelected(new Set())}
        lang={lang}
        itemLabel={{ pl: "firm zaznaczonych", en: "companies selected" }}
      >
        <Popover>
          <PopoverTrigger asChild>
            <Button size="sm" variant="outline" className="h-7 gap-1 text-[11px]">
              <MapPin className="h-3 w-3" aria-hidden />
              {t("Kraj", "Country")}
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-56 p-3" align="start">
            <label className="mb-1 block text-[11px] font-medium text-muted-foreground">
              {t("Ustaw kraj dla wybranych firm", "Set country for selected companies")}
            </label>
            <div className="flex gap-1.5">
              <Input
                placeholder={t("Kod / nazwa", "Code / name")}
                className="h-8 text-[12px]"
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    const v = (e.target as HTMLInputElement).value.trim();
                    if (v) bulkUpdate.mutate({ country: v });
                  }
                }}
                aria-label={t("Kraj", "Country")}
              />
              <Button
                variant="ghost"
                size="sm"
                onClick={() => bulkUpdate.mutate({ country: null })}
                className="h-8 text-[11px]"
              >
                {t("Wyczyść", "Clear")}
              </Button>
            </div>
          </PopoverContent>
        </Popover>

        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button
              size="sm"
              variant="outline"
              className="h-7 gap-1 border-destructive/40 text-[11px] text-destructive hover:bg-destructive/10"
            >
              {t("Usuń", "Delete")}
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                {t("Usunąć zaznaczone firmy?", "Delete selected companies?")}
              </AlertDialogTitle>
              <AlertDialogDescription>
                {t(
                  `Ta operacja jest nieodwracalna. Wybrane rekordy (${selected.size}) zostaną trwale usunięte wraz z powiązaniami.`,
                  `This cannot be undone. The selected records (${selected.size}) will be permanently deleted along with their relations.`,
                )}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t("Anuluj", "Cancel")}</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => bulkDelete.mutate()}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              >
                {t("Usuń", "Delete")}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </BulkActionBar>
    </div>
  );
}

function Cell({ row, col, lang }: { row: CompanyRow; col: CompanyColumnKey; lang: "pl" | "en" }) {
  switch (col) {
    case "name":
      return (
        <div className="flex items-center gap-2.5">
          <LogoCell name={row.name} domain={row.domain} />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="truncate font-medium text-foreground">{row.name}</span>
              {row.website && (
                <a
                  href={row.website}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-muted-foreground opacity-0 transition-opacity hover:text-primary group-hover:opacity-100"
                  aria-label={row.website}
                >
                  <ExternalLink className="h-3 w-3" aria-hidden />
                </a>
              )}
            </div>
            {row.domain && (
              <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
                <Globe className="h-2.5 w-2.5" aria-hidden />
                <span className="truncate">{row.domain}</span>
              </div>
            )}
          </div>
        </div>
      );
    case "domain":
      return row.domain ? (
        <span className="truncate text-[12px] text-muted-foreground">{row.domain}</span>
      ) : (
        <Dash />
      );
    case "branch":
      return row.branch ? (
        <Badge
          variant="secondary"
          className="rounded-md bg-secondary/60 px-2 py-0.5 text-[11px] font-normal"
        >
          {row.branch}
        </Badge>
      ) : (
        <Dash />
      );
    case "location": {
      const location = [row.city, row.country].filter(Boolean).join(", ");
      return location ? (
        <span className="inline-flex items-center gap-1 text-[12px] text-muted-foreground">
          <MapPin className="h-3 w-3 shrink-0" aria-hidden />
          <span className="truncate">{location}</span>
        </span>
      ) : (
        <Dash />
      );
    }
    case "country":
      return row.country ? (
        <span className="text-[12px] text-muted-foreground">{row.country}</span>
      ) : (
        <Dash />
      );
    case "contacts":
      return <CountPill value={row.contacts_count} tone="sky" />;
    case "leads":
      return <CountPill value={row.leads_count} tone="amber" />;
    case "phone":
      return row.phone ? (
        <a
          href={`tel:${row.phone}`}
          className="inline-flex items-center gap-1 text-[12px] text-muted-foreground hover:text-foreground"
        >
          <Phone className="h-3 w-3" aria-hidden />
          {row.phone}
        </a>
      ) : (
        <Dash />
      );
    case "website":
      return row.website ? (
        <a
          href={row.website}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 truncate text-[12px] text-primary hover:underline"
        >
          <span className="truncate">{row.website.replace(/^https?:\/\//, "")}</span>
          <ExternalLink className="h-3 w-3 shrink-0" aria-hidden />
        </a>
      ) : (
        <Dash />
      );
    case "lastActivity":
      return (
        <span className="text-[12px] text-muted-foreground">
          {formatRelative(row.last_lead_activity_at ?? row.updated_at, lang)}
        </span>
      );
    case "created":
      return (
        <span className="text-[12px] text-muted-foreground">
          {formatRelative(row.created_at, lang)}
        </span>
      );
    default:
      return null;
  }
}

function Dash() {
  return <span className="text-[11px] text-muted-foreground/60">-</span>;
}

function ColumnHeader({
  column,
  label,
  active,
  dir,
  onClick,
  align = "left",
  sortable,
}: {
  column: string;
  label: string;
  active: boolean;
  dir: "asc" | "desc";
  onClick: () => void;
  align?: "left" | "right";
  sortable?: boolean;
}) {
  return (
    <th
      className={`px-3 py-2 ${align === "right" ? "text-right" : "text-left"} font-medium`}
      data-col={column}
    >
      {sortable ? (
        <button
          type="button"
          onClick={onClick}
          className={`inline-flex items-center gap-1 transition-colors hover:text-foreground ${
            active ? "text-foreground" : ""
          }`}
        >
          {label}
          <ArrowUpDown
            className={`h-3 w-3 transition-transform ${
              active ? "opacity-100" : "opacity-40"
            } ${active && dir === "asc" ? "rotate-180" : ""}`}
            aria-hidden
          />
        </button>
      ) : (
        <span>{label}</span>
      )}
    </th>
  );
}

function StatCard({
  label,
  value,
  icon,
  tone = "primary",
}: {
  label: string;
  value: number | string;
  icon: React.ReactNode;
  tone?: "primary" | "sky" | "amber" | "emerald" | "violet";
}) {
  const tones: Record<string, string> = {
    primary: "bg-primary/10 text-primary",
    sky: "bg-sky-500/10 text-sky-600 dark:text-sky-400",
    amber: "bg-brand/10 text-brand-ink dark:text-brand",
    emerald: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
    violet: "bg-violet-500/10 text-violet-600 dark:text-violet-400",
  };
  return (
    <div className="rounded-md border bg-card p-3">
      <div className="flex items-center gap-2">
        <span className={`grid h-6 w-6 place-items-center rounded ${tones[tone]}`}>{icon}</span>
        <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
          {label}
        </span>
      </div>
      <div className="mt-1.5 text-xl font-semibold tabular-nums">{value.toLocaleString()}</div>
    </div>
  );
}

function CountPill({ value, tone }: { value: number; tone: "sky" | "amber" }) {
  if (value === 0) {
    return <span className="text-[12px] text-muted-foreground/50">0</span>;
  }
  const tones: Record<string, string> = {
    sky: "bg-sky-500/10 text-sky-700 dark:text-sky-300",
    amber: "bg-brand/10 text-brand-ink dark:text-brand",
  };
  return (
    <span
      className={`inline-flex min-w-[28px] items-center justify-center rounded px-1.5 py-0.5 text-[11px] font-semibold ${tones[tone]}`}
    >
      {value}
    </span>
  );
}
