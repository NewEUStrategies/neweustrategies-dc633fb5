// /club/$clubSlug - hub klubu.
//
// CZYM TO JEST. Nie listą wątków z filtrami nad nią, tylko HUBEM INTEGRACJI
// DYSKUSJI: jednym strumieniem, w którym rozmowa (wątki) miesza się
// z kontekstem, w jakim się toczy (nadchodzące terminy, świeże materiały,
// bieżący etap prac), i dwiema szynami - nawigacją klubu po lewej i pulsem
// po prawej. Poprzednia wersja tej trasy była płaską listą tytułów pod rzędem
// siedmiu przycisków; cała logika układu żyje teraz w `ClubHub`, a tutaj
// zostaje wyłącznie to, co należy do TRASY: indeksowalność, granice błędu
// i rozstrzygnięcie dostępu.
//
// Indeksowalność jest WARUNKOWA i liczona z widoczności klubu: tylko klub
// `public` dostaje indeks, reszta `noindex,nofollow`. To ta sama doktryna,
// co warunkowy noindex na /author/$slug - klub prywatny nie może wypłynąć
// przez wyszukiwarkę, nawet gdyby ktoś trafił na URL.
import { createFileRoute, Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { MessagesSquare } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ClubDetailSkeleton } from "@/components/clubs/atoms/ClubSkeletons";
import { ClubErrorNotice } from "@/components/clubs/molecules/ClubErrorNotice";
import { ClubAccessGate } from "@/components/clubs/organisms/ClubAccessGate";
import { ClubHub } from "@/components/clubs/organisms/ClubHub";
import { parseClubPostFocus } from "@/components/clubs/organisms/clubHubPostFocus";

import { useClubBySlug } from "@/lib/clubs/useClubs";
import { buildClubHead } from "@/lib/clubs/clubHead";
import { clubHeadLoader } from "@/lib/clubs/clubHeadLoader";
import { ensureClubI18n } from "@/lib/i18n-club";
import { parseClubThreadKind, type ClubThreadKind } from "@/lib/clubs/threadKinds";

// `?tag=` to segmentacja wątków przez #tagi w treści: klik w tag w dowolnym
// wpisie zawęża strumień klubu do tej frazy. Trzymamy to w URL-u, bo taki
// widok ma być linkowalny (i wracalny przyciskiem wstecz).
//
// `?post=<uuid>` to adres powiadomienia o komentarzu lub wzmiance we wpisie
// ściany: hub przewija do karty wpisu i rozwija jej komentarze. Cokolwiek
// innego niż uuid jest odcinane (`parseClubPostFocus`). `&reply=true` dokłada
// „Odpowiedz" z listy prowadzącego: kursor staje od razu w polu komentarza,
// tak jak `?reply=true` na stronie wątku. Bez wpisu nie znaczy nic.
//
// `?group=<uuid>` to dział kliknięty w szynie na stronie wątku. Hub ustawia nim
// filtr i zdejmuje go z adresu.
interface ClubHubSearch {
  tag?: string;
  kind?: ClubThreadKind;
  post?: string;
  reply?: true;
  group?: string;
}

export const Route = createFileRoute("/club/$clubSlug/")({
  validateSearch: (raw: Record<string, unknown>): ClubHubSearch => {
    const post = parseClubPostFocus(raw.post);
    const group = parseClubPostFocus(raw.group);
    return {
      ...(typeof raw.tag === "string" && raw.tag !== "" ? { tag: raw.tag.slice(0, 50) } : {}),
      ...(parseClubThreadKind(raw.kind)
        ? { kind: parseClubThreadKind(raw.kind) ?? undefined }
        : {}),
      ...(post !== null ? { post } : {}),
      ...(post !== null && (raw.reply === true || raw.reply === "true") ? { reply: true } : {}),
      ...(group !== null ? { group } : {}),
    };
  },
  // Indeksowalność liczy się z WIDOCZNOŚCI klubu, a head() jest synchroniczne -
  // stąd loader. Klub `public` jest jedyną powierzchnią modułu, która ma
  // dowozić ruch z wyszukiwarek (V1 §5.1).
  // Kartę klubu czyta RAZ loader UKŁADU `/club/$clubSlug`; tutaj zostaje sam
  // odczyt z cache'u na potrzeby nagłówka - zero round-tripów (F09).
  loader: ({ context, params, parentMatchPromise }) =>
    clubHeadLoader(context.queryClient, params.clubSlug, parentMatchPromise),
  head: ({ loaderData, params }) =>
    buildClubHead({
      fallbackPath: `/club/${params.clubSlug}`,
      club: loaderData?.club ?? null,
    }),
  component: ClubHubRoute,
});

const SHELL = "mx-auto w-full max-w-page-[1600px] px-3 sm:px-5 lg:px-8";

function ClubHubRoute() {
  ensureClubI18n();
  const { t } = useTranslation();
  const { clubSlug } = Route.useParams();

  const clubQ = useClubBySlug(clubSlug);
  const club = clubQ.data ?? null;

  // Skeleton ma KSZTAŁT huba, więc dojście danych nie przebudowuje układu.
  if (clubQ.isPending) {
    return (
      <div className={`${SHELL} pb-5 pt-3`}>
        <ClubDetailSkeleton />
      </div>
    );
  }

  // Awaria RPC to NIE jest 404. Zero wierszy znaczy "nie ma czego pokazać"
  // (klub `secret` bez dostępu nie ma prawa zdradzić, że istnieje), a błąd
  // sieci albo bazy ma powiedzieć, że problem jest po naszej stronie -
  // inaczej użytkownik z poprawnym linkiem dowiaduje się, że klub nie istnieje.
  if (clubQ.isError) {
    return (
      <div className={`${SHELL} py-12`}>
        <ClubErrorNotice onRetry={() => void clubQ.refetch()} />
      </div>
    );
  }

  if (club === null) {
    return (
      <div className={`${SHELL} py-12`}>
        <Card className="rounded-lg">
          <CardContent className="flex flex-col items-center gap-3 p-10 text-center">
            <MessagesSquare className="h-8 w-8 text-muted-foreground" aria-hidden="true" />
            <p className="text-sm text-muted-foreground">{t("club.reason.not_found")}</p>
            <Button asChild variant="outline" size="sm" className="rounded-lg">
              <Link to="/club">{t("club.title")}</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Karta klubu zamkniętego jest widoczna, treść nie - to jest sens tej
  // widoczności. Bramka nie tłumaczy się z odmowy, tylko pokazuje wartość
  // klubu i drogę do środka (rejestracja albo podniesienie planu).
  if (!club.can_read) {
    return (
      <div className={`${SHELL} py-8`}>
        <ClubAccessGate club={club} />
      </div>
    );
  }

  // Klucz: dział, fraza i tryb należą do klubu. Bez niego przejście do innego
  // klubu pytało o jego wątki z działem poprzedniego i pokazywało pustkę.
  return <ClubHub key={club.id} club={club} />;
}
