import { adminPageHead } from "@/lib/adminPageHead";
import { DateInput } from "@/components/ui/date-input";
import { createFileRoute, Link, useNavigate, useRouter } from "@tanstack/react-router";
import { slugifyTaxonomy, normalizeSlugInput } from "@/lib/content/taxonomySlug";
import { useCallback, useEffect, useId, useRef, useState, type ComponentProps } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { updatePage, deletePage } from "@/lib/content.functions";
import { isEditConflict } from "@/lib/content/saveConflict";
import { useHistory } from "@/hooks/useHistory";
import { useAutosave } from "@/hooks/useAutosave";
import { useUnsavedChangesGuard } from "@/hooks/useUnsavedChangesGuard";
import { AutosaveBar } from "@/components/admin/AutosaveBar";
import { useFormHistoryShortcuts } from "@/components/admin/editor-panel/useFormHistoryShortcuts";
import { Button } from "@/components/ui/button";
import { isoToLocalInput, localInputToIso } from "@/lib/content/workflow";
import { FloatingInput } from "@/components/ui/floating-input";
import { Label } from "@/components/ui/label";

import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";

import { PageParentSelect } from "@/components/admin/PageParentSelect";
import { useRequiredTenant } from "@/hooks/useAuth";
import { Builder } from "@/components/admin/builder/Builder";
import type { BuilderDocument } from "@/lib/builder/types";
import {
  ArrowLeft,
  Save,
  Trash2,
  ArrowRight,
  FileText,
  Settings as SettingsIcon,
  Eye,
} from "@/lib/lucide-shim";
import { AdminPageHeader } from "@/components/admin/shell/AdminPageHeader";
import { ConflictDraftBanner } from "@/components/admin/post-editor/molecules/ConflictDraftBanner";
import { usePageConflictDraft } from "@/components/admin/post-editor/hooks/usePageConflictDraft";
import { AdminLoadError } from "@/components/admin/molecules/AdminLoadError";
import { AccessSettingsPane } from "@/components/admin/AccessSettingsPane";
import { RevisionsCard } from "@/components/admin/molecules/RevisionsCard";
import { PostSettingsMetabox } from "@/components/admin/PostSettingsMetabox";
import { ImageSlot } from "@/components/admin/ImageSlot";
import { SeoPanel } from "@/components/admin/seo/SeoPanel";
import {
  ContentAnalysis,
  ContentReview,
} from "@/components/admin/seo/content-analysis/LazyContentAnalysis";
import type { AnalyzedContent } from "@/components/admin/seo/content-analysis/useContentAnalysis";
import { activeContent } from "@/lib/content/contentEngine";
import { showInText } from "@/lib/content/showInText";
import { Textarea } from "@/components/ui/textarea";
import { CONTENT_EXCERPT_MAX_CHARS } from "@/lib/seo/limits";
import { useStaticHomepage } from "@/lib/seo/useStaticHomepage";
import { toast } from "sonner";
import { toastError } from "@/lib/toastError";
import {
  invalidateWidgetCaches,
  emitWidgetCacheInvalidate,
} from "@/lib/builder/widgetCacheInvalidation";
import { invalidateSeoCaches } from "@/lib/seo/invalidate";
import { hasBlockingSeoIssues, type SeoIssue } from "@/lib/seo/validation";
import { PAGE_TEMPLATES, type PageTemplateType } from "@/lib/pageTemplates";

import { confirmDialog } from "@/lib/appDialogs";
import { useAdminLang } from "@/lib/builder/labelsEn";
import { codePage } from "@/lib/admin/codePages";
import { Code2 } from "lucide-react";
export const Route = createFileRoute("/admin/pages/$slug")({
  head: () =>
    adminPageHead(
      "Edytor strony",
      "Treść, tytuły, SEO i ustawienia publikacji jednej strony serwisu.",
    ),
  component: EditPage,
});

type PageStatus = "draft" | "published" | "scheduled" | "archived";
type EditorType = "richtext" | "markdown" | "builder";

// Zakres `menu_order` ze schematu serwera (`z.number().int().min(0).max(99999)`).
// Wartość spoza niego (-1, 2.5) odrzucała walidacja - i to KAŻDY kolejny
// autozapis strony, nie tylko to jedno pole.
const MENU_ORDER_MAX = 99999;
function clampMenuOrder(raw: string): number {
  const n = Math.trunc(Number(raw) || 0);
  return Math.min(MENU_ORDER_MAX, Math.max(0, n));
}

interface PageForm {
  id: string;
  slug: string;
  // Baza optimistic-locka: updated_at z chwili załadowania/ostatniego zapisu
  // (get_page_for_edit zwraca pg.*). Chroni przed cichym nadpisaniem.
  updated_at?: string | null;
  status: PageStatus;
  editor: EditorType;
  title_pl: string;
  title_en: string;
  content_pl: string | null;
  content_en: string | null;
  excerpt_pl: string | null;
  excerpt_en: string | null;
  cover_image_url: string | null;
  published_at: string | null;
  publish_at: string | null;
  builder_data: BuilderDocument | null;
  parent_id: string | null;
  menu_order: number;
  template_type: PageTemplateType;
  header_override: string | null;
  toc_override: import("@/lib/toc/settings").TocOverride | null;
  takeaways_pl: string[];
  takeaways_en: string[];
  takeaways_variant: "card" | "heading" | "ghost" | null;
  seo_title_pl: string | null;
  seo_title_en: string | null;
  seo_description_pl: string | null;
  seo_description_en: string | null;
  seo_canonical_url: string | null;
  seo_noindex: boolean;
  seo_og_image_url: string | null;
  og_image_generated_url: string | null;
}

function EditPage() {
  const { slug: routeSlug } = Route.useParams();
  // Publiczny adres obsługiwany przez trasę React (rejestr CODE_PAGES).
  const codeRoute = codePage(routeSlug);
  const tenantId = useRequiredTenant();
  // Czy edytowana strona jest stroną główną (`/`) - wtedy panel SEO pokazuje
  // to, co poda trasa `/` (tytuł serwisu, bez sufiksu, adres `/`). Liczone na
  // ZAPISANYM wierszu, tak jak widzi go trasa publiczna.
  const { staticHomepage } = useStaticHomepage(tenantId);
  const { t, i18n } = useTranslation();
  const lang = i18n.language.startsWith("en") ? "en" : "pl";
  const navigate = useNavigate();
  const router = useRouter();
  const qc = useQueryClient();
  const update$ = useServerFn(updatePage);
  const delete$ = useServerFn(deletePage);

  const {
    data: page,
    isLoading,
    isError,
    isFetching,
    refetch,
  } = useQuery({
    queryKey: ["page-by-slug", tenantId, routeSlug],
    enabled: !!tenantId,
    // Never background-refetch the row being edited: a refetch (e.g. on network
    // reconnect) replaces `page`, which history.reset()s the form and silently
    // discards unsaved edits + undo history. Explicit invalidations (slug
    // change) still refetch and reset intentionally.
    refetchOnReconnect: false,
    queryFn: async (): Promise<PageForm> => {
      // Body columns are revoked from the authenticated role, so `select("*")`
      // would be denied. Staff load the full row (incl. body) through the
      // SECURITY DEFINER get_page_for_edit RPC (is_staff + own tenant enforced
      // server-side; slug is unique per tenant).
      const { data, error } = await supabase
        .rpc("get_page_for_edit", { _slug: routeSlug })
        .maybeSingle();
      if (error) throw error;
      if (!data) throw new Error("Page not found or access denied");
      return data as unknown as PageForm;
    },
  });

  const id = page?.id;
  const isHomepage = !!id && staticHomepage.data?.id === id;

  const history = useHistory<PageForm | null>(null);
  const form = history.state;
  // Stabilna referencja do history.set dla saveFn (obiekt `history` zmienia
  // tozsamość co render, sam setter jest useCallback-owo stały).
  const setForm = history.set;
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<"details" | "content">("details");
  const [textLang, setTextLang] = useState<"pl" | "en">();
  const [seoIssues, setSeoIssues] = useState<SeoIssue[]>([]);

  // Baza optimistic-locka: updated_at ostatnio załadowanego/zapisanego wiersza.
  const baseUpdatedAtRef = useRef<string | null>(null);

  // Zaciągamy stan formularza WYŁĄCZNIE przy pierwszym załadowaniu strony
  // (page.id się zmienia) - kolejne refetche `page-by-slug` przynoszą starszy
  // updated_at (cache nie jest bumpowany po autosave), a nadpisanie
  // baseUpdatedAtRef stalą wartością powodowało EDIT_CONFLICT przy następnym
  // zapisie. Czysty snapshot trzyma `useAutosave` (lastSaved) - jego pierwszy
  // przebieg przypina właśnie tę załadowaną wartość, bez zapisu.
  const loadedIdRef = useRef<string | null>(null);
  // Pokolenie wczytania = klucz bazy autozapisu (`resetKey`). Rośnie przy KAŻDYM
  // wczytaniu wiersza do formularza (otwarcie, przywrócenie rewizji), więc
  // wczytany wiersz staje się czystą bazą - bez zapisu, a zaległy zapis
  // poprzedniej wersji przepada.
  const [loadGeneration, setLoadGeneration] = useState(0);
  // To samo pokolenie dla `saveFn`: zapis, który był w drodze, gdy wiersz
  // wczytano od nowa, nie może po powrocie odpowiedzi cofnąć bazy blokady ani
  // cache na stan sprzed przywrócenia (fałszywy EDIT_CONFLICT przy kolejnej
  // edycji).
  const loadGenerationRef = useRef(0);
  const resetForm = history.reset;
  const loadForm = useCallback(
    (row: PageForm) => {
      loadedIdRef.current = row.id;
      const normalized: PageForm = row.editor === "builder" ? row : { ...row, editor: "builder" };
      resetForm(normalized);
      baseUpdatedAtRef.current = normalized.updated_at ?? null;
      loadGenerationRef.current += 1;
      setLoadGeneration(loadGenerationRef.current);
    },
    [resetForm],
  );
  useEffect(() => {
    if (!page) return;
    if (loadedIdRef.current === page.id) return;
    loadForm(page);
  }, [page, loadForm]);

  useFormHistoryShortcuts(history.undo, history.redo);

  // Czysta baza szkicu: ostatni zapis tej sesji albo wiersz z otwarcia.
  const lastSavedRef = useRef<PageForm | null>(null);
  const { keepDraft, banner: conflictBanner } = usePageConflictDraft<PageForm>({
    loaded: page,
    form,
    clean: useCallback(() => lastSavedRef.current, []),
    reload: async () => {
      const fresh = await refetch();
      if (!fresh.isSuccess) {
        toastError(fresh.error, "load");
        return null;
      }
      loadForm(fresh.data);
      return fresh.data;
    },
    setForm,
  });

  const saveFn = useCallback(
    async (snapshot: PageForm | null) => {
      if (!snapshot || !id) return;
      const generation = loadGenerationRef.current;
      const result = await update$({
        data: {
          id,
          fields: {
            slug: snapshot.slug,
            status: snapshot.status,
            publish_at: snapshot.publish_at ?? null,
            editor: snapshot.editor,
            title_pl: snapshot.title_pl,
            title_en: snapshot.title_en,
            content_pl: snapshot.content_pl,
            content_en: snapshot.content_en,
            excerpt_pl: snapshot.excerpt_pl,
            excerpt_en: snapshot.excerpt_en,
            cover_image_url: snapshot.cover_image_url,
            builder_data: snapshot.builder_data,
            parent_id: snapshot.parent_id,
            menu_order: snapshot.menu_order,
            template_type: snapshot.template_type,
            header_override: snapshot.header_override,
            toc_override: snapshot.toc_override ?? null,
            takeaways_pl: snapshot.takeaways_pl ?? [],
            takeaways_en: snapshot.takeaways_en ?? [],
            takeaways_variant: snapshot.takeaways_variant ?? null,
            seo_title_pl: snapshot.seo_title_pl,
            seo_title_en: snapshot.seo_title_en,
            seo_description_pl: snapshot.seo_description_pl,
            seo_description_en: snapshot.seo_description_en,
            seo_canonical_url: snapshot.seo_canonical_url,
            seo_noindex: snapshot.seo_noindex ?? false,
            seo_og_image_url: snapshot.seo_og_image_url,
            og_image_generated_url: snapshot.og_image_generated_url,
          },
          // Optimistic-lock: updated_at, który klient ostatnio widział.
          baseUpdatedAt: baseUpdatedAtRef.current ?? undefined,
        },
      }).catch((err: unknown) => {
        // Konflikt = ktoś inny zapisał w międzyczasie; czytelny komunikat (PL/EN)
        // i przerwanie zapisu. Zmiany idą do szkicu, a baner nad edytorem prowadzi
        // przez wczytanie najnowszej wersji i nałożenie ich z powrotem.
        if (isEditConflict(err)) {
          const kept = keepDraft(snapshot);
          toast.error(
            t(kept.stored ? "adminPostPanes.conflict.blockedTitle" : "admin.editConflict"),
            { id: "edit-conflict" },
          );
        }
        throw err;
      });
      // Wiersz wczytano od nowa w trakcie zapisu (przywrócenie rewizji): świeży
      // odczyt jest nowszy od tej odpowiedzi - nie ruszamy bazy, cache ani pól.
      if (generation !== loadGenerationRef.current) return;
      // Przesuń bazę optimistic-locka na updated_at faktycznie zapisany.
      baseUpdatedAtRef.current = result?.updatedAt ?? baseUpdatedAtRef.current;
      // Autosave is a real successful save: advance the clean snapshot and the
      // query cache as one operation. Without the server `updated_at` in cache,
      // leaving and reopening this route reused the stale optimistic-lock base
      // and the very next edit failed with a false EDIT_CONFLICT.
      const persistedSnapshot: PageForm = {
        ...snapshot,
        updated_at: result?.updatedAt ?? snapshot.updated_at,
        ...(result?.noindexForced ? { seo_noindex: true } : {}),
      };
      // Strona testowa (`test-*`/`e2e-*`) publiczna wyłącznie z noindex - serwer
      // ustawił flagę sam; przełącznik w panelu SEO ma pokazać stan z bazy.
      if (result?.noindexForced) {
        toast.info(t("admin.seo.testNoindexForced"), { id: "test-page-noindex" });
        setForm((f) => (f ? { ...f, seo_noindex: true } : f));
      }
      // The server returns the canonical slug (uniqueSlug may have suffixed it
      // on collision). Navigate only to the persisted slug so the address bar
      // and the loaded record always match what is really in the database.
      const canonical = result?.slug ?? snapshot.slug;
      // Zapis, który zmienia status, slug albo rodzica, może zmienić to, KTÓRA
      // strona jest stroną główną (`useStaticHomepage` czyta zapisane wiersze).
      // Bez odświeżenia panel SEO trzymałby stary tryb do wyjścia z edytora.
      const previous = qc.getQueryData<PageForm>(["page-by-slug", tenantId, routeSlug]);
      if (
        previous &&
        (previous.status !== snapshot.status ||
          previous.slug !== canonical ||
          previous.parent_id !== snapshot.parent_id)
      ) {
        void qc.invalidateQueries({ queryKey: ["admin-seo-static-homepage"] });
      }
      qc.setQueryData<PageForm>(["page-by-slug", tenantId, routeSlug], {
        ...persistedSnapshot,
        slug: canonical,
      });
      // WAŻNE: autosave NIE może przebudowywać całego świata przy każdym
      // debounced zapisie. Wcześniej `qc.invalidateQueries(["page-by-slug",...])`
      // powodowało refetch strony, `history.reset(page)` wpisywał nowy obiekt
      // do formularza (nowa referencja, ta sama treść), a `useAutosave`
      // (Object.is) traktował to jako "dirty" i zapisywał ponownie -
      // stąd cykliczne "odświeżanie" edytora co ~1-3 s.
      //
      // Rozwiązanie mirrorujemy z admin.posts.$slug.tsx: cache listy tylko
      // w tle (refetchType: "none"), ciężkie inwalidacje (widget cache, SEO
      // cache, router.invalidate) odpalamy dopiero przy odmontowaniu
      // edytora - to zapewnia świeży stan przy następnej wizycie
      // użytkownika bez destabilizacji trwającej sesji edycji.
      void qc.invalidateQueries({ queryKey: ["admin-pages"], refetchType: "none" });
      // Kolizja = serwer zapisał INNY slug niż wysłany. Slug z pola jest już
      // znormalizowany (`normalizeSlugInput`); serwer obcina z niego jeszcze
      // tylko końcowy dywiz (autozapis w trakcie pisania „o-nas-…") - to nie
      // „slug zajęty", a nadpisanie pola zjadałoby redaktorowi dywiz pod
      // kursorem. Celowo NIE `slugifyTaxonomy`: tnie do 80 znaków, a serwer do
      // 120 - strona ze slugiem 81-120 znaków (z tytułu, z importu WP) dostawała
      // fałszywe ostrzeżenie przy KAŻDYM zapisie.
      if (canonical !== snapshot.slug && canonical !== snapshot.slug.replace(/-+$/, "")) {
        // Kolizja sluga nie może być cicha - pokaz ostrzeżenie i zsynchronizuj
        // formularz z wartością faktycznie zapisaną.
        toast.warning(
          t("admin.slugTaken", {
            slug: canonical,
          }),
        );
        setForm((f) => (f && f.slug === snapshot.slug ? { ...f, slug: canonical } : f));
      }
      if (canonical !== routeSlug) {
        qc.setQueryData<PageForm>(["page-by-slug", tenantId, canonical], {
          ...persistedSnapshot,
          slug: canonical,
        });
        navigate({ to: "/admin/pages/$slug", params: { slug: canonical }, replace: true });
      }
    },
    [id, update$, qc, navigate, routeSlug, tenantId, setForm, keepDraft, t],
  );

  // Autozapis - taki sam kontrakt jak w edytorze wpisów
  // (post-editor/hooks/usePostEditorForm): chroni przed utratą pracy przy awarii
  // lub zamknięciu karty. Bezpieczny dzięki optimistic-lockowi w updatePage
  // (baseUpdatedAt) - równoległa edycja nie nadpisze cicho cudzych zmian, a
  // konflikt jest sygnalizowany. saveFn celowo unika ciężkich inwalidacji przy
  // każdym debounce (patrz wyżej), więc nie powoduje "auto-refresh" edytora.
  // `enabled` dopiero po załadowaniu wiersza: pierwszy przebieg hooka przypina
  // czysty snapshot (bez zapisu), więc samo otwarcie strony nic nie bumpuje.
  const autosave = useAutosave<PageForm | null>({
    value: form,
    enabled: form !== null,
    resetKey: loadGeneration,
    save: saveFn,
  });
  lastSavedRef.current = autosave.lastSaved ?? null;
  const isDirty = autosave.isDirty;
  useUnsavedChangesGuard(isDirty || autosave.status === "saving" || busy);

  // Ciężkie inwalidacje (widget cache, SEO cache) odpalamy raz przy opuszczeniu
  // edytora, jeśli w trakcie sesji był realny zapis - żeby publiczne widoki
  // załadowały świeży stan przy następnej wizycie.
  const dirtyRef = useRef(false);
  useEffect(() => {
    if (autosave.status === "saved") dirtyRef.current = true;
  }, [autosave.status]);
  useEffect(() => {
    return () => {
      if (!dirtyRef.current) return;
      void qc.invalidateQueries({ queryKey: ["admin-pages"] });
      invalidateWidgetCaches(qc);
      emitWidgetCacheInvalidate();
      invalidateSeoCaches(qc, router);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Wiersz się nie wczytał (nieaktualny slug, strona w koszu, brak dostępu,
  // błąd sieci): komunikat i droga powrotu zamiast wiecznego „...".
  if (isError && !form) {
    return (
      <>
        <AdminPageHeader
          title={routeSlug}
          back={
            <Link
              to="/admin/pages"
              className="inline-flex items-center gap-1 underline-offset-2 hover:text-foreground hover:underline"
            >
              <ArrowLeft className="size-3.5 shrink-0" aria-hidden="true" /> {t("admin.back")}
            </Link>
          }
        />
        <AdminLoadError
          message={t("admin.pages.editor.loadError")}
          onRetry={() => void refetch()}
          retrying={isFetching}
        />
      </>
    );
  }

  if (isLoading || !form || !id) return <p role="status">{t("admin.loading")}</p>;

  const set = <K extends keyof PageForm>(k: K, v: PageForm[K]) =>
    history.set((f) => (f ? { ...f, [k]: v } : f), { coalesceKey: String(k) });

  const save = async () => {
    if (hasBlockingSeoIssues(seoIssues)) {
      toast.error(t("admin.seo.validation.blockToast"));
      return;
    }
    const pixelWarnings = seoIssues.filter((i) => i.severity === "warning");
    if (pixelWarnings.length > 0) {
      toast.warning(
        t("admin.seo.validation.warnToast", {
          count: pixelWarnings.length,
        }),
      );
    }
    setBusy(true);
    try {
      // Ręczny "Zapisz" = domknięcie autozapisu: flush czeka na najświeższą
      // wartość i ODRZUCA, gdy zapis padł - nigdy nie chwalimy się zapisem,
      // którego nie było.
      await autosave.flush();
      dirtyRef.current = true;
      toast.success(t("admin.saved"));
    } catch (e) {
      if (!isEditConflict(e)) {
        toast.error(e instanceof Error ? e.message : String(e));
      }
    } finally {
      setBusy(false);
    }
  };

  // Discard unsaved edits: revert to the last SAVED snapshot (autosave.lastSaved),
  // not the stale mount-time row - resetting to the fetched row leaves a dirty
  // form that a subsequent save would persist over newer already-saved work.
  const discardToSaved = () => {
    const target = autosave.lastSaved ?? page;
    if (target) history.reset(target);
  };

  // Przywrócenie rewizji nadpisuje wiersz w bazie i podbija jego `updated_at`.
  // Formularz MUSI wczytać go od nowa (treść, baza blokady, baza autozapisu):
  // inaczej pokazuje treść sprzed przywrócenia, a pierwsza edycja kończy się
  // fałszywym EDIT_CONFLICT na własnym przywróceniu redaktora.
  const onRevisionRestored = async () => {
    void qc.invalidateQueries({ queryKey: ["page-by-slug"], refetchType: "none" });
    const fresh = await refetch();
    if (fresh.isSuccess) loadForm(fresh.data);
    // Błąd z RPC to zwykły obiekt PostgREST, nie `Error` - wspólny mapper
    // daje przyjazny komunikat zamiast „[object Object]".
    else toastError(fresh.error, "load");
    void router.invalidate();
  };

  const del = async () => {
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
      toast.success(t("admin.deleted"));
      navigate({ to: "/admin/pages" });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const metaCard = (
    <div className="bg-card border border-border rounded-lg p-4 space-y-3">
      <h3 className="text-sm font-semibold inline-flex items-center gap-2 mb-1">
        <SettingsIcon className="w-4 h-4" /> Ustawienia strony
      </h3>
      <div>
        <Label>{t("admin.posts.status")}</Label>
        <Select value={form.status} onValueChange={(v) => set("status", v as PageStatus)}>
          <SelectTrigger aria-label={t("admin.posts.status")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="draft">{t("admin.status.draft")}</SelectItem>
            <SelectItem value="published">{t("admin.status.published")}</SelectItem>
            <SelectItem value="scheduled">{t("admin.status.scheduled")}</SelectItem>
            <SelectItem value="archived">{t("admin.status.archived")}</SelectItem>
          </SelectContent>
        </Select>
      </div>
      {form.status === "scheduled" && (
        <div>
          <Label>{t("admin.workflow.publishAt")}</Label>
          <DateInput
            type="datetime-local"
            value={isoToLocalInput(form.publish_at)}
            onChange={(e) => set("publish_at", localInputToIso(e.target.value))}
          />
          <p className="mt-1 text-[11px] text-muted-foreground">
            {!form.publish_at
              ? t("admin.workflow.publishAtRequired")
              : new Date(form.publish_at).getTime() <= Date.now()
                ? t("admin.workflow.publishAtPast")
                : t("admin.workflow.publishAtHint")}
          </p>
        </div>
      )}
      <div>
        <Label>{t("admin.posts.editor")}</Label>
        <div className="flex items-center gap-2 h-10 px-3 rounded-md border border-border bg-muted/40 text-sm">
          <span className="font-medium">Visual Builder</span>
          <span className="text-xs text-muted-foreground">
            {t("admin.pages.editor.builderLocked")}
          </span>
        </div>
      </div>
      <div>
        <FloatingInput
          label="Slug"
          value={form.slug}
          onChange={(e) => set("slug", normalizeSlugInput(e.target.value))}
          onBlur={(e) => set("slug", slugifyTaxonomy(e.target.value))}
        />
        <p className="text-[11px] text-muted-foreground mt-1">
          Zmiana slug zmieni adres URL tej strony (zarówno w panelu, jak i publicznie).
        </p>
      </div>
      <PageParentSelect
        tenantId={tenantId}
        value={form.parent_id}
        onChange={(v) => set("parent_id", v)}
        excludeId={form.id}
      />
      <FloatingInput
        label="Kolejność w menu"
        type="number"
        min={0}
        max={MENU_ORDER_MAX}
        step={1}
        value={form.menu_order}
        onChange={(e) => set("menu_order", clampMenuOrder(e.target.value))}
      />
      <div>
        <Label>Template strony</Label>
        <Select
          value={form.template_type}
          onValueChange={(v) => set("template_type", v as PageTemplateType)}
        >
          <SelectTrigger aria-label="Template strony">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {PAGE_TEMPLATES.map((t) => (
              <SelectItem key={t.id} value={t.id}>
                {t.label_pl}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-[11px] text-muted-foreground mt-1">
          {PAGE_TEMPLATES.find((x) => x.id === form.template_type)?.description_pl}
        </p>
      </div>
      <div>
        <Label>Header (override)</Label>
        <Select
          value={form.header_override ?? "default"}
          onValueChange={(v) => set("header_override", v === "default" ? null : v)}
        >
          <SelectTrigger aria-label="Header (override)">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="default">Domyślny</SelectItem>
            <SelectItem value="transparent">Przezroczysty</SelectItem>
            <SelectItem value="hidden">Ukryty</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div>
        <Label>{t("admin.posts.cover")}</Label>
        <div className="mt-1">
          <ImageSlot
            label=""
            value={form.cover_image_url ?? ""}
            onChange={(v) => set("cover_image_url", v || null)}
            hint="Zalecane 1200×630 px, JPG/PNG/WebP, < 500 KB. Używane jako miniatura i og:image."
            folder="pages/cover"
          />
        </div>
      </div>
    </div>
  );

  const displayTitle = (
    form.title_pl ||
    form.title_en ||
    form.slug ||
    t("admin.list.untitled")
  ).toString();
  // Strona główna odpowiada pod `/` - jej własny slug (`/main`) to 301.
  const previewHref = isHomepage ? "/" : `/${form.slug}`;
  // Ocena SEO czyta dokument aktywnego edytora - ten, który zobaczy czytelnik.
  const stored = {
    editor: form.editor,
    html: { pl: form.content_pl, en: form.content_en },
    builder: form.builder_data,
  };
  const contentPl = activeContent(stored, "pl");
  const contentEn = activeContent(stored, "en");
  const analyzed: AnalyzedContent = {
    entity: { kind: "page", id },
    slug: form.slug,
    pathSourcePageId: form.parent_id,
    homepage: isHomepage,
    noindex: form.seo_noindex ?? false,
    title: { pl: form.title_pl, en: form.title_en },
    excerpt: { pl: form.excerpt_pl, en: form.excerpt_en },
    seoTitle: { pl: form.seo_title_pl, en: form.seo_title_en },
    seoDescription: { pl: form.seo_description_pl, en: form.seo_description_en },
    content: { pl: contentPl, en: contentEn },
    takeaways: { pl: form.takeaways_pl, en: form.takeaways_en },
    published: form.status === "published",
    publishedAt: form.published_at,
    updatedAt: form.updated_at ?? null,
    saved: !isDirty,
  };

  return (
    <div className="space-y-4">
      <AdminPageHeader
        title={displayTitle}
        back={
          step === "details" ? (
            <Link
              to="/admin/pages"
              className="inline-flex items-center gap-1 underline-offset-2 hover:text-foreground hover:underline"
            >
              <ArrowLeft className="size-3.5 shrink-0" aria-hidden="true" /> {t("admin.back")}
            </Link>
          ) : (
            <button
              type="button"
              onClick={() => setStep("details")}
              className="inline-flex items-center gap-1 underline-offset-2 hover:text-foreground hover:underline"
            >
              <ArrowLeft className="size-3.5 shrink-0" aria-hidden="true" />{" "}
              {t("admin.pages.step.details")}
            </button>
          )
        }
        actions={
          <>
            <Button variant="ghost" onClick={del}>
              <Trash2 className="text-destructive" aria-hidden="true" /> {t("admin.delete")}
            </Button>
            <Button asChild variant="outline" title={t("admin.pages.preview")}>
              <a href={previewHref} target="_blank" rel="noopener noreferrer">
                <Eye aria-hidden="true" /> {t("admin.preview")}
              </a>
            </Button>
            <Button onClick={save} disabled={busy}>
              <Save aria-hidden="true" /> {busy ? t("admin.saving") : t("admin.save")}
            </Button>
          </>
        }
      />

      <ConflictDraftBanner {...conflictBanner} />

      {/* Strona renderowana z kodu (np. /pricing): builder nie ma tu wpływu na
          publiczny wygląd - edytowalne są wyłącznie tytuł, opis i SEO. */}
      {codeRoute && (
        <div className="flex flex-wrap items-start gap-3 rounded-[6px] border border-primary/30 bg-primary/5 px-4 py-3">
          <Code2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          <div className="space-y-1 text-sm">
            <p className="font-medium">{t("admin.pages.codePage.title")}</p>
            <p className="text-muted-foreground">
              {t("admin.pages.codePage.body", { path: codeRoute.path })}
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-0.5">
              <a
                href={codeRoute.path}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-block text-xs font-medium text-primary underline"
              >
                {t("admin.pages.codePage.open")}
              </a>
              {codeRoute.manage_path && (
                <Link
                  to={codeRoute.manage_path}
                  className="inline-block text-xs font-semibold text-primary underline"
                >
                  {lang === "en"
                    ? (codeRoute.manage_label_en ?? "Manage content")
                    : (codeRoute.manage_label_pl ?? "Zarządzaj treścią")}
                </Link>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant={step === "details" ? "secondary" : "ghost"}
            aria-current={step === "details" ? "step" : undefined}
            onClick={() => setStep("details")}
          >
            <SettingsIcon aria-hidden="true" /> 1. {t("admin.pages.step.details")}
          </Button>
          <Button
            type="button"
            variant={step === "content" ? "secondary" : "ghost"}
            aria-current={step === "content" ? "step" : undefined}
            onClick={() => setStep("content")}
          >
            <FileText aria-hidden="true" /> 2. {t("admin.pages.step.content")}
          </Button>
        </div>
        {/* Jeden pasek stanu dla obu stosów (wpisy/strony): status autozapisu,
            cofnij/ponów i odrzucenie zmian z potwierdzeniem - w pełni i18n. */}
        <AutosaveBar
          status={autosave.status}
          error={autosave.error}
          canUndo={history.canUndo}
          canRedo={history.canRedo}
          onUndo={history.undo}
          onRedo={history.redo}
          onDiscard={discardToSaved}
        />
      </div>

      {step === "details" ? (
        <div className="grid lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-5">
            <div className="bg-card border border-border rounded-lg p-5 space-y-5">
              <div>
                <h2 className="text-lg font-display font-semibold mb-1">
                  {t("admin.seo.pageDetails.title")}
                </h2>
                <p className="text-xs text-muted-foreground">{t("admin.seo.pageDetails.intro")}</p>
              </div>
              <div className="grid md:grid-cols-2 gap-4">
                <FloatingInput
                  label={`${t("admin.posts.titleCol")} (PL)`}
                  value={form.title_pl}
                  onChange={(e) => set("title_pl", e.target.value)}
                  className="text-lg font-display"
                />
                <FloatingInput
                  label={`${t("admin.posts.titleCol")} (EN)`}
                  value={form.title_en}
                  onChange={(e) => set("title_en", e.target.value)}
                  className="text-lg font-display"
                />
              </div>

              {/* Zajawka (excerpt), NIE opis meta: dawniej to pole nazywało się
                  „Opis strony · meta description" i stało nad drugim polem
                  „Opis meta" w panelu SEO - dwa pola o tej samej nazwie, z
                  innymi limitami i sprzecznymi werdyktami. */}
              <div className="space-y-3">
                <div className="grid md:grid-cols-2 gap-4">
                  <PageExcerptField
                    lang="pl"
                    value={form.excerpt_pl ?? ""}
                    onChange={(v) => set("excerpt_pl", v.trim() ? v : null)}
                    titleFallback={form.title_pl}
                  />
                  <PageExcerptField
                    lang="en"
                    value={form.excerpt_en ?? ""}
                    onChange={(v) => set("excerpt_en", v.trim() ? v : null)}
                    titleFallback={form.title_en}
                  />
                </div>
                <p className="text-[11px] text-muted-foreground">{t("admin.seo.excerpt.unique")}</p>
              </div>

              <SeoPanel
                value={{
                  seo_title_pl: form.seo_title_pl,
                  seo_title_en: form.seo_title_en,
                  seo_description_pl: form.seo_description_pl,
                  seo_description_en: form.seo_description_en,
                  seo_canonical_url: form.seo_canonical_url,
                  seo_noindex: form.seo_noindex ?? false,
                  seo_og_image_url: form.seo_og_image_url,
                  og_image_generated_url: form.og_image_generated_url,
                }}
                onChange={(patch) =>
                  history.set((f) => (f ? { ...f, ...patch } : f), {
                    coalesceKey: Object.keys(patch).sort().join("|"),
                  })
                }
                entity={{ kind: "page", id }}
                slug={form.slug}
                pathSourcePageId={form.parent_id}
                homepage={isHomepage}
                fallbackTitle={{ pl: form.title_pl, en: form.title_en }}
                fallbackDescription={{ pl: form.excerpt_pl, en: form.excerpt_en }}
                coverImageUrl={form.cover_image_url}
                contentHtml={{ pl: contentPl.html, en: contentEn.html }}
                contentBuilder={contentPl.builder}
                onIssuesChange={setSeoIssues}
              />

              <ContentAnalysis
                {...analyzed}
                onShowText={(text, lang) => {
                  setTextLang(lang);
                  setStep("content");
                  return showInText(text, lang);
                }}
              />

              <PostSettingsMetabox
                entityType="page"
                entityId={id}
                tocOverride={form.toc_override ?? null}
                onTocOverrideChange={(next) => set("toc_override", next)}
                takeawaysPl={form.takeaways_pl ?? []}
                takeawaysEn={form.takeaways_en ?? []}
                takeawaysVariant={form.takeaways_variant ?? null}
                onTakeawaysChange={(lang, next) =>
                  set(lang === "pl" ? "takeaways_pl" : "takeaways_en", next)
                }
                onTakeawaysVariantChange={(next) => set("takeaways_variant", next)}
              />

              <div className="flex justify-end pt-2 border-t border-border">
                <Button
                  onClick={() => setStep("content")}
                  disabled={!form.title_pl.trim() && !form.title_en.trim()}
                >
                  {t("admin.seo.pageDetails.goToContent")} <ArrowRight aria-hidden="true" />
                </Button>
              </div>
            </div>
          </div>
          <aside className="space-y-5">
            {metaCard}
            <AccessSettingsPane entityType="page" entityId={id} />
            {id && (
              <RevisionsCard
                entityType="page"
                entityId={id}
                onRestored={() => void onRevisionRestored()}
              />
            )}
          </aside>
        </div>
      ) : (
        <div className="space-y-5">
          <PageBuilderPane
            form={form}
            set={set}
            homepage={isHomepage}
            initialLang={textLang}
            reviewPane={(frame) => <ContentReview {...analyzed} frame={frame} />}
          />
        </div>
      )}
    </div>
  );
}

function PageBuilderPane({
  form,
  set,
  homepage,
  initialLang,
  reviewPane,
}: {
  form: { builder_data: BuilderDocument | null };
  set: (k: "builder_data", v: BuilderDocument) => void;
  homepage: boolean;
  initialLang?: "pl" | "en";
} & Pick<ComponentProps<typeof Builder>, "reviewPane">) {
  // Seed the canvas language from the admin UI language so an English admin
  // does not land on the Polish content tab (and Polish editor chrome).
  const adminLang = useAdminLang();
  const [lang, setLang] = useState<"pl" | "en">(initialLang ?? adminLang);
  return (
    <Builder
      value={form.builder_data}
      onChange={(v) => set("builder_data", v)}
      lang={lang}
      onLangChange={setLang}
      homepage={homepage}
      reviewPane={reviewPane}
    />
  );
}

/**
 * Zajawka strony (`excerpt_pl/en`): streszczenie na listy, karty i RSS - i opis
 * meta ZASTĘPCZY, gdy panel SEO nie ma własnego. Limit jest limitem zapisu
 * (`CONTENT_EXCERPT_MAX_CHARS`, ten sam co w schemacie serwera) i pole go nie
 * przekracza (`maxLength`), zamiast po cichu obcinać wklejony tekst. O tym, czy
 * Google utnie opis, mówi panel SEO (budżet pikselowy), nie to pole.
 */
function PageExcerptField({
  lang,
  value,
  onChange,
  titleFallback,
}: {
  lang: "pl" | "en";
  value: string;
  onChange: (v: string) => void;
  titleFallback: string;
}) {
  const { t } = useTranslation();
  const fieldId = useId();
  const hintId = `${fieldId}-hint`;
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <Label htmlFor={fieldId}>
          {t("admin.seo.excerpt.label", { lang: lang.toUpperCase() })}
        </Label>
        <span className="text-[11px] text-muted-foreground tabular-nums">
          {t("admin.seo.excerpt.counter", {
            count: value.length,
            max: CONTENT_EXCERPT_MAX_CHARS,
          })}
        </span>
      </div>
      <Textarea
        id={fieldId}
        value={value}
        maxLength={CONTENT_EXCERPT_MAX_CHARS}
        onChange={(e) => onChange(e.target.value)}
        placeholder={t("admin.seo.excerpt.placeholder", { title: titleFallback || "…" })}
        aria-describedby={hintId}
        rows={3}
        className="resize-y"
      />
      <p id={hintId} className="text-[11px] text-muted-foreground">
        {t("admin.seo.excerpt.hint")}
      </p>
    </div>
  );
}
