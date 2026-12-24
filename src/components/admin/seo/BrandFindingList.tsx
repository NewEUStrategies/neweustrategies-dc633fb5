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
const SEVERITY_LABEL: Record<BrandSeverity, { key: string; tone: string; order: number }> = {
  error: {
    key: "adminSeoHub.severityError",
    tone: "border-destructive/40 text-destructive",
    order: 0,
  },
  warning: {
    key: "adminSeoHub.severityWarning",
    tone: "border-brand/40 text-brand-ink dark:text-brand",
    order: 1,
  },
  info: {
    key: "adminSeoHub.severityInfo",
    tone: "border-border text-muted-foreground",
    order: 2,
  },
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
  // Najpilniejsze na górze; w obrębie wagi zostaje kolejność audytu.
  const ordered = [...findings].sort(
    (a, b) => SEVERITY_LABEL[a.severity].order - SEVERITY_LABEL[b.severity].order,
  );
  return (
    <ul className="m-0 list-none divide-y divide-border rounded-md border border-border bg-card p-0">
      {ordered.map((finding) => {
        const label = SEVERITY_LABEL[finding.severity];
        return (
          <li
            key={finding.id}
            data-testid="brand-finding"
            data-severity={finding.severity}
            className="flex items-start gap-3 px-3 py-2"
          >
            <span
              className={`inline-flex h-5 w-24 shrink-0 items-center justify-center rounded-md border text-[11px] font-medium leading-none ${label.tone}`}
            >
              {t(label.key)}
            </span>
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
