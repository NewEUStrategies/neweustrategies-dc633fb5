// Dokument BEZ TREŚCI GŁÓWNEJ dla crawlera indeksującego -> 503, na KAŻDEJ
// trasie publicznej (awaria 2026-12: backend bazy bez rekordu DNS).
//
// PO CO. Sygnał 503 (`lib/http/crawlerUnavailable.ts`) istniał od 2026-10-09
// wyłącznie na stronie głównej. Pozostałe trasy oddawały przy tej samej awarii
// HTTP 200, a trasa treści (`routes/$.tsx`) dokładała `noindex, nofollow` -
// czyli Googlebot dostawał pod adresem żywego artykułu POLECENIE usunięcia go
// z indeksu:
//   - 200 + `noindex` usuwa adres przy najbliższym pobraniu
//     (https://developers.google.com/search/docs/crawling-indexing/block-indexing),
//   - 200 z komunikatem „brak danych" to soft 404,
//   - 503 zachowuje zaindeksowaną wersję i ponawia pobranie
//     (https://developers.google.com/search/docs/crawling-indexing/http-network-errors).
//
// CO ZNACZY „TREŚĆ GŁÓWNA". To, po co istnieje adres: wpis, lista archiwum,
// profil eksperta. Brak danych POBOCZNYCH (powiązane wpisy, układ, liczniki)
// zostaje przy 200 - inaczej każde spóźnione zapytanie dekoracyjne byłoby dla
// Google błędem serwera i spowalniało indeksowanie całego serwisu.
//
// Czytelnik zawsze dostaje 200 z komunikatem i dociągnięciem danych. Na
// kliencie obie funkcje są puste; w `src/routes` wywołanie stoi mimo to za
// `import.meta.env.SSR || import.meta.env.DEV`, tak jak settery nagłówków.
import { markCrawlerUnavailable } from "@/lib/http/responseHeaders";
import { isSearchCrawlerRequest } from "@/lib/seo/request";

export function holdCrawlerWithoutContent(contentMissing: boolean): void {
  if (contentMissing && isSearchCrawlerRequest()) markCrawlerUnavailable();
}
