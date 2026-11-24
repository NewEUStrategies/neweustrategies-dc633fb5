// Teksty i daty panelu wersji dokumentów prawnych: komunikaty błędów
// publikacji i pierwszy dopuszczalny dzień wejścia w życie zmiany istotnej.
import {
  isoToLocalDay,
  MATERIAL_CHANGE_NOTICE_DAYS,
  type LegalVersionErrorCode,
} from "@/lib/legal/versions";

/** Pierwszy dzień, od którego zmiana istotna może wejść w życie. */
export function earliestMaterialDay(now: Date = new Date()): string {
  const d = new Date(now.getTime() + MATERIAL_CHANGE_NOTICE_DAYS * 24 * 60 * 60 * 1000);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + 1);
  return isoToLocalDay(d.toISOString());
}

export function legalVersionErrorText(code: LegalVersionErrorCode, lang: "pl" | "en"): string {
  const L = (pl: string, en: string) => (lang === "pl" ? pl : en);
  switch (code) {
    case "legal_change_summary_required":
      return L(
        "Zmiana istotna wymaga podsumowania zmian po polsku i po angielsku.",
        "A material change needs a summary of changes in Polish and English.",
      );
    case "legal_notice_period_too_short":
      return L(
        `Zmiana istotna może wejść w życie najwcześniej ${MATERIAL_CHANGE_NOTICE_DAYS} dni po publikacji.`,
        `A material change can take effect no earlier than ${MATERIAL_CHANGE_NOTICE_DAYS} days after publication.`,
      );
    case "legal_version_immutable":
      return L(
        "Opublikowanej wersji nie można zmienić - utwórz nową wersję.",
        "A published version cannot be changed - create a new version.",
      );
    case "legal_version_in_use":
      return L(
        "Tej wersji nie można usunąć, bo zaakceptowali ją użytkownicy. Możesz ją zarchiwizować.",
        "This version cannot be deleted because users have accepted it. You can archive it.",
      );
  }
}
