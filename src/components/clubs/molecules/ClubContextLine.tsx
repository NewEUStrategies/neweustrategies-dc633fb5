// Linia kontekstu nad wątkiem - JEDEN wiersz zamiast okruszków i pełnego hero.
//
// PO CO. Czytelnik wchodzi w wątek z powiadomienia albo z wyszukiwarki i ma
// zobaczyć tytuł rozmowy, nie okładkę klubu. Z całej tożsamości klubu zostaje
// to, co zmienia sposób czytania i pisania: gdzie jestem, kto to widzi i czy
// wypowiedzi są podpisane.
//
// BEZ NAGŁÓWKA: jedynym `h1` strony jest tytuł wątku. Bez okładki, edytorów,
// liczników i czegokolwiek zależnego od widza - ten sam HTML dostaje gość
// i członek, więc linia nie ma jak rozjechać się przy hydratacji.
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { ChevronRight } from "lucide-react";
import { ClubMark } from "@/components/clubs/atoms/ClubMark";
import { ClubRegimeBadges } from "@/components/clubs/atoms/ClubRegimeBadges";
import type { ClubViewRow } from "@/lib/clubs/types";
import { uiLang } from "@/lib/i18n/format";
import { pickLocalized } from "@/lib/i18n/pickLocalized";
import { cn } from "@/lib/utils";

export function ClubContextLine({
  club,
  visibility = club.visibility,
  attributionMode = club.attribution_mode,
  className,
}: {
  club: ClubViewRow;
  /** Widoczność działu, gdy jest węższa niż klubu. */
  visibility?: string;
  /** Tryb EFEKTYWNY wątku - dział albo wątek mogą go zaostrzyć. */
  attributionMode?: string;
  className?: string;
}) {
  const { t, i18n } = useTranslation();
  const name = pickLocalized(club, "name", uiLang(i18n.language));

  return (
    <nav
      aria-label={t("club.contextLabel")}
      className={cn(
        "flex flex-wrap items-center gap-x-2 gap-y-1 text-sm sm:flex-nowrap",
        className,
      )}
    >
      <Link
        to="/club"
        className="hidden shrink-0 text-muted-foreground hover:text-foreground sm:inline"
      >
        {t("club.title")}
      </Link>
      <ChevronRight
        className="hidden size-3.5 shrink-0 text-muted-foreground/60 sm:block"
        aria-hidden="true"
      />
      {/* Na telefonie nazwa bierze resztę wiersza, a znaczniki schodzą do
          drugiego, gdy zostałoby jej kilka liter. Od `sm` linia się nie łamie:
          znaczniki stoją zaraz za nazwą, a długa nazwa się skraca, zamiast
          zepchnąć tytuł wątku o dwa wiersze niżej. */}
      <Link
        to="/club/$clubSlug"
        params={{ clubSlug: club.slug }}
        className="flex min-w-0 flex-1 basis-44 items-center gap-2 font-semibold hover:underline pointer-coarse:min-h-11 sm:flex-initial"
      >
        <ClubMark name={name} />
        <span className="truncate">{name}</span>
      </Link>
      <ClubRegimeBadges
        visibility={visibility}
        attributionMode={attributionMode}
        className="shrink-0"
      />
    </nav>
  );
}
