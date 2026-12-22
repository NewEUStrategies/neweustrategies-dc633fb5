// Wyskakujące okienko w aplikacji przy @wzmiance i prośbie o zdanie.
//
// Źródło: ten sam kanał Realtime `notifications` (filtr `user_id=eq.<uid>`),
// którego używa dzwonek - `tableChannelHub` współdzieli jedno gniazdo, więc
// okienko nie kosztuje drugiej subskrypcji, a RLS sprawdza wyłącznie
// właściciela wiersza. Wyciszenia rozstrzyga baza: powiadomienie, którego
// rodzaj odbiorca wyłączył, w ogóle nie powstaje, więc okienka też nie ma.
//
// Montaż: `WorkspaceDock` (zalogowany członek, poza /admin i /login, raz na
// sesję). Jedno okienko na powiadomienie (`signal:<id>`), 8 s, akcja
// „Otwórz" przechodzi do dyskusji i oznacza powiadomienie jako przeczytane.
//
// WZMIANKA W CZACIE ma drugie źródło okienek (`useIncomingChatToasts`), więc
// dzieli z nim identyfikator per rozmowa: kolejne okienko zastępuje poprzednie,
// o jednej wiadomości mówi wzmianka, a przy otwartej rozmowie nie ma żadnego.
import { useEffect, useRef } from "react";
import { toast } from "sonner";
import i18n from "@/lib/i18n";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { claimIncomingChatToast, isConversationFocused } from "@/lib/chat/useIncomingChatToasts";
import { subscribeToTable } from "@/lib/realtime/tableChannelHub";
import { signalToastFromRow, type SignalNotificationRow } from "./signalToast";

const SIGNAL_TOAST_DURATION_MS = 8000;

/** Rozmowa, do której prowadzi okienko (`/messages?c=...`), albo null. */
function conversationIdOf(href: string | null): string | null {
  const [path, query] = (href ?? "").split("?", 2);
  return path === "/messages" ? new URLSearchParams(query).get("c") : null;
}

async function markRead(notificationId: string): Promise<void> {
  const { error } = await supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("id", notificationId)
    .is("read_at", null);
  if (error) console.warn("[notifications] mark read from toast failed", error.message);
}

export function useIncomingSignalToasts(enabled: boolean, onOpen: (href: string) => void): void {
  const { user } = useAuth();
  const uid = user?.id;
  const onOpenRef = useRef(onOpen);
  onOpenRef.current = onOpen;

  useEffect(() => {
    if (!uid || !enabled) return;
    // Osobno: okienko rozmowy wraca pod tym samym id przy następnej wzmiance.
    const shown = new Set<string>();
    const toastIds = new Set<string>();
    const unsubscribe = subscribeToTable(
      { table: "notifications", filter: `user_id=eq.${uid}` },
      (payload) => {
        // Kanał jest wspólny z dzwonkiem - wyjątek okienka nie może zabrać
        // dzwonkowi odświeżenia, więc nic stąd nie wychodzi.
        try {
          if (payload.eventType !== "INSERT") return;
          const content = signalToastFromRow({
            row: payload.new as SignalNotificationRow,
            userId: uid,
            lang: i18n.language === "en" ? "en" : "pl",
            nowMs: Date.now(),
          });
          if (!content || shown.has(content.notificationId)) return;
          shown.add(content.notificationId);
          const href = content.href;
          const conversationId = conversationIdOf(href);
          if (conversationId && isConversationFocused(conversationId)) return;
          const id = conversationId
            ? claimIncomingChatToast(conversationId, content.createdAtMs)
            : content.toastId;
          toastIds.add(id);
          toast(content.title, {
            id,
            // Jawne `undefined`: sonner scala okienka o tym samym id, więc
            // pominięte pole zostawiałoby treść poprzedniej wiadomości.
            description: content.description ?? undefined,
            duration: SIGNAL_TOAST_DURATION_MS,
            ...(href
              ? {
                  action: {
                    label: i18n.t("notifications.signalToast.open"),
                    onClick: () => {
                      void markRead(content.notificationId);
                      onOpenRef.current(href);
                    },
                  },
                }
              : {}),
          });
        } catch (error) {
          if (typeof reportError === "function") reportError(error);
        }
      },
    );
    return () => {
      unsubscribe();
      for (const id of toastIds) toast.dismiss(id);
    };
  }, [uid, enabled]);
}
