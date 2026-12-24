// Odmowa otwarcia rozmowy: jeden komunikat na każdy powód, ten sam przy
// przycisku na profilu, w wyszukiwarce czatu i na liście kontaktów.
import type { TFunction } from "i18next";
import { toast } from "sonner";
import { ensureDirectMessageI18n } from "@/lib/i18n-direct-message";
import { classifyStartConversationError } from "./startConversationErrors";
import { toastChatTierUpsell } from "./tierUpsellToast";

/**
 * `onTierDisabled` podstawia własne okno z zachętą do zmiany planu; bez niego
 * odmowę pokazuje toast z przejściem do cennika.
 */
export function toastStartConversationError(
  t: TFunction,
  error: unknown,
  onTierDisabled: () => void = () => toastChatTierUpsell(t),
): void {
  ensureDirectMessageI18n();
  const kind = classifyStartConversationError(error);
  // Okno zapytania do eksperta otwiera już `useStartConversation`.
  if (kind === "expertGate") return;
  if (kind === "tierDisabled") onTierDisabled();
  else toast.error(t(`directMessage.refusal.${kind}`));
}
