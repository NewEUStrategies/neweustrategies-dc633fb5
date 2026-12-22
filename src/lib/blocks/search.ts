/**
 * Zapytanie menu „/" z tekstu akapitu: "/nag" -> "nag", "/" -> "".
 * `null` = menu ma się zamknąć (tekst nie zaczyna się od "/", zawiera spację
 * albo kolejny "/" - użytkownik pisze zwykłą treść).
 */
export function parseSlashQuery(plain: string): string | null {
  const text = plain.replace(/\u00A0/g, " ");
  const m = text.match(/^\/([^\s/]*)$/);
  return m ? m[1] : null;
}
