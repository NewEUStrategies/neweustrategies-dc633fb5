// Kopiowanie treści wiadomości - jedno potwierdzenie dla rzędu dotykowego
// i menu kontekstowego.
import type { TFunction } from "i18next";
import { toast } from "sonner";

export async function copyMessage(body: string, t: TFunction): Promise<void> {
  try {
    await navigator.clipboard.writeText(body);
    toast.success(t("chat.messageCopied"));
  } catch {
    // Brak zgody na schowek albo strona bez HTTPS: kopiowanie nie może milczeć.
    toast.error(t("chat.messageCopyFailed"));
  }
}
