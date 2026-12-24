// Porządki przy ŚWIADOMYM wylogowaniu, jeszcze z ważną sesją: przeglądarka
// przestaje dostawać powiadomienia tego konta, a niewysłana treść i nazwy
// rozmówców znikają z urządzenia. Wygasła sesja tu nie trafia - szkice czekają
// wtedy na ponowne logowanie.
//
// Moduł ładuje `AuthProvider` przez `import()`, żeby kod czatu i powiadomień nie
// wchodził do paczki startowej.
import { clearDrafts } from "@/lib/chat/drafts";
import { minimizedChatsStore } from "@/lib/chat/minimizedChats";
import { clearOutbox } from "@/lib/chat/outbox";
import { clearStagedFiles } from "@/lib/chat/stagedFiles";
import { clearUnsent } from "@/lib/chat/unsentStore";
import { disablePushForThisBrowser } from "@/lib/notifications/push";

export async function cleanUpBeforeSignOut(uid: string): Promise<void> {
  clearOutbox();
  clearDrafts(uid);
  clearUnsent(uid);
  clearStagedFiles();
  minimizedChatsStore.reset();
  await disablePushForThisBrowser();
}
