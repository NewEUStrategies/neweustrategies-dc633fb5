// Odmowa wysłania wiadomości przetłumaczona na klucz i18n. Tylko powody, na
// które użytkownik ma wpływ; reszta (sieć, serwer) zostaje przy samym dymku.
import { expertRequestErrorMessage } from "./expertRequestErrors";

const REASONS = [
  [/daily upload limit/i, "chat.uploadDailyLimit"],
  [/upload rate limited/i, "chat.uploadRateLimited"],
  [/rate limited/i, "chat.rateLimited"],
  [/attachments too large/i, "chat.batchTooLarge"],
  [/invalid attachments/i, "chat.attachmentRefused"],
  [/module disabled/i, "chat.moduleDisabled"],
  [/chat: blocked|recipient unavailable/i, "chat.recipientUnavailable"],
] as const;

export type SendErrorKey = (typeof REASONS)[number][1];

export function sendErrorKey(error: unknown): SendErrorKey | null {
  // PostgREST odrzuca zwykłym obiektem, nie instancją `Error`.
  const message = expertRequestErrorMessage(error);
  return REASONS.find(([pattern]) => pattern.test(message))?.[1] ?? null;
}
