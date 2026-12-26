// Teksty reguł, etapów i diagnoz w jednym języku - osobny plik, żeby edytor nie
// ładował ich razem z sobą. Panel nie renderuje się przed ich wczytaniem.
import i18n from "@/lib/i18n";

export type UiLanguage = "pl" | "en";

export const uiLanguage = (language: string): UiLanguage =>
  language.startsWith("en") ? "en" : "pl";

export async function loadAnalysisCopy(language: UiLanguage): Promise<void> {
  const copy =
    language === "en"
      ? (await import("./copy/en")).analysisCopyEn
      : (await import("./copy/pl")).analysisCopyPl;
  i18n.addResourceBundle(language, "translation", { adminContentAnalysis: copy }, true, true);
}
