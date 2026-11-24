// Token linku „Chcę dalej otrzymywać" w prośbie o potwierdzenie subskrypcji
// (wygaszanie nieaktywnych subskrybentów, I9d-Y1, Z-I9c-08).
//
// Implementacja: wspólna fabryka `src/lib/http/nonceLinkToken.server.ts`
// (HMAC-SHA256 tym samym sekretem serwera co tokeny trackingu, podpis 32 hex,
// porównanie w stałym czasie, fail-closed bez sekretu) z WŁASNYM prefiksem
// domeny HMAC `nk:` - żaden token trackingu (`jm:`, para kampania:subskrybent)
// ani wypisu (`ju:`) nie przejdzie jako ten i odwrotnie.
//
// CO PODPISUJE. Trójkę (subskrybent, nonce cyklu, termin ważności):
//   * nonce wydaje baza przy założeniu cyklu (`newsletter_sunset_requests`)
//     i kasuje przy pierwszym użyciu (`newsletter_sunset_keep`) - to daje
//     JEDNORAZOWOŚĆ (powtórka = `already`), a nowy cykl = nowy nonce, więc link
//     z poprzedniej prośby niczego nie odnawia;
//   * termin daje WYGAŚNIĘCIE bez zapytania do bazy - GET trasy publicznej
//     sprawdza podpis i termin, niczego nie czytając ani nie zmieniając.
// Podpis nie zawiera adresu e-mail: token jedzie w linku maila (logi bramek
// pocztowych, przekazana wiadomość), więc nie może ujawniać odbiorcy.
//
// KSZTAŁT: jeden nieprzezroczysty napis (jak token wypisu ścieżki `j…`)
//   `k` + subskrybent (32 hex) + nonce (32 hex) + termin (8 hex, sekundy
//   epoki) + podpis (32 hex) = 105 znaków [0-9a-f], bezpieczny w adresie.
import { createNonceLinkToken } from "@/lib/http/nonceLinkToken.server";

const TOKEN = createNonceLinkToken({ letter: "k", domain: "nk:", label: "newsletter keep token" });

export interface NewsletterKeepTokenInput {
  subscriberId: string;
  nonce: string;
  /** Koniec ważności linku. */
  expiresAt: Date;
}

/** Podpisany token linku albo wyjątek przy złych danych (błąd wywołującego). */
export function signNewsletterKeepToken(input: NewsletterKeepTokenInput): string {
  return TOKEN.sign({ id: input.subscriberId, nonce: input.nonce, expiresAt: input.expiresAt });
}

export type NewsletterKeepTokenCheck =
  | { ok: true; subscriberId: string; nonce: string; expiresAt: Date }
  | { ok: false; reason: "invalid" | "expired" };

/**
 * Weryfikacja bez dostępu do bazy. Kolejność ma znaczenie: najpierw podpis,
 * potem termin - `expired` ujawnia się tylko posiadaczowi PRAWDZIWEGO linku
 * (podrobiony token z przeszłą datą to `invalid`, nie wskazówka o formacie).
 */
export function verifyNewsletterKeepToken(
  token: string | null | undefined,
  now: Date = new Date(),
): NewsletterKeepTokenCheck {
  const check = TOKEN.verify(token, now);
  if (!check.ok) return check;
  return { ok: true, subscriberId: check.id, nonce: check.nonce, expiresAt: check.expiresAt };
}

/** Czy napis ma kształt tokenu linku (bez weryfikacji podpisu). */
export function isNewsletterKeepToken(token: string | null | undefined): boolean {
  return TOKEN.isToken(token);
}
