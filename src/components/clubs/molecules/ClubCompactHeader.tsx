// Niski nagłówek podstrony klubu: biblioteka, kalendarz, skład, nowy temat.
//
// Podstrona jest WEWNĄTRZ klubu, więc nad jej tytułem stoi znak i nazwa klubu
// (jednocześnie droga powrotna) oraz zasady rozmowy - te same znaczniki, co nad
// wątkiem. Okładka, liczniki i edytory zostają na stronach, które są o klubie.
//
// Dokładnie jeden `h1`: tytuł powierzchni, nie nazwa klubu.
import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { ClubMark } from "@/components/clubs/atoms/ClubMark";
import { ClubRegimeBadges } from "@/components/clubs/atoms/ClubRegimeBadges";
import type { ClubViewRow } from "@/lib/clubs/types";
import { uiLang } from "@/lib/i18n/format";
import { pickLocalized } from "@/lib/i18n/pickLocalized";
import { cn } from "@/lib/utils";

export function ClubCompactHeader({
  club,
  title,
  lead,
  actions,
  className,
}: {
  club: ClubViewRow;
  /** Tytuł POWIERZCHNI (np. "Biblioteka"), nie klubu. */
  title: string;
  lead?: string;
  actions?: ReactNode;
  className?: string;
}) {
  const { i18n } = useTranslation();
  const name = pickLocalized(club, "name", uiLang(i18n.language));

  return (
    <header className={cn("rounded-lg border border-border/60 bg-card p-4 sm:p-5", className)}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 sm:flex-nowrap">
        <Link
          to="/club/$clubSlug"
          params={{ clubSlug: club.slug }}
          className="flex min-w-0 flex-1 basis-44 items-center gap-2 text-sm font-semibold text-muted-foreground hover:text-foreground pointer-coarse:min-h-11 sm:flex-initial"
        >
          <ClubMark name={name} />
          <span className="truncate">{name}</span>
        </Link>
        <ClubRegimeBadges
          visibility={club.visibility}
          attributionMode={club.attribution_mode}
          className="shrink-0"
        />
      </div>
      <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold leading-tight sm:text-2xl">{title}</h1>
          {lead !== undefined && lead !== "" ? (
            <p className="mt-1 max-w-3xl text-sm text-muted-foreground">{lead}</p>
          ) : null}
        </div>
        {actions !== undefined ? (
          <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>
        ) : null}
      </div>
    </header>
  );
}
