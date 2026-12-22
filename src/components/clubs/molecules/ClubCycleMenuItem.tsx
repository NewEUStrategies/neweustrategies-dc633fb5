// Pozycja "Cykl pracy klubu" w menu nagłówka klubu (tylko dla prowadzących).
//
// Osobny plik, bo pozycja zależy od danych: dopóki baza nie ma funkcji cykli,
// strona harmonogramu nie ma przycisku dodawania i link prowadziłby donikąd.
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { CalendarRange } from "lucide-react";
import { useClubCycles } from "@/lib/clubs/useClubCycles";

export function ClubCycleMenuItem({
  clubId,
  clubSlug,
  className,
  onSelect,
}: {
  clubId: string;
  clubSlug: string;
  className: string;
  onSelect: () => void;
}) {
  const { t } = useTranslation();
  const cyclesQ = useClubCycles(clubId);
  if (cyclesQ.data?.available !== true) return null;
  return (
    <li>
      <Link
        to="/club/$clubSlug/schedule"
        params={{ clubSlug }}
        onClick={onSelect}
        className={className}
      >
        <CalendarRange aria-hidden="true" />
        {t("club.cycle.title")}
      </Link>
    </li>
  );
}
