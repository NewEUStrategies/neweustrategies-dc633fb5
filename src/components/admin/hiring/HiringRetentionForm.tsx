// Formularz retencji ekranu /admin/hiring.
//
// Stoi poza plikiem trasy, bo zależy od roli: `career_settings` zapisuje w bazie
// wyłącznie `admin`, więc redaktor dostaje podgląd bez przycisku zapisu. Trasy
// rekrutacji nie niosą własnych warunków roli (adminRouteAuthority.gate).
import { Save } from "lucide-react";

import { HiringField as Field } from "@/components/admin/hiring/HiringField";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/useAuth";

/** Napisy formularza - podzbiór słownika ekranu ofert. */
interface HiringRetentionLabels {
  graceHours: string;
  graceHoursHint: string;
  retentionAdminOnly: string;
  retentionDays: string;
  retentionDaysHint: string;
  save: string;
}

export function HiringRetentionForm({
  L,
  retentionDays,
  hours,
  onHoursChange,
  saving,
  onSave,
}: {
  L: HiringRetentionLabels;
  retentionDays: number;
  hours: string;
  onHoursChange: (hours: string) => void;
  saving: boolean;
  onSave: () => void;
}) {
  const { isAdmin } = useAuth();
  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        onSave();
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={L.retentionDays} hint={L.retentionDaysHint}>
          <Input type="number" value={retentionDays} readOnly aria-readonly="true" />
        </Field>
        <Field label={L.graceHours} hint={L.graceHoursHint}>
          <Input
            type="number"
            min={1}
            max={720}
            required
            readOnly={!isAdmin}
            value={hours}
            onChange={(event) => onHoursChange(event.target.value)}
          />
        </Field>
      </div>
      {isAdmin ? (
        <div className="flex justify-end">
          <Button type="submit" size="sm" disabled={saving}>
            <Save />
            {L.save}
          </Button>
        </div>
      ) : (
        <p className="m-0 text-xs text-muted-foreground">{L.retentionAdminOnly}</p>
      )}
    </form>
  );
}
