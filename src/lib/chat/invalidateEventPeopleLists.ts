// Wspólne wygaszenie imiennych list wydarzeń, gdy zmienia się to, KOGO widać:
// widoczność własnego konta albo blokada między dwiema osobami.
//
// LITERAŁY ZAMIAST FABRYK (`publicEventKeys`, `myMeetingKeys`): import wciągnąłby
// do profilu i czatu warstwę danych wydarzeń. Zgodność z fabrykami pilnują testy.
//
// GASNĄ TYLKO LISTY I GIEŁDA. Mapa paneli prelegentów stoi pod prefiksem listy
// i gaśnie razem z nią, a program, menu i partnerzy od tych decyzji nie zależą.
// Obie decyzje obejmują cały serwis, więc gasną listy KAŻDEGO wydarzenia. Karta
// prelegenta gaśnie z nimi: blokada odbiera jej e-mail i telefon.
import type { QueryClient } from "@tanstack/react-query";

export async function invalidateEventPeopleLists(qc: QueryClient): Promise<void> {
  await Promise.all([
    qc.invalidateQueries({
      predicate: ({ queryKey }) =>
        queryKey[0] === "public-event-surface" && queryKey[2] === "attendees",
    }),
    qc.invalidateQueries({ queryKey: ["event-meetings-mine"] }),
    qc.invalidateQueries({ queryKey: ["event-speaker-detail"] }),
  ]);
}
