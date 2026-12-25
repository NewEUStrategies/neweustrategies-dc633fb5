// Tabela SEO WSZYSTKICH treści (/admin/seo/content): każdy wpis i każda strona
// ze swoim stanem SEO - opisy per język, źródło obrazka społecznościowego,
// nadpisania, noindex i wynik 0-100.
//
// Ekran przyjechał tu z `/admin/seo`, gdy ta trasa stała się układem zakładek
// (patrz nagłówek `admin.seo.tsx`). Logika oceny mieszka w czystym module
// `@/lib/seo/contentStatus`. Tytuł strony i podtytuł kokpitu rysuje układ,
// więc zostaje tu sam podtytuł opisujący TĘ zakładkę.
//
// DWA TRYBY NA TYCH SAMYCH FILTRACH: przegląd (tabela) i edycja zbiorcza
// tytułów oraz opisów (`SeoBulkEditor`, wczytywany dopiero po kliknięciu).
// Niezapisane zmiany trzyma ta trasa, więc zmiana filtra, strony listy ani
// wyjście z edycji ich nie kasuje, a opuszczenie ekranu o nie pyta.
//
// CZTERY STANY LISTY, nie dwa: ładowanie, AWARIA ODCZYTU (komunikat
// + „Spróbuj ponownie"), pusta baza i brak trafień filtra. Do 2026-10 padnięty
// odczyt zostawiał `rows` puste i tabela mówiła „ładowanie" w nieskończoność -
// redakcja nie miała jak się dowiedzieć, że przegląd SEO nie działa.
// Odczyt (zapytanie, limity, liczność) dzieli z kokpitem `@/lib/seo/seoContentQuery`.
import { createFileRoute, Link } from "@tanstack/react-router";
import { lazy, Suspense, useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { useRequiredTenant } from "@/hooks/useAuth";
import { useUnsavedChangesGuard } from "@/hooks/useUnsavedChangesGuard";
import { useSettings } from "@/lib/admin/useSettings";
import {
  DEFAULT_SEO_SETTINGS,
  effectiveTitleSuffix,
  parseSeoSettings,
  SEO_SETTINGS_KEY,
  type SeoSettings,
} from "@/lib/seo/settings";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { StatusBadge } from "@/components/admin/atoms/StatusBadge";
import { AdminPagination } from "@/components/admin/molecules/AdminPagination";
import { SeoScorePill } from "@/components/admin/seo/SeoScorePill";
import {
  ContentCoverageNotice,
  ContentReadError,
  PartialTag,
} from "@/components/admin/seo/ContentCoverageNotice";
import { Check, File, Newspaper, Pencil, X } from "@/lib/lucide-shim";
import { adminPageHead } from "@/lib/adminPageHead";
import { ensureI18n } from "@/lib/i18n-admin-seo-hub";
import {
  findDuplicateDescriptions,
  seoContentStatus,
  summarizeSeoStatuses,
  type SeoContentStatus,
} from "@/lib/seo/contentStatus";
import {
  seoContentCoverage,
  seoContentQueryOptions,
  type SeoContentRow,
} from "@/lib/seo/seoContentQuery";
import type { SeoBulkChanges } from "@/lib/seo/seoBulkEdit";

const SeoBulkEditor = lazy(() => import("@/components/admin/seo/content-bulk/SeoBulkEditor"));

export const Route = createFileRoute("/admin/seo/content")({
  component: SeoContentOverview,
  head: () =>
    adminPageHead(
      "SEO treści",
      "Opisy, karty społecznościowe i widoczność wszystkich wpisów i stron.",
    ),
});

interface OverviewRow {
  kind: "post" | "page";
  row: SeoContentRow;
  status: SeoContentStatus;
}

type KindFilter = "all" | "post" | "page";
type SeoFilter =
  | "all"
  | "missing_description"
  | "duplicate_description"
  | "default_image"
  | "noindex"
  | "overrides";

function DescriptionMark({ source }: { source: SeoContentStatus["description"]["pl"] }) {
  if (source === "missing") return <X className="w-3.5 h-3.5 text-destructive" />;
  return (
    <Check
      className={`w-3.5 h-3.5 ${source === "override" ? "text-emerald-500" : "text-muted-foreground"}`}
    />
  );
}

function SeoContentOverview() {
  // Nakładka kokpitu SEO, a NIE `i18n-admin-extras`. Komunikat pustki stał
  // wcześniej na `admin.list.noResults` - kluczu z tamtej, dużej nakładki.
  // Wciągnięcie jej tutaj wyłącznie dla jednego napisu dołożyłoby cały słownik
  // panelu do chunku tej zakładki (i realnie wywróciło atrapy testów, bo
  // przyciąga graf serwerowy). Własny klucz w małej nakładce, którą i tak
  // ładuje układ zakładek, kosztuje jedną parę napisów.
  ensureI18n();
  const { t } = useTranslation();
  const tenantId = useRequiredTenant();
  const [search, setSearch] = useState("");
  const [kindFilter, setKindFilter] = useState<KindFilter>("all");
  const [seoFilter, setSeoFilter] = useState<SeoFilter>("all");
  const [pageSize, setPageSize] = useState(50);
  // Numer strony listy obowiązuje w widoku, w którym go wybrano - zmiana filtra
  // wraca na pierwszą.
  const view = `${kindFilter}|${seoFilter}|${search}`;
  const [paging, setPaging] = useState({ view, page: 1 });
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<{ changes: SeoBulkChanges; only: boolean }>(() => ({
    changes: new Map(),
    only: false,
  }));
  const { changes } = draft;
  const updateChanges = useCallback(
    (update: (current: SeoBulkChanges) => SeoBulkChanges) =>
      setDraft((current) => {
        const next = update(current.changes);
        return next === current.changes
          ? current
          : { changes: next, only: current.only && next.size > 0 };
      }),
    [],
  );
  useUnsavedChangesGuard(changes.size > 0);

  // Sufiks marki jak w head() - ocena „tytuł mieści się w Google" mierzy tytuł
  // wyprowadzony razem z nim (`seoContentStatus`).
  const { query: seoSettingsQuery } = useSettings<SeoSettings>(
    SEO_SETTINGS_KEY,
    DEFAULT_SEO_SETTINGS,
  );
  const seoSettings = useMemo(
    () => parseSeoSettings(seoSettingsQuery.data ?? null),
    [seoSettingsQuery.data],
  );
  const titleSuffix = effectiveTitleSuffix(seoSettings);
  const postsQuery = useQuery(seoContentQueryOptions("posts", tenantId));
  const pagesQuery = useQuery(seoContentQueryOptions("pages", tenantId));
  const posts = postsQuery.data;
  const pages = pagesQuery.data;
  // Awaria KTÓREJKOLWIEK tabeli to awaria przeglądu: połowa listy z kafelkami
  // policzonymi z połowy wyglądałaby jak komplet.
  const readFailed = postsQuery.isError || pagesQuery.isError;
  const loading = !readFailed && (postsQuery.isPending || pagesQuery.isPending);
  const coverage = useMemo(() => seoContentCoverage([posts, pages]), [posts, pages]);
  // Zera z odczytu w drodze albo nieudanego nie są stanem serwisu.
  const known = !loading && !readFailed;
  // Dopisek „częściowe" przy kafelkach tylko po udanym odczycie OBU tabel -
  // w trakcie ładowania „nieznane" byłoby fałszywym alarmem, a awarię
  // komunikuje osobny stan błędu.
  const partial = !loading && !readFailed && coverage.state !== "complete";
  // Ponawiamy WYŁĄCZNIE tabelę, która padła - udany odczyt drugiej zostaje w cache.
  const retryContent = () => {
    if (postsQuery.isError) void postsQuery.refetch();
    if (pagesQuery.isError) void pagesQuery.refetch();
  };

  const rows = useMemo<OverviewRow[]>(() => {
    const assess =
      (kind: "post" | "page") =>
      (row: SeoContentRow): OverviewRow => ({
        kind,
        row,
        status: seoContentStatus(row, { titleSuffix }),
      });
    return [...(pages?.rows ?? []).map(assess("page")), ...(posts?.rows ?? []).map(assess("post"))];
  }, [posts, pages, titleSuffix]);

  // Ten sam opis w kilku treściach (np. zajawka skopiowana z innego artykułu).
  const duplicates = useMemo(
    () =>
      findDuplicateDescriptions(
        rows.map(({ kind, row }) => ({
          key: `${kind}-${row.id}`,
          excerpt_pl: row.excerpt_pl,
          excerpt_en: row.excerpt_en,
          seo_description_pl: row.seo_description_pl,
          seo_description_en: row.seo_description_en,
        })),
      ),
    [rows],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter(({ kind, row, status }) => {
      const change = editing ? changes.get(`${kind}-${row.id}`) : undefined;
      if (editing && draft.only) return change !== undefined;
      // Wiersz pisany w tym widoku i wiersz z odmową zapisu zostają na liście,
      // nawet gdy odświeżone dane przestały pasować do filtra.
      if (change && (change.problem || change.view === view)) return true;
      if (kindFilter !== "all" && kind !== kindFilter) return false;
      if (seoFilter === "missing_description") {
        if (status.description.pl !== "missing" && status.description.en !== "missing")
          return false;
      } else if (seoFilter === "duplicate_description") {
        if (!duplicates.has(`${kind}-${row.id}`)) return false;
      } else if (seoFilter === "default_image") {
        if (status.socialImage !== "default") return false;
      } else if (seoFilter === "noindex") {
        if (!status.noindex) return false;
      } else if (seoFilter === "overrides") {
        if (
          !status.titleOverride.pl &&
          !status.titleOverride.en &&
          status.description.pl !== "override" &&
          status.description.en !== "override"
        ) {
          return false;
        }
      }
      if (!q) return true;
      return (
        row.title_pl.toLowerCase().includes(q) ||
        row.title_en.toLowerCase().includes(q) ||
        row.slug.toLowerCase().includes(q)
      );
    });
  }, [rows, search, kindFilter, seoFilter, duplicates, editing, changes, draft.only, view]);

  const page = Math.min(
    paging.view === view ? paging.page : 1,
    Math.max(1, Math.ceil(filtered.length / pageSize)),
  );
  const visible = filtered.slice((page - 1) * pageSize, page * pageSize);
  const emptyText = rows.length
    ? t("adminSeoHub.noResults")
    : loading
      ? t("admin.loading")
      : t("adminSeoHub.contentEmpty");
  const pagination = (
    <AdminPagination
      page={page}
      pageSize={pageSize}
      total={filtered.length}
      onPageChange={(next) => setPaging({ view, page: next })}
      onPageSizeChange={(next) => {
        setPageSize(next);
        setPaging({ view, page: 1 });
      }}
    />
  );

  const summary = useMemo(() => summarizeSeoStatuses(rows.map((r) => r.status)), [rows]);

  const tiles = [
    {
      key: "total",
      label: t("admin.seoOverview.tileTotal"),
      value: summary.total,
      tone: "text-foreground",
    },
    {
      key: "missing",
      label: t("admin.seoOverview.tileMissingDesc"),
      value: summary.missingDescription,
      tone: summary.missingDescription ? "text-destructive" : "text-foreground",
      filter: "missing_description" as const,
    },
    {
      key: "duplicate",
      label: t("admin.seoOverview.tileDuplicateDesc"),
      value: duplicates.size,
      tone: duplicates.size ? "text-destructive" : "text-foreground",
      filter: "duplicate_description" as const,
    },
    {
      key: "image",
      label: t("admin.seoOverview.tileDefaultImage"),
      value: summary.defaultImage,
      tone: summary.defaultImage ? "text-brand-ink dark:text-brand" : "text-foreground",
      filter: "default_image" as const,
    },
    {
      key: "noindex",
      label: t("admin.seoOverview.tileNoindex"),
      value: summary.noindexed,
      tone: "text-muted-foreground",
      filter: "noindex" as const,
    },
    {
      key: "overrides",
      label: t("admin.seoOverview.tileOverrides"),
      value: summary.withOverrides,
      tone: "text-muted-foreground",
      filter: "overrides" as const,
    },
  ];

  const imageSourceLabel: Record<SeoContentStatus["socialImage"], string> = {
    override: t("admin.seo.og.sourceOverride"),
    cover: t("admin.seo.og.sourceCover"),
    card: t("admin.seo.og.sourceCard"),
    default: t("admin.seo.og.sourceDefault"),
  };

  return (
    <div className="space-y-5">
      <p className="text-sm text-muted-foreground">{t("admin.seoOverview.subtitle")}</p>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {tiles.map((tile) => (
          <button
            key={tile.key}
            type="button"
            aria-pressed={tile.filter ? seoFilter === tile.filter : undefined}
            onClick={() =>
              tile.filter && setSeoFilter(seoFilter === tile.filter ? "all" : tile.filter)
            }
            className={`bg-card border rounded-lg p-3 text-left transition-colors ${
              tile.filter && seoFilter === tile.filter
                ? "border-brand"
                : "border-border hover:bg-muted/30"
            } ${tile.filter ? "cursor-pointer" : "cursor-default"}`}
          >
            <div className={`text-2xl font-semibold tabular-nums ${known ? tile.tone : ""}`}>
              {known ? tile.value : "-"}
            </div>
            <div className="text-xs text-muted-foreground mt-0.5">
              {tile.label}
              {partial ? <PartialTag /> : null}
            </div>
          </button>
        ))}
      </div>

      {readFailed ? (
        <ContentReadError onRetry={retryContent} />
      ) : partial ? (
        <ContentCoverageNotice coverage={coverage} />
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t("admin.seoOverview.searchPlaceholder")}
          aria-label={t("admin.seoOverview.searchPlaceholder")}
          className="w-full sm:w-72"
        />
        <Select
          value={kindFilter}
          onValueChange={(v) =>
            setKindFilter(v === "post" ? "post" : v === "page" ? "page" : "all")
          }
        >
          <SelectTrigger className="w-40" aria-label={t("admin.seoOverview.colKind")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("admin.seoOverview.kindAll")}</SelectItem>
            <SelectItem value="post">{t("admin.nav.posts")}</SelectItem>
            <SelectItem value="page">{t("admin.nav.pages")}</SelectItem>
          </SelectContent>
        </Select>
        <span className="text-xs text-muted-foreground">
          {filtered.length} / {rows.length}
        </span>
        <Button
          type="button"
          variant="outline"
          aria-pressed={editing}
          disabled={busy}
          onClick={() => setEditing((current) => !current)}
          className="sm:ml-auto"
        >
          <Pencil aria-hidden="true" />
          {t(editing ? "adminSeoHub.bulkDone" : "adminSeoHub.bulkEdit")}
          {changes.size > 0 && !editing ? (
            <span className="tabular-nums text-muted-foreground">{changes.size}</span>
          ) : null}
        </Button>
      </div>

      {editing ? (
        <Suspense
          fallback={
            <p role="status" className="p-6 text-center text-xs text-muted-foreground">
              {t("admin.loading")}
            </p>
          }
        >
          <SeoBulkEditor
            tenantId={tenantId}
            settings={seoSettings}
            items={visible}
            filtered={filtered}
            all={rows}
            changes={changes}
            onChanges={updateChanges}
            busy={busy}
            onBusy={setBusy}
            view={view}
            onlyChanged={draft.only}
            onOnlyChanged={(only) => setDraft((current) => ({ ...current, only }))}
            empty={readFailed && !rows.length ? null : emptyText}
            footer={pagination}
          />
        </Suspense>
      ) : (
        <div className="rounded-md border border-border bg-card">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-muted/30 text-xs text-muted-foreground">
                <tr>
                  <th className="p-2 text-left">{t("admin.seoOverview.colTitle")}</th>
                  <th className="p-2 text-left w-16">{t("admin.seoOverview.colKind")}</th>
                  <th className="p-2 text-left w-24">{t("admin.seoOverview.colStatus")}</th>
                  <th className="p-2 text-center w-20">{t("admin.seoOverview.colDesc")}</th>
                  <th className="p-2 text-left w-32">{t("admin.seoOverview.colImage")}</th>
                  <th className="p-2 text-center w-16">{t("adminSeoHub.noindexLabel")}</th>
                  <th className="p-2 text-left w-28">{t("admin.seoOverview.colScore")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {visible.map(({ kind, row, status }) => (
                  <tr key={`${kind}-${row.id}`} className="hover:bg-muted/20">
                    <td className="p-2 max-w-[280px]">
                      <Link
                        to={kind === "post" ? "/admin/posts/$slug" : "/admin/pages/$slug"}
                        params={{ slug: row.slug }}
                        className="font-medium hover:text-brand hover:underline block truncate"
                        title={row.title_pl || row.title_en}
                      >
                        {row.title_pl || row.title_en || row.slug}
                      </Link>
                      <span className="text-[10px] text-muted-foreground font-mono">
                        /{row.slug}
                      </span>
                      {duplicates.has(`${kind}-${row.id}`) && (
                        <span className="ml-2 inline-flex h-5 items-center rounded-md border border-destructive/40 px-1.5 text-[11px] font-medium leading-none text-destructive">
                          {t("admin.seoOverview.duplicateBadge", {
                            count: duplicates.get(`${kind}-${row.id}`)?.length ?? 1,
                          })}
                        </span>
                      )}
                    </td>
                    <td className="p-2 text-muted-foreground">
                      <span className="inline-flex items-center gap-1">
                        {kind === "post" ? (
                          <Newspaper className="w-3 h-3" />
                        ) : (
                          <File className="w-3 h-3" />
                        )}
                        {kind === "post"
                          ? t("admin.seoOverview.kindPost")
                          : t("admin.seoOverview.kindPage")}
                      </span>
                    </td>
                    <td className="p-2">
                      <StatusBadge
                        status={row.status}
                        label={t(`admin.status.${row.status}`, { defaultValue: row.status })}
                      />
                    </td>
                    <td className="p-2 text-center whitespace-nowrap">
                      <span className="flex items-center justify-center gap-1">
                        <span title={t("adminSeoHub.colDescPl")}>
                          <DescriptionMark source={status.description.pl} />
                        </span>
                        <span className="text-muted-foreground">/</span>
                        <span title={t("adminSeoHub.colDescEn")}>
                          <DescriptionMark source={status.description.en} />
                        </span>
                      </span>
                    </td>
                    <td className="p-2 text-muted-foreground">
                      {imageSourceLabel[status.socialImage]}
                    </td>
                    <td className="p-2 text-center">
                      {status.noindex ? (
                        <span className="inline-flex h-5 items-center rounded-md border border-destructive/40 px-1.5 text-[11px] font-medium leading-none text-destructive">
                          {t("adminSeoHub.noindexLabel")}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">-</span>
                      )}
                    </td>
                    <td className="p-2">
                      <SeoScorePill score={status.score} grade={status.grade} />
                    </td>
                  </tr>
                ))}
                {/* Przy awarii bez żadnego wiersza pusta tabela nic nie dopowiada -
                stan mówi komunikat błędu nad nią, nie „ładowanie" ani „pusto". */}
                {!filtered.length && !(readFailed && !rows.length) && (
                  <tr>
                    <td colSpan={7} className="p-6 text-center text-muted-foreground">
                      {emptyText}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {pagination}
        </div>
      )}
      <p className="text-xs text-muted-foreground">{t("admin.seoOverview.scoreHint")}</p>
    </div>
  );
}
