// Kluby - CO uniewaznia KTORA mutacja. Czysty modul, zero React.
//
// DLACZEGO TO ISTNIEJE JAKO OSOBNY PLIK. Do tej pory kazdy z ~40 hookow
// mutujacych w `useClubs.ts` wypisywal swoja liste kluczy inline, w ciele
// `onSuccess`. Wygladalo to na szczegol implementacyjny, a jest REGULA
// PRODUKTOWA: decyduje o tym, czy po dolaczeniu do klubu naglowek pokaze nowy
// licznik, czy stary. Regula rozsypana po czterdziestu domknieciach ma dwie
// wady i obie juz sie zmaterializowaly w tym module:
//
//   1. NIE DA SIE JEJ SPRAWDZIC bez wyrenderowania hooka razem z klientem
//      zapytan - wiec nikt jej nie sprawdzal (0/155 funkcji pokrycia);
//   2. ROZJEZDZA SIE. Komentarz przy `invalidateClubCard` opisuje dokladnie
//      taki defekt: karta klubu (`bySlug`) wisi POZA poddrzewem
//      `club(clubId)`, bo mutacja pracuje na id, a widok czyta po slugu. Bez
//      trzeciego klucza dolaczenie do klubu zapisywalo sie w bazie, odswiezalo
//      liste i czlonkostwa, a naglowek otwartego klubu dalej pokazywal stary
//      licznik i przycisk „Dolacz" - az do wygasniecia staleTime.
//
// Tutaj kazdy skutek ma NAZWE i zwraca DANE (liste kluczy), wiec test pyta
// „co uniewaznia dolaczenie do klubu" bez renderu, a hook zostaje cienki.
//
// ZASADA DOBORU ZAKRESU. Liczniki modulu (`member_count`, `group_count`,
// `thread_count`) sa denormalizowane triggerem, wiec po KAZDEJ mutacji zmienia
// sie takze wiersz na liscie. Dlatego wiekszosc skutkow uniewaznia KORZEN
// klubu zamiast wyliczac liste dotknietych kluczy - punktowa inwalidacja
// pokazywalaby stary licznik obok nowego stanu.
import type { QueryKey } from "@tanstack/react-query";
import { pendingCounterKeys } from "@/lib/counters/keys";
import { adminClubKeys, clubKeys } from "./queryKeys";

/** Dane klubowe zmieniaja sie w rytmie dyskusji, nie sekund - 30 s wystarcza. */
export const CLUB_STALE_MS = 30_000;

/**
 * Karta klubu widziana z TRZECH stron. To jest ten zestaw, ktorego brak
 * zostawial stary licznik w naglowku: `bySlugAll()` nie jest podzbiorem
 * `club(clubId)`, bo jeden klucz niesie id, a drugi slug.
 */
export function clubCardKeys(clubId: string): readonly QueryKey[] {
  return [clubKeys.club(clubId), clubKeys.list(), clubKeys.bySlugAll()];
}

/**
 * Nowy watek. Karta klubu (liczniki) ORAZ lista watkow pod materialem, do
 * ktorego watek przypieto: `anchor(...)` nie wisi pod `club(clubId)`, wiec bez
 * jawnego klucza artykul pokazywalby stara liste az do wygasniecia staleTime.
 */
export function threadCreatedKeys(
  clubId: string,
  anchor: { anchorType?: string | null; anchorId?: string | null },
): readonly QueryKey[] {
  const { anchorType, anchorId } = anchor;
  return anchorType && anchorId
    ? [...clubCardKeys(clubId), clubKeys.anchor(anchorType, anchorId)]
    : clubCardKeys(clubId);
}

/** Zapis klubu z panelu: karta produktowa + cala lista panelu. */
export function clubUpsertedKeys(clubId: string): readonly QueryKey[] {
  return [adminClubKeys.all, clubKeys.club(clubId), clubKeys.list()];
}

/**
 * Zmiana USTAWIEN klubu albo jego dzialow z panelu. Poddrzewo klubu plus cala
 * lista panelu - kasowanie dzialu przenosi watki, wiec punktowa inwalidacja
 * samych grup zostawilaby liste tematow z martwym filtrem grupy.
 */
export function clubSettingsKeys(clubId: string): readonly QueryKey[] {
  return [clubKeys.club(clubId), adminClubKeys.all];
}

/** Sama kolejnosc dzialow - nie rusza licznikow, wiec nie rusza listy. */
export function clubGroupsKeys(clubId: string): readonly QueryKey[] {
  return [clubKeys.groups(clubId)];
}

/**
 * Ingerencja MODERATORSKA w tresc. Uniewaznia KORZEN calego modulu: redakcja
 * cudzego wpisu zmienia jednoczesnie liste tematow, dziennik moderacji i widok
 * watku, a te wisza w roznych poddrzewach klucza.
 *
 * Piec wolajacych wypisywalo tu wczesniej DWA klucze - `club(clubId)`, a po
 * nim `all`. Drugi jest PREFIKSEM pierwszego, wiec `invalidateQueries` na
 * `["clubs"]` i tak obejmuje `["clubs","club",<id>]`: pierwsze wywolanie nie
 * mialo zadnego skutku poza wlasnym kosztem. Zostaje jeden klucz - zakres
 * uniewaznienia jest identyczny co do zapytania.
 *
 * Parametr zostaje w sygnaturze, bo nazywa INTENCJE wolajacego (moderujemy
 * konkretny klub) i pozwala kiedys zawezic ten skutek bez przepisywania
 * pieciu hookow.
 */
export function clubModerationKeys(_clubId: string): readonly QueryKey[] {
  return [clubKeys.all];
}

/** Skutek widoczny wylacznie wewnatrz jednego klubu (zaproszenie, blokada). */
export function clubOnlyKeys(clubId: string): readonly QueryKey[] {
  return [clubKeys.club(clubId)];
}

/** Lista zaproszen klubu. */
export function clubInvitationsKeys(clubId: string): readonly QueryKey[] {
  return [clubKeys.invitations(clubId)];
}

/** Katalog linkow zapraszajacych. */
export function clubInviteLinksKeys(clubId: string): readonly QueryKey[] {
  return [clubKeys.inviteLinks(clubId)];
}

/**
 * Zmiana WLASNEGO czlonkostwa (dolaczenie, wyjscie). Karta klubu ORAZ lista
 * czlonkostw - bez tej drugiej „Moje kluby" zostawaly bez nowego wpisu.
 */
export function clubMembershipKeys(clubId: string): readonly QueryKey[] {
  return [...clubCardKeys(clubId), clubKeys.memberships()];
}

/** Sama lista czlonkostw (poziom powiadomien). */
export function clubMembershipsOnlyKeys(): readonly QueryKey[] {
  return [clubKeys.memberships()];
}

/**
 * Zgloszenie klubu przez czlonka. To TEZ zmiana wlasnego czlonkostwa -
 * `club_propose` wpisuje zglaszajacego jako `lead` szkicu - plus wlasna lista
 * zgloszen. `myProposals()` wisi POZA poddrzewem `club(clubId)` (szkic nie ma
 * jeszcze widoku klubu), wiec musi byc wymienione jawnie.
 */
export function clubProposedKeys(clubId: string): readonly QueryKey[] {
  return [...clubMembershipKeys(clubId), clubKeys.myProposals()];
}

/**
 * Edycja danych klubu przez PROWADZACEGO - produkt, nie panel (dane klubu
 * zapisane w panelu uniewaznia `clubUpsertedKeys`). Nazwa jest projekcja
 * katalogu i karty po slugu, wiec idzie karta klubu z trzech stron, ORAZ
 * „Moje zgloszenia": `club_my_proposals` zwraca `name_pl`, `name_en`
 * i `policy_area` klubow zalozonych przez wolajacego we WSZYSTKICH
 * statusach, a prowadzacy zatwierdzonego klubu jest
 * zwykle jego zglaszajacym. Bez tego klucza /club pokazywalo nowa nazwe
 * w „Moich klubach" i stara w sekcji zgloszen tuz nad nimi - az do
 * wygasniecia staleTime.
 */
export function clubOwnerSettingsKeys(clubId: string): readonly QueryKey[] {
  return [...clubCardKeys(clubId), clubKeys.myProposals()];
}

/**
 * Odpowiedz na zaproszenie i realizacja linku. Inwalidacja OD KORZENIA jest
 * tu tansza niz trzy klucze: zmienia sie lista zaproszen, lista klubow
 * i czlonkostwa naraz.
 */
export function clubTreeKeys(): readonly QueryKey[] {
  return [clubKeys.all];
}

/**
 * Nowa odpowiedz w watku. Dwa klucze:
 *
 *   * prefiks odpowiedzi BEZ sortu - wariantow jest kilka, a wyliczanie ich
 *     z reki gwarantuje, ze kolejny zostanie kiedys pominiety (tak wczesniej
 *     zniknal sort 'stance');
 *   * poddrzewo klubu - odpowiedz zmienia licznik na liscie tematow, a karta
 *     watku (`thread`) wisi POD tym kluczem, wiec jest nim objeta.
 *
 * `threadSlug` zostaje w sygnaturze: nazywa intencje wolajacego i pozwala
 * kiedys zawezic ten skutek do jednego watku bez zmiany hookow.
 */
export function threadReplyKeys(
  clubId: string,
  _threadSlug: string,
  threadId: string,
): readonly QueryKey[] {
  return [clubKeys.repliesAll(threadId), clubKeys.club(clubId)];
}

/**
 * Redakcja tematu. Tytul i tresc sa PROJEKCJA listy tematow (`title` plus
 * `left(body, 280)` jako fragment) i wynikow wyszukiwania, wiec redakcja
 * zmienia trzy widoki, nie jeden - punktowa inwalidacja zostawiala w katalogu
 * stary tytul obok poprawionego watku.
 */
export function threadEditedKeys(clubId: string, _threadSlug: string): readonly QueryKey[] {
  // Karta watku wisi POD `club(clubId)`, wiec wystarczy poddrzewo klubu.
  // `searchAll()` jest osobnym poddrzewem i musi byc wymienione jawnie.
  return [clubKeys.club(clubId), clubKeys.searchAll()];
}

/**
 * Odpowiedz w watku wyslana Z KARTY STRUMIENIA. Swiadomie WEZSZA niz
 * `threadReplyKeys`: tamta uniewaznia cale poddrzewo klubu, czyli kazda strone
 * nieskonczonej listy watkow huba. Przy sortowaniu „gorace" lista wraca wtedy
 * w innej kolejnosci i karta, pod ktora czytelnik wlasnie napisal odpowiedz,
 * odjezdza mu spod kursora - dokladnie to, czego zabrania doktryna
 * `useDeferredReplies` (nowa tresc nie przesuwa widoku bez zgody czytelnika).
 *
 * Zostaja trzy klucze:
 *   * prefiks odpowiedzi watku - obejmuje podglad w karcie (`replyPreview`)
 *     i strone watku, jesli jest w cache;
 *   * karta watku (`thread`) - liczniki i stan, z ktorych korzysta strona
 *     watku po przejsciu „Zobacz cala dyskusje";
 *   * wpisy bez odpowiedzi - osobna krotka lista prowadzacego, z ktorej watek
 *     wlasnie schodzi. Zadnej karty strumienia nie przesuwa.
 *
 * Licznik odpowiedzi NA LISCIE poprawia hook punktowo (`setQueryData`), a nie
 * uniewaznienie - patrz `useReplyFromFeed`.
 */
export function feedReplyKeys(
  clubId: string,
  threadSlug: string,
  threadId: string,
): readonly QueryKey[] {
  return [
    clubKeys.repliesAll(threadId),
    clubKeys.thread(clubId, threadSlug),
    clubKeys.unansweredAll(clubId),
  ];
}

/** Redakcja odpowiedzi - caly prefiks odpowiedzi watku. */
export function replyEditedKeys(threadId: string): readonly QueryKey[] {
  return [clubKeys.repliesAll(threadId)];
}

/**
 * Nowy, usuniety albo zmoderowany komentarz wpisu sciany: komentarze TEGO
 * wpisu i lista wpisow bez odpowiedzi (wpis z niej schodzi albo na nia wraca).
 * Nie sciana.
 *
 * DLACZEGO NIE SCIANA. Odswiezenie sciany NIE jest niewinne, choc jej
 * kolejnosc nie zalezy od komentarzy. Hub wczytuje pierwsza strone wpisow, a
 * nowy wpis innego czlonka (bez zdarzenia realtime - te trafiaja tylko do
 * aktora) wypycha z niej najstarszy - czesto ten, pod ktorym czytelnik wlasnie
 * pisze. Karta znika razem z polem komentarza, a na gorze pojawiaja sie wpisy,
 * o ktore nikt nie prosil. Z tego samego powodu nic nie przeladowuje sciany po
 * polubieniu. Licznik `comment_count` w karcie poprawiaja hooki W MIEJSCU
 * (`useClubPosts.ts`), a komentarze innych wpisow zostaja nietkniete.
 */
export function postCommentKeys(clubId: string, postId: string): readonly QueryKey[] {
  return [clubKeys.postComments(clubId, postId), clubKeys.unansweredAll(clubId)];
}

/** Usuniety wpis sciany: znika ze sciany i z listy wpisow bez odpowiedzi. */
export function postDeletedKeys(clubId: string): readonly QueryKey[] {
  return [clubKeys.postsAll(clubId), clubKeys.unansweredAll(clubId)];
}

/**
 * Oznaczenie rozstrzygniecia. Zmienia i znacznik przy odpowiedzi, i jej
 * POZYCJE (SQL wynosi rozstrzygajaca na gore w KAZDYM sorcie), wiec idzie caly
 * prefiks, nie sam wariant chronologiczny.
 */
export function threadResolvedKeys(
  clubId: string,
  threadSlug: string,
  threadId: string,
): readonly QueryKey[] {
  return [clubKeys.thread(clubId, threadSlug), clubKeys.repliesAll(threadId)];
}

/** Stanowiska w watku. */
export function threadStanceKeys(threadId: string): readonly QueryKey[] {
  return [clubKeys.stances(threadId)];
}

/**
 * Reakcja. Twarze MUSZA pojsc za licznikiem - inaczej po wlasnej reakcji widac
 * „+1" bez wlasnego awatara.
 */
export function reactionKeys(
  targetType: string,
  targetIds: readonly string[],
): readonly QueryKey[] {
  return [
    clubKeys.reactions(targetType, targetIds),
    clubKeys.reactionActors(targetType, targetIds),
  ];
}

/**
 * Zmiana cyklu pracy. SAME cykle: strumien, etapy i biblioteka nie zaleza od
 * cyklu, wiec przeladowanie calego klubu ruszyloby karty pod kursorem czytelnika.
 */
export function clubCycleKeys(clubId: string): readonly QueryKey[] {
  return [clubKeys.cycles(clubId)];
}

/**
 * Oznaczenie klubu jako przeczytanego. Plakietka licznika zyje POZA drzewem
 * klubow (`pendingCounterKeys`), wiec bez niej kropka przy zakladce zostawala
 * po wyczyszczeniu nieprzeczytanych.
 */
export function clubReadKeys(): readonly QueryKey[] {
  return [pendingCounterKeys.all, clubKeys.memberships()];
}

/**
 * Skrót wywołania: uniewaznia po kolei wszystkie klucze skutku.
 *
 * Parametr jest zawezony do JEDNEJ metody, ktorej ten modul uzywa - dzieki
 * temu test podaje trywialna atrape zamiast budowac prawdziwego
 * `QueryClient`, a modul nie zaczyna zalezec od calego kontraktu biblioteki.
 */
export function invalidateKeys(
  qc: { invalidateQueries: (filters: { queryKey: QueryKey }) => unknown },
  keys: readonly QueryKey[],
): void {
  for (const queryKey of keys) void qc.invalidateQueries({ queryKey });
}

/**
 * Katalog WSZYSTKICH skutkow tego modulu - jedno miejsce, przez ktore
 * przechodza inwarianty (kazdy skutek cos uniewaznia, zaden nie duplikuje
 * klucza, zaden nie miesza prefiksu z jego potomkiem w tym samym zestawie).
 *
 * Rejestr jest JAWNY, a nie zbierany refleksją po eksportach, bo funkcje maja
 * rozne sygnatury - a przede wszystkim dlatego, ze dopisanie skutku ma
 * wymagac swiadomego dopisania go tutaj. Skutek pominiety w rejestrze omija
 * wszystkie trzy inwarianty naraz.
 */
export function clubInvalidationsForTest(
  clubId: string,
  threadSlug: string,
  threadId: string,
  postId: string = "post-1",
): Record<string, readonly QueryKey[]> {
  return {
    clubCardKeys: clubCardKeys(clubId),
    threadCreatedKeys: threadCreatedKeys(clubId, { anchorType: "post", anchorId: postId }),
    clubUpsertedKeys: clubUpsertedKeys(clubId),
    clubSettingsKeys: clubSettingsKeys(clubId),
    clubGroupsKeys: clubGroupsKeys(clubId),
    clubModerationKeys: clubModerationKeys(clubId),
    clubOnlyKeys: clubOnlyKeys(clubId),
    clubInvitationsKeys: clubInvitationsKeys(clubId),
    clubInviteLinksKeys: clubInviteLinksKeys(clubId),
    clubMembershipKeys: clubMembershipKeys(clubId),
    clubMembershipsOnlyKeys: clubMembershipsOnlyKeys(),
    clubProposedKeys: clubProposedKeys(clubId),
    clubOwnerSettingsKeys: clubOwnerSettingsKeys(clubId),
    clubTreeKeys: clubTreeKeys(),
    threadReplyKeys: threadReplyKeys(clubId, threadSlug, threadId),
    feedReplyKeys: feedReplyKeys(clubId, threadSlug, threadId),
    threadEditedKeys: threadEditedKeys(clubId, threadSlug),
    replyEditedKeys: replyEditedKeys(threadId),
    postCommentKeys: postCommentKeys(clubId, postId),
    postDeletedKeys: postDeletedKeys(clubId),
    threadResolvedKeys: threadResolvedKeys(clubId, threadSlug, threadId),
    threadStanceKeys: threadStanceKeys(threadId),
    reactionKeys: reactionKeys("thread", [threadId]),
    clubCycleKeys: clubCycleKeys(clubId),
    clubReadKeys: clubReadKeys(),
  };
}
