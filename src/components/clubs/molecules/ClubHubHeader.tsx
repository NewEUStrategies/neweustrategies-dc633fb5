// Niski nagłówek huba klubu: gdzie jestem, kto tu rozmawia, co mogę zrobić.
//
// DLACZEGO NIE `ClubHubIdentity`. Pas okładki z monogramem zajmował 350 px,
// czyli cały pierwszy ekran - rozmowa zaczynała się dopiero pod zgięciem.
// Pełna tożsamość (okładka, hasło, edycja kadru) stoi na stronie „O klubie",
// a hub dostaje jeden rząd z miniaturą. Osobny komponent, a nie wariant
// tamtego: edytory okładki nie wchodzą wtedy do paczki huba.
//
// ZASADY ROZMOWY STOJĄ PRZY LICZBACH (`ClubRegimeBadges`): kto widzi wpisy
// i czy są podpisane, trzeba wiedzieć przed napisaniem, nie po.
//
// SESJA DOPIERO PO HYDRATACJI. Serwer zna wyłącznie gościa, a przycisk wejścia
// siedzi na samej górze strony - różnica między serwerem a pierwszym renderem
// przebudowałaby cały układ pod nim.
import { useRef, useState } from "react";
import { Link, useHydrated } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import {
  Check,
  ChevronLeft,
  Ellipsis,
  Image as ImageIcon,
  Info,
  LogOut,
  PenLine,
  ScrollText,
  Settings2,
} from "lucide-react";
import { OptimizedImage } from "@/components/atoms/OptimizedImage";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ClubMark } from "@/components/clubs/atoms/ClubMark";
import { ClubRegimeBadges } from "@/components/clubs/atoms/ClubRegimeBadges";
import { HUB_LABEL_TEXT, HUB_SURFACE } from "@/components/clubs/atoms/ClubHubPrimitives";
import { ClubCycleMenuItem } from "@/components/clubs/molecules/ClubCycleMenuItem";
import { useAuth } from "@/hooks/useAuth";
import { loginSearch } from "@/lib/access/paywallLinks";
import {
  CLUB_RULES_ANCHOR,
  clubAboutAction,
  clubAboutErrorKey,
  clubJoinRequested,
  clubJoinToastKey,
} from "@/lib/clubs/aboutView";
import { clubCoverObjectPosition, normalizeClubCoverPositionY } from "@/lib/clubs/coverFrame";
import { canEditClubSettings } from "@/lib/clubs/memberRoster";
import type { ClubViewRow } from "@/lib/clubs/types";
import { useJoinClub, useLeaveClub } from "@/lib/clubs/useClubs";
import { uiLang } from "@/lib/i18n/format";
import { pickLocalized } from "@/lib/i18n/pickLocalized";
import { cn } from "@/lib/utils";

const MENU_ITEM = cn(
  "flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-foreground transition-colors hover:bg-muted pointer-coarse:min-h-11 [&_svg]:h-4 [&_svg]:w-4 [&_svg]:shrink-0",
  HUB_LABEL_TEXT,
);

const JOIN_ROW = "order-1 sm:order-none";
const JOIN = cn("club-accent", JOIN_ROW);

export function ClubHubHeader({
  club,
  onEdit,
  className,
}: {
  club: ClubViewRow;
  /** Otwiera edycję danych klubu - okno trzyma hub, bo żyje dłużej niż menu. */
  onEdit: () => void;
  className?: string;
}) {
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const { session } = useAuth();
  const hydrated = useHydrated();
  const signedIn = hydrated && Boolean(session);
  const joinM = useJoinClub();
  const leaveM = useLeaveClub();
  const [menuOpen, setMenuOpen] = useState(false);
  const moreRef = useRef<HTMLButtonElement>(null);

  const clubSlug = club.slug;
  const name = pickLocalized(club, "name", lang);
  const hasRules = pickLocalized(club, "rules", lang).trim() !== "";
  const coverUrl = club.cover_image_url?.trim() ?? "";
  const action = clubAboutAction({
    signedIn,
    myStatus: club.my_status,
    joinPolicy: club.join_policy,
  });
  const requested = clubJoinRequested({ myStatus: club.my_status, joinPolicy: club.join_policy });
  const closeMenu = (): void => setMenuOpen(false);

  return (
    <header
      data-testid="club-hub-header"
      className={cn(
        HUB_SURFACE,
        "flex flex-wrap items-center gap-x-3 px-3 py-2.5 sm:px-4",
        className,
      )}
    >
      {coverUrl !== "" ? (
        <OptimizedImage
          key={coverUrl}
          src={coverUrl}
          alt=""
          aria-hidden="true"
          responsive
          sizes="56px"
          className="h-10 w-10 shrink-0 rounded-lg object-cover sm:h-14 sm:w-14"
          style={{
            objectPosition: clubCoverObjectPosition(
              normalizeClubCoverPositionY(club.cover_position_y),
            ),
          }}
        />
      ) : (
        <ClubMark name={name} size="md" className="sm:h-14 sm:w-14 sm:text-lg" />
      )}

      <span aria-hidden="true" className="order-1 h-1.5 basis-full sm:hidden" />
      {/* `contents` na telefonie: liczby i zasady schodzą pod miniaturę na pełną
          szerokość (rząd łamie pusty element powyżej), zamiast łamać się
          w wąskiej kolumnie obok niej. */}
      <div className="contents sm:block sm:min-w-0 sm:flex-1">
        <nav aria-label="breadcrumb" className="hidden sm:block">
          <Link
            to="/club"
            className="flex w-fit items-center gap-0.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
          >
            <ChevronLeft className="h-3 w-3 shrink-0" aria-hidden="true" />
            {t("club.title")}
          </Link>
        </nav>
        <h1 className="min-w-0 flex-1 text-[16px] font-semibold leading-snug [overflow-wrap:anywhere] sm:text-lg">
          {name}
        </h1>
        <div className="order-1 flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground sm:mt-0.5">
          <span>{t("club.membersCount", { count: club.member_count })}</span>
          <span aria-hidden="true">·</span>
          <span>{t("club.threadsCount", { count: club.thread_count })}</span>
          <ClubRegimeBadges visibility={club.visibility} attributionMode={club.attribution_mode} />
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {/* Na telefonie „Nowy temat" i „O klubie" oddają miejsce nazwie: pierwsze
            robi linia pisania tuż pod nagłówkiem, drugie stoi w menu. */}
        {club.can_post_thread ? (
          <Button asChild size="sm" className="club-accent hidden sm:inline-flex">
            <Link to="/club/$clubSlug/new" params={{ clubSlug }}>
              <PenLine aria-hidden="true" />
              {t("club.newThread")}
            </Link>
          </Button>
        ) : null}
        <Button asChild size="sm" variant="outline" className="hidden sm:inline-flex">
          <Link to="/club/$clubSlug/about" params={{ clubSlug }}>
            {t("club.about")}
          </Link>
        </Button>
        <Popover open={menuOpen} onOpenChange={setMenuOpen}>
          <PopoverTrigger asChild>
            <Button
              ref={moreRef}
              size="icon"
              variant="ghost"
              aria-label={t("club.hub.identity.moreActions")}
            >
              <Ellipsis aria-hidden="true" />
            </Button>
          </PopoverTrigger>
          <PopoverContent
            align="end"
            aria-label={t("club.hub.identity.moreActions")}
            data-club-typography=""
            data-club-neutral=""
            className="w-56 p-1.5"
          >
            <ul className="list-none">
              {/* Na telefonie ścieżka nad nazwą jest ukryta - powrót do listy
                  klubów stoi tutaj. */}
              <li className="sm:hidden">
                <Link to="/club" onClick={closeMenu} className={MENU_ITEM}>
                  <ChevronLeft aria-hidden="true" />
                  {t("club.title")}
                </Link>
              </li>
              <li>
                <Link
                  to="/club/$clubSlug/about"
                  params={{ clubSlug }}
                  onClick={closeMenu}
                  className={MENU_ITEM}
                >
                  <Info aria-hidden="true" />
                  {t("club.about")}
                </Link>
              </li>
              {hasRules ? (
                <li>
                  <Link
                    to="/club/$clubSlug/about"
                    params={{ clubSlug }}
                    hash={CLUB_RULES_ANCHOR}
                    // Router domyślnie nie przewija do fragmentu - bez tego
                    // „Zasady klubu" lądowały na górze strony „O klubie".
                    hashScrollIntoView
                    onClick={closeMenu}
                    className={MENU_ITEM}
                  >
                    <ScrollText aria-hidden="true" />
                    {t("club.rules")}
                  </Link>
                </li>
              ) : null}
              {signedIn && canEditClubSettings(club) ? (
                <li>
                  <button
                    type="button"
                    onClick={() => {
                      // Okno edycji oddaje fokus temu, kto miał go przy
                      // otwarciu - pozycja menu zniknie, przycisk zostanie.
                      moreRef.current?.focus({ preventScroll: true });
                      closeMenu();
                      onEdit();
                    }}
                    className={MENU_ITEM}
                  >
                    <Settings2 aria-hidden="true" />
                    {t("club.settings.action")}
                  </button>
                </li>
              ) : null}
              {signedIn && club.can_moderate ? (
                <li>
                  <Link
                    to="/club/$clubSlug/about"
                    params={{ clubSlug }}
                    onClick={closeMenu}
                    className={MENU_ITEM}
                  >
                    <ImageIcon aria-hidden="true" />
                    {t("club.hub.identity.editCover")}
                  </Link>
                </li>
              ) : null}
              {signedIn && club.can_moderate ? (
                <ClubCycleMenuItem
                  clubId={club.id}
                  clubSlug={clubSlug}
                  onSelect={closeMenu}
                  className={MENU_ITEM}
                />
              ) : null}
              {action?.kind === "membership" ? (
                <li>
                  <button
                    type="button"
                    disabled={leaveM.isPending}
                    onClick={() =>
                      leaveM.mutate(club.id, {
                        onSuccess: () => {
                          closeMenu();
                          toast.success(t("club.leftClub"));
                        },
                        onError: () => toast.error(t("adminClubs.saveFailed")),
                      })
                    }
                    className={MENU_ITEM}
                  >
                    <LogOut aria-hidden="true" />
                    {t("club.leave")}
                  </button>
                </li>
              ) : null}
            </ul>
          </PopoverContent>
        </Popover>
      </div>

      {/* WEJŚCIE STOI ZA MENU, nie przed nim: na telefonie schodzi do rzędu
          z liczbami, bo obok nazwy zwężałoby ją do jednego słowa w linii. */}
      {!signedIn && club.join_policy !== "invite" ? (
        // Gość dołącza przez logowanie i wraca do tego klubu. Adres jest
        // stały, nie z `window` - serwer i przeglądarka muszą dać ten sam.
        <Button asChild size="sm" className={JOIN}>
          <Link
            to="/login"
            search={loginSearch({ mode: "signin", next: `/club/${clubSlug}`, intent: "club" })}
          >
            {t(club.join_policy === "open" ? "club.join" : "club.requestJoin")}
          </Link>
        </Button>
      ) : action?.kind === "join" ? (
        <Button
          size="sm"
          variant={requested ? "outline" : "default"}
          className={requested ? JOIN_ROW : JOIN}
          disabled={joinM.isPending}
          // Wysłana prośba to ten sam przycisk bez czynności: `disabled`
          // zabrałby fokus osobie, która właśnie go nacisnęła.
          aria-disabled={requested || undefined}
          onClick={() => {
            if (requested) return;
            joinM.mutate(club.id, {
              onSuccess: (status) => toast.success(t(clubJoinToastKey(status))),
              onError: (error) => toast.error(t(clubAboutErrorKey(error))),
            });
          }}
        >
          {requested ? <Check aria-hidden="true" /> : null}
          {t(requested ? "club.hub.identity.requestSent" : action.labelKey)}
        </Button>
      ) : null}
    </header>
  );
}
