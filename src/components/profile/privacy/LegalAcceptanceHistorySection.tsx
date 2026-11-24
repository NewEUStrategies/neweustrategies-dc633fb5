// Historia akceptacji dokumentów (regulamin) w centrum prywatności: która
// wersja, kiedy i w jaki sposób. Dane z `legal_acceptances` - polityka odczytu
// pokazuje wyłącznie własne wiersze. Ten sam zapis trafia do eksportu danych
// (art. 15 i 20 RODO), więc użytkownik widzi tutaj dokładnie to, co wydamy.
import { useTranslation } from "react-i18next";
import { FileCheck2 } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import "@/lib/i18n-legal-acceptance";
import { formatDateTime } from "@/lib/i18n/format";
import { isKnownAcceptanceSource, useLegalAcceptanceHistory } from "@/lib/legal/useLegalTerms";

export function LegalAcceptanceHistorySection() {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const history = useLegalAcceptanceHistory(user?.id);
  const rows = history.data ?? [];

  return (
    <section
      aria-labelledby="privacy-legal-acceptances-heading"
      className="space-y-3"
      data-testid="legal-acceptance-history"
    >
      <h3
        id="privacy-legal-acceptances-heading"
        className="inline-flex items-center gap-2 text-sm font-semibold text-foreground/80"
      >
        <FileCheck2 className="h-4 w-4" aria-hidden />
        {t("legalAcceptance.history.title")}
      </h3>
      <p className="text-xs leading-relaxed text-muted-foreground">
        {t("legalAcceptance.history.intro")}
      </p>
      {history.isError ? (
        <p role="alert" className="text-sm text-destructive">
          {t("legalAcceptance.history.loadError")}
        </p>
      ) : history.isPending && user ? null : rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("legalAcceptance.history.empty")}</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="px-3 py-2 font-medium">
                  {t("legalAcceptance.history.colDocument")}
                </th>
                <th scope="col" className="px-3 py-2 font-medium">
                  {t("legalAcceptance.history.colVersion")}
                </th>
                <th scope="col" className="px-3 py-2 font-medium">
                  {t("legalAcceptance.history.colDate")}
                </th>
                <th scope="col" className="px-3 py-2 font-medium">
                  {t("legalAcceptance.history.colSource")}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((row) => (
                <tr key={row.id}>
                  <td className="px-3 py-2">
                    {row.docKey === "terms" ? t("legalAcceptance.history.docTerms") : row.docKey}
                  </td>
                  <td className="px-3 py-2">{row.versionLabel ?? row.versionId.slice(0, 8)}</td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    {formatDateTime(row.acceptedAt, i18n.language)}
                  </td>
                  <td className="px-3 py-2">
                    {isKnownAcceptanceSource(row.source)
                      ? t(`legalAcceptance.history.sources.${row.source}`)
                      : row.source}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
