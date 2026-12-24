// Maszyna stanu formularza edytora wpisu: undo/redo + autosave + zapisy ze
// zmianą statusu + miękka bramka checklisty publikacji + inwalidacje przy
// wyjściu. Wyodrębnione 1:1 z trasy admin.posts.$slug (rozbicie monolitu;
// zachowanie bez zmian - komentarze wyjaśniające przeniesione razem z kodem).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { updatePost, deletePost } from "@/lib/content.functions";
import { registerMediaUpload } from "@/lib/media.functions";
import { uploadAndRegisterMedia, IMAGE_MIME } from "@/lib/media/upload";
import { persistDataUrlImages, type DecodedDataUrl } from "@/lib/blocks/persistImages";
import {
  applyPersistedImages,
  historyShortcut,
  missingRequiredKeys,
  replaceFormImageUrls,
} from "../lib";
import { useHistory } from "@/hooks/useHistory";
import { useAutosave } from "@/hooks/useAutosave";
import { useUnsavedChangesGuard } from "@/hooks/useUnsavedChangesGuard";
import { buildPublishChecklist, isPublishTransition } from "@/lib/content/publishChecklist";
import { disclosureGaps } from "@/lib/content/sponsored";
// Nakładka rejestruje klucze EFEKTEM UBOCZNYM importu, a ten hook woła
// `adminPostPanes.sponsored.*` w obsłudze odrzuconej publikacji. Bez tej linijki
// redaktor zobaczyłby w toaście goły klucz zamiast komunikatu - i to dokładnie
// w momencie, w którym potrzebuje wiedzieć, czego brakuje.
import "@/lib/i18n-admin-post-panes";
// To samo dla `blocks.clipboard.imagePersistFailed` (toast zapisu wklejonych
// grafik): klucz należy do nakładki edytora bloków, nie do rdzenia języka,
// a zapis biegnie też dla dokumentu buildera, gdy edytor bloków nie był
// zamontowany - więc hook nie może liczyć na to, że kanwa już ją dociągnęła.
import "@/lib/i18n-admin-blocks";
import { statusOptionsFor, type PostWorkflowStatus } from "@/lib/content/workflow";
import { useAuth } from "@/hooks/useAuth";
import { confirmDialog } from "@/lib/appDialogs";
import {
  invalidateWidgetCaches,
  emitWidgetCacheInvalidate,
} from "@/lib/builder/widgetCacheInvalidation";
import { invalidateSeoCaches } from "@/lib/seo/invalidate";
import { validateSeoPanel, type SeoIssue } from "@/lib/seo/validation";
import { SEO_DESCRIPTION_MAX_CHARS, SEO_TITLE_MAX_CHARS } from "@/lib/seo/limits";
import {
  DEFAULT_SEO_SETTINGS,
  effectiveTitleSuffix,
  SEO_SETTINGS_KEY,
  SeoSettingsSchema,
} from "@/lib/seo/settings";
import { useSiteSetting } from "@/lib/useSiteSetting";
import {
  buildPostPatch,
  isScheduledInPast,
  nextBaseUpdatedAt,
  resolveSlugOutcome,
  saveErrorDescriptor,
  seoSaveGate,
} from "../lib/postPatch";
import type { PostForm } from "../types";
import {
  applyConflictDraft,
  changedPostFields,
  isEmptyConflictDraft,
  mergeConflictDrafts,
  pendingConflictDraft,
  readConflictDraft,
  removeConflictDraft,
  samePostContent,
  writeConflictDraft,
  type ConflictDraft,
} from "../lib/conflictDraft";
import type { PostEditorData } from "./usePostEditorData";

type TaxonomyKey = "cats" | "tags" | "programs" | "regions";

/**
 * Zaznaczenia taksonomii w zapisie. `undefined` = relacja nie jest jeszcze
 * wczytana dla TEGO wpisu - `updatePost` traktuje brak pola jako „nie ruszaj",
 * a pustą listę jako „zdejmij wszystko".
 */
export interface TaxonomySelection {
  cats: string[] | undefined;
  tags: string[] | undefined;
  programs: string[] | undefined;
  regions: string[] | undefined;
}

const NO_TAXONOMY_LOADED: Readonly<Record<TaxonomyKey, string | null>> = {
  cats: null,
  tags: null,
  programs: null,
  regions: null,
};

const TAXONOMY_KEYS = ["cats", "tags", "programs", "regions"] as const;

const EMPTY_TAXONOMY: TaxonomySelection = {
  cats: undefined,
  tags: undefined,
  programs: undefined,
  regions: undefined,
};

function sameIds(a: readonly string[] | undefined, b: readonly string[] | undefined): boolean {
  if (a === undefined || b === undefined) return a === b;
  return a.length === b.length && a.every((id) => b.includes(id));
}

const sameTaxonomy = (a: TaxonomySelection, b: TaxonomySelection): boolean =>
  TAXONOMY_KEYS.every((key) => sameIds(a[key], b[key]));

/**
 * Konflikt edycji widoczny w edytorze:
 *  - `blocked` - serwer odrzucił zapis tej sesji; dalej prowadzi tylko wczytanie
 *    najnowszej wersji,
 *  - `found` - przy otwarciu wpisu czekał szkic z poprzedniego konfliktu.
 */
export interface EditConflictState {
  phase: "blocked" | "found";
  draft: ConflictDraft;
  /** Szkic leży w magazynie przeglądarki, więc odświeżenie go nie gubi. */
  stored: boolean;
  /** Stan edytora, z którego powstał szkic (`blocked`). */
  form: PostForm | null;
  relations: TaxonomySelection;
}

export function usePostEditorForm(routeSlug: string, data: PostEditorData) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const router = useRouter();
  const qc = useQueryClient();
  const { tenantId, post, id } = data;
  // Editorial workflow: only admin / super_admin publish or schedule directly;
  // authors and editors submit for review (mirrored server-side + DB trigger).
  const { isAdmin: canPublish, user } = useAuth();
  const update$ = useServerFn(updatePost);
  const delete$ = useServerFn(deletePost);
  const registerUpload$ = useServerFn(registerMediaUpload);
  // Wklejone grafiki: dataUrl -> publiczny URL. Cache chroni przed ponownym
  // uploadem tej samej grafiki przy kolejnych autosave'ach tej sesji edycji.
  const imageUploadCacheRef = useRef(new Map<string, string>());

  const history = useHistory<PostForm | null>(null);
  const form = history.state;
  // Stabilna referencja do history.set dla saveFn (obiekt `history` zmienia
  // tozsamość co render, sam setter jest useCallback-owo stały).
  const setSlug = history.set;
  const [selectedCats, setSelectedCats] = useState<string[]>([]);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [selectedPrograms, setSelectedPrograms] = useState<string[]>([]);
  const [selectedRegions, setSelectedRegions] = useState<string[]>([]);
  // Dla którego wpisu dana taksonomia została wczytana z bazy. Zaznaczenia
  // startują jako `[]` - wysłane przed wczytaniem relacji (autozapis, zmiana
  // statusu) KASOWAŁY kategorie wpisu albo wpisywały mu kategorie poprzedniego.
  const [taxonomyLoadedFor, setTaxonomyLoadedFor] =
    useState<Record<TaxonomyKey, string | null>>(NO_TAXONOMY_LOADED);
  const [busy, setBusy] = useState(false);
  // Uwagi SEO liczone TU, z formularza - nie w panelu SEO. Panel montuje się
  // tylko w zakładce SEO, więc dotąd przy innej zakładce przegląd pokazywał
  // „SEO OK" bez żadnej walidacji, bramka „Zapisz" przepuszczała treść, a po
  // wyjściu z zakładki uwagi zamarzały, choć tytuł i zajawka dalej się zmieniały.
  const seoSettings = useSiteSetting(SEO_SETTINGS_KEY, DEFAULT_SEO_SETTINGS, SeoSettingsSchema);
  const titleSuffix = effectiveTitleSuffix(seoSettings);
  const hasForm = form !== null;
  const seoTitlePl = form?.seo_title_pl ?? null;
  const seoTitleEn = form?.seo_title_en ?? null;
  const seoDescPl = form?.seo_description_pl ?? null;
  const seoDescEn = form?.seo_description_en ?? null;
  const titlePl = form?.title_pl ?? "";
  const titleEn = form?.title_en ?? "";
  const excerptPl = form?.excerpt_pl ?? null;
  const excerptEn = form?.excerpt_en ?? null;
  const formSlug = form?.slug ?? "";
  const seoIssues = useMemo<SeoIssue[]>(
    () =>
      hasForm
        ? validateSeoPanel({
            value: {
              seo_title_pl: seoTitlePl,
              seo_title_en: seoTitleEn,
              seo_description_pl: seoDescPl,
              seo_description_en: seoDescEn,
              seo_canonical_url: null,
              seo_noindex: false,
              seo_og_image_url: null,
              og_image_generated_url: null,
            },
            fallbackTitle: { pl: titlePl, en: titleEn },
            fallbackDescription: { pl: excerptPl, en: excerptEn },
            slug: formSlug,
            titleCharLimit: SEO_TITLE_MAX_CHARS,
            descriptionCharLimit: SEO_DESCRIPTION_MAX_CHARS,
            titleSuffix,
          })
        : [],
    [
      hasForm,
      seoTitlePl,
      seoTitleEn,
      seoDescPl,
      seoDescEn,
      titlePl,
      titleEn,
      excerptPl,
      excerptEn,
      formSlug,
      titleSuffix,
    ],
  );
  // Baza optimistic-locka: updated_at ostatnio załadowanego/zapisanego wiersza.
  // Aktualizowana z odpowiedzi serwera po każdym zapisie, by kolejny zapis nie
  // zgłaszał fałszywego konfliktu.
  const baseUpdatedAtRef = useRef<string | null>(null);

  // Stan zapisany w bazie, od którego liczymy „niezapisane": ostatnio wczytany
  // albo zapisany formularz i relacje. Relacje dociągają się PO wierszu wpisu -
  // porównanie migawki po tożsamości obiektu brało to za edycję i samo otwarcie
  // wpisu zapisywało go, podbijając `updated_at` i blokując osobę, która pisze.
  const cleanFormRef = useRef<PostForm | null>(null);
  const cleanTaxonomyRef = useRef<TaxonomySelection>(EMPTY_TAXONOMY);
  const formRef = useRef(form);
  formRef.current = form;
  // Pokolenie wczytania wiersza = klucz bazy autozapisu (`resetKey`).
  const [loadGeneration, setLoadGeneration] = useState(0);

  const resetForm = history.reset;
  const loadRow = useCallback(
    (row: PostForm) => {
      resetForm(row);
      cleanFormRef.current = row;
      baseUpdatedAtRef.current = row.updated_at ?? null;
      setLoadGeneration((n) => n + 1);
    },
    [resetForm],
  );

  // Pełny reset TYLKO przy pierwszym załadowaniu wpisu (post.id się zmienia).
  // Kolejny odczyt `post-by-slug` tego samego wpisu przyjmujemy wyłącznie, gdy
  // jest NOWSZY od bazy optimistic-locka i nie zabiera nikomu tekstu. Bez tego
  // zapis autorów, migracja do bloków i przywrócenie wersji - wszystkie z tego
  // samego ekranu - kończyły się konfliktem z samym sobą.
  const loadedPostIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!post) return;
    if (loadedPostIdRef.current === post.id) {
      const newer = Date.parse(post.updated_at ?? "") > Date.parse(baseUpdatedAtRef.current ?? "");
      if (!newer) return;
      if (formRef.current === cleanFormRef.current) {
        loadRow(post);
      } else if (cleanFormRef.current && samePostContent(post, cleanFormRef.current)) {
        // Treść bez zmian (np. sama lista autorów): przesuwamy tylko bazę.
        baseUpdatedAtRef.current = post.updated_at ?? null;
      }
      return;
    }
    loadedPostIdRef.current = post.id;
    loadRow(post);
    // Zaznaczenia należą do wpisu, nie do edytora: przy przejściu na inny wpis
    // bez przemontowania zostawały zaznaczenia POPRZEDNIEGO, a pierwszy zapis
    // wpisywał je nowemu. Efekty niżej (zadeklarowane PO tym) wczytają relacje
    // nowego wpisu, gdy tylko przyjdą.
    setSelectedCats([]);
    setSelectedTags([]);
    setSelectedPrograms([]);
    setSelectedRegions([]);
    setTaxonomyLoadedFor(NO_TAXONOMY_LOADED);
    cleanTaxonomyRef.current = EMPTY_TAXONOMY;
  }, [post, loadRow]);

  // Relacja z bazy: nowa baza porównania, a zaznaczenie nadpisujemy tylko wtedy,
  // gdy redaktor nie zdążył go zmienić.
  const adoptRelation = useCallback(
    (
      key: TaxonomyKey,
      postId: string,
      ids: string[],
      setSelected: (next: (current: string[]) => string[]) => void,
    ) => {
      const previous = cleanTaxonomyRef.current[key];
      cleanTaxonomyRef.current = { ...cleanTaxonomyRef.current, [key]: ids };
      setSelected((current) =>
        previous !== undefined && !sameIds(current, previous) ? current : ids,
      );
      setTaxonomyLoadedFor((s) => ({ ...s, [key]: postId }));
    },
    [],
  );
  useEffect(() => {
    if (!data.postCats || !id) return;
    adoptRelation(
      "cats",
      id,
      data.postCats.map((c) => c.category_id),
      setSelectedCats,
    );
  }, [data.postCats, id, adoptRelation]);
  useEffect(() => {
    if (!data.postTags || !id) return;
    adoptRelation(
      "tags",
      id,
      data.postTags.map((c) => c.tag_id),
      setSelectedTags,
    );
  }, [data.postTags, id, adoptRelation]);
  useEffect(() => {
    if (!data.postPrograms || !id) return;
    adoptRelation(
      "programs",
      id,
      data.postPrograms.map((p) => p.program_id),
      setSelectedPrograms,
    );
  }, [data.postPrograms, id, adoptRelation]);
  useEffect(() => {
    if (!data.postRegions || !id) return;
    adoptRelation(
      "regions",
      id,
      data.postRegions.map((r) => r.region_id),
      setSelectedRegions,
    );
  }, [data.postRegions, id, adoptRelation]);

  // Migawka taksonomii WPISU Z FORMULARZA: tylko relacje wczytane dla tego
  // samego wpisu; pozostałe jadą jako `undefined` (serwer ich nie dotyka).
  const formPostId = form?.id ?? null;
  const taxonomy = useMemo<TaxonomySelection>(() => {
    const pick = (key: TaxonomyKey, ids: string[]): string[] | undefined =>
      formPostId !== null && taxonomyLoadedFor[key] === formPostId ? ids : undefined;
    return {
      cats: pick("cats", selectedCats),
      tags: pick("tags", selectedTags),
      programs: pick("programs", selectedPrograms),
      regions: pick("regions", selectedRegions),
    };
  }, [
    formPostId,
    taxonomyLoadedFor,
    selectedCats,
    selectedTags,
    selectedPrograms,
    selectedRegions,
  ]);

  // Keyboard shortcuts: Ctrl/Cmd+Z = undo, Shift+Ctrl/Cmd+Z (or Ctrl+Y) = redo
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const action = historyShortcut(e);
      if (!action) return;
      e.preventDefault();
      if (action === "undo") history.undo();
      else history.redo();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [history.undo, history.redo]);

  // Wklejone grafiki (data-URL z Worda / zrzutów ekranu) muszą przy zapisie
  // trafić do biblioteki mediów, a dokument dostać publiczne adresy storage -
  // baza nie przechowuje base64, a grafika jest widoczna w /admin/media.
  const persistPastedImages = useCallback(
    // Generyk przenosi typ dokumentu wołającego na wylot (LocalizedBlocks,
    // BuilderDocument) - bez niego każde wejście i wyjście wymagało pary
    // rzutowań, bo interfejs nie jest przypisywalny do `Json` (brak sygnatury
    // indeksu). Uzasadnienie przy `replaceDataUrlImages`.
    async <T>(doc: T | null | undefined): Promise<{ doc: T | null; changed: boolean }> => {
      if (!doc || !user?.id || !tenantId) return { doc: doc ?? null, changed: false };
      const upload = async (decoded: DecodedDataUrl): Promise<string> => {
        const file = new File([decoded.bytes as BlobPart], decoded.filename, {
          type: decoded.mime,
        });
        const uploaded = await uploadAndRegisterMedia({
          file,
          tenantId,
          userId: user.id,
          registerMedia: registerUpload$,
          allowedMime: IMAGE_MIME,
          subfolder: "posts",
        });
        return uploaded.publicUrl;
      };
      const result = await persistDataUrlImages(doc, upload, imageUploadCacheRef.current);
      if (result.failed > 0) {
        toast.warning(
          t("blocks.clipboard.imagePersistFailed", {
            count: result.failed,
          }),
          { id: "blocks-image-persist" },
        );
      }
      if (result.changed) {
        // Ten sam mapping nakładamy na BIEŻĄCY stan formularza (mógł już
        // zawierać nowsze zmiany tekstu) - edytor od razu pokazuje URL-e
        // storage i kolejny autosave nie wgrywa grafik ponownie.
        // `replaceDataUrlImages` zachowuje referencję przy braku trafień,
        // więc niezmieniony formularz nie generuje dodatkowego autosave'u.
        setSlug((f) => replaceFormImageUrls(f, result.replacements));
      }
      return { doc: result.doc, changed: result.changed };
    },
    [user?.id, tenantId, registerUpload$, setSlug, t],
  );

  // ── Konflikt edycji: lokalny szkic zamiast utraty tekstu ──────────────────
  const userId = user?.id ?? null;
  const [conflict, setConflict] = useState<EditConflictState | null>(null);
  // Szkic zastany przy otwarciu, o którym redaktor jeszcze nie zdecydował -
  // następny konflikt ma go uzupełnić, nie nadpisać.
  const undecidedDraftRef = useRef<ConflictDraft | null>(null);
  // Nałożony szkic znika z magazynu dopiero, gdy jego treść jest w bazie.
  const draftAppliedRef = useRef(false);
  const blockedRef = useRef(false);
  const [reloading, setReloading] = useState(false);

  useEffect(() => {
    undecidedDraftRef.current = null;
    draftAppliedRef.current = false;
    blockedRef.current = false;
    setConflict(null);
    if (!userId || !formPostId) return;
    const stored = readConflictDraft(userId, formPostId);
    if (!stored) return;
    const draft = cleanFormRef.current
      ? pendingConflictDraft(stored, cleanFormRef.current)
      : stored;
    if (isEmptyConflictDraft(draft)) {
      removeConflictDraft(userId, formPostId);
      return;
    }
    undecidedDraftRef.current = draft;
    setConflict({ phase: "found", draft, stored: true, form: null, relations: EMPTY_TAXONOMY });
  }, [userId, formPostId]);

  /** Odkłada bieżące zmiany do szkicu; zwraca, czy przeglądarka go przyjęła. */
  const keepConflictDraft = useCallback(
    (current: PostForm, relations: TaxonomySelection): boolean => {
      const changed = TAXONOMY_KEYS.filter(
        (key) =>
          relations[key] !== undefined && !sameIds(relations[key], cleanTaxonomyRef.current[key]),
      );
      const draft = mergeConflictDrafts(undecidedDraftRef.current, {
        fields: changedPostFields(current, cleanFormRef.current),
        taxonomy: Object.fromEntries(changed.map((key) => [key, relations[key]])),
        savedAt: Date.now(),
      });
      const stored = userId !== null && writeConflictDraft(userId, current.id, draft);
      blockedRef.current = true;
      setConflict({ phase: "blocked", draft, stored, form: current, relations });
      return stored;
    },
    [userId],
  );

  /** Zapis przeszedł: odłożone zmiany są w bazie, zostaje tylko szkic bez decyzji. */
  const settleConflictDraft = useCallback(
    (postId: string) => {
      draftAppliedRef.current = false;
      blockedRef.current = false;
      const undecided = undecidedDraftRef.current;
      if (userId !== null) {
        if (undecided) writeConflictDraft(userId, postId, undecided);
        else removeConflictDraft(userId, postId);
      }
      setConflict(
        undecided && {
          phase: "found",
          draft: undecided,
          stored: true,
          form: null,
          relations: EMPTY_TAXONOMY,
        },
      );
    },
    [userId],
  );

  const saveFn = useCallback(
    async (input: PostForm | null, relations: TaxonomySelection) => {
      if (!input) return;
      const carriesDraft = draftAppliedRef.current;
      const persistedBlocks = await persistPastedImages(input.blocks_data);
      const persistedBuilder = await persistPastedImages(input.builder_data);
      // Osobna, niemutowalna referencja: parametr po podmianie gubi zawężenie
      // typu (`PostForm | null`), a dalej korzystamy z niego po `await`.
      const snapshot: PostForm = applyPersistedImages(input, persistedBlocks, persistedBuilder);
      const result = await update$({
        data: {
          // Wpis Z MIGAWKI, nie z bieżącego renderu: w chwili przejścia na inny
          // wpis `id` trasy już wskazuje nowy, a formularz jeszcze stary.
          id: snapshot.id || id,
          fields: buildPostPatch(snapshot),
          categories: relations.cats,
          tags: relations.tags,
          programs: relations.programs,
          regions: relations.regions,
          // Optimistic-lock: updated_at, który klient ostatnio widział.
          baseUpdatedAt: baseUpdatedAtRef.current ?? undefined,
        },
      }).catch((err: unknown) => {
        // Klasyfikacja jest regułą (`saveErrorDescriptor`), tekst powstaje tutaj
        // - tylko klient zna język panelu. Nierozpoznany błąd leci dalej surowy,
        // zamiast zostać przykryty ogólnikiem.
        const descriptor = saveErrorDescriptor(err);
        if (descriptor?.kind === "conflict") {
          const kept = keepConflictDraft(input, relations);
          toast.error(t(kept ? "adminPostPanes.conflict.blockedKept" : "admin.editConflict"), {
            id: "edit-conflict",
          });
        }
        if (descriptor?.kind === "disclosureGaps") {
          toast.error(
            t("adminPostPanes.sponsored.gapToast", {
              fields: descriptor.gaps
                .map((gap) => t(`adminPostPanes.sponsored.gap.${gap}`))
                .join(", "),
            }),
            { id: "sponsored-disclosure-gap" },
          );
        }
        throw err;
      });
      // Przesuń bazę optimistic-locka na updated_at faktycznie zapisany, by
      // kolejny zapis nie zgłaszał fałszywego konfliktu.
      baseUpdatedAtRef.current = nextBaseUpdatedAt(baseUpdatedAtRef.current, result);
      cleanFormRef.current = input;
      const cleanTaxonomy = { ...cleanTaxonomyRef.current };
      for (const key of TAXONOMY_KEYS) cleanTaxonomy[key] = relations[key] ?? cleanTaxonomy[key];
      cleanTaxonomyRef.current = cleanTaxonomy;
      if (carriesDraft || blockedRef.current) settleConflictDraft(snapshot.id);
      // Serwer mógł znormalizować slug (uniqueSlug dopisuje sufiks przy
      // kolizji). Nawigujemy WYŁĄCZNIE na slug faktycznie zapisany -
      // przejście na slug wpisany w formularzu załadowałoby CUDZY wpis,
      // który go posiada ("podmiana" edytowanego posta).
      const slugOutcome = resolveSlugOutcome(snapshot.slug, result?.slug, routeSlug);
      const canonicalSlug = slugOutcome.slug;
      // WAZNE: autosave nie moze przebudowywac calego swiata przy kazdym
      // debounced zapisie - to powodowalo "auto-refresh" edytora (loadery
      // route'a znow pobieraly wiersz posta, cache widgetow leciał, a
      // router.invalidate() re-renderowal cala trase). Tutaj robimy WYLACZNIE
      // to co niezbedne dla poprawnosci UI: uaktualnienie listy w tle
      // (nastepna wizyta /admin/posts) i sygnal statusu. Cieze inwalidacje
      // (widget cache, SEO cache, router.invalidate) sa uruchamiane dopiero
      // przez explicit "Publikuj/Zapisz i wyjdz" lub przy odmontowaniu edytora.
      void qc.invalidateQueries({ queryKey: ["admin-posts"], refetchType: "none" });

      if (slugOutcome.collided) {
        // Kolizja nie może być cicha: pokaz stan błędu/ostrzeżenia i zsynchronizuj
        // pole formularza z tym, co realnie trafiło do bazy.
        toast.warning(
          t("admin.slugTaken", {
            slug: canonicalSlug,
          }),
        );
        setSlug((f) => (f && f.slug === snapshot.slug ? { ...f, slug: canonicalSlug } : f));
      }
      if (slugOutcome.mustNavigate) {
        navigate({ to: "/admin/posts/$slug", params: { slug: canonicalSlug }, replace: true });
      }
    },
    [
      id,
      update$,
      persistPastedImages,
      qc,
      navigate,
      routeSlug,
      setSlug,
      t,
      keepConflictDraft,
      settleConflictDraft,
    ],
  );

  // Track tuple [form, cats, tags] for autosave so taxonomies persist too.
  const autoValue = useMemo(() => ({ form, ...taxonomy }), [form, taxonomy]);
  const autosave = useAutosave({
    value: autoValue,
    enabled: !!form,
    // Relacje porównujemy po treści ze stanem w bazie (`cleanTaxonomyRef`), nie
    // z migawką: jej tożsamość zmienia samo dociągnięcie relacji.
    equals: (current, saved) =>
      Object.is(current.form, saved.form) &&
      TAXONOMY_KEYS.every(
        (key) => current[key] === undefined || sameIds(current[key], cleanTaxonomyRef.current[key]),
      ),
    // Nowy wiersz w formularzu (inny wpis, świeższa wersja) = nowa baza
    // autozapisu: zaległy zapis poprzedniego przepada, a jego migawka nie staje
    // się `lastSaved` (cel „odrzuć").
    resetKey: loadGeneration,
    save: async (v) => {
      await saveFn(v.form, v);
    },
  });
  // Tab close / route change with unsaved edits -> confirmation prompt. Zmiany
  // odłożone do szkicu przeżyją wyjście, więc nie ma przed czym ostrzegać.
  const keptInDraft =
    conflict?.phase === "blocked" &&
    conflict.stored &&
    conflict.form === form &&
    sameTaxonomy(conflict.relations, taxonomy);
  useUnsavedChangesGuard((autosave.isDirty || autosave.status === "saving") && !keptInDraft);

  // Przeładowanie dopiero PO renderze, w którym strażnik wyjścia widzi szkic.
  useEffect(() => {
    if (!reloading) return;
    setReloading(false);
    window.location.reload();
  }, [reloading]);

  /** Wczytuje najnowszą wersję wpisu; zmiany czekają potem jako szkic. */
  const reloadLatest = () => {
    if (form) keepConflictDraft(form, taxonomy);
    setReloading(true);
  };

  /** Szkic z relacjami można nałożyć dopiero, gdy relacje wpisu są wczytane. */
  const canApplyDraft =
    conflict?.phase === "found" &&
    TAXONOMY_KEYS.every(
      (key) => conflict.draft.taxonomy[key] === undefined || taxonomy[key] !== undefined,
    );

  const applyDraft = () => {
    if (!conflict || !canApplyDraft) return;
    const { draft } = conflict;
    history.set((f) => (f ? applyConflictDraft(f, draft) : f));
    if (draft.taxonomy.cats) setSelectedCats(draft.taxonomy.cats);
    if (draft.taxonomy.tags) setSelectedTags(draft.taxonomy.tags);
    if (draft.taxonomy.programs) setSelectedPrograms(draft.taxonomy.programs);
    if (draft.taxonomy.regions) setSelectedRegions(draft.taxonomy.regions);
    undecidedDraftRef.current = null;
    draftAppliedRef.current = true;
    setConflict(null);
  };

  const discardDraft = async () => {
    const ok = await confirmDialog({
      title: t("adminPostPanes.conflict.discardConfirm"),
      destructive: true,
      confirmLabel: t("adminPostPanes.conflict.discard"),
    });
    if (!ok) return;
    if (userId && formPostId) removeConflictDraft(userId, formPostId);
    undecidedDraftRef.current = null;
    setConflict(null);
  };

  // Ciezkie inwalidacje (widget cache, SEO cache, router.invalidate) NIE
  // odpalaja sie przy kazdym autozapisie (patrz saveFn) - to powodowaloby
  // ciagle "auto-refresh" edytora. Zamiast tego uruchamiamy je raz przy
  // opuszczeniu edytora, tak zeby publiczne widoki i dashboard SEO zaladowaly
  // swiezy stan przy nastepnej wizycie uzytkownika.
  const dirtyRef = useRef(false);
  useEffect(() => {
    if (autosave.status === "saved") dirtyRef.current = true;
  }, [autosave.status]);
  useEffect(() => {
    return () => {
      if (!dirtyRef.current) return;
      void qc.invalidateQueries({ queryKey: ["admin-posts"] });
      invalidateWidgetCaches(qc);
      emitWidgetCacheInvalidate();
      invalidateSeoCaches(qc, router);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const set = useCallback(
    <K extends keyof PostForm>(k: K, v: PostForm[K]) =>
      history.set((f) => (f ? { ...f, [k]: v } : f), { coalesceKey: String(k) }),
    [history.set],
  );

  // Konflikt i braki deklaracji nazwał już `saveFn` - surowy komunikat z kodem
  // przykryłby ten czytelny.
  const reportSaveError = (e: unknown) => {
    if (saveErrorDescriptor(e)) return;
    toast.error(e instanceof Error ? e.message : String(e));
  };

  const save = async () => {
    const gate = seoSaveGate(seoIssues);
    if (gate.kind === "blocked") {
      toast.error(t("admin.seo.validation.blockToast"));
      return;
    }
    if (gate.kind === "warn") {
      toast.warning(t("admin.seo.validation.warnToast", { count: gate.count }));
    }
    setBusy(true);
    try {
      await autosave.flush();
      toast.success(t("admin.saved"));
    } catch (e) {
      reportSaveError(e);
    } finally {
      setBusy(false);
    }
  };

  // Discard unsaved edits by reverting to the last SAVED snapshot - not the
  // stale mount-time row (autosave would then persist that stale content over
  // newer already-saved work).
  const discardToSaved = () => {
    const saved = autosave.lastSaved;
    // Migawka innego wpisu nigdy nie wraca do formularza (bezpiecznik obok
    // `resetKey` autozapisu).
    if (saved.form && form && saved.form.id !== form.id) return;
    if (saved.form) history.reset(saved.form);
    // Relacje wracają do stanu z bazy. Niewczytana nie ma czego przywracać -
    // `[]` w jej miejscu zdjęłoby wszystkie przypisania przy następnym zapisie.
    const clean = cleanTaxonomyRef.current;
    if (clean.cats) setSelectedCats(clean.cats);
    if (clean.tags) setSelectedTags(clean.tags);
    if (clean.programs) setSelectedPrograms(clean.programs);
    if (clean.regions) setSelectedRegions(clean.regions);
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
      navigate({ to: "/admin/posts" });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  // Checklista publikacji: jedna ocena zasila kartę w sidebarze i miękką
  // bramkę przy wejściu w published/scheduled. Autosave i zwykłe zapisy już
  // opublikowanych wpisów nie przechodzą przez bramkę (isPublishTransition).
  const publishChecklist = form
    ? buildPublishChecklist({
        title_pl: form.title_pl,
        title_en: form.title_en,
        excerpt_pl: form.excerpt_pl,
        excerpt_en: form.excerpt_en,
        cover_image_url: form.cover_image_url,
        seo_description_pl: form.seo_description_pl,
        seo_description_en: form.seo_description_en,
        seo_noindex: form.seo_noindex,
        takeaways_pl: form.takeaways_pl,
        categoriesCount: selectedCats.length,
        tagsCount: selectedTags.length,
        // Jedno źródło prawdy z bramką serwerową (updatePost) - checklista nie
        // liczy tej reguły po swojemu, tylko woła tę samą funkcję domenową.
        sponsoredGaps: disclosureGaps(form),
      })
    : null;

  // Miękka bramka: przy brakach w pozycjach wymaganych pytamy, nie blokujemy.
  const confirmPublishGaps = async (nextStatus: PostWorkflowStatus): Promise<boolean> => {
    if (!form || !publishChecklist) return true;
    if (!isPublishTransition(form.status, nextStatus)) return true;
    if (publishChecklist.requiredOk) return true;
    const missing = missingRequiredKeys(publishChecklist)
      .map((key) => t(key))
      .join(", ");
    return confirmDialog({
      title: t("adminPostPanes.publishChecklist.gateTitle"),
      description: t("adminPostPanes.publishChecklist.gateBody", { missing }),
      confirmLabel: t("adminPostPanes.publishChecklist.publishAnyway"),
      cancelLabel: t("adminPostPanes.publishChecklist.backToEditing"),
    });
  };

  // Save with an explicit status transition (submit / approve / reject) in a
  // single snapshot, so autosave races cannot split the change in two.
  const applyStatus = async (status: PostWorkflowStatus) => {
    if (!form) return;
    if (!(await confirmPublishGaps(status))) return;
    const next: PostForm = { ...form, status };
    history.set(() => next);
    setBusy(true);
    try {
      await saveFn(next, taxonomy);
      toast.success(t("admin.saved"));
    } catch (e) {
      reportSaveError(e);
    } finally {
      setBusy(false);
    }
  };

  const onRevisionRestored = () => {
    void qc.invalidateQueries({ queryKey: ["post-by-slug", tenantId, routeSlug] });
    invalidateWidgetCaches(qc);
    emitWidgetCacheInvalidate();
  };

  const statusOptions = statusOptionsFor({ canPublish });
  const scheduledInPast = isScheduledInPast(form, Date.now());

  return {
    form,
    history,
    set,
    canPublish,
    busy,
    conflict,
    canApplyDraft,
    reloadLatest,
    applyDraft,
    discardDraft,
    seoIssues,
    selectedCats,
    setSelectedCats,
    selectedTags,
    setSelectedTags,
    selectedPrograms,
    setSelectedPrograms,
    selectedRegions,
    setSelectedRegions,
    autosave,
    save,
    discardToSaved,
    del,
    applyStatus,
    confirmPublishGaps,
    publishChecklist,
    onRevisionRestored,
    statusOptions,
    scheduledInPast,
  };
}

export type PostEditorFormApi = ReturnType<typeof usePostEditorForm>;
