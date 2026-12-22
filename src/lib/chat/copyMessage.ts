// Kopiowanie treści wiadomości - jedno potwierdzenie dla rzędu dotykowego
// i menu kontekstowego.
import type { TFunction } from "i18next";
import { toast } from "sonner";
import { plainMentionText, type MentionNames } from "./messageMentions";

export async function copyMessage(
  body: string,
  t: TFunction,
  names: MentionNames | undefined,
): Promise<void> {
  try {
    // Kopia ma brzmieć jak dymek: poza kręgiem `@slug` nic nie mówi.
    await navigator.clipboard.writeText(plainMentionText(body, names));
    toast.success(t("chat.messageCopied"));
  } catch {
    // Brak zgody na schowek albo strona bez HTTPS: kopiowanie nie może milczeć.
    toast.error(t("chat.messageCopyFailed"));
  }
}
