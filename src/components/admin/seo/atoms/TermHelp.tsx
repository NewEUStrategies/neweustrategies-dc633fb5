// Atom: „co to znaczy" przy pojęciu ekranów SEO. Jedno zdanie, a gdy pole ma
// kilka wartości - także po wierszu na każdą z nich.
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { HintTooltip } from "@/components/admin/pricing/atoms/HintTooltip";
import { ensureI18n } from "@/lib/i18n-admin-search-performance";

export function TermHelp({
  term,
  text,
  values = [],
  id,
}: {
  /** Nazwa pojęcia, tak jak stoi na ekranie. */
  term: string;
  text: string;
  values?: ReadonlyArray<{ name: string; meaning: string }>;
  /** Cel `aria-describedby` pola, którego dotyczy wyjaśnienie. */
  id?: string;
}) {
  ensureI18n();
  const { t } = useTranslation();
  const ownId = useId();
  return (
    // `relative`: ukryty opis jest pozycjonowany absolutnie, więc bez kotwicy
    // wychodził z przewijanej tabeli i poszerzał całą stronę na telefonie.
    <span className="relative inline-flex">
      <HintTooltip
        id={id ?? ownId}
        label={t("adminSearchPerformance.whatIs", { term })}
        text={
          <>
            <span className="block">{text}</span>
            {values.map(({ name, meaning }) => (
              <span key={name} className="mt-1.5 block">{`${name}: ${meaning}`}</span>
            ))}
          </>
        }
      />
    </span>
  );
}
