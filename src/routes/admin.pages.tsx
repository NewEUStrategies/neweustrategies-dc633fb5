import { adminPageHead } from "@/lib/adminPageHead";
import { DateInput } from "@/components/ui/date-input";
import { createFileRoute, Link, Outlet, useRouterState } from "@tanstack/react-router";
import { useState, useMemo, useEffect, useId } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient, keepPreviousData } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Plus, Pencil, Trash2, Home, Undo2, X, Download } from "@/lib/lucide-shim";
import { Code2 } from "lucide-react";
import { WordPressImportDialog } from "@/components/admin/WordPressImportDialog";
import { TopicFilter } from "@/components/admin/molecules/TopicFilter";
import {
  deletePage,
  bulkDeletePages,
  bulkUpdatePages,
  restorePages,
  purgePages,
} from "@/lib/content.functions";
import { toast } from "sonner";
import { toastBulkResult } from "@/lib/admin/bulkToast";
import { BulkActionsBar, type BulkStatus } from "@/components/admin/BulkActionsBar";
import { ConfirmDialog, type ConfirmState } from "@/components/admin/ConfirmDialog";
import { useSettings } from "@/lib/admin/useSettings";
import {
  AdminListToolbar,
  type StatusFilter,
  type LangFilter,
} from "@/components/admin/molecules/AdminListToolbar";
import { LangCoverageBadges } from "@/components/admin/atoms/LangCoverageBadges";
import { StatusBadge } from "@/components/admin/atoms/StatusBadge";
import { useTenantAuthors, authorLabel } from "@/components/admin/hooks/useTenantAuthors";
import { AdminPagination } from "@/components/admin/molecules/AdminPagination";
import { AdminLoadError } from "@/components/admin/molecules/AdminLoadError";
import { AdminPageHeader } from "@/components/admin/shell/AdminPageHeader";
import { Skeleton } from "@/components/ui/skeleton";
import { escapeLike } from "@/lib/admin/listFilters";
import { toastError } from "@/lib/toastError";
import { isCodePage } from "@/lib/admin/codePages";
import {
  topicOrFilter,
  otherNotPatterns,
  topicForSlug,
  topicLabel,
  type PageTopicKey,
} from "@/lib/admin/pageTopics";

type Reading = {
  posts_per_page: number;
  homepage_mode: "latest_posts" | "static_page";
  homepage_page_slug: string;
  search_engine_visibility: boolean;
};
const READING_DEFAULTS: Reading = {
  posts_per_page: 10,
  homepage_mode: "latest_posts",
  homepage_page_slug: "",
  search_engine_visibility: true,
};

export const Route = createFileRoute("/admin/pages")({
  head: () =>
    adminPageHead(
      "Strony",
      "Strony serwisu: tematy, statusy, wersje językowe, strona główna i kosz.",
    ),
  component: PagesLayout,
});

function PagesLayout() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  if (path !== "/admin/pages") return <Outlet />;
  return <PagesList />;
}

type View = "active" | "trash";

function PagesList() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language ?? "pl";
  const qc = useQueryClient();
  const { tenantId } = useAuth();
  const del$ = useServerFn(deletePage);
  const bulkDel$ = useServerFn(bulkDeletePages);
  const bulkUpd$ = useServerFn(bulkUpdatePages);
  const restore$ = useServerFn(restorePages);
  const purge$ = useServerFn(purgePages);
  const [view, setView] = useState<View>("active");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [langFilter, setLangFilter] = useState<LangFilter>("all");
  const [authorFilter, setAuthorFilter] = useState<string>("all");
  const [topicFilter, setTopicFilter] = useState<PageTopicKey>("all");
  const [trashFrom, setTrashFrom] = useState("");
  const [trashTo, setTrashTo] = useState("");
  const trashFromId = useId();
  const trashToId = useId();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [searchDebounced, setSearchDebounced] = useState("");
  useEffect(() => {
    const id = setTimeout(() => setSearchDebounced(search), 250);
    return () => clearTimeout(id);
  }, [search]);

  const authorsQ = useTenantAuthors(tenantId);
  const authorMap = useMemo(
    () => new Map((authorsQ.data ?? []).map((a) => [a.id, a])),
    [authorsQ.data],
  );

  const {
    data: pagesResult,
    isLoading,
    isFetching,
    refetch,
    error: listError,
  } = useQuery({
    enabled: !!tenantId,
    placeholderData: keepPreviousData,
    queryKey: [
      "admin-pages",
      tenantId,
      view,
      searchDebounced,
      statusFilter,
      langFilter,
      authorFilter,
      topicFilter,
      trashFrom,
      trashTo,
      page,
      pageSize,
    ],
    queryFn: async () => {
      // Opportunistic tick: flip due scheduled pages to published even when
      // pg_cron is unavailable (local/dev). Harmless no-op otherwise.
      await supabase.rpc("publish_due_pages").then(
        () => undefined,
        () => undefined,
      );
      const isTrashView = view === "trash";
      const from = (page - 1) * pageSize;
      const to = from + pageSize - 1;
      let q = supabase
        .from("pages")
        .select("id, slug, title_pl, title_en, status, updated_at, deleted_at, author_id", {
          count: "exact",
        })
        .eq("tenant_id", tenantId!);
      q = isTrashView ? q.not("deleted_at", "is", null) : q.is("deleted_at", null);
      const term = searchDebounced.trim();
      if (term) {
        const like = `%${escapeLike(term)}%`;
        q = q.or(`title_pl.ilike.${like},title_en.ilike.${like},slug.ilike.${like}`);
      }
      if (!isTrashView && statusFilter !== "all") q = q.eq("status", statusFilter);
      if (authorFilter !== "all") q = q.eq("author_id", authorFilter);
      if (langFilter === "complete") {
        q = q
          .not("title_pl", "is", null)
          .neq("title_pl", "")
          .not("title_en", "is", null)
          .neq("title_en", "");
      } else if (langFilter === "has_pl") {
        q = q.not("title_pl", "is", null).neq("title_pl", "");
      } else if (langFilter === "has_en") {
        q = q.not("title_en", "is", null).neq("title_en", "");
      } else if (langFilter === "missing_any") {
        q = q.or("title_pl.is.null,title_pl.eq.,title_en.is.null,title_en.eq.");
      } else if (langFilter === "pl_only") {
        q = q.not("title_pl", "is", null).neq("title_pl", "").or("title_en.is.null,title_en.eq.");
      } else if (langFilter === "en_only") {
        q = q.not("title_en", "is", null).neq("title_en", "").or("title_pl.is.null,title_pl.eq.");
      }
      // Topic filter — pozytywne dopasowanie ILIKE lub negacja dla "other".
      const topicOr = topicOrFilter(topicFilter);
      if (topicOr) {
        q = q.or(topicOr);
      } else if (topicFilter === "other") {
        for (const p of otherNotPatterns()) q = q.not("slug", "ilike", p);
      }
      if (isTrashView) {
        // DateInput oddaje LOKALNY dzień "YYYY-MM-DD". `new Date("YYYY-MM-DD")`
        // czyta go jako północ UTC, więc w Warszawie zakres przesuwał się o 1-2 h:
        // „od 5.08” gubiło strony skasowane 5.08 przed 2:00, a „do 5.08”
        // łapało skasowane 6.08 po północy - choć kolumna „Usunięto” pokazuje
        // czas lokalny. Granice liczymy od lokalnej północy do końca lokalnej
        // doby (bez +24 h, które w dniu zmiany czasu mija koniec doby o godzinę).
        if (trashFrom) q = q.gte("deleted_at", new Date(`${trashFrom}T00:00:00`).toISOString());
        if (trashTo) q = q.lte("deleted_at", new Date(`${trashTo}T23:59:59.999`).toISOString());
      }
      q = q.order(isTrashView ? "deleted_at" : "updated_at", { ascending: false }).range(from, to);
      const { data, count, error } = await q;
      if (error) throw error;
      return { rows: data ?? [], count: count ?? 0 };
    },
  });

  const { data: trashCount } = useQuery({
    enabled: !!tenantId,
    queryKey: ["admin-pages-trash-count", tenantId],
    queryFn: async () => {
      const { count, error } = await supabase
        .from("pages")
        .select("id", { count: "exact", head: true })
        .eq("tenant_id", tenantId!)
        .not("deleted_at", "is", null);
      if (error) throw error;
      return count ?? 0;
    },
  });

  // Unfiltered row count for the current view — distinguishes "view is empty"
  // from "filters excluded everything". W koszu to dokładnie zapytanie licznika
  // zakładki (tenant + `deleted_at` nie-null), więc bierzemy `trashCount`
  // zamiast drugiego, identycznego HEAD-a przy każdym wejściu i odświeżeniu.
  const { data: activeCount } = useQuery({
    enabled: !!tenantId && view === "active",
    queryKey: ["admin-pages-view-count", tenantId, "active"],
    queryFn: async () => {
      const { count, error } = await supabase
        .from("pages")
        .select("id", { count: "exact", head: true })
        .eq("tenant_id", tenantId!)
        .is("deleted_at", null);
      if (error) throw error;
      return count ?? 0;
    },
  });
  const viewCount = view === "trash" ? trashCount : activeCount;

  const reading = useSettings<Reading>("reading", READING_DEFAULTS);
  const readingData = reading.query.data;
  const currentHome =
    readingData?.homepage_mode === "static_page" ? (readingData.homepage_page_slug ?? "") : "";

  // Zapis niesie CAŁĄ sekcję „reading”, scaloną na wierzchu wiersza w bazie.
  // Bez wczytanych ustawień (w locie albo po błędzie zapytania) byłyby to
  // wartości domyślne: klik nadpisywał liczbę wpisów na stronie i przywracał
  // widoczność dla wyszukiwarek witrynie celowo ukrytej. Dlatego przycisk
  // czeka na dane, a zapis startuje wyłącznie od wczytanego stanu.
  const setAsHome = async (current: Reading, slug: string, title: string) => {
    const next: Reading = {
      ...current,
      homepage_mode: "static_page",
      homepage_page_slug: slug,
    };
    try {
      await reading.save.mutateAsync(next);
      toast.success(t("admin.list.homeSet", { title: title || slug }));
    } catch (e) {
      toastError(e, "save");
    }
  };

  const isTrash = view === "trash";

  const coverageOf = (p: { title_pl: string | null; title_en: string | null }) => ({
    pl: !!(p.title_pl && p.title_pl.trim()),
    en: !!(p.title_en && p.title_en.trim()),
  });

  const pagedPages = useMemo(() => pagesResult?.rows ?? [], [pagesResult]);
  const total = pagesResult?.count ?? 0;
  const allIds = useMemo(() => pagedPages.map((p) => p.id), [pagedPages]);
  // Gdy kosz, przywrócenie albo trwałe usunięcie zabierze ostatnie wiersze
  // ostatniej strony, lista dalej pytała o zakres poza zbiorem: pusta tabela,
  // a paginacja (która sama przycina numer) pokazywała „51-100 z 100” przy
  // wyłączonej strzałce „dalej” - bez drogi do wierszy. Cofamy na ostatnią
  // istniejącą stronę, licząc ją z licznika serwera.
  const lastPage = Math.max(1, Math.ceil(total / pageSize));
  useEffect(() => {
    if (pagesResult && page > lastPage) setPage(lastPage);
  }, [pagesResult, page, lastPage]);
  useEffect(() => {
    setPage(1);
  }, [
    view,
    searchDebounced,
    statusFilter,
    langFilter,
    authorFilter,
    topicFilter,
    trashFrom,
    trashTo,
    pageSize,
  ]);
  const allSelected = allIds.length > 0 && allIds.every((id) => selected.has(id));
  const someSelected = selected.size > 0 && !allSelected;

  const toggleOne = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  const toggleAll = () => setSelected(allSelected ? new Set() : new Set(allIds));
  const clear = () => setSelected(new Set());
  // Wiersz, który operacja pojedyncza zabrała z widoku, nie może zostać
  // w zaznaczeniu: pasek dalej liczył go do „Zaznaczono: N”, a akcja zbiorcza
  // wysyłała jego id. W koszu „przywróć jeden, potem usuń trwale zaznaczone”
  // kasowało nieodwracalnie stronę, która właśnie wróciła na listę.
  const unselect = (id: string) =>
    setSelected((prev) => {
      if (!prev.has(id)) return prev;
      const next = new Set(prev);
      next.delete(id);
      return next;
    });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["admin-pages"] });
    qc.invalidateQueries({ queryKey: ["admin-pages-trash-count"] });
    qc.invalidateQueries({ queryKey: ["admin-pages-view-count"] });
    // Liczniki zakładek tematów (TopicFilter) to osobny klucz - bez niego
    // „Wszystkie (10)” zostawało po przeniesieniu strony do kosza.
    qc.invalidateQueries({ queryKey: ["admin-pages-topic-slugs"] });
  };

  const del = (id: string, title: string) => {
    setConfirmState({
      title: "Przenieść do kosza?",
      description: `Strona "${title}" zostanie przeniesiona do kosza. Możesz ją później przywrócić.`,
      confirmLabel: "Przenieś do kosza",
      destructive: true,
      onConfirm: async () => {
        try {
          await del$({ data: { id } });
          toast.success(t("admin.bulkResult.trashedOne"));
          unselect(id);
          invalidate();
        } catch (e) {
          toast.error(e instanceof Error ? e.message : String(e));
        }
      },
    });
  };

  const onBulkDelete = () => {
    const ids = [...selected];
    setConfirmState({
      title: `Przenieść do kosza ${ids.length} stron?`,
      description: "Zaznaczone strony zostaną przeniesione do kosza.",
      confirmLabel: "Przenieś do kosza",
      destructive: true,
      onConfirm: async () => {
        try {
          const res = await bulkDel$({ data: { ids } });
          toastBulkResult(t, res, "admin.bulkResult.trashed");
          clear();
          invalidate();
        } catch (e) {
          toast.error(e instanceof Error ? e.message : String(e));
        }
      },
    });
  };

  const onBulkStatus = async (status: BulkStatus) => {
    // Pages keep the simple lifecycle - the review status applies to posts only.
    if (status === "pending_review") return;
    try {
      const ids = [...selected];
      const res = await bulkUpd$({ data: { ids, status } });
      toastBulkResult(t, res, "admin.bulkResult.updated");
      // Strona testowa publikuje się wyłącznie z noindex (lib/content/testPages.ts).
      if (res.noindexForced) {
        toast.info(t("admin.bulkResult.testNoindexForced", { count: res.noindexForced }));
      }
      clear();
      invalidate();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const restoreOne = (id: string, title: string) => {
    setConfirmState({
      title: "Przywrócić stronę?",
      description: `"${title}" zostanie przywrócona z kosza.`,
      confirmLabel: "Przywróć",
      onConfirm: async () => {
        try {
          const res = await restore$({ data: { ids: [id] } });
          if (toastBulkResult(t, res, "admin.bulkResult.restoredOne")) unselect(id);
          invalidate();
        } catch (e) {
          toast.error(e instanceof Error ? e.message : String(e));
        }
      },
    });
  };
  const purgeOne = (id: string, title: string) => {
    setConfirmState({
      title: "Usunąć trwale?",
      description: `"${title}" zostanie nieodwracalnie usunięta. Tej operacji nie można cofnąć.`,
      confirmLabel: "Usuń trwale",
      destructive: true,
      onConfirm: async () => {
        try {
          const res = await purge$({ data: { ids: [id] } });
          if (toastBulkResult(t, res, "admin.bulkResult.purgedOne")) unselect(id);
          invalidate();
        } catch (e) {
          toast.error(e instanceof Error ? e.message : String(e));
        }
      },
    });
  };
  const onBulkRestore = () => {
    const ids = [...selected];
    setConfirmState({
      title: `Przywrócić ${ids.length} stron?`,
      description: "Zaznaczone strony zostaną przywrócone z kosza.",
      confirmLabel: "Przywróć",
      onConfirm: async () => {
        try {
          const res = await restore$({ data: { ids } });
          toastBulkResult(t, res, "admin.bulkResult.restored");
          clear();
          invalidate();
        } catch (e) {
          toast.error(e instanceof Error ? e.message : String(e));
        }
      },
    });
  };
  const onBulkPurge = () => {
    const ids = [...selected];
    setConfirmState({
      title: `Usunąć trwale ${ids.length} stron?`,
      description:
        "Zaznaczone strony zostaną nieodwracalnie usunięte. Tej operacji nie można cofnąć.",
      confirmLabel: "Usuń trwale",
      destructive: true,
      onConfirm: async () => {
        try {
          const res = await purge$({ data: { ids } });
          toastBulkResult(t, res, "admin.bulkResult.purged");
          clear();
          invalidate();
        } catch (e) {
          toast.error(e instanceof Error ? e.message : String(e));
        }
      },
    });
  };

  // Filtr językowy z toolbara steruje językiem wyświetlanych tytułów i wersją,
  // w której otwiera się edytor. Bez filtra - język UI.
  const viewLang: "pl" | "en" =
    langFilter === "has_en" || langFilter === "en_only"
      ? "en"
      : langFilter === "has_pl" || langFilter === "pl_only"
        ? "pl"
        : lang.startsWith("en")
          ? "en"
          : "pl";
  const titleOf = (p: { title_pl: string | null; title_en: string | null; slug: string }) =>
    (viewLang === "en" ? p.title_en : p.title_pl) || p.slug;

  const homeActionLabel = (p: { status: string; slug: string }) =>
    p.status !== "published"
      ? t("admin.list.homeNeedsPublish")
      : currentHome === p.slug
        ? t("admin.list.alreadyHome")
        : t("admin.list.setHome");
  const listFailed = Boolean(listError) && !pagesResult;

  return (
    <>
      <AdminPageHeader
        title={t("admin.pages.title")}
        description={listFailed ? undefined : t("admin.pages.total", { count: total })}
        actions={
          <>
            <WordPressImportDialog
              trigger={
                <Button variant="outline">
                  <Download aria-hidden="true" />
                  {t("admin.pages.importWp")}
                </Button>
              }
            />
            <Button asChild>
              <Link to="/admin/pages/new">
                <Plus aria-hidden="true" />
                {t("admin.pages.new")}
              </Link>
            </Button>
          </>
        }
      />

      <Tabs
        value={view}
        onValueChange={(v) => {
          setView(v as View);
          clear();
        }}
        className="mb-3"
      >
        <TabsList className="w-auto">
          <TabsTrigger value="active">{t("admin.list.tabs.all")}</TabsTrigger>
          <TabsTrigger value="trash">
            {t("admin.list.tabs.trash")}
            {typeof trashCount === "number" && trashCount > 0 ? ` (${trashCount})` : ""}
          </TabsTrigger>
        </TabsList>
      </Tabs>

      <AdminListToolbar
        search={search}
        onSearch={setSearch}
        searchPlaceholder={t("admin.list.searchPages")}
        status={statusFilter}
        onStatus={setStatusFilter}
        hideStatus={isTrash}
        lang={langFilter}
        onLang={setLangFilter}
        author={authorFilter}
        onAuthor={setAuthorFilter}
        authors={authorsQ.data ?? []}
        resultsCount={total}
        totalCount={viewCount}
        extraRight={
          <div className="flex flex-wrap items-center gap-2">
            {isTrash ? (
              <>
                <label htmlFor={trashFromId} className="text-muted-foreground">
                  {t("admin.list.deletedFrom")}
                </label>
                <DateInput
                  id={trashFromId}
                  type="date"
                  value={trashFrom}
                  onChange={(e) => setTrashFrom(e.target.value)}
                  className="w-36"
                />
                <label htmlFor={trashToId} className="text-muted-foreground">
                  {t("admin.list.deletedTo")}
                </label>
                <DateInput
                  id={trashToId}
                  type="date"
                  value={trashTo}
                  onChange={(e) => setTrashTo(e.target.value)}
                  className="w-36"
                />
              </>
            ) : null}
            <TopicFilter
              tenantId={tenantId}
              view={view}
              value={topicFilter}
              onChange={(next) => {
                setTopicFilter(next);
                clear();
              }}
              lang={lang}
            />
          </div>
        }
      />

      <div className="overflow-hidden rounded-lg border border-border bg-card">
        {isTrash ? (
          selected.size > 0 ? (
            <div className="flex flex-wrap items-center gap-2 border-b border-border bg-muted/30 p-2 text-xs">
              <span className="px-2">
                {t("admin.list.selected")}: {selected.size}
              </span>
              <Button variant="outline" onClick={onBulkRestore}>
                <Undo2 aria-hidden="true" /> {t("admin.list.restore")}
              </Button>
              <Button variant="destructive" onClick={onBulkPurge}>
                <Trash2 aria-hidden="true" /> {t("admin.list.purge")}
              </Button>
              <Button
                size="icon"
                variant="ghost"
                onClick={clear}
                className="ml-auto"
                aria-label={t("admin.list.clear")}
                title={t("admin.list.clear")}
              >
                <X aria-hidden="true" />
              </Button>
            </div>
          ) : null
        ) : (
          <BulkActionsBar
            count={selected.size}
            onClear={clear}
            onApplyStatus={onBulkStatus}
            onDelete={onBulkDelete}
          />
        )}
        {isLoading ? (
          <div role="status" aria-label={t("admin.loading")} className="space-y-2 p-2">
            {[0, 1, 2, 3, 4].map((row) => (
              <Skeleton key={row} className="h-9 w-full" />
            ))}
          </div>
        ) : listFailed ? (
          // Błąd odczytu to nie pustka: „Brak stron” / „Brak wyników dla
          // filtrów” mówiły redakcji, że stron nie ma albo filtr je wyciął.
          <AdminLoadError
            message={listError?.message}
            onRetry={() => void refetch()}
            retrying={isFetching}
          />
        ) : !total ? (
          <div className="flex flex-col items-center gap-3 p-10 text-center text-muted-foreground">
            <p className="m-0">
              {viewCount
                ? t("admin.list.noResults")
                : isTrash
                  ? t("admin.list.trashEmpty")
                  : t("admin.pages.empty")}
            </p>
            {!viewCount && !isTrash ? (
              <Button asChild variant="outline">
                <Link to="/admin/pages/new">{t("admin.pages.new")}</Link>
              </Button>
            ) : null}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr>
                  <th className="p-2 w-8">
                    <Checkbox
                      checked={allSelected ? true : someSelected ? "indeterminate" : false}
                      onCheckedChange={toggleAll}
                      aria-label={t("admin.list.selectAll")}
                    />
                  </th>
                  <th className="text-left p-2">{t("admin.posts.titleCol")}</th>
                  <th className="text-left p-2 w-[140px] hidden lg:table-cell">
                    {t("admin.pages.topic")}
                  </th>
                  <th className="text-left p-2 w-[110px]">{t("admin.list.lang.col")}</th>
                  <th className="text-left p-2 w-[120px]">{t("admin.list.author.col")}</th>
                  <th className="text-left p-2 w-[110px]">{t("admin.posts.status")}</th>
                  <th className="text-left p-2 w-[150px] hidden md:table-cell">
                    {isTrash ? t("admin.list.deletedAt") : t("admin.posts.updated")}
                  </th>
                  <th className="w-[110px] p-2">
                    <span className="sr-only">{t("admin.list.actions")}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {pagedPages.map((p) => {
                  const cov = coverageOf(p);
                  const author = p.author_id ? authorMap.get(p.author_id) : null;
                  return (
                    <tr
                      key={p.id}
                      className={`border-t border-border hover:bg-muted/20 ${selected.has(p.id) ? "bg-muted/30" : ""}`}
                    >
                      <td className="p-2">
                        <Checkbox
                          checked={selected.has(p.id)}
                          onCheckedChange={() => toggleOne(p.id)}
                          aria-label={t("admin.list.select")}
                        />
                      </td>
                      <td className="p-2">
                        <div className="flex items-center gap-2">
                          {isTrash ? (
                            <div className="font-medium text-[13px] truncate max-w-[360px]">
                              {(viewLang === "en" ? p.title_en : p.title_pl) ||
                                (viewLang === "en" ? p.title_pl : p.title_en) || (
                                  <span className="italic text-muted-foreground">
                                    - {t("admin.list.untitled")} -
                                  </span>
                                )}
                            </div>
                          ) : (
                            <Link
                              to="/admin/pages/$slug"
                              params={{ slug: p.slug }}
                              search={{ lang: viewLang }}
                              className="max-w-[360px] truncate text-[13px] font-medium text-foreground underline-offset-2 hover:text-brand-ink hover:underline dark:hover:text-brand"
                            >
                              {(viewLang === "en" ? p.title_en : p.title_pl) ||
                                (viewLang === "en" ? p.title_pl : p.title_en) || (
                                  <span className="italic text-muted-foreground">
                                    - {t("admin.list.untitled")} -
                                  </span>
                                )}
                            </Link>
                          )}
                          {!isTrash && isCodePage(p.slug) && (
                            <Badge
                              variant="secondary"
                              className="shrink-0 gap-1 px-1.5 text-[10px] leading-none"
                              title={t("admin.pages.codePage.hint")}
                            >
                              <Code2 className="size-3 shrink-0" aria-hidden="true" />
                              {t("admin.pages.codePage.badge")}
                            </Badge>
                          )}
                          {!isTrash && currentHome === p.slug && (
                            <Badge
                              variant="outline"
                              className="shrink-0 gap-1 px-1.5 text-[10px] leading-none"
                            >
                              <Home className="size-3 shrink-0" aria-hidden="true" />{" "}
                              {t("admin.list.home")}
                            </Badge>
                          )}
                        </div>
                        {isTrash ? (
                          <div className="max-w-[360px] truncate text-[11px] text-muted-foreground">
                            /{p.slug}
                          </div>
                        ) : (
                          <Link
                            to="/admin/pages/$slug"
                            params={{ slug: p.slug }}
                            search={{ lang: viewLang }}
                            className="block max-w-[360px] truncate text-[11px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                          >
                            /{p.slug}
                          </Link>
                        )}
                      </td>
                      <td className="p-2 hidden lg:table-cell">
                        <Badge
                          variant="outline"
                          className="px-1.5 text-[10px] font-normal leading-none"
                        >
                          {topicLabel(topicForSlug(p.slug), lang)}
                        </Badge>
                      </td>
                      <td className="p-2">
                        <LangCoverageBadges
                          pl={cov.pl}
                          en={cov.en}
                          missingTitlePl={t("admin.list.lang.missingPl")}
                          missingTitleEn={t("admin.list.lang.missingEn")}
                        />
                      </td>
                      <td
                        className="p-2 text-muted-foreground truncate max-w-[140px]"
                        title={authorLabel(author)}
                      >
                        {authorLabel(author)}
                      </td>
                      <td className="p-2">
                        <StatusBadge status={p.status} label={t(`admin.status.${p.status}`)} />
                      </td>
                      <td className="p-2 hidden md:table-cell text-muted-foreground text-[11px] tabular-nums">
                        {new Date(
                          isTrash && p.deleted_at ? p.deleted_at : p.updated_at,
                        ).toLocaleString(lang)}
                      </td>
                      <td className="p-2 text-right">
                        <div className="flex justify-end gap-0.5">
                          {isTrash ? (
                            <>
                              <Button
                                size="icon"
                                variant="ghost"
                                title={t("admin.list.restore")}
                                aria-label={t("admin.list.restore")}
                                onClick={() => restoreOne(p.id, titleOf(p))}
                              >
                                <Undo2 aria-hidden="true" />
                              </Button>
                              <Button
                                size="icon"
                                variant="ghost"
                                className="text-destructive"
                                title={t("admin.list.purge")}
                                aria-label={t("admin.list.purge")}
                                onClick={() => purgeOne(p.id, titleOf(p))}
                              >
                                <Trash2 aria-hidden="true" />
                              </Button>
                            </>
                          ) : (
                            <>
                              <Button
                                size="icon"
                                variant="ghost"
                                className={currentHome === p.slug ? "text-primary" : undefined}
                                disabled={
                                  !readingData ||
                                  currentHome === p.slug ||
                                  reading.save.isPending ||
                                  p.status !== "published"
                                }
                                title={homeActionLabel(p)}
                                aria-label={homeActionLabel(p)}
                                onClick={() =>
                                  readingData &&
                                  setAsHome(
                                    readingData,
                                    p.slug,
                                    (viewLang === "en" ? p.title_en : p.title_pl) ?? p.slug,
                                  )
                                }
                              >
                                <Home aria-hidden="true" />
                              </Button>
                              <Button asChild size="icon" variant="ghost">
                                <Link
                                  to="/admin/pages/$slug"
                                  params={{ slug: p.slug }}
                                  search={{ lang: viewLang }}
                                  title={t("admin.list.edit")}
                                  aria-label={t("admin.list.edit")}
                                >
                                  <Pencil aria-hidden="true" />
                                </Link>
                              </Button>
                              <Button
                                size="icon"
                                variant="ghost"
                                className="text-destructive"
                                title={t("admin.list.toTrash")}
                                aria-label={t("admin.list.toTrash")}
                                onClick={() => del(p.id, titleOf(p))}
                              >
                                <Trash2 aria-hidden="true" />
                              </Button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {!isLoading && !listFailed && total > 0 ? (
          <AdminPagination
            page={page}
            pageSize={pageSize}
            total={total}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
          />
        ) : null}
      </div>

      <ConfirmDialog
        state={confirmState}
        onOpenChange={(o) => {
          if (!o) setConfirmState(null);
        }}
      />
    </>
  );
}
