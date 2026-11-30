// Lista uwag audytu marki - jeden wiersz na problem, z plakietką wagi.
//
// PO CO OSOBNY KOMPONENT. Ten sam wiersz rysowały DWA ekrany: kokpit
// (`/admin/seo`) i zakładka strony głównej (`/admin/seo/homepage`). Dwie kopie
// tego samego JSX-a to dwa miejsca, w których kolor wagi albo klucz komunikatu
// może się rozjechać - a rozjazd jest niewidoczny, dopóki ktoś nie otworzy obu
// ekranów obok siebie i nie porówna.
//
// DRUGI POWÓD, RÓWNIE KONKRETNY. Obie trasy podają audytowi wartości, które
// ZAWSZE mają fallback (tytuł spada na stałą marki, karta na plik marki), więc
// waga `error` jest tam nieosiągalna z konstrukcji. Gałąź obsługująca błąd
// istniała w obu plikach i w obu była martwa dla testów: nie dało się jej
// wykonać bez podstawiania nieprawdziwych danych. Tutaj jest wejściem funkcji,
// więc jej zachowanie dowodzi się wprost - a progi pokrycia tras przestają
// zależeć od tego, czy akurat da się wyprodukować błąd.
import { useTranslation } from "react-i18next";
import type { BrandFinding, BrandSeverity } from "@/lib/seo/brandAudit";
// Komunikaty audytu (`adminSeoHub.*`) mieszkają w nakładce, a nakładka rejestruje
// klucze EFEKTEM UBOCZNYM importu. Trasy wołają `ensureI18n()`, bo ich shelle są
// eager; ten komponent jest liściem wciąganym wyłącznie przez leniwe komponenty
// zakładek SEO, więc zwykły import bez referencji ląduje w ich chunku - i tam
// ma wylądować. Bez tej linijki klucz zna tylko przypadek: dopóki nakładkę
// wciągnie do tego samego chunka ktoś inny.
import "@/lib/i18n-admin-seo-hub";

/**
 * Plakietka wagi: błąd (destrukcyjny), ostrzeżenie (bursztyn marki) i
 * informacja (wyciszona) - ta ostatnia opisuje zachowanie wyszukiwarki, nie
 * wadę konfiguracji, więc nie może wyglądać jak problem do naprawy.
 */
const SEVERITY_LABEL: Record<BrandSeverity, { key: string; tone: string }> = {
  error: { key: "adminSeoHub.severityError", tone: "text-destructive" },
  warning: { key: "adminSeoHub.severityWarning", tone: "text-brand" },
  info: { key: "adminSeoHub.severityInfo", tone: "text-muted-foreground" },
};

export interface BrandFindingListProps {
  findings: readonly BrandFinding[];
  /** Klucz komunikatu pokazywanego, gdy nie ma ani jednej uwagi. */
  emptyKey: string;
}

export function BrandFindingList({ findings, emptyKey }: BrandFindingListProps) {
  const { t } = useTranslation();
  if (!findings.length) {
    return <p className="text-xs text-muted-foreground">{t(emptyKey)}</p>;
  }
  return (
    <ul className="space-y-2">
      {findings.map((finding) => {
        const label = SEVERITY_LABEL[finding.severity];
        return (
          <li
            key={finding.id}
            data-testid="brand-finding"
            data-severity={finding.severity}
            className="flex items-start gap-2 rounded-lg border border-border bg-card p-3"
          >
            <span className={`shrink-0 text-[11px] font-medium ${label.tone}`}>{t(label.key)}</span>
            {/* Klucz dynamiczny jest tu POPRAWNY: `id` z audytu to zarazem nazwa
                klucza w nakładce (`adminSeoHub.finding.<id>`), a `params` to
                wartości interpolacji komunikatu - nie tekst zapasowy. */}
            <span className="text-sm">
              {t(`adminSeoHub.finding.${finding.id}`, { ...(finding.params ?? {}) })}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
