// Rama STUDIA WYDARZENIA: pasek gorny + wlasny sidebar + tresc + podglad.
//
// RAMA WCZYTUJE WYDARZENIE RAZ i oddaje je sekcjom przez `Outlet` z kontekstem
// podgladu. Kazda sekcja pytajaca o wiersz osobno dawalaby tyle odpowiedzi, ile
// ekranow - a te po zapisie rozjezdzaja sie w czasie: nazwa w naglowku sidebara
// musialaby odswiezac sie inaczej niz to samo pole w formularzu.
//
// BRAMKA ROLI JEST W BAZIE, TU STOI TYLKO ZDANIE. Kazde RPC studia stoi na
// `assert_event_admin_tenant()` (administrator, NIGDY redaktor), wiec osoba bez
// tej roli dostanie odmowe niezaleznie od tego, co pokaze ekran; komunikat
// istnieje po to, zeby odmowa nie wygladala jak awaria ani jak brak wydarzenia.
//
// STUDIO NIE UZYWA `AdminShell`. To jest cala idea: na czas pracy nad jednym
// wydarzeniem lewy pas nalezy do wydarzenia, a nie do panelu.
//
// TOZSAMOSC WYDARZENIA ODDAJE SIDEBAROWI RAMA. Nazwa w jezyku interfejsu
// i termin w strefie wydarzenia licza sie TU, raz, bo tu jest wiersz - sidebar
// dostaje gotowe napisy i nie musi znac ani `uiLang`, ani stref czasowych.
import { useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { Loader2 } from "@/lib/lucide-shim";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useAuth } from "@/hooks/useAuth";
import { eventStudioSectionFromPath } from "@/lib/events/eventStudioNav";
import { formatEventDateTime } from "@/lib/events/timezone";
import { eventBrandingFromJson } from "@/lib/events/eventBrandingDraft";
import {
  eventFeatureHidingSection,
  eventFeaturesFromJson,
  hiddenStudioSections,
} from "@/lib/events/eventFeatures";
import { asEventFormat } from "@/lib/events/eventTypes";
import {
  adminEventStudioErrorMessage,
  isAdminEventForbidden,
} from "@/lib/events/adminEventStudioErrors";
import { useAdminEventDetail, useSetEventStatus } from "@/lib/events/useAdminEventDetail";
import { usePublishReadiness } from "@/lib/events/usePublishReadiness";
import { useAdminEventPages } from "@/lib/events/useAdminEventPages";
import { eventPreviewMenu } from "@/lib/events/eventPagesApi";
import type { EventStatus } from "@/lib/events/eventDetailApi";
import { ensureI18n as ensureAdminEventsI18n } from "@/lib/i18n-admin-events";
import { uiLang } from "@/lib/i18n/format";
import { EventCancelDialog } from "@/components/admin/events/studio/EventCancelDialog";
import { EventStudioDisabledSection } from "@/components/admin/events/studio/EventStudioDisabledSection";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { EventStudioSidebar } from "@/components/admin/events/studio/EventStudioSidebar";
import { EventStudioTopBar } from "@/components/admin/events/studio/EventStudioTopBar";
import { EventStudioPreview } from "@/components/admin/events/studio/EventStudioPreview";
import {
  EMPTY_EVENT_PREVIEW,
  EventStudioPreviewProvider,
  type EventPreviewModel,
} from "@/components/admin/events/studio/EventStudioPreviewContext";

function asStatus(value: string): EventStatus {
  return value === "published" || value === "cancelled" ? value : "draft";
}

/** Ekran zamiast studia: jedno zdanie i ewentualnie wyjscie z sytuacji. */
function StudioNotice({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-3xl p-6">
      <Card>
        <CardContent className="flex flex-wrap items-center gap-3 p-6 text-sm text-muted-foreground">
          <ShieldAlert className="h-5 w-5 shrink-0" aria-hidden="true" />
          {children}
        </CardContent>
      </Card>
    </div>
  );
}

export function EventStudioShell({
  eventId,
  pathname,
  children,
}: {
  eventId: string;
  pathname: string;
  children: ReactNode;
}) {
  ensureAdminEventsI18n();
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const { isAdmin } = useAuth();

  // Pytanie, na ktore z gory znamy odpowiedz „forbidden", nie leci.
  const detailQ = useAdminEventDetail(isAdmin ? eventId : "");
  // PODSTRONY CZYTA RAMA, A NIE TYLKO EKRAN „STRONY I MENU” - i to jest naprawa
  // konkretnego zgloszenia. Podglad wydarzenia bierze pozycje paska zakladek
  // i spis sekcji strony glownej z `model.menu`, a ten do tej pory wypelnial
  // WYLACZNIE tamten ekran (`useSyncEventPreview`). Redaktor, ktory otworzyl
  // podglad z „Informacji ogolnych", widzial wiec strone bez paska zakladek
  // i bez ani jednego wiersza sekcji - czyli mniej, niz zobaczy uczestnik.
  //
  // TO WOLANIE MA SKUTEK UBOCZNY I JEST TO SKUTEK POZADANY: `admin_event_pages_list`
  // DOSIEWA brakujace strony modulowe na wejsciu (migracja 20260826181500,
  // krok 4b), a dla wydarzen sprzed tej migracji nie ma backfillu. Dopoki
  // dosiew odpalal sie tylko na jednym ekranie, wydarzenie mialo piec sekcji
  // dopiero po tym, jak ktos tam wszedl. Zasiew jest idempotentny (wyjscie na
  // skroty jednym `count(*)`), wiec wejscie do studia nie kosztuje zapisu.
  const pagesQ = useAdminEventPages(isAdmin ? eventId : "");
  const setStatus = useSetEventStatus(eventId);
  const publicationQ = usePublishReadiness(isAdmin ? eventId : "");
  const canPublish =
    publicationQ.isSuccess && !publicationQ.isFetching && publicationQ.data.length === 0;
  // PODGLĄD JEST ZAMKNIĘTY NA WEJŚCIU. Studio to panel zarządzania wydarzeniem;
  // podgląd strony publicznej otwarty domyślnie zasłaniał cały panel (sidebar
  // sekcji, pulpit, formularze) i po utworzeniu szkicu wyglądał jak jedyny
  // dostępny ekran. Redaktor włącza go przyciskiem „Podgląd wydarzenia".
  const [navOpen, setNavOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);

  const row = detailQ.data ?? null;
  const pages = pagesQ.data ?? null;
  const activeSection = eventStudioSectionFromPath(pathname);

  // PRZELACZNIKI MODULOW CZYTA RAMA, nie sidebar i nie sekcja. Rama ma wiersz,
  // wiec jest jedynym miejscem, w ktorym stan `events.features` da sie policzyc
  // RAZ - a odpowiada on na dwa pytania naraz: ktorych pozycji sidebar ma nie
  // rysowac i czy ekran, na ktorym stoimy, nalezy do wylaczonego modulu.
  const features = useMemo(() => eventFeaturesFromJson(row?.features ?? null), [row]);
  const hiddenSections = useMemo(() => hiddenStudioSections(features), [features]);

  // Podklad podgladu to stan ZAPISANY; szkic ekranu naklada sie na niego
  // w kontekscie, wiec sekcja, ktora nic nie wnosi, nadal pokazuje prawde.
  const base = useMemo<EventPreviewModel>(() => {
    if (row === null) return EMPTY_EVENT_PREVIEW;
    const address = [
      row.street_address,
      [row.postal_code, row.city].filter((part) => part !== null && part !== "").join(" "),
      row.region,
      row.country,
    ]
      .filter((part) => part !== null && part !== "")
      .join(", ");
    return {
      ...EMPTY_EVENT_PREVIEW,
      typeNamePl: row.type_name_pl ?? "",
      typeNameEn: row.type_name_en ?? "",
      titlePl: row.title_pl ?? "",
      titleEn: row.title_en ?? "",
      subtitlePl: row.subtitle_pl ?? "",
      subtitleEn: row.subtitle_en ?? "",
      slug: row.slug ?? "",
      startsAt: row.starts_at ?? "",
      endsAt: row.ends_at ?? "",
      timezone: row.timezone ?? "",
      format: asEventFormat(row.format),
      coverUrl: row.cover_url ?? "",
      videoPlatform: row.video_header_platform ?? "",
      videoId: row.video_header_id ?? "",
      locationName: row.location ?? "",
      addressLine: address,
      descriptionPl: row.description_pl ?? "",
      descriptionEn: row.description_en ?? "",
      hashtag: row.social_hashtag ?? "",
      languages: row.languages ?? [],
      supportEmail: row.support_email ?? "",
      status: row.status ?? "draft",
      branding: eventBrandingFromJson(row.branding),
      pagesDisplayMode: row.pages_display_mode === "grid" ? "grid" : "list",
      // Pozycje licza sie WSPOLNYM mapowaniem z ekranem „Strony i menu”
      // (`eventPreviewMenu`), zeby szkic tamtego ekranu nakladal sie na ten sam
      // kszalt, a nie na drugi. Brak odpowiedzi (wczytywanie, odmowa roli)
      // zostaje pustka - podglad pokazuje wtedy tyle, ile umie udowodnic.
      menu: eventPreviewMenu(pages ?? [], lang),
    };
  }, [row, pages, lang]);

  if (!isAdmin) {
    return <StudioNotice>{t("adminEvents.studio.errors.forbidden")}</StudioNotice>;
  }

  if (detailQ.isPending) {
    return (
      <div className="flex min-h-screen items-center justify-center text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
      </div>
    );
  }

  // TRZY POWODY BRAKU WIERSZA, TRZY ZDANIA. Odmowa roli (odebrana w trakcie sesji)
  // i zerwane polaczenie podpisane jako „nie ma takiego wydarzenia" kaza szukac
  // wiersza, ktory istnieje.
  if (row === null) {
    if (isAdminEventForbidden(detailQ.error)) {
      return <StudioNotice>{t("adminEvents.studio.errors.forbidden")}</StudioNotice>;
    }
    if (detailQ.isError) {
      return (
        <StudioNotice>
          <span role="alert">{t("adminEvents.studio.errors.loadFailed")}</span>
          <Button
            variant="outline"
            size="sm"
            disabled={detailQ.isFetching}
            onClick={() => void detailQ.refetch()}
          >
            {t("adminEvents.studio.errors.loadRetry")}
          </Button>
        </StudioNotice>
      );
    }
    return <StudioNotice>{t("adminEvents.studio.errors.notFound")}</StudioNotice>;
  }

  const status = asStatus(row.status ?? "draft");
  const title = lang === "en" ? row.title_en || row.title_pl : row.title_pl || row.title_en;
  // TERMIN LICZY RAMA, NIE SIDEBAR. Data w naglowku sidebara musi byc w strefie
  // WYDARZENIA, a nie przegladarki - organizator w innej strefie inaczej czyta
  // „9:00" jako swoja godzine i planuje odprawe o zlej porze. Wydarzenie bez
  // daty dostaje zdanie „bez terminu": pusty wiersz wyglada jak blad wczytania.
  const startsAtLabel =
    formatEventDateTime(row.starts_at, row.timezone, lang) || t("adminEvents.list.row.noDate");
  // Szkic nie ma strony publicznej - odnosnik do niej prowadzilby na 404.
  const publicHref = status === "published" && row.slug !== "" ? `/events/${row.slug}` : null;

  // ADRES UKRYTEJ SEKCJI NADAL DZIALA. Chowamy pozycje w nawigacji, nie ekran:
  // link z zakladki przegladarki albo ze zgloszenia do wsparcia nie moze
  // prowadzic na pusta strone. Zamiast panelu pokazujemy wtedy jedno zdanie
  // o wylaczonym modulu i odnosnik do „Funkcji dodatkowych" - powod stoi
  // w naglowku `EventStudioDisabledSection`.
  const hiddenFeature =
    activeSection === null ? null : eventFeatureHidingSection(features, activeSection);

  const saveStatus = (next: EventStatus) => {
    setStatus.mutate(next, {
      onSuccess: () => toast.success(t(`adminEvents.studio.toasts.status.${next}`)),
      onError: (error) => toast.error(adminEventStudioErrorMessage(error)),
    });
  };

  const changeStatus = (next: EventStatus) => {
    if (next === "published" && !canPublish) return;
    // Odwolanie zamyka oplacone zgloszenia i zleca zwroty - najpierw okno z kwotami.
    if (next === "cancelled") setCancelOpen(true);
    else saveStatus(next);
  };

  return (
    // TRESC STOI NA CZYSTYM TLE, NIE NA SZAREJ PLYCIE. Wzorzec sadza tabele,
    // karty metryk i formularze wprost na tle strony (zrzuty 04, 08, 18, 31,
    // 33), bo to one maja obwodke - szara plyta pod obrysowanym kontenerem
    // rysuje DRUGA krawedz kilka pikseli od pierwszej i tabela zaczyna
    // wygladac jak okno w okienku. Pasek gorny i sidebar maja wlasne `bg-card`
    // i tej zmiany nie widza.
    <div className="admin-compact flex min-h-screen flex-col bg-background">
      <EventStudioTopBar
        status={status}
        canPublish={canPublish}
        publishReason={
          canPublish
            ? undefined
            : t(
                publicationQ.isError
                  ? "adminEvents.studio.readiness.loadError"
                  : publicationQ.isPending || publicationQ.isFetching
                    ? "adminEvents.studio.readiness.loading"
                    : "adminEvents.studio.errors.publishBlocked",
              )
        }
        onRefreshReadiness={() => {
          void publicationQ.refetch();
        }}
        isBusy={setStatus.isPending}
        previewOpen={previewOpen}
        onTogglePreview={() => setPreviewOpen((value) => !value)}
        onStatusChange={changeStatus}
        section={activeSection}
        navOpen={navOpen}
        onOpenNav={() => setNavOpen(true)}
      />
      <EventCancelDialog
        eventId={eventId}
        open={cancelOpen}
        published={status === "published"}
        onOpenChange={setCancelOpen}
        onConfirm={() => saveStatus("cancelled")}
      />
      <EventStudioPreviewProvider base={base}>
        <div className="flex min-h-0 flex-1">
          <EventStudioSidebar
            eventId={eventId}
            eventTitle={title}
            startsAtLabel={startsAtLabel}
            activeSection={activeSection}
            hiddenSections={hiddenSections}
            publicHref={publicHref}
          />
          <Sheet open={navOpen} onOpenChange={setNavOpen}>
            <SheetContent
              side="left"
              aria-describedby={undefined}
              className="admin-compact w-72 max-w-[85vw] p-0 lg:hidden"
              // Wybor ekranu zamyka szuflade - takze ekranu, na ktorym juz stoimy.
              onClick={(event) => {
                if (event.target instanceof Element && event.target.closest("a")) setNavOpen(false);
              }}
            >
              <SheetTitle className="sr-only">{t("adminEvents.studio.nav.label")}</SheetTitle>
              <EventStudioSidebar
                drawer
                eventId={eventId}
                eventTitle={title}
                startsAtLabel={startsAtLabel}
                activeSection={activeSection}
                hiddenSections={hiddenSections}
                publicHref={publicHref}
              />
            </SheetContent>
          </Sheet>
          <main className="min-w-0 flex-1 pb-80">
            {hiddenFeature === null ? (
              children
            ) : (
              <EventStudioDisabledSection eventId={eventId} feature={hiddenFeature} />
            )}
          </main>
        </div>
        <EventStudioPreview
          open={previewOpen}
          onOpenChange={setPreviewOpen}
          publicHref={publicHref}
          eventId={eventId}
        />
      </EventStudioPreviewProvider>
    </div>
  );
}
