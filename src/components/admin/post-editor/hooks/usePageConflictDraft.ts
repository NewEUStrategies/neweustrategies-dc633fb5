// Konflikt edycji strony: odłożenie zmian, wczytanie najnowszej wersji i
// nałożenie ich z powrotem. Odpowiednik przepływu z edytora wpisu.
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/hooks/useAuth";
import { confirmDialog } from "@/lib/appDialogs";
import {
  isEmptyConflictDraft,
  mergeConflictDrafts,
  readConflictDraft,
  removeConflictDraft,
  writeConflictDraft,
  type ConflictDraft,
} from "../lib/conflictDraft";
import {
  changedPageFields,
  pendingPageDraft,
  type PageDraftSource,
} from "../lib/pageConflictDraft";
import "@/lib/i18n-admin-post-panes";

interface PageConflict {
  phase: "blocked" | "found";
  draft: ConflictDraft;
  stored: boolean;
}

export function usePageConflictDraft<F extends PageDraftSource>({
  loaded,
  form,
  clean,
  reload,
  setForm,
}: {
  /** Wiersz właśnie wczytany do edytora (nowa tożsamość = nowa strona). */
  loaded: F | null | undefined;
  form: F | null;
  /** Ostatnio zapisana wersja, na której redaktor pracował. */
  clean: () => F | null;
  /** Wczytuje najnowszy wiersz do formularza; `null` = odczyt się nie udał. */
  reload: () => Promise<F | null>;
  setForm: (update: (current: F | null) => F | null) => void;
}) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const [conflict, setConflict] = useState<PageConflict | null>(null);
  /** Szkic z poprzedniej sesji, o którym redaktor jeszcze nie zdecydował. */
  const undecidedRef = useRef<ConflictDraft | null>(null);

  const show = useCallback((next: PageConflict | null) => {
    if (next?.phase !== "blocked") undecidedRef.current = next?.draft ?? null;
    setConflict(next);
  }, []);

  /** Po wczytaniu wiersza: zostaje tylko to, czego w nim jeszcze nie ma. */
  const offer = useCallback(
    (draft: ConflictDraft, row: F, stored: boolean) => {
      const pending = pendingPageDraft(draft, row);
      if (isEmptyConflictDraft(pending)) {
        if (userId) removeConflictDraft(userId, row.id);
        show(null);
      } else show({ phase: "found", draft: pending, stored });
    },
    [show, userId],
  );

  const checkedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!loaded || !userId || checkedRef.current === loaded.id) return;
    checkedRef.current = loaded.id;
    const stored = readConflictDraft(userId, loaded.id);
    if (stored) offer(stored, loaded, true);
    else show(null);
  }, [loaded, userId, offer, show]);

  const keepDraft = useCallback(
    (snapshot: F): PageConflict => {
      const draft = mergeConflictDrafts(undecidedRef.current, {
        fields: changedPageFields(snapshot, clean()),
        taxonomy: {},
        savedAt: Date.now(),
      });
      const stored = userId !== null && writeConflictDraft(userId, snapshot.id, draft);
      const next: PageConflict = { phase: "blocked", draft, stored };
      show(next);
      return next;
    },
    [clean, show, userId],
  );

  const reloadLatest = async () => {
    // Redaktor mógł pisać dalej po odrzuconym zapisie - bierzemy bieżący stan.
    const kept = form ? keepDraft(form) : conflict;
    const fresh = await reload();
    if (fresh && kept) offer(kept.draft, fresh, kept.stored);
  };

  const applyDraft = () => {
    if (!conflict) return;
    const { fields } = conflict.draft;
    setForm((current) => (current ? { ...current, ...(fields as Partial<F>) } : current));
    if (userId && form) removeConflictDraft(userId, form.id);
    show(null);
  };

  const discardDraft = async () => {
    const confirmed = await confirmDialog({
      title: t("adminPostPanes.conflict.discardConfirm"),
      destructive: true,
      confirmLabel: t("adminPostPanes.conflict.discard"),
    });
    if (!confirmed) return;
    if (userId && form) removeConflictDraft(userId, form.id);
    show(null);
  };

  return {
    keepDraft,
    banner: {
      conflict,
      canApplyDraft: conflict?.phase === "found",
      reloadLatest: () => void reloadLatest(),
      applyDraft,
      discardDraft,
    },
  };
}
