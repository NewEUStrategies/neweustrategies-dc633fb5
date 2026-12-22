// Zasady rozmowy w klubie: kto ją widzi i kto jest podpisany.
//
// To nie są ozdoby. Autor ma wiedzieć PRZED napisaniem, czy wpis zobaczą
// wyszukiwarki i czy pod wpisem stanie jego nazwisko - dlatego znaczniki stoją
// przy nazwie klubu na każdej powierzchni, na której się pisze.
//
// Tryb „wypowiedzi podpisane" nie dostaje znacznika: jest domyślny, a znacznik
// stojący wszędzie przestaje cokolwiek mówić. Wartość spoza znanego zestawu
// (nowa opcja w bazie, stary klient) nie renderuje nic - zgadywanie zasad
// byłoby gorsze niż ich przemilczenie.
import { useTranslation } from "react-i18next";
import { EyeOff, Globe, Lock, PenLine, ShieldQuestion, Users2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

type BadgeIcon = React.ComponentType<{ className?: string; "aria-hidden"?: "true" }>;

const VISIBILITY_ICON: Readonly<Record<string, BadgeIcon>> = {
  public: Globe,
  members: Users2,
  private: Lock,
  secret: EyeOff,
};

const ATTRIBUTION_ICON: Readonly<Record<string, BadgeIcon>> = {
  chatham: ShieldQuestion,
  anonymous_allowed: PenLine,
};

const BADGE_CLASS = "shrink-0 gap-1 rounded-lg text-xs font-medium";

export function ClubRegimeBadges({
  visibility,
  attributionMode,
  className,
}: {
  visibility: string;
  /** Tryb EFEKTYWNY na danej powierzchni (wątek, dział, klub), nie zawsze klubowy. */
  attributionMode: string;
  className?: string;
}) {
  const { t } = useTranslation();
  const VisibilityIcon = Object.hasOwn(VISIBILITY_ICON, visibility)
    ? VISIBILITY_ICON[visibility]
    : undefined;
  const AttributionIcon = Object.hasOwn(ATTRIBUTION_ICON, attributionMode)
    ? ATTRIBUTION_ICON[attributionMode]
    : undefined;
  if (VisibilityIcon === undefined && AttributionIcon === undefined) return null;
  return (
    <span className={cn("inline-flex flex-wrap items-center gap-1", className)}>
      {VisibilityIcon !== undefined ? (
        <Badge
          variant="outline"
          className={BADGE_CLASS}
          title={t(`club.visibilityHint.${visibility}`)}
        >
          <VisibilityIcon className="h-3 w-3" aria-hidden="true" />
          {t(`club.visibility.${visibility}`)}
        </Badge>
      ) : null}
      {AttributionIcon !== undefined ? (
        <Badge
          variant="outline"
          className={BADGE_CLASS}
          title={t(`club.attributionHint.${attributionMode}`)}
        >
          <AttributionIcon className="h-3 w-3" aria-hidden="true" />
          {t(`club.attribution.${attributionMode}`)}
        </Badge>
      ) : null}
    </span>
  );
}
