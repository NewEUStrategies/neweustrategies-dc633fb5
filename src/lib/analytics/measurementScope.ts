// Zakres pomiaru: ekrany, których NIE wolno liczyć jako ruch odwiedzających.
//
// Panel administracyjny to praca redakcji, nie wizyta czytelnika. Do
// 2026-11-30 każde wejście na `/admin/*` szło do GA4 i pikseli reklamowych jak
// zwykła odsłona (raport GA4: „Pixels - ... - Ustawienia" 38 odsłon, 104
// zdarzenia), a zapis formularza w panelu potrafił policzyć się jako cel
// kampanii. Ten moduł jest JEDYNYM źródłem tej decyzji - pytają go wszystkie
// ujścia: `track()`, GA4/Google Ads, Meta, LinkedIn, X oraz start skryptów
// w `ConsentScriptInjector`.
//
// Liść bez zależności: importują go moduły ze ścieżki bootowania czytelnika.

/** Prefiksy ścieżek wyłączonych z pomiaru (dokładnie ten segment albo głębiej). */
export const UNMEASURED_PATH_PREFIXES: readonly string[] = ["/admin"];

/** `true`, gdy ścieżka należy do ekranów wyłączonych z pomiaru. */
export function isUnmeasuredPath(pathname: string | null | undefined): boolean {
  const raw = (pathname ?? "").split(/[?#]/)[0] ?? "";
  const path = raw.toLowerCase();
  return UNMEASURED_PATH_PREFIXES.some(
    (prefix) => path === prefix || path.startsWith(`${prefix}/`),
  );
}

/** Bieżący adres przeglądarki; na serwerze zawsze `false` (nic tam nie mierzymy). */
export function isUnmeasuredLocation(): boolean {
  if (typeof location === "undefined") return false;
  return isUnmeasuredPath(location.pathname);
}
