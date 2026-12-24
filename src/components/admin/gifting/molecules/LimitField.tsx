// Molekula: pole limitu z semantyka "0 = bez limitu" (puste pole nigdy nie
// staje sie cichym zerem).
import { useTranslation } from "react-i18next";
import { Input } from "@/components/ui/input";
import {
  GIFT_ADMIN_BOUNDS,
  parseGiftAdminLimitInput,
  type GiftAdminDraftIssue,
  type GiftAdminLimitField,
} from "@/lib/gifting/admin-model";

/**
 * Pole limitu (molecule): label + input + walidacja inline + hint. Zakres i
 * atrybuty min/max pochodza z GIFT_ADMIN_BOUNDS, wiec przegladarka, walidacja
 * draftu i CHECK w bazie egzekwuja dokladnie ten sam przedzial. Puste pole
 * trzymamy jako null (issue "required") - nigdy nie koercjujemy go do 0,
 * bo 0 znaczy tu "bez limitu".
 */
export function LimitField({
  field,
  label,
  hint,
  value,
  issue,
  zeroWarning,
  onChange,
}: {
  field: GiftAdminLimitField;
  label: string;
  hint: string;
  value: number | null;
  issue: GiftAdminDraftIssue | undefined;
  /** Ostrzezenie pokazywane, gdy wartosc = 0 (limit wylaczony). */
  zeroWarning?: string;
  onChange: (value: number | null) => void;
}) {
  const { t } = useTranslation();
  const bounds = GIFT_ADMIN_BOUNDS[field];
  const inputId = `gift-admin-${field}`;
  const messageId = `${inputId}-message`;

  // Trzy wiersze podsiatki: etykieta, pole, opis. Etykieta złamana w dwie linie
  // nie spycha pola niżej niż w sąsiedniej kolumnie.
  return (
    <div className="row-span-3 grid grid-rows-subgrid">
      <label htmlFor={inputId} className="self-end text-sm font-semibold text-foreground">
        {label}
      </label>
      <Input
        id={inputId}
        type="number"
        inputMode="numeric"
        min={bounds.min}
        max={bounds.max}
        step={1}
        value={value ?? ""}
        onChange={(e) => onChange(parseGiftAdminLimitInput(e.target.value))}
        aria-invalid={issue ? true : undefined}
        aria-describedby={messageId}
        className="max-w-40"
      />
      <div className="pb-3">
        <p
          id={messageId}
          className={`m-0 text-xs ${issue ? "text-destructive" : "text-muted-foreground"}`}
        >
          {issue
            ? t(`giftingAdmin.settings.errors.${issue}`, { min: bounds.min, max: bounds.max })
            : hint}
        </p>
        {!issue && zeroWarning && value === 0 && (
          <p className="m-0 mt-1 text-xs font-medium text-brand-ink dark:text-brand" role="alert">
            {zeroWarning}
          </p>
        )}
      </div>
    </div>
  );
}
