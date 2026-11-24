// Pole akceptacji regulaminu przy rejestracji hasłem - wspólne dla portalu
// logowania i bloków rejestracji z CMS. Pole jest niezaznaczone i wymagane;
// polityka prywatności jest obok WYŁĄCZNIE linkiem informacyjnym (art. 13
// RODO) - nie jest akceptowana i nie jest zgodą.
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { Checkbox } from "@/components/ui/checkbox";
import "@/lib/i18n-legal-acceptance";
import type { LegalVersionSummary } from "@/lib/legal/acceptance";
import { legalVersionDate } from "@/lib/legal/useLegalTerms";

export interface TermsAcceptanceFieldProps {
  version: LegalVersionSummary;
  checked: boolean;
  onCheckedChange: (next: boolean) => void;
  /** Adres regulaminu: `/regulamin` albo adres najemcy z ustawień logowania. */
  termsHref: string;
  /** Adres polityki prywatności (informacja, nie akceptacja). */
  privacyHref: string;
  lang: string;
  /** Pokaż komunikat błędu (po próbie wysłania bez zaznaczenia). */
  showError?: boolean;
  className?: string;
  /** Identyfikator elementu z komunikatem - do `aria-describedby` przycisku. */
  errorId?: string;
}

function isExternal(href: string): boolean {
  return /^https?:\/\//i.test(href);
}

export function TermsAcceptanceField({
  version,
  checked,
  onCheckedChange,
  termsHref,
  privacyHref,
  lang,
  showError = false,
  className,
  errorId,
}: TermsAcceptanceFieldProps) {
  const { t } = useTranslation();
  const autoId = useId();
  const checkboxId = `terms-accept-${autoId}`;
  const messageId = errorId ?? `terms-accept-error-${autoId}`;
  const date = legalVersionDate(version, lang);
  const linkProps = (href: string) =>
    isExternal(href) ? { target: "_blank", rel: "noopener noreferrer" } : { target: "_blank" };

  return (
    <div className={className} data-testid="terms-acceptance-field">
      <div className="flex items-start gap-2.5">
        <Checkbox
          id={checkboxId}
          checked={checked}
          onCheckedChange={(v) => onCheckedChange(v === true)}
          aria-required="true"
          aria-invalid={showError && !checked ? true : undefined}
          aria-describedby={showError && !checked ? messageId : undefined}
          className="mt-0.5 shrink-0"
        />
        <label htmlFor={checkboxId} className="text-sm leading-snug cursor-pointer">
          {t("legalAcceptance.field.acceptPre")}
          <a
            href={termsHref}
            {...linkProps(termsHref)}
            className="underline underline-offset-2 hover:text-foreground"
          >
            {t("legalAcceptance.field.acceptLink")}
          </a>
          {date ? t("legalAcceptance.field.acceptVersion", { date }) : null}
        </label>
      </div>
      <p className="mt-1.5 pl-[1.625rem] text-xs leading-relaxed text-muted-foreground">
        {t("legalAcceptance.field.privacyPre")}
        <a
          href={privacyHref}
          {...linkProps(privacyHref)}
          className="underline underline-offset-2 hover:text-foreground"
        >
          {t("legalAcceptance.field.privacyLink")}
        </a>
        {t("legalAcceptance.field.privacySuf")}
      </p>
      {showError && !checked ? (
        <p id={messageId} role="alert" className="mt-1.5 pl-[1.625rem] text-xs text-destructive">
          {t("legalAcceptance.field.required")}
        </p>
      ) : null}
    </div>
  );
}
