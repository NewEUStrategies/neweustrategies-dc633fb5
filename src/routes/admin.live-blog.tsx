// Admin route: zarządzanie wpisami Live Blog dla wybranego postu i bloku.
// URL: /admin/live-blog?postId=...&blockId=...&lang=pl
//
// Zamiast ręcznego wklejania UUID postu i "b_xxx" ID bloku (poprzednia wersja
// była konsolą deweloperską): wybór postu z listy i automatyczne wykrycie
// bloków typu "liveblog" w jego treści. Wpisy można też edytować, nie tylko
// przypinać/usuwać.
import { createFileRoute } from "@tanstack/react-router";
import { errorMessageOf } from "@/lib/errors/errorMessage";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { ensureI18n as ensureAdminMiscRoutesI18n } from "@/lib/i18n-admin-misc-routes";
import { AdminLoadError } from "@/components/admin/molecules/AdminLoadError";
import { AdminPageHeader } from "@/components/admin/shell/AdminPageHeader";
import { adminPageHead } from "@/lib/adminPageHead";
import { assertWritten } from "@/lib/content/confirmedWrite";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useRequiredTenant } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { sanitizeHtml } from "@/lib/sanitize";
import { adminToast } from "@/lib/adminToasts";

interface SearchParams {
  postId?: string;
  blockId?: string;
  lang?: "pl" | "en";
}

export const Route = createFileRoute("/admin/live-blog")({
  validateSearch: (s: Record<string, unknown>): SearchParams => ({
    postId: typeof s.postId === "string" ? s.postId : undefined,
    blockId: typeof s.blockId === "string" ? s.blockId : undefined,
    lang: s.lang === "en" ? "en" : "pl",
  }),
  component: LiveBlogAdmin,
  head: () => adminPageHead("Live blog", "Wpisy w relacjach na żywo."),
  errorComponent: ({ error }) => <div role="alert">{errorMessageOf(error)}</div>,
  // BEZ `notFoundComponent` - świadomie. Stał tu ekran „404", którego nic nie
  // mogło wywołać: trasa nie rzuca `notFound()`, a nieznany adres POD nią
  // (`/admin/live-blog/x`) router oddaje najgłębszej dopasowanej trasie Z
  // DZIEĆMI (`findGlobalNotFoundRouteId`), czyli layoutowi `/admin` - nigdy
  // liściowi.
});

interface EntryRow {
  id: string;
  post_id: string;
  block_id: string;
  lang: "pl" | "en";
  title: string | null;
  body_html: string;
  pinned: boolean;
  occurred_at: string;
}

interface PostOption {
  id: string;
  slug: string;
  title: string;
}

interface LiveBlogBlockOption {
  id: string;
  label: string;
}

/**
 * Znajdź bloki typu "liveblog" w dokumencie blocks_data postu (dowolny język).
 *
 * NUMER ZAPASOWEJ ETYKIETY JEST WSPÓLNY DLA CAŁEJ LISTY, nie per dokument
 * językowy. Licznik żył dawniej wewnątrz `scan`, więc blok bez tytułu, który
 * jest tylko w wersji EN, dostawał drugie „Live blog #1" obok polskiego -
 * dwie nieodróżnialne pozycje w liście wyboru bloku.
 */
function findLiveBlogBlocks(blocksData: unknown): LiveBlogBlockOption[] {
  const found: LiveBlogBlockOption[] = [];
  const seen = new Set<string>();
  const scan = (doc: unknown) => {
    if (!doc || typeof doc !== "object") return;
    const blocks = (doc as { blocks?: unknown }).blocks;
    if (!Array.isArray(blocks)) return;
    for (const b of blocks) {
      if (!b || typeof b !== "object") continue;
      const type = (b as { type?: unknown }).type;
      const id = (b as { id?: unknown }).id;
      if (type === "liveblog" && typeof id === "string" && !seen.has(id)) {
        seen.add(id);
        const data = (b as { data?: { title?: unknown } }).data;
        const title = typeof data?.title === "string" && data.title.trim() ? data.title.trim() : "";
        found.push({ id, label: title || `Live blog #${found.length + 1}` });
      }
    }
  };
  if (blocksData && typeof blocksData === "object") {
    const lb = blocksData as Record<string, unknown>;
    scan(lb.pl);
    scan(lb.en);
    // Płaski dokument (bez rozbicia na języki).
    if ("blocks" in lb) scan(lb);
  }
  return found;
}

function LiveBlogAdmin() {
  // Rejestracja słowników w chunku trasy (nie w entry) - patrz lib/i18n-*.
  ensureAdminMiscRoutesI18n();
  const { t, i18n } = useTranslation();
  const tenantId = useRequiredTenant();
  const qc = useQueryClient();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const lang: "pl" | "en" = search.lang ?? "pl";

  // Lista postów do wyboru (kolumny nie-gated - bez treści).
  const postsQuery = useQuery({
    queryKey: ["admin", "live-blog", "posts", tenantId],
    enabled: !!tenantId,
    queryFn: async (): Promise<PostOption[]> => {
      const { data, error } = await supabase
        .from("posts")
        .select("id, title_pl, title_en, slug")
        .eq("tenant_id", tenantId!)
        .is("deleted_at", null)
        .order("updated_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return (data ?? []).map((p) => ({
        id: p.id,
        slug: p.slug,
        title: p.title_pl || p.title_en || p.slug,
      }));
    },
  });

  const { data: posts = [], isSuccess: postsFetched } = postsQuery;
  const selectedPost = posts.find((p) => p.id === search.postId);
  const selectedSlug = selectedPost?.slug;

  // Bloki live-blog wybranego postu (przez SECURITY DEFINER RPC - blocks_data
  // jest niedostępne bezpośrednim selectem dla roli authenticated). RPC
  // przyjmuje slug postu.
  const blocksQuery = useQuery({
    queryKey: ["admin", "live-blog", "blocks", selectedSlug],
    enabled: !!selectedSlug,
    queryFn: async (): Promise<LiveBlogBlockOption[]> => {
      const { data, error } = await supabase.rpc("get_post_for_edit", {
        _slug: selectedSlug!,
      });
      if (error) throw error;
      const row = Array.isArray(data) ? data[0] : data;
      return findLiveBlogBlocks((row as { blocks_data?: unknown } | null)?.blocks_data);
    },
  });
  // Nieudany odczyt NIE rozstrzyga listy: „brak bloków" po błędzie czyściłby
  // `blockId` z adresu i podpowiadał dodanie bloku, który już jest w treści.
  const { data: blockOptions = [], isSuccess: blocksFetched } = blocksQuery;
  // LISTA BLOKÓW JEST ROZSTRZYGNIĘTA dopiero, gdy odczyt bloków WYBRANEGO
  // postu się zakończył - albo gdy lista postów dojechała i tego postu na niej
  // nie ma (nie ma czego czytać). Dawniej stało tu `isLoading` zapytania
  // bloków, a zapytanie WYŁĄCZONE (slug nieznany, bo lista postów jeszcze
  // leci) ma w TanStack Query v5 `isLoading === false`. Skutek: przy każdym
  // wejściu z deep-linku efekt niżej widział „zero bloków", czyścił `blockId`
  // z adresu i dopiero potem dojeżdżały bloki - post z jednym blokiem leczył
  // się auto-wyborem, a post z kilkoma tracił wskazany blok bez śladu.
  const blocksLoading = !(blocksFetched || (postsFetched && !selectedSlug));

  // Deep-link z edytora bloku niesie tylko blockId (edytor bloku nie zna id
  // postu). Po wczytaniu bloków wybranego postu: zachowany blockId spoza tego
  // postu czyścimy, a gdy blockId nie wybrano i post ma dokładnie jeden blok
  // live blog - wybieramy go automatycznie.
  useEffect(() => {
    if (!search.postId || blocksLoading) return;
    if (search.blockId && !blockOptions.some((b) => b.id === search.blockId)) {
      void navigate({ search: (p: SearchParams) => ({ ...p, blockId: undefined }) });
      return;
    }
    if (!search.blockId && blockOptions.length === 1) {
      const only = blockOptions[0].id;
      void navigate({ search: (p: SearchParams) => ({ ...p, blockId: only }) });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search.postId, search.blockId, blocksLoading, blockOptions]);

  // Odczyt i ZAPIS wpisów dopiero dla bloku POTWIERDZONEGO w treści postu.
  // Samo „oba identyfikatory są w adresie" nie wystarczało: po zmianie postu
  // w liście adres niesie przez chwilę nowy post ze STARYM blokiem, a
  // formularz publikacji był w tym oknie aktywny - „Opublikuj" zapisywał
  // wpis do pary (post, blok), której żadna relacja nie wyświetli.
  const blockConfirmed = blockOptions.some((b) => b.id === search.blockId);
  const enabled = !!search.postId && !!search.blockId && blockConfirmed;
  const entriesQuery = useQuery({
    queryKey: ["liveBlogEntries", search.postId, search.blockId, lang] as const,
    enabled,
    queryFn: async (): Promise<EntryRow[]> => {
      const { data, error } = await supabase
        .from("live_blog_entries")
        .select("id, post_id, block_id, lang, title, body_html, pinned, occurred_at")
        .eq("post_id", search.postId!)
        .eq("block_id", search.blockId!)
        .eq("lang", lang)
        .order("occurred_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as EntryRow[];
    },
  });

  const { data: entries = [], isLoading } = entriesQuery;
  const failedQuery = [postsQuery, blocksQuery, entriesQuery].find((q) => q.isError);

  const [draft, setDraft] = useState({ title: "", body_html: "", pinned: false });
  const [editing, setEditing] = useState<EntryRow | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);

  const selectedPostTitle = useMemo(() => selectedPost?.title ?? "", [selectedPost]);

  const refresh = () => qc.invalidateQueries({ queryKey: ["liveBlogEntries"] });

  const addEntry = async () => {
    if (!enabled) return toast.error(adminToast.error());
    if (!draft.body_html.trim()) return toast.error(adminToast.emptyContent());
    const { error } = await supabase.from("live_blog_entries").insert({
      tenant_id: tenantId,
      post_id: search.postId!,
      block_id: search.blockId!,
      lang,
      title: draft.title || null,
      body_html: draft.body_html,
      pinned: draft.pinned,
      occurred_at: new Date().toISOString(),
    });
    if (error) return toast.error(error.message);
    setDraft({ title: "", body_html: "", pinned: false });
    toast.success(adminToast.added());
    refresh();
  };

  const saveEdit = async () => {
    if (!editing) return;
    if (!editing.body_html.trim()) return toast.error(adminToast.emptyContent());
    // Zero zmienionych wierszy to odmowa bazy (cudzy wpis), nie zapis.
    try {
      assertWritten(
        await supabase
          .from("live_blog_entries")
          .update({ title: editing.title || null, body_html: editing.body_html })
          .eq("id", editing.id)
          .select("id"),
      );
    } catch (error) {
      return toast.error(errorMessageOf(error));
    }
    setEditing(null);
    toast.success(adminToast.saved());
    refresh();
  };

  const togglePin = async (e: EntryRow) => {
    try {
      assertWritten(
        await supabase
          .from("live_blog_entries")
          .update({ pinned: !e.pinned })
          .eq("id", e.id)
          .select("id"),
      );
    } catch (error) {
      return toast.error(errorMessageOf(error));
    }
    refresh();
  };

  const remove = async (id: string) => {
    try {
      assertWritten(await supabase.from("live_blog_entries").delete().eq("id", id).select("id"));
    } catch (error) {
      return toast.error(errorMessageOf(error));
    }
    toast.success(adminToast.deleted());
    refresh();
  };

  const setSearch = (patch: Partial<SearchParams>) =>
    navigate({ search: (p: SearchParams) => ({ ...p, ...patch }) });

  return (
    <div className="space-y-6">
      <AdminPageHeader
        className="mb-0"
        title={t("adminMiscRoutes.liveBlog.title")}
        description={t("adminMiscRoutes.liveBlog.intro")}
      />
      {failedQuery && (
        <AdminLoadError
          retrying={failedQuery.isFetching}
          onRetry={() => void failedQuery.refetch()}
        />
      )}

      <section className="space-y-3 rounded-md border bg-card p-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <Label htmlFor="live-blog-post">{t("adminMiscRoutes.liveBlog.post")}</Label>
            <Select
              value={search.postId ?? ""}
              // blockId celowo NIE jest czyszczony: deep-link z edytora bloku
              // niesie tylko blockId - walidacja/auto-wybór w efekcie powyżej.
              onValueChange={(v) => setSearch({ postId: v })}
            >
              <SelectTrigger id="live-blog-post">
                <SelectValue placeholder={t("adminMiscRoutes.liveBlog.selectPost")} />
              </SelectTrigger>
              <SelectContent>
                {posts.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label htmlFor="live-blog-block">{t("adminMiscRoutes.liveBlog.block")}</Label>
            <Select
              value={search.blockId ?? ""}
              onValueChange={(v) => setSearch({ blockId: v })}
              disabled={!search.postId || blocksLoading || blockOptions.length === 0}
            >
              <SelectTrigger id="live-blog-block">
                <SelectValue
                  placeholder={
                    !search.postId
                      ? t("adminMiscRoutes.liveBlog.phSelectPostFirst")
                      : blocksLoading
                        ? t("adminMiscRoutes.liveBlog.phLoading")
                        : blockOptions.length === 0
                          ? t("adminMiscRoutes.liveBlog.phNoBlocks")
                          : t("adminMiscRoutes.liveBlog.phSelectBlock")
                  }
                />
              </SelectTrigger>
              <SelectContent>
                {blockOptions.map((b) => (
                  <SelectItem key={b.id} value={b.id}>
                    {b.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label htmlFor="live-blog-lang">{t("adminMiscRoutes.liveBlog.language")}</Label>
            <Select value={lang} onValueChange={(v) => setSearch({ lang: v as "pl" | "en" })}>
              <SelectTrigger id="live-blog-lang">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="pl">{t("adminMiscRoutes.liveBlog.langPl")}</SelectItem>
                <SelectItem value="en">{t("adminMiscRoutes.liveBlog.langEn")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        {search.postId && blockOptions.length === 0 && !blocksLoading && (
          <p className="text-xs text-muted-foreground">
            {t("adminMiscRoutes.liveBlog.noBlockWarning", { title: selectedPostTitle })}
          </p>
        )}
      </section>

      {enabled && (
        <section className="space-y-3 rounded-md border bg-card p-4">
          <h2 className="m-0">{t("adminMiscRoutes.liveBlog.newEntry")}</h2>
          <div>
            <Label htmlFor="live-blog-title">{t("adminMiscRoutes.liveBlog.titleOptional")}</Label>
            <Input
              id="live-blog-title"
              value={draft.title}
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
            />
          </div>
          <div>
            <Label htmlFor="live-blog-body">{t("adminMiscRoutes.liveBlog.contentLabel")}</Label>
            <Textarea
              id="live-blog-body"
              rows={5}
              value={draft.body_html}
              onChange={(e) => setDraft({ ...draft, body_html: e.target.value })}
              placeholder="<p>...</p>"
            />
          </div>
          <div className="flex items-center gap-2">
            <Switch
              id="live-blog-pinned"
              checked={draft.pinned}
              onCheckedChange={(v) => setDraft({ ...draft, pinned: v })}
            />
            <Label htmlFor="live-blog-pinned">{t("adminMiscRoutes.liveBlog.pinned")}</Label>
          </div>
          <Button onClick={addEntry}>{t("adminMiscRoutes.liveBlog.publish")}</Button>
        </section>
      )}

      {enabled && (
        <section className="space-y-3">
          <h2 className="m-0">
            {t("adminMiscRoutes.liveBlog.entries", { count: entries.length })}
            {isLoading && t("adminMiscRoutes.liveBlog.loadingSuffix")}
          </h2>
          <ul className="space-y-2">
            {entries.map((e) => (
              <li key={e.id} className="rounded-md border p-3 text-sm">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <time className="text-xs tabular-nums text-muted-foreground">
                      {new Date(e.occurred_at).toLocaleString(
                        i18n.language === "en" ? "en-GB" : "pl-PL",
                      )}
                    </time>
                    {e.pinned && (
                      <span className="text-xs text-brand-ink">
                        {t("adminMiscRoutes.liveBlog.pinnedBadge")}
                      </span>
                    )}
                    {e.title && <strong>{e.title}</strong>}
                  </div>
                  <div className="flex gap-2">
                    <Button variant="outline" onClick={() => setEditing(e)}>
                      {t("adminMiscRoutes.liveBlog.edit")}
                    </Button>
                    <Button variant="outline" onClick={() => togglePin(e)}>
                      {e.pinned
                        ? t("adminMiscRoutes.liveBlog.unpin")
                        : t("adminMiscRoutes.liveBlog.pin")}
                    </Button>
                    <Button
                      variant="ghost"
                      className="text-destructive"
                      onClick={() => setConfirmId(e.id)}
                    >
                      {t("adminMiscRoutes.liveBlog.remove")}
                    </Button>
                  </div>
                </div>
                {editing?.id === e.id ? (
                  <div className="space-y-2">
                    <Input
                      aria-label={t("adminMiscRoutes.liveBlog.titleOptional")}
                      value={editing.title ?? ""}
                      onChange={(ev) => setEditing({ ...editing, title: ev.target.value })}
                      placeholder={t("adminMiscRoutes.liveBlog.titleOptional")}
                    />
                    <Textarea
                      aria-label={t("adminMiscRoutes.liveBlog.contentLabel")}
                      rows={4}
                      value={editing.body_html}
                      onChange={(ev) => setEditing({ ...editing, body_html: ev.target.value })}
                    />
                    <div className="flex gap-2">
                      <Button onClick={saveEdit}>{t("common.save")}</Button>
                      <Button variant="ghost" onClick={() => setEditing(null)}>
                        {t("common.cancel")}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div
                    className="prose prose-sm dark:prose-invert max-w-none"
                    dangerouslySetInnerHTML={{ __html: sanitizeHtml(e.body_html) }}
                  />
                )}
              </li>
            ))}
            {entries.length === 0 && entriesQuery.isSuccess && (
              <li className="text-sm text-muted-foreground">
                {t("adminMiscRoutes.liveBlog.empty")}
              </li>
            )}
          </ul>
        </section>
      )}

      <AlertDialog open={!!confirmId} onOpenChange={(o) => !o && setConfirmId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("adminMiscRoutes.liveBlog.confirmTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("adminMiscRoutes.liveBlog.confirmDesc")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (confirmId) void remove(confirmId);
                setConfirmId(null);
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {t("adminMiscRoutes.liveBlog.confirmAction")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
