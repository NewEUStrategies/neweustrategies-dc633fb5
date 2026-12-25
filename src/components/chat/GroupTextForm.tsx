// Edycja jednego tekstu kręgu (nazwa albo opis) z zapisem i rezygnacją.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { CountedField } from "./CountedField";

export interface GroupTextFormProps {
  label: string;
  placeholder: string;
  initial: string;
  max: number;
  /** Liczba wierszy zamienia pole w wielowierszowe; wtedy Enter łamie wiersz. */
  rows?: number;
  saveLabel: string;
  pending: boolean;
  /** Komunikat, gdy wartości nie wolno zapisać. */
  validate: (value: string) => string | undefined;
  onSave: (value: string) => void;
  onCancel: () => void;
}

export function GroupTextForm({
  initial,
  saveLabel,
  pending,
  validate,
  onSave,
  onCancel,
  ...field
}: GroupTextFormProps) {
  const { t } = useTranslation();
  const [value, setValue] = useState(initial);
  const [error, setError] = useState<string>();

  return (
    <form
      noValidate
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (pending) return;
        const next = value.trim();
        const refusal = validate(next);
        setError(refusal);
        if (!refusal) onSave(next);
      }}
    >
      <CountedField
        {...field}
        autoFocus
        value={value}
        error={error}
        onChange={(next) => {
          setValue(next);
          setError(undefined);
        }}
      />
      <div className="flex justify-end gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="rounded-[6px] pointer-coarse:min-h-11"
          onClick={onCancel}
        >
          {t("chat.group.cancel")}
        </Button>
        <Button
          type="submit"
          size="sm"
          className="rounded-[6px] pointer-coarse:min-h-11"
          disabled={pending}
        >
          {saveLabel}
        </Button>
      </div>
    </form>
  );
}
