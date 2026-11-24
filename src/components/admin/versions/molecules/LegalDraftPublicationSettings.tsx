// Molekuła: ustawienia publikacji szkicu dokumentu prawnego - czy to zmiana
// istotna, podsumowanie zmian PL/EN i termin wejścia w życie. Zmiana istotna
// uruchamia wiadomości do posiadaczy kont i wymaga co najmniej 14 dni
// wyprzedzenia (art. 384¹ KC, sekcja „Zmiany regulaminu”); baza sprawdza to
// samo przy publikacji, panel mówi o tym wcześniej.
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DateInput } from "@/components/ui/date-input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { LegalDocumentVersion } from "@/lib/legal/types";
import {
  isoToLocalDay,
  localDayToIso,
  MATERIAL_CHANGE_NOTICE_DAYS,
  validateDraftPublication,
} from "@/lib/legal/versions";
import { earliestMaterialDay, legalVersionErrorText } from "../lib/legalVersionText";

export interface DraftPublicationValue {
  material_change: boolean;
  change_summary: { pl: string; en: string } | null;
  effective_from: string | null;
}

export function LegalDraftPublicationSettings({
  version,
  lang,
  saving,
  onSave,
}: {
  version: LegalDocumentVersion;
  lang: "pl" | "en";
  saving: boolean;
  onSave: (value: DraftPublicationValue) => Promise<void> | void;
}) {
  const L = (pl: string, en: string) => (lang === "pl" ? pl : en);
  const id = useId();
  const [material, setMaterial] = useState(version.material_change);
  const [summaryPl, setSummaryPl] = useState(version.change_summary?.pl ?? "");
  const [summaryEn, setSummaryEn] = useState(version.change_summary?.en ?? "");
  const [day, setDay] = useState(isoToLocalDay(version.effective_from));

  const value: DraftPublicationValue = {
    material_change: material,
    change_summary:
      summaryPl.trim() || summaryEn.trim() ? { pl: summaryPl.trim(), en: summaryEn.trim() } : null,
    effective_from: day ? localDayToIso(day) : null,
  };
  const problem = validateDraftPublication(value);
  const minDay = earliestMaterialDay();

  return (
    <fieldset
      className="space-y-3 rounded-md border border-border p-3"
      data-testid="legal-draft-settings"
    >
      <legend className="px-1 text-xs font-semibold">
        {L("Ustawienia publikacji", "Publication settings")}
      </legend>
      <div className="flex items-start gap-2">
        <Checkbox
          id={`${id}-material`}
          checked={material}
          onCheckedChange={(v) => setMaterial(v === true)}
        />
        <Label htmlFor={`${id}-material`} className="text-sm leading-snug">
          {L(
            "Zmiana istotna - powiadom posiadaczy kont i poproś o ponowną akceptację",
            "Material change - notify account holders and ask them to accept again",
          )}
        </Label>
      </div>
      <div className="space-y-1">
        <Label htmlFor={`${id}-day`} className="text-xs">
          {L("Wchodzi w życie", "Takes effect")}
        </Label>
        <DateInput
          id={`${id}-day`}
          type="date"
          value={day || null}
          min={material ? minDay : undefined}
          onChange={(e) => setDay(e.target.value)}
        />
        <p className="text-xs text-muted-foreground">
          {material
            ? L(
                `Najwcześniej ${minDay} (${MATERIAL_CHANGE_NOTICE_DAYS} dni wyprzedzenia).`,
                `No earlier than ${minDay} (${MATERIAL_CHANGE_NOTICE_DAYS} days' notice).`,
              )
            : L(
                "Puste pole = wersja obowiązuje od publikacji.",
                "Leave empty for the version to apply on publication.",
              )}
        </p>
      </div>
      {material ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor={`${id}-pl`} className="text-xs">
              {L("Podsumowanie zmian (PL)", "Summary of changes (PL)")}
            </Label>
            <Textarea
              id={`${id}-pl`}
              rows={4}
              value={summaryPl}
              onChange={(e) => setSummaryPl(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor={`${id}-en`} className="text-xs">
              {L("Podsumowanie zmian (EN)", "Summary of changes (EN)")}
            </Label>
            <Textarea
              id={`${id}-en`}
              rows={4}
              value={summaryEn}
              onChange={(e) => setSummaryEn(e.target.value)}
            />
          </div>
        </div>
      ) : null}
      {problem ? (
        <p role="status" className="text-xs text-destructive">
          {legalVersionErrorText(problem, lang)}
        </p>
      ) : null}
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={saving}
        onClick={() => void onSave(value)}
      >
        {L("Zapisz ustawienia publikacji", "Save publication settings")}
      </Button>
    </fieldset>
  );
}
