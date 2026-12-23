# Audyt NES, wydanie 15 - wspólny opis zadania dla agentów

Repo: platforma NES (TanStack Start + Supabase + Stripe, multi-tenant). Czytasz TYLKO drzewo przypięte
`/tmp/claude-0/s/531766185639/scratchpad/tree` (commit ec7a1781e, main z 2026-12-22). Drzewo wydania 14 (commit 346012635,
2026-10-17) leży w `/tmp/claude-0/s/531766185639/scratchpad/ed15/old-full`. Okno audytu = 346012635..ec7a1781e.
`git -C <tree> log/diff/blame` działa. NICZEGO nie zmieniaj w drzewach, nie pisz do repo, nie wychodź do sieci,
nie uruchamiaj testów, builda ani typecheku (w tle trwa pomiar pokrycia na tych samych rdzeniach). Tylko czytanie i grep.

Kontekst, który już ustalono (nie sprawdzaj ponownie): od 2026-12-03 GitHub Actions nie uruchamia żadnych zadań
("The job was not started because an Actions budget is preventing further use"), więc PR #557-#566 weszły bez CI.
Od listopada jest jedno źródło migracji: `supabase/migrations`, a `drizzle/` jest generowanym lustrem (docs/RUNBOOK_MIGRACJE_LOVABLE.md).

Twoje wejście: `wejscie/<ID>.json` (katalog `/tmp/claude-0/s/531766185639/scratchpad/ed15/`):

- `rejestr` - otwarte defekty z poprzednich wydań w Twoich modułach (id, waga, tytuł, plik, gdzie, dowód z wyd. 14, `sp`:
  bez_zmian/zmieniony/brak_pliku = stan pliku w oknie),
- `zmienione` - pliki produkcyjne zmienione w oknie z liczbą wierszy (`nowy` = nowy plik),
- `plikiBezFunkcjonalnosci` - pliki, których nie obejmuje żadna funkcjonalność z listy `funkcjonalnosci14`.

## Praca

1. **Rozlicz CAŁY rejestr.** Dla każdego id ustal stan na nowym drzewie: `naprawiony` | `otwarty` | `czesciowo` | `nieaktualny`
   (kod usunięty / funkcja wycofana). Dla `sp=bez_zmian` w TS wystarczy szybki rzut oka, czy naprawa nie przyszła innym plikiem;
   dla SQL sprawdź, czy PÓŹNIEJSZA migracja nie przedefiniowała obiektu. Dowód = `plik:linia` + krótki cytat z NOWEGO drzewa.
2. **Znajdź nowe defekty** w kodzie dodanym/zmienionym w oknie, od największego ryzyka: pieniądze, uprawnienia, izolacja
   najemcy (tenant_id), RODO/zgody, utrata danych, widoczne błędy użytkownika, dostępność, i18n PL/EN, desynchronizacja
   między modułami, krok ręczny zamiast automatu. Czytaj kod, nie zgaduj z nazwy. Przed zapisem sam sprawdź: czy nie
   naprawia tego późniejsza migracja, drugi strażnik, test, wywołujący. Podaj tylko to, co umiesz pokazać w kodzie.
   Jakość ponad liczbę: zwykle 4-12 pozycji na obszar; zero jest dopuszczalne. Bez uwag stylistycznych.
3. **Opisz, co przyszło** w oknie: per moduł 1-3 zdania dla osoby nietechnicznej + najważniejsze PR/commity.
4. **Funkcjonalności**: dla plików bez funkcjonalności dopisz funkcjonalności (nowe albo rozszerzenie istniejącej - wtedy
   dokładnie ta sama nazwa) z wyrażeniami regularnymi JS dopasowującymi ścieżki. Cel: 100% plików z listy.
5. **Powiązania i synchronizacja** Twoich modułów z innymi: mechanizm (trigger, kolejka, cron, webhook, cache, import), co
   automatyczne, co ręczne, gdzie się rozjeżdża. Tylko najważniejsze 2-6 pozycji.

Waga: krytyczny (realna strata pieniędzy/danych/wyciek teraz), wysoki (błędne działanie ważnej ścieżki), sredni, niski.
Pewność: pewny (widać w kodzie) | prawdopodobny (zależy od stanu produkcji/konfiguracji).

## Styl

Po polsku z pełnymi znakami diakrytycznymi, prosto i konkretnie. ZAWSZE "-", nigdy długiej pauzy. Tytuł defektu: co widzi
użytkownik lub co się dzieje, do 110 znaków, bez żargonu. `skutek` i `naprawa` - zrozumiałe dla właściciela produktu.
Żadnych danych osobowych ani sekretów w wyniku.

## Wynik

Zapisz plik `/tmp/claude-0/s/531766185639/scratchpad/ed15/wyniki/<ID>.json` (poprawny JSON, sprawdź `python3 -m json.tool`):
{
"rejestr": [{"id","stan","dowod"}],
"nowe": [{"tytul","waga","pewnosc","modul","plik","linia":123,"dowod","mechanizm","skutek","naprawa","typ":"pieniądze|bezpieczeństwo|RODO|dane|UX|dostępność|i18n|synchronizacja|wydajność|proces"}],
"okno": [{"modul","opis","pr":["#565"]}],
"funkcjonalnosci": [{"modul","nazwa","opis","nowa":true,"wzorce":["^src/..."]}],
"synchronizacja": [{"od":"modul","do":"modul","mechanizm","stan":"działa|rozjazd|krok ręczny|brak mechanizmu","opis","automatyzacja"}]
}
`modul` = klucz jak w wejściu (np. "13", "X-admin-shell"). Zapisuj plik przyrostowo (po rozliczeniu rejestru i na końcu).
Odpowiedź końcowa do mnie: maks. 12 zdań - liczby (rozliczone/naprawione/otwarte, nowe wg wagi) i 3 najważniejsze ustalenia.
