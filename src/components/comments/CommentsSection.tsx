// Public comments section rendered under a post. Uses tokens/utility classes
// consistent with the rest of the app. Threads nest up to MAX_COMMENT_DEPTH
// (enforced by the DB trigger `comments_before_insert`); with
// require_login_to_comment=false guests may post with a signature (server fn
// with IP rate limit + honeypot; the DB trigger stays the source of truth).
import { memo, startTransition, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useAuth } from "@/hooks/useAuth";
import { useInView } from "@/hooks/use-in-view";
import { subscribeToTable } from "@/lib/realtime/tableChannelHub";
import { useSiteSetting } from "@/lib/useSiteSetting";
import { buildAvatarSrc } from "@/lib/cropSizes";
import { Button } from "@/components/ui/button";
import { FloatingInput } from "@/components/ui/floating-input";
import { MentionText } from "@/components/mentions/MentionText";
import { MentionTextarea } from "@/components/mentions/MentionTextarea";
import { CommentComposerShell } from "@/components/comments/CommentComposerShell";
import { validateComposerValue } from "@/lib/composer/validation";
import { toast } from "sonner";
import { confirmDialog } from "@/lib/appDialogs";
import { Trash2 } from "@/lib/lucide-shim";
import { CornerDownLeft, MessageCircle, Pencil, Reply } from "lucide-react";
import {
  canEditComment,
  createComment,
  editComment,
  fetchPostComments,
  softDeleteComment,
  type CommentWithAuthor,
} from "@/lib/comments/api";
import { createGuestComment } from "@/lib/comments/guest.functions";
import { buildCommentTree, canReplyToComment, type CommentTreeNode } from "@/lib/comments/tree";
import {
  Discussion,
  DiscussionExpand,
  DiscussionItem,
  DiscussionReplies,
} from "@/components/ui/discussion";
import { MentionDirectoryProvider } from "@/components/mentions/MentionDirectory";
import { collectMentionSlugs } from "@/lib/mentions/directory";
import { countDescendants, revealBranch, toggleBranch } from "@/lib/discussion/branches";
import { formatDateTimeAttr, uiLocale } from "@/lib/i18n/format";

interface Props {
  postId: string;
  lang: "pl" | "en";
}

/** Top-level threads fetched per page; "load more" grows the window by this amount. */
const COMMENTS_PAGE_SIZE = 50;

/** Shape of the admin "discussion" site_settings key (admin.settings.discussion.tsx). */
interface DiscussionSettings {
  allow_comments: boolean;
  require_login_to_comment: boolean;
  moderate_new_comments: boolean;
}

// Module-level so the reference stays stable across renders (useSiteSetting
// memoizes on the defaults object). Mirrors the DB seed: comments off by default.
const DISCUSSION_DEFAULTS: DiscussionSettings = {
  allow_comments: false,
  require_login_to_comment: true,
  moderate_new_comments: true,
};

export function CommentsSection({ postId, lang }: Props) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  // Tożsamość czytamy z jedynego AuthProvider (__root.tsx) - bez osobnego
  // supabase.auth.getUser() na mount i bez własnego onAuthStateChange listenera.
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const [limit, setLimit] = useState(COMMENTS_PAGE_SIZE);
  const discussion = useSiteSetting<DiscussionSettings>("discussion", DISCUSSION_DEFAULTS);
  const commentsOpen = discussion.allow_comments;
  // require_login_to_comment=false: goście komentują z podpisem (server fn).
  const guestsAllowed = commentsOpen && !discussion.require_login_to_comment;
  const guestCreate$ = useServerFn(createGuestComment);

  const moderationToast = () => toast.success(t("comments.submittedPending"));

  // Bramka widoczności dla Realtime: kontener sekcji obserwowany raz
  // (once), z zapasem 200 px, żeby kanał wstawał tuż PRZED wjazdem komentarzy
  // w kadr, a nie na każdą otwartą kartę z wpisem.
  const { ref: sectionRef, inView } = useInView<HTMLElement>({
    rootMargin: "200px 0px",
    threshold: 0,
  });

  // Base key (no limit) so mutations can invalidate every fetched window at once.
  const listKey = ["post-comments", postId] as const;
  const { data, isLoading, isFetching } = useQuery({
    queryKey: [...listKey, limit] as const,
    queryFn: () => fetchPostComments(postId, limit),
    staleTime: 30_000,
    // Wyjątek od globalnego `refetchOnWindowFocus: false`: to jedyne źródło
    // świeżości dla anonima, który nie dostaje już kanału Realtime. Powrót na
    // kartę odświeża listę, a 30 s staleTime pilnuje, żeby nie robił tego przy
    // każdym przełączeniu okna.
    refetchOnWindowFocus: true,
  });

  // Realtime: any insert/update to this post's comments refreshes the list, so
  // a peer's new (approved) comment or an edit shows up without a manual reload.
  // RLS still gates what non-owners can read (only `approved` streams to them).
  //
  // BRAMKA (F34). Websocket kosztuje TLS + WS + auth + join tuż po hydratacji,
  // a płaciła za niego KAŻDA anonimowa odsłona wpisu. Kanał otwieramy więc
  // tylko wtedy, gdy ma komu służyć: czytelnik jest zalogowany (może pisać
  // i widzieć własne `pending`), dyskusja jest otwarta (przy zamkniętej nic
  // nowego nie przyjdzie) i sekcja weszła w kadr. Anonim ma świeżość ze
  // staleTime 30 s i refetch przy powrocie na kartę.
  useEffect(() => {
    if (!userId || !commentsOpen || !inView) return;
    return subscribeToTable(
      { table: "comments", filter: `post_id=eq.${postId}` },
      () => void qc.invalidateQueries({ queryKey: listKey }),
    );
    // listKey is derived from postId; qc is stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [postId, qc, userId, commentsOpen, inView]);

  const create = useMutation({
    mutationFn: (input: { body: string; parentId?: string | null }) =>
      createComment({ postId, body: input.body, parentId: input.parentId ?? null }),
    onSuccess: (row) => {
      qc.invalidateQueries({ queryKey: listKey });
      // Moderacja jest rozstrzygana w DB - uczciwy toast zamiast obietnicy,
      // że komentarz "jest już widoczny", gdy trafił do kolejki.
      if (row.status === "pending") moderationToast();
      else toast.success(t("comments.submitted"));
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : "error";
      if (msg === "auth_required") toast.error(t("comments.errors.authRequired"));
      else if (msg === "comments_disabled") toast.error(t("comments.errors.disabled"));
      else if (msg.includes("rate limited"))
        // DB trigger rejects >5 comments/min - map the raw message to friendly copy.
        toast.error(t("comments.errors.rateLimited"));
      else toast.error(t("comments.errors.generic"));
    },
  });

  const guestCreate = useMutation({
    mutationFn: (input: {
      body: string;
      authorName: string;
      parentId?: string | null;
      website?: string;
    }) =>
      guestCreate$({
        data: {
          postId,
          body: input.body,
          authorName: input.authorName,
          parentId: input.parentId ?? null,
          // Honeypot dosłany do serwera - dopiero teraz serwerowy filtr (który
          // cicho "przyjmuje" bez zapisu przy wypełnionym polu) faktycznie działa
          // dla botów odtwarzających formularz z ukrytym polem.
          website: input.website ?? "",
        },
      }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: listKey });
      // Gość nie widzi własnych wierszy pending (RLS) - toast wyjaśnia los wpisu.
      if (res.status === "pending") moderationToast();
      else toast.success(t("comments.submitted"));
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : "error";
      if (msg.includes("rate limited")) toast.error(t("comments.errors.rateLimited"));
      else if (msg.includes("auth required")) toast.error(t("comments.errors.authRequired"));
      else toast.error(t("comments.errors.generic"));
    },
  });

  const remove = useMutation({
    mutationFn: softDeleteComment,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: listKey });
      toast.success(t("comments.deleted"));
    },
    onError: () => toast.error(t("comments.errors.generic")),
  });

  const edit = useMutation({
    mutationFn: (input: { id: string; body: string }) => editComment(input.id, input.body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: listKey });
      toast.success(t("comments.editSaved"));
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : "error";
      if (msg.includes("edit window expired")) toast.error(t("comments.errors.editExpired"));
      else toast.error(t("comments.errors.generic"));
    },
  });

  // `mutateAsync`/`mutate` mają STAŁĄ identyczność (react-query wiąże je raz
  // z obserwatorem mutacji, obiekt wyniku jest nowy przy każdym renderze).
  // Rozpakowanie ich do zmiennych daje `useCallback` uczciwą zależność - i to
  // dopiero sprawia, że `memo` na CommentNode naprawdę ucina przerysowanie
  // całego drzewa przy każdej zmianie stanu rodzica.
  const createAsync = create.mutateAsync;
  const guestCreateAsync = guestCreate.mutateAsync;
  const removeMutate = remove.mutate;
  const editAsync = edit.mutateAsync;
  const handleReply = useCallback(
    async (body: string, parentId: string) => {
      await createAsync({ body, parentId });
      // Odpowiedź wysłana w zwiniętą gałąź musi ją rozwinąć - inaczej autor
      // nie widzi własnej wypowiedzi.
      setCollapsedBranches((prev) => revealBranch(prev, parentId));
    },
    [createAsync],
  );
  const handleGuestReply = useCallback(
    async (input: GuestCommentInput) => {
      await guestCreateAsync(input);
      // Ta sama zasada, co przy odpowiedzi zalogowanego: gdy klub przyjmuje
      // wpisy gości od ręki, a gość zwinął gałąź przed wysłaniem, jego własna
      // odpowiedź wpadłaby pod zamknięty akordeon.
      setCollapsedBranches((prev) => revealBranch(prev, input.parentId ?? null));
    },
    [guestCreateAsync],
  );
  const handleDelete = useCallback((id: string) => removeMutate(id), [removeMutate]);
  const handleEdit = useCallback(
    async (id: string, body: string) => {
      await editAsync({ id, body });
    },
    [editAsync],
  );
  // Rozsunięcie okna paginacji to praca NIEPILNA: przerysowanie 50 kolejnych
  // wątków nie może blokować klatki, w której kliknięto przycisk.
  const loadMore = useCallback(
    () => startTransition(() => setLimit((n) => n + COMMENTS_PAGE_SIZE)),
    [],
  );

  const tree = useMemo(() => buildCommentTree(data?.comments ?? []), [data]);
  // Zbiór ZWINIĘTYCH gałęzi - pusty znaczy „wszystko rozwinięte", więc nowy
  // komentarz jest widoczny bez dopisywania go gdziekolwiek.
  const [collapsedBranches, setCollapsedBranches] = useState<ReadonlySet<string>>(
    () => new Set<string>(),
  );
  const onBranchToggle = useCallback(
    (commentId: string, open: boolean) =>
      setCollapsedBranches((prev) => toggleBranch(prev, commentId, open)),
    [],
  );
  // Wzmianki w komentarzach rozwiązujemy JEDNYM zapytaniem na sekcję: etykietą
  // wzmianki jest imię i nazwisko, więc profil musi być znany przy renderze.
  const mentionSlugs = useMemo(
    () => collectMentionSlugs((data?.comments ?? []).map((c) => c.body)),
    [data],
  );
  // Honest server-side count (was: count of fetched rows, lying beyond the window).
  const totalApproved = data?.approvedCount ?? 0;
  // More top-level threads exist beyond the current window.
  const canLoadMore = (data?.topLevelCount ?? 0) > limit;

  // Comments globally disabled and nothing approved to show (also while the
  // list is still loading) -> render no section at all instead of a dead composer.
  if (!commentsOpen && totalApproved === 0) return null;

  return (
    <MentionDirectoryProvider slugs={mentionSlugs} lang={lang}>
      <section
        id="comments"
        ref={sectionRef}
        aria-labelledby="comments-heading"
        className="mt-10 border-t border-border pt-8"
      >
        <header className="flex items-center gap-2 mb-6">
          <MessageCircle className="w-5 h-5 text-muted-foreground" aria-hidden />
          <h2 id="comments-heading" className="text-xl font-semibold">
            {t("comments.title", { count: totalApproved })}
          </h2>
        </header>

        {!commentsOpen ? (
          <p role="note" className="rounded-md bg-muted/50 p-4 text-sm text-muted-foreground">
            {t("comments.closed")}
          </p>
        ) : userId ? (
          <CommentComposer
            onSubmit={async (body) => {
              await create.mutateAsync({ body });
            }}
            submitting={create.isPending}
            lang={lang}
          />
        ) : guestsAllowed ? (
          <GuestCommentComposer
            onSubmit={async (input) => {
              await guestCreate.mutateAsync(input);
            }}
            submitting={guestCreate.isPending}
            lang={lang}
          />
        ) : (
          <div className="rounded-md bg-muted/50 p-4 text-sm text-muted-foreground">
            {t("comments.signInPrompt")}{" "}
            <Link to="/login" className="underline hover:text-foreground">
              {t("comments.signInLink")}
            </Link>
          </div>
        )}

        <div className="mt-8 space-y-6">
          {isLoading ? (
            <p className="text-sm text-muted-foreground">{t("comments.loading")}</p>
          ) : tree.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("comments.empty")}</p>
          ) : (
            <Discussion
              element="div"
              className="space-y-6"
              siblingIds={tree.map((node) => node.comment.id)}
              collapsed={collapsedBranches}
              onToggle={onBranchToggle}
            >
              {tree.map((node) => (
                <CommentNode
                  key={node.comment.id}
                  node={node}
                  depth={0}
                  collapsed={collapsedBranches}
                  onBranchToggle={onBranchToggle}
                  currentUserId={userId}
                  lang={lang}
                  allowReplies={commentsOpen}
                  guestAllowed={guestsAllowed}
                  onReply={handleReply}
                  onGuestReply={handleGuestReply}
                  onDelete={handleDelete}
                  onEdit={handleEdit}
                />
              ))}
            </Discussion>
          )}
          {!isLoading && canLoadMore && (
            <div className="flex justify-center">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isFetching}
                onClick={loadMore}
              >
                {isFetching ? t("comments.loading") : t("comments.loadMore")}
              </Button>
            </div>
          )}
        </div>
      </section>
    </MentionDirectoryProvider>
  );
}

type Node = CommentTreeNode;

interface GuestCommentInput {
  body: string;
  authorName: string;
  parentId?: string | null;
  /** Honeypot - puste u ludzi; przekazywane na serwer, który filtruje boty. */
  website?: string;
}

/**
 * Kompozytor dla gości (require_login_to_comment=false): podpis + treść
 * + honeypot (ukryte pole "website" - wypełnia je tylko bot; wartość jest
 * PRZEKAZYWANA na serwer, który cicho "przyjmuje" bez zapisu, więc filtr działa
 * także dla botów odtwarzających formularz z pominięciem JS).
 */
function GuestCommentComposer({
  onSubmit,
  submitting,
  lang,
  parentId,
  onCancel,
}: {
  onSubmit: (input: GuestCommentInput) => void | Promise<void>;
  submitting: boolean;
  lang: "pl" | "en";
  parentId?: string | null;
  onCancel?: () => void;
}) {
  const { t } = useTranslation();
  const [name, setName] = useState("");
  const [body, setBody] = useState("");
  const [website, setWebsite] = useState("");
  const bodyRef = useRef<HTMLTextAreaElement | null>(null);
  const bodyValidation = validateComposerValue({ value: body, maxLength: 5000, submitting });
  const nameOk = name.trim().length >= 2 && name.trim().length <= 80;
  const disabled = !bodyValidation.canSubmit || !nameOk;
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (disabled) return;
        try {
          // Honeypot `website` leci na serwer; treść czyścimy DOPIERO po sukcesie,
          // żeby błąd (rate-limit / sieć) nie kasował wpisanego komentarza.
          await onSubmit({
            body: body.trim(),
            authorName: name.trim(),
            parentId: parentId ?? null,
            website,
          });
          setBody("");
        } catch {
          // Zachowujemy treść; toast onError u rodzica tłumaczy przyczynę.
        }
      }}
      className="space-y-3"
    >
      <FloatingInput
        label={t("comments.guestName")}
        value={name}
        onChange={(e) => setName(e.target.value)}
        maxLength={80}
        autoComplete="name"
        lang={lang}
      />
      <CommentComposerShell
        value={body}
        onValueChange={setBody}
        textareaRef={bodyRef}
        maxLength={5000}
        submitting={submitting}
        actions={
          <>
            {onCancel && (
              <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
                {t("common.cancel")}
              </Button>
            )}
            <Button type="submit" size="sm" disabled={disabled}>
              {t("comments.submit")}
              <CornerDownLeft className="ml-1.5 h-3.5 w-3.5" aria-hidden />
            </Button>
          </>
        }
      >
        <MentionTextarea
          label={t("comments.placeholder")}
          value={body}
          onChange={setBody}
          rows={4}
          maxLength={5000}
          lang={lang}
          textareaRef={bodyRef}
          invalid={bodyValidation.invalid}
        />
        {/* Honeypot - niewidoczne dla ludzi, kuszące dla botów. */}
        <input
          type="text"
          name="website"
          value={website}
          onChange={(e) => setWebsite(e.target.value)}
          tabIndex={-1}
          autoComplete="off"
          aria-hidden="true"
          className="hidden"
        />
      </CommentComposerShell>
    </form>
  );
}

function CommentComposer({
  onSubmit,
  submitting,
  lang,
  placeholder,
  onCancel,
  initialValue,
  submitLabel,
}: {
  onSubmit: (body: string) => void | Promise<void>;
  submitting: boolean;
  lang: "pl" | "en";
  placeholder?: string;
  onCancel?: () => void;
  /** Non-empty seeds edit mode (prefills the current body). */
  initialValue?: string;
  submitLabel?: string;
}) {
  const { t } = useTranslation();
  const [body, setBody] = useState(initialValue ?? "");
  const bodyRef = useRef<HTMLTextAreaElement | null>(null);
  const bodyValidation = validateComposerValue({
    value: body,
    maxLength: 5000,
    submitting,
    initialValue,
  });
  const disabled = !bodyValidation.canSubmit;
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (disabled) return;
        try {
          // Czyścimy pole DOPIERO po sukcesie - błąd (rate-limit / sieć / okno
          // edycji) nie może skasować wpisanej treści.
          await onSubmit(body);
          setBody("");
        } catch {
          // Zachowujemy treść; toast onError u rodzica tłumaczy przyczynę.
        }
      }}
      className="space-y-3"
    >
      <CommentComposerShell
        value={body}
        onValueChange={setBody}
        textareaRef={bodyRef}
        maxLength={5000}
        submitting={submitting}
        actions={
          <>
            {onCancel && (
              <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
                {t("common.cancel")}
              </Button>
            )}
            <Button type="submit" size="sm" disabled={disabled}>
              {submitLabel ?? t("comments.submit")}
              <CornerDownLeft className="ml-1.5 h-3.5 w-3.5" aria-hidden />
            </Button>
          </>
        }
      >
        <MentionTextarea
          label={placeholder ?? t("comments.placeholder")}
          value={body}
          onChange={setBody}
          rows={4}
          maxLength={5000}
          lang={lang}
          textareaRef={bodyRef}
          invalid={bodyValidation.invalid}
        />
      </CommentComposerShell>
    </form>
  );
}

/**
 * Jeden węzeł drzewa. `memo`, bo wątek z odpowiedziami potrafi mieć kilkaset
 * węzłów, a każdy stan rodzica (otwarty edytor, trwająca mutacja) przerysowywał
 * dotąd wszystkie. Wszystkie propsy-funkcje przychodzą z `useCallback`, więc
 * porównanie płytkie faktycznie wypada na „bez zmian".
 *
 * Nazwa wewnętrzna JEST INNA NIŻ ZEWNĘTRZNA CELOWO: w ciele nazwanego wyrażenia
 * funkcyjnego jego własna nazwa PRZESŁANIA stałą z modułu, więc rekurencyjne
 * `<CommentNode>` renderowałoby funkcję bez `memo` - czyli całe poddrzewo
 * odpowiedzi omijałoby optymalizację, dla której ten `memo` tu stoi.
 */
const CommentNode = memo(function CommentNodeImpl({
  node,
  depth,
  collapsed,
  onBranchToggle,
  currentUserId,
  lang,
  allowReplies,
  guestAllowed,
  onReply,
  onGuestReply,
  onDelete,
  onEdit,
}: {
  node: Node;
  /** 0 = wątek główny; odpowiedzi wchodzą do MAX_COMMENT_DEPTH (rekurencja). */
  depth: number;
  /** Zbiór ZWINIĘTYCH gałęzi, kluczowany po id komentarza. */
  collapsed: ReadonlySet<string>;
  onBranchToggle: (commentId: string, open: boolean) => void;
  currentUserId: string | null;
  lang: "pl" | "en";
  /** False when comments are globally closed - hides the reply affordance. */
  allowReplies: boolean;
  /** Goście (bez konta) mogą odpowiadać, gdy wyłączono wymóg logowania. */
  guestAllowed: boolean;
  onReply: (body: string, parentId: string) => void | Promise<void>;
  onGuestReply: (input: GuestCommentInput) => void | Promise<void>;
  onDelete: (id: string) => void;
  onEdit: (id: string, body: string) => void | Promise<void>;
}) {
  const { t } = useTranslation();
  const [replying, setReplying] = useState(false);
  // Stan wysyłki JEST LOKALNY. Globalne `create.isPending` z rodzica blokowało
  // przyciski we WSZYSTKICH otwartych odpowiedziach naraz i przerysowywało całe
  // drzewo - odpowiada ten węzeł, więc i „wysyłam" należy do tego węzła.
  const [submitting, setSubmitting] = useState(false);
  const submitReply = async (run: () => Promise<void>) => {
    if (submitting) return;
    setSubmitting(true);
    try {
      // Okno odpowiedzi zamykamy DOPIERO po sukcesie; błąd zostawia treść.
      await run();
      setReplying(false);
    } finally {
      setSubmitting(false);
    }
  };
  const canReply =
    canReplyToComment(depth, allowReplies) && (currentUserId !== null || guestAllowed);
  return (
    <DiscussionItem element="article" value={node.comment.id} className="space-y-3">
      <CommentItem
        c={node.comment}
        currentUserId={currentUserId}
        lang={lang}
        canReply={canReply}
        onReplyToggle={() => setReplying((v) => !v)}
        replyOpen={replying}
        onDelete={onDelete}
        onEdit={onEdit}
      />
      {replying && canReply && (
        <div className="ml-6 pl-4 border-l border-border">
          {currentUserId ? (
            <CommentComposer
              lang={lang}
              submitting={submitting}
              onSubmit={(body) =>
                submitReply(() => Promise.resolve(onReply(body, node.comment.id)))
              }
              onCancel={() => setReplying(false)}
            />
          ) : (
            <GuestCommentComposer
              lang={lang}
              submitting={submitting}
              parentId={node.comment.id}
              onSubmit={(input) => submitReply(() => Promise.resolve(onGuestReply(input)))}
              onCancel={() => setReplying(false)}
            />
          )}
        </div>
      )}
      {node.children.length > 0 && (
        <>
          <DiscussionExpand
            label={t(
              collapsed.has(node.comment.id) ? "comments.showReplies" : "comments.hideReplies",
              { count: countDescendants(node) },
            )}
          />
          <DiscussionReplies className="ml-4">
            <Discussion
              element="div"
              className="space-y-4"
              siblingIds={node.children.map((child) => child.comment.id)}
              collapsed={collapsed}
              onToggle={onBranchToggle}
            >
              {node.children.map((child) => (
                <CommentNode
                  key={child.comment.id}
                  node={child}
                  depth={depth + 1}
                  collapsed={collapsed}
                  onBranchToggle={onBranchToggle}
                  currentUserId={currentUserId}
                  lang={lang}
                  allowReplies={allowReplies}
                  guestAllowed={guestAllowed}
                  onReply={onReply}
                  onGuestReply={onGuestReply}
                  onDelete={onDelete}
                  onEdit={onEdit}
                />
              ))}
            </Discussion>
          </DiscussionReplies>
        </>
      )}
    </DiscussionItem>
  );
});

CommentNode.displayName = "CommentNode";

function CommentItem({
  c,
  currentUserId,
  lang,
  canReply,
  onReplyToggle,
  replyOpen,
  onDelete,
  onEdit,
}: {
  c: CommentWithAuthor;
  currentUserId: string | null;
  lang: "pl" | "en";
  canReply: boolean;
  onReplyToggle?: () => void;
  replyOpen: boolean;
  onDelete: (id: string) => void;
  onEdit?: (id: string, body: string) => void | Promise<void>;
}) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const isOwn = currentUserId && c.user_id === currentUserId;
  const isPending = c.status === "pending";
  const isDeleted = c.status === "deleted";
  const canEdit = !!onEdit && canEditComment(c, currentUserId);
  const isGuest = !c.user_id;
  const name = c.author?.display_name?.trim() || c.author_name?.trim() || t("comments.anonymous");
  const initials = name.slice(0, 2).toUpperCase();
  const when = new Date(c.created_at).toLocaleString(uiLocale(lang));

  return (
    <div className="flex gap-3">
      <div
        aria-hidden
        className="w-9 h-9 rounded-full bg-muted flex-shrink-0 flex items-center justify-center text-xs font-medium text-muted-foreground overflow-hidden"
      >
        {c.author?.avatar_url ? (
          <img
            src={buildAvatarSrc(c.author.avatar_url, 36)}
            alt=""
            className="w-full h-full object-cover"
            loading="lazy"
            decoding="async"
            width={36}
            height={36}
          />
        ) : (
          initials
        )}
      </div>
      <div className="flex-1 min-w-0">
        <header className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm">
          {c.author?.slug ? (
            <Link
              to="/people/$slug"
              params={{ slug: c.author.slug }}
              className="font-medium hover:underline"
            >
              {name}
            </Link>
          ) : (
            <span className="font-medium">{name}</span>
          )}
          {isGuest && (
            <span className="text-xs text-muted-foreground/80">({t("comments.guestBadge")})</span>
          )}
          <time
            className="text-xs text-muted-foreground"
            dateTime={formatDateTimeAttr(c.created_at)}
          >
            {when}
          </time>
          {c.edited_at && !isDeleted && (
            <span className="text-xs text-muted-foreground/70" title={t("comments.edited")}>
              ({t("comments.edited")})
            </span>
          )}
          {isPending && (
            <span className="text-xs rounded-[6px] bg-brand/10 text-brand-ink dark:text-brand px-2 py-0.5">
              {t("comments.pendingBadge")}
            </span>
          )}
        </header>
        {editing && !isDeleted ? (
          <div className="mt-2">
            <CommentComposer
              lang={lang}
              submitting={saving}
              initialValue={c.body ?? ""}
              submitLabel={t("comments.saveEdit")}
              onSubmit={async (body) => {
                // Blokada podwojnego wyslania: przycisk jest wylaczony przez
                // `submitting`, a edytor zamyka sie dopiero po sukcesie mutacji.
                if (saving) return;
                setSaving(true);
                try {
                  await onEdit?.(c.id, body);
                  setEditing(false);
                } finally {
                  setSaving(false);
                }
              }}
              onCancel={() => setEditing(false)}
            />
          </div>
        ) : (
          <div className="mt-1 text-sm leading-relaxed whitespace-pre-wrap break-words">
            {isDeleted ? (
              <em className="text-muted-foreground">{t("comments.deletedPlaceholder")}</em>
            ) : (
              <MentionText body={c.body} />
            )}
          </div>
        )}
        {!isDeleted && !editing && (
          <footer className="mt-2 flex items-center gap-3 text-xs text-muted-foreground">
            {canReply && onReplyToggle && (
              <button
                type="button"
                onClick={onReplyToggle}
                className="inline-flex items-center gap-1 hover:text-foreground"
                aria-expanded={replyOpen}
              >
                <Reply className="w-3.5 h-3.5" aria-hidden />
                {t("comments.reply")}
              </button>
            )}
            {canEdit && (
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="inline-flex items-center gap-1 hover:text-foreground"
              >
                <Pencil className="w-3.5 h-3.5" aria-hidden />
                {t("comments.edit")}
              </button>
            )}
            {isOwn && (
              <button
                type="button"
                onClick={async () => {
                  // Usunięcie jest nieodwracalne (autor nie odzyska/nie edytuje
                  // skasowanego wpisu) - potwierdzenie przez app-dialog, nie od razu.
                  const ok = await confirmDialog({
                    title: t("comments.deleteConfirmTitle"),
                    description: t("comments.deleteConfirmBody"),
                    confirmLabel: t("comments.delete"),
                    destructive: true,
                  });
                  if (ok === true) onDelete(c.id);
                }}
                className="inline-flex items-center gap-1 hover:text-destructive"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden />
                {t("comments.delete")}
              </button>
            )}
          </footer>
        )}
      </div>
    </div>
  );
}
