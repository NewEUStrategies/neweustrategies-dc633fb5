// Do czego odnosi się pole wpisywania: odpowiedź na wiadomość albo poprawka
// własnej. Poprawka odrzucona przez serwer wraca do pola - także w rozmowie,
// z której nadawca zdążył wyjść.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { openChatWindow } from "./chatDockBus";
import { chatKeys } from "./keys";
import type { ChatMessage } from "./types";
import { useEditMessage, useMessages } from "./useMessages";

type ComposeTarget = { kind: "reply" | "edit"; message: ChatMessage } | null;

export function useComposeTarget(conversationId: string) {
  const { t } = useTranslation();
  const uid = useAuth().user?.id;
  const qc = useQueryClient();
  const { mutateAsync } = useEditMessage(conversationId);
  const [chosen, setTarget] = useState<ComposeTarget>(null);
  // Usuniętej wiadomości nie ma już co poprawiać ani cytować. `false`: historię
  // pobiera okno rozmowy, tu tylko z niej czytamy.
  const { data: history } = useMessages(conversationId, false);
  const deleted = useMemo(
    () =>
      !!chosen &&
      !!history?.pages.some((page) =>
        page.rows.some((row) => row.id === chosen.message.id && row.deleted_at),
      ),
    [chosen, history],
  );
  const target = deleted ? null : chosen;
  // Stan z chwili ODMOWY, nie zapisu, stąd refy zamiast wartości z renderu.
  const busyRef = useRef(false);
  const takenRef = useRef(false);
  takenRef.current = target !== null;
  const shownRef = useRef(false);
  useEffect(() => {
    shownRef.current = true;
    return () => void (shownRef.current = false);
  }, []);

  // Odrzucona poprawka, po którą nadawca sięgnął już po wyjściu z rozmowy: tamto
  // okno nie istnieje, więc przejmuje ją to, które otworzył na nowo.
  const { data: returnedEdit } = useQuery<ChatMessage | null>({
    queryKey: chatKeys.returnedEdit(uid, conversationId),
    queryFn: () => null,
    enabled: false,
  });
  useEffect(() => {
    if (!returnedEdit) return;
    setTarget({ kind: "edit", message: returnedEdit });
    qc.setQueryData(chatKeys.returnedEdit(uid, conversationId), null);
  }, [returnedEdit, qc, uid, conversationId]);

  const editing = target?.kind === "edit" ? target.message : null;
  const saveEdit = useCallback(
    (messageId: string, body: string) => {
      // `mutateAsync`, bo wywołania zwrotne `mutate` milkną po wyjściu z rozmowy i po
      // następnej edycji - poprawka przepadałaby bez słowa.
      mutateAsync({ messageId, body }).catch((error: Error) => {
        if (error.message.includes("edit denied")) {
          toast.error(t("chat.editExpired"));
          return;
        }
        // Pole zamknęło edycję, zanim przyszła odpowiedź: poprawka wraca do zapisu.
        // Nadawca mógł już pisać następną wiadomość - podmieniona pod palcami
        // nadpisałaby starą, więc zajętego pola nie ruszamy bez jego zgody.
        const reopen = () => {
          if (!editing) return;
          const message = { ...editing, body, failed: true };
          if (shownRef.current) {
            setTarget({ kind: "edit", message });
            return;
          }
          qc.setQueryData(chatKeys.returnedEdit(uid, conversationId), message);
          openChatWindow({ conversationId });
        };
        if (!shownRef.current || busyRef.current || takenRef.current) {
          toast.error(t("chat.editError"), {
            action: { label: t("chat.editReopen"), onClick: reopen },
            duration: 30_000,
            // Na dole zasłoniłby na telefonie pole i „Wyślij".
            position: "top-center",
            classNames: { actionButton: "pointer-coarse:min-h-11" },
          });
          return;
        }
        toast.error(t("chat.editError"));
        reopen();
      });
    },
    [mutateAsync, t, editing, qc, uid, conversationId],
  );

  return {
    replyTo: target?.kind === "reply" ? target.message : null,
    editing,
    /** Zapisuje kompozytor: czy pole zajmuje nowa wiadomość. */
    busyRef,
    reply: useCallback((message: ChatMessage) => setTarget({ kind: "reply", message }), []),
    edit: useCallback((message: ChatMessage) => setTarget({ kind: "edit", message }), []),
    /** Z argumentem: tylko gdy nadal wybrana jest ta wiadomość. */
    clearReply: useCallback(
      (sent?: ChatMessage) =>
        setTarget((current) =>
          current?.kind === "reply" && (!sent || current.message.id === sent.id) ? null : current,
        ),
      [],
    ),
    cancelEdit: useCallback(
      () => setTarget((current) => (current?.kind === "edit" ? null : current)),
      [],
    ),
    saveEdit,
  };
}
