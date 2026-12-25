// Czy rozmowa z adresu, żądania albo pigułki nadal należy do czytelnika.
//
// Lista rozmów jest jedynym źródłem tej odpowiedzi, ale bywa starsza niż sama
// rozmowa (krąg założony przed chwilą, odnośnik z drugiego urządzenia). Zanim
// więc padnie „nie znaleziono", lista jest pobierana jeszcze raz - jeden raz na
// rozmowę.
import { useEffect, useState } from "react";
import { useConversations } from "./useConversations";

export type ConversationLookup = "found" | "checking" | "missing" | "error";

export function useConversationLookup(conversationId: string): {
  status: ConversationLookup;
  retry: () => void;
} {
  const { data, isError, refetch } = useConversations();
  const known = !!data?.some((view) => view.conversation.id === conversationId);
  const loaded = data !== undefined;
  const [checked, setChecked] = useState<string | null>(null);

  useEffect(() => {
    if (known || !loaded || checked === conversationId) return;
    let live = true;
    // Trwające pobranie wystarcza: unieważnienie po założeniu rozmowy już je zaczęło.
    void refetch({ cancelRefetch: false }).then(() => {
      if (live) setChecked(conversationId);
    });
    return () => {
      live = false;
    };
  }, [known, loaded, checked, conversationId, refetch]);

  const status: ConversationLookup = known
    ? "found"
    : isError
      ? "error"
      : loaded && checked === conversationId
        ? "missing"
        : "checking";
  return { status, retry: () => void refetch() };
}
