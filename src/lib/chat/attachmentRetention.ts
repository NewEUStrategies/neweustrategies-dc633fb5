// Jak długo przechowujemy pliki z czatu. Lustro SQL:
// `public._chat_attachment_retention` (termin stempluje baza przy wysłaniu).
// Zmiana ustawienia dotyczy tylko nowych plików - wysłane zachowują swój termin.

/** Dozwolone okresy w dniach. `0` = bez terminu. */
export const ATTACHMENT_RETENTION_OPTIONS = [30, 90, 180, 365, 0] as const;
export type AttachmentRetentionDays = (typeof ATTACHMENT_RETENTION_OPTIONS)[number];

export const DEFAULT_ATTACHMENT_RETENTION_DAYS: AttachmentRetentionDays = 90;

/** Wartość spoza listy (albo jej brak) znaczy domyślne 90 dni, jak w bazie. */
export function attachmentRetentionDays(value: unknown): AttachmentRetentionDays {
  return (
    ATTACHMENT_RETENTION_OPTIONS.find((days) => days === Number(value ?? Number.NaN)) ??
    DEFAULT_ATTACHMENT_RETENTION_DAYS
  );
}

const DAY_MS = 24 * 3600 * 1000;

/** Od kiedy termin usunięcia przestaje być szczegółem, a staje się ostrzeżeniem. */
export const EXPIRY_WARNING_DAYS = 7;

export type AttachmentExpiry =
  | { readonly state: "none" }
  | {
      readonly state: "scheduled";
      readonly at: Date;
      readonly daysLeft: number;
      readonly soon: boolean;
    }
  | { readonly state: "expired" };

/**
 * Stan plików wiadomości. Po terminie pliki uznajemy za usunięte od razu, choć
 * zadanie w bazie robi to z opóźnieniem do kwadransa.
 */
export function attachmentExpiry(
  message: { attachment_expires_at?: string | null; attachment_purged_at?: string | null },
  now: number,
): AttachmentExpiry {
  if (message.attachment_purged_at) return { state: "expired" };
  const at = message.attachment_expires_at ? Date.parse(message.attachment_expires_at) : Number.NaN;
  if (Number.isNaN(at)) return { state: "none" };
  if (at <= now) return { state: "expired" };
  const daysLeft = Math.ceil((at - now) / DAY_MS);
  return { state: "scheduled", at: new Date(at), daysLeft, soon: daysLeft <= EXPIRY_WARNING_DAYS };
}

/** Dzień usunięcia: „23 marca", a w innym roku „23 marca 2027". */
export function expiryDate(at: Date, now: number, lang: "pl" | "en"): string {
  return at.toLocaleDateString(lang === "en" ? "en-GB" : "pl-PL", {
    day: "numeric",
    month: "long",
    ...(at.getFullYear() === new Date(now).getFullYear() ? {} : { year: "numeric" }),
  });
}
