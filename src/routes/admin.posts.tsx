import { adminPageHead } from "@/lib/adminPageHead";
import { DateInput } from "@/components/ui/date-input";
import { createFileRoute, Link, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { useState, useMemo, useEffect, useId } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient, keepPreviousData } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Plus, Pencil, Trash2, Undo2, X, AlertTriangle, Copy } from "@/lib/lucide-shim";
import { CalendarDays } from "lucide-react";
import {
  deletePost,
  duplicatePost,
  bulkDeletePosts,
  bulkUpdatePosts,
  restorePosts,
  purgePosts,
} from "@/lib/content.functions";
import { bulkMigratePostsToBlocks } from "@/lib/posts-migrate.functions";
import { toastBulkResult } from "@/lib/admin/bulkToast";
import { toast } from "sonner";
import { BulkActionsBar, type BulkStatus } from "@/components/admin/BulkActionsBar";
import { ConfirmDialog, type ConfirmState } from "@/components/admin/ConfirmDialog";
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
import {
  POSTS_LIST_COLUMNS,
  POSTS_LIST_INVALIDATE_KEYS,
  PARITY_GAP_FILTERS,
  applyDeletedScope,
  applyMissingEnCountFilters,
  applyPostsListFilters,
  authorMapOf,
  authorOf,
  bulkStatusesFor,
  coverageOf,
  dialogTitleOf,
  emptyStateKey,
  filtersSignature,
  postsListQueryKey,
  rowTimestampOf,
  rowTitleOf,
  scheduledPublishAt,
  selectAllState,
  showsPostsList,
  shouldShowParityGap,
  toggleAllSelected,
  toggleSelected,
  viewLangFor,
  type PostsListFilters,
  type PostsListView,
} from "@/components/admin/post-editor/lib/postsListQuery";
import {
  confirmPurgeMany,
  confirmPurgeOne,
  confirmRestoreMany,
  confirmRestoreOne,
  confirmTrashMany,
  confirmTrashOne,
} from "@/components/admin/post-editor/lib/postsListDialogs";

export const Route = createFileRoute("/admin/posts")({
  head: () =>
    adminPageHead(
      "Wpisy",
      "Artykuły redakcji: statusy, wersje językowe, terminy publikacji i kosz.",
    ),
  component: PostsLayout,
});

function PostsLayout() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  if (!showsPostsList(path)) return <Outlet />;
  return <PostsList />;
}

function PostsList() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language ?? "pl";
  const qc = useQueryClient();
  const { tenantId, isAdmin } = useAuth();
  const del$ = useServerFn(deletePost);
  const bulkDel$ = useServerFn(bulkDeletePosts);
  const bulkUpd$ = useServerFn(bulkUpdatePosts);
  const restore$ = useServerFn(restorePosts);
  const purge$ = useServerFn(purgePosts);
  const duplicate$ = useServerFn(duplicatePost);
  const navigate = useNavigate();
  const migrate$ = useServerFn(bulkMigratePostsToBlocks);
  const [view, setView] = useState<PostsListView>("active");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [langFilter, setLangFilter] = useState<LangFilter>("all");
  const [authorFilter, setAuthorFilter] = useState<string>("all");
  const [trashFrom, setTrashFrom] = useState("");
  const [trashTo, setTrashTo] = useState("");
  const trashFromId = useId();
  const trashToId = useId();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  // Debounce the search box so server-side filtering fires per pause, not per
  // keystroke.
  const [searchDebounced, setSearchDebounced] = useState("");
  useEffect(() => {
    const id = setTimeout(() => setSearchDebounced(search), 250);
    return () => clearTimeout(id);
  }, [search]);

  const authorsQ = useTenantAuthors(tenantId);
  const authorMap = useMemo(() => authorMapOf(authorsQ.data), [authorsQ.data]);

  // Cały stan filtrów w jednym obiekcie - ten sam kształt czyta klucz cache
  // i budowniczy zapytania, więc nie da się dołożyć filtra bez dołożenia go
  // do klucza (a więc bez odświeżenia listy).
  const filters: PostsListFilters = useMemo(
    () => ({
      view,
      search: searchDebounced,
      status: statusFilter,
      lang: langFilter,
      author: authorFilter,
      trashFrom,
      trashTo,
      page,
      pageSize,
    }),
    [
      view,
      searchDebounced,
      statusFilter,
      langFilter,
      authorFilter,
      trashFrom,
      trashTo,
      page,
      pageSize,
    ],
  );

  const {
    data: postsResult,
    isLoading,
    isError,
    isFetching,
    refetch,
  } = useQuery({
    enabled: !!tenantId,
    placeholderData: keepPreviousData,
    queryKey: postsListQueryKey(tenantId, filters),
    queryFn: async () => {
      // Opportunistic tick: flip due scheduled posts to published even when
      // pg_cron is unavailable (local/dev). Harmless no-op otherwise.
      await supabase.rpc("publish_due_posts").then(
        () => undefined,
        () => undefined,
      );
      const q = applyPostsListFilters(
        supabase
          .from("posts")
          .select(POSTS_LIST_COLUMNS, { count: "exact" })
          .eq("tenant_id", tenantId!),
        filters,
      );
      const { data, count, error } = await q;
      if (error) throw error;
      return { rows: data ?? [], count: count ?? 0 };
    },
  });

  const { data: trashCount } = useQuery({
    enabled: !!tenantId,
    queryKey: ["admin-posts-trash-count", tenantId],
    queryFn: async () => {
      const { count, error } = await applyDeletedScope(
        supabase
          .from("posts")
          .select("id", { count: "exact", head: true })
          .eq("tenant_id", tenantId!),
        "trash",
      );
      if (error) throw error;
      return count ?? 0;
    },
  });

  // Parytet PL/EN: liczba OPUBLIKOWANYCH wpisów bez wersji EN (tytuł pusty).
  // Dwujęzyczność to strategiczny wyróżnik - licznik trzyma dryf parytetu na
  // widoku, a klik przełącza listę na te wpisy (statusFilter + langFilter).
  const { data: missingEnCount } = useQuery({
    enabled: !!tenantId,
    queryKey: ["admin-posts-missing-en-count", tenantId],
    queryFn: async () => {
      const { count, error } = await applyMissingEnCountFilters(
        supabase
          .from("posts")
          .select("id", { count: "exact", head: true })
          .eq("tenant_id", tenantId!),
      );
      if (error) throw error;
      return count ?? 0;
    },
  });

  // Unfiltered row count for the current view — distinguishes "view is empty"
  // from "filters excluded everything" now that the paginated result no longer
  // holds the full set.
  const { data: viewCount } = useQuery({
    enabled: !!tenantId,
    queryKey: ["admin-posts-view-count", tenantId, view],
    queryFn: async () => {
      const { count, error } = await applyDeletedScope(
        supabase
          .from("posts")
          .select("id", { count: "exact", head: true })
          .eq("tenant_id", tenantId!),
        view,
      );
      if (error) throw error;
      return count ?? 0;
    },
  });

  const isTrash = view === "trash";

  // Rows + total now come straight from the server (filtered + paginated).
  const pagedPosts = useMemo(() => postsResult?.rows ?? [], [postsResult]);
  const total = postsResult?.count ?? 0;
  const allIds = useMemo(() => pagedPosts.map((p) => p.id), [pagedPosts]);
  // Zmiana KTÓREGOKOLWIEK filtra cofa listę na stronę 1 - patrz
  // `filtersSignature`. Numer strony świadomie nie wchodzi do podpisu.
  const filtersKey = filtersSignature(filters);
  useEffect(() => {
    setPage(1);
  }, [filtersKey]);
  const toggleOne = (id: string) => setSelected((prev) => toggleSelected(prev, id));
  const toggleAll = () => setSelected((prev) => toggleAllSelected(allIds, prev));
  const clear = () => setSelected(new Set());

  const invalidate = () => {
    for (const queryKey of POSTS_LIST_INVALIDATE_KEYS) qc.invalidateQueries({ queryKey });
  };

  // Widoczny język listy zależy od filtra językowego: gdy użytkownik wybierze
  // "Angielski" / "Tylko EN", tytuły oraz otwierana wersja edytora przełączają
  // się na EN. Analogicznie dla PL. Bez filtra - język UI.
  const viewLang = viewLangFor(langFilter, lang);

  // Duplikat -> szkic-kopia; od razu otwieramy edytor kopii (skraca pętlę
  // "powiel i popraw" dla powtarzalnych formatów).
  const [duplicating, setDuplicating] = useState<string | null>(null);
  const duplicateOne = async (id: string) => {
    if (duplicating) return;
    setDuplicating(id);
    try {
      const created = await duplicate$({ data: { id } });
      toast.success(t("admin.list.duplicated"));
      invalidate();
      void navigate({ to: "/admin/posts/$slug", params: { slug: created.slug } });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setDuplicating(null);
    }
  };

  const del = (id: string, title: string) => {
    setConfirmState({
      ...confirmTrashOne(title),
      onConfirm: async () => {
        try {
          await del$({ data: { id } });
          toast.success(t("admin.bulkResult.trashedOne"));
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
      ...confirmTrashMany(ids.length),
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
    try {
      const ids = [...selected];
      const res = await bulkUpd$({ data: { ids, status } });
      toastBulkResult(t, res, "admin.bulkResult.updated");
      clear();
      invalidate();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const restoreOne = (id: string, title: string) => {
    setConfirmState({
      ...confirmRestoreOne(title),
      onConfirm: async () => {
        try {
          const res = await restore$({ data: { ids: [id] } });
          toastBulkResult(t, res, "admin.bulkResult.restoredOne");
          invalidate();
        } catch (e) {
          toast.error(e instanceof Error ? e.message : String(e));
        }
      },
    });
  };
  const purgeOne = (id: string, title: string) => {
    setConfirmState({
      ...confirmPurgeOne(title),
      onConfirm: async () => {
        try {
          const res = await purge$({ data: { ids: [id] } });
          toastBulkResult(t, res, "admin.bulkResult.purgedOne");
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
      ...confirmRestoreMany(ids.length),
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
  const onBulkMigrate = async () => {
    const ids = [...selected];
    if (!ids.length) return;
    try {
      const res = await migrate$({ data: { ids } });
      toast.success(t("admin.bulkResult.migrated", { migrated: res.migrated, total: res.total }));
      clear();
      invalidate();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };
  const onBulkPurge = () => {
    const ids = [...selected];
    setConfirmState({
      ...confirmPurgeMany(ids.length),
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

  return (
    <>
      <AdminPageHeader
        title={t("admin.posts.title")}
        description={isError ? undefined : t("admin.posts.total", { count: total })}
        actions={
          <>
            <Button asChild variant="outline">
              <Link to="/admin/import-wordpress">{t("admin.posts.import_wp")}</Link>
            </Button>
            <Button asChild variant="outline">
              <Link to="/admin/posts/calendar">
                <CalendarDays aria-hidden="true" />
                {t("admin.calendar.title")}
              </Link>
            </Button>
            <Button asChild>
              <Link to="/admin/posts/new">
                <Plus aria-hidden="true" />
                {t("admin.posts.new")}
              </Link>
            </Button>
          </>
        }
      />

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <Tabs
          value={view}
          onValueChange={(v) => {
            setView(v as PostsListView);
            clear();
          }}
        >
          <TabsList className="w-auto">
            <TabsTrigger value="active">{t("admin.list.tabs.all")}</TabsTrigger>
            <TabsTrigger value="trash">
              {t("admin.list.tabs.trash")}
              {typeof trashCount === "number" && trashCount > 0 ? ` (${trashCount})` : ""}
            </TabsTrigger>
          </TabsList>
        </Tabs>

        {shouldShowParityGap(view, missingEnCount) && (
          <button
            type="button"
            onClick={() => {
              setStatusFilter(PARITY_GAP_FILTERS.status);
              setLangFilter(PARITY_GAP_FILTERS.lang);
              setPage(PARITY_GAP_FILTERS.page);
            }}
            className="inline-flex min-h-(--form-field-height) items-center gap-2 rounded-md border border-brand/40 bg-brand/10 px-3 py-1 text-left text-xs leading-snug text-brand-ink transition-colors hover:bg-brand/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand dark:text-brand"
          >
            <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
            <span>
              {t("admin.list.enParityGap", {
                count: missingEnCount,
              })}
            </span>
            <span className="font-medium underline underline-offset-2">
              {t("admin.list.enParityShow")}
            </span>
          </button>
        )}
      </div>

      <AdminListToolbar
        search={search}
        onSearch={setSearch}
        searchPlaceholder={t("admin.list.searchPosts")}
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
          isTrash ? (
            <div className="flex flex-wrap items-center gap-2">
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
            </div>
          ) : undefined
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
            onMigrateToBlocks={onBulkMigrate}
            statuses={bulkStatusesFor(isAdmin)}
          />
        )}
        {isLoading ? (
          <div role="status" aria-label={t("admin.loading")} className="space-y-2 p-2">
            {[0, 1, 2, 3, 4].map((row) => (
              <Skeleton key={row} className="h-9 w-full" />
            ))}
          </div>
        ) : isError ? (
          <AdminLoadError onRetry={() => void refetch()} retrying={isFetching} />
        ) : !total ? (
          <div className="flex flex-col items-center gap-3 p-10 text-center text-muted-foreground">
            <p className="m-0">{t(emptyStateKey(view, viewCount))}</p>
            {emptyStateKey(view, viewCount) === "admin.posts.empty" ? (
              <Button asChild variant="outline">
                <Link to="/admin/posts/new">{t("admin.posts.new")}</Link>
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
                      checked={selectAllState(allIds, selected)}
                      onCheckedChange={toggleAll}
                      aria-label={t("admin.list.selectAll")}
                    />
                  </th>
                  <th className="text-left p-2">{t("admin.posts.titleCol")}</th>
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
                {pagedPosts.map((p) => {
                  const cov = coverageOf(p);
                  const author = authorOf(p, authorMap);
                  const scheduledAt = scheduledPublishAt(p);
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
                        {isTrash ? (
                          <>
                            <div className="font-medium text-[13px] truncate max-w-[420px]">
                              {rowTitleOf(p, viewLang) ?? (
                                <span className="italic text-muted-foreground">
                                  - {t("admin.list.untitled")} -
                                </span>
                              )}
                            </div>
                            <div className="max-w-[420px] truncate text-[11px] text-muted-foreground">
                              /{p.slug}
                            </div>
                          </>
                        ) : (
                          <Link
                            to="/admin/posts/$slug"
                            params={{ slug: p.slug }}
                            search={{ lang: viewLang }}
                            className="block group"
                          >
                            <div className="max-w-[420px] truncate text-[13px] font-medium text-foreground underline-offset-2 group-hover:text-brand-ink group-hover:underline dark:group-hover:text-brand">
                              {rowTitleOf(p, viewLang) ?? (
                                <span className="italic text-muted-foreground">
                                  - {t("admin.list.untitled")} -
                                </span>
                              )}
                            </div>
                            <div className="max-w-[420px] truncate text-[11px] text-muted-foreground">
                              /{p.slug}
                            </div>
                          </Link>
                        )}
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
                        <StatusBadge
                          status={p.status}
                          label={t(`admin.status.${p.status}`)}
                          title={
                            scheduledAt
                              ? t("admin.workflow.scheduledFor", {
                                  date: new Date(scheduledAt).toLocaleString(lang),
                                })
                              : undefined
                          }
                        />
                        {scheduledAt ? (
                          <div className="mt-0.5 text-[10px] text-muted-foreground tabular-nums">
                            {new Date(scheduledAt).toLocaleString(lang)}
                          </div>
                        ) : null}
                      </td>
                      <td className="p-2 hidden md:table-cell text-muted-foreground text-[11px] tabular-nums">
                        {new Date(rowTimestampOf(p, view)).toLocaleString(lang)}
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
                                onClick={() => restoreOne(p.id, dialogTitleOf(p, viewLang))}
                              >
                                <Undo2 aria-hidden="true" />
                              </Button>
                              <Button
                                size="icon"
                                variant="ghost"
                                className="text-destructive"
                                title={t("admin.list.purge")}
                                aria-label={t("admin.list.purge")}
                                onClick={() => purgeOne(p.id, dialogTitleOf(p, viewLang))}
                              >
                                <Trash2 aria-hidden="true" />
                              </Button>
                            </>
                          ) : (
                            <>
                              <Button asChild size="icon" variant="ghost">
                                <Link
                                  to="/admin/posts/$slug"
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
                                title={t("admin.list.duplicate")}
                                aria-label={t("admin.list.duplicate")}
                                disabled={duplicating === p.id}
                                onClick={() => void duplicateOne(p.id)}
                              >
                                <Copy aria-hidden="true" />
                              </Button>
                              <Button
                                size="icon"
                                variant="ghost"
                                className="text-destructive"
                                title={t("admin.list.toTrash")}
                                aria-label={t("admin.list.toTrash")}
                                onClick={() => del(p.id, dialogTitleOf(p, viewLang))}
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
        {!isLoading && !isError && total > 0 ? (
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
