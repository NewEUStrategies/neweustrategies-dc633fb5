// Organizm: cały panel monetyzacji - filtr środowiska, kafelki podsumowania
// i trzy sekcje rejestru. Zapytanie mieszka TUTAJ, tabele są prezentacyjne.
import { AdminPageHeader } from "@/components/admin/shell/AdminPageHeader";
import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { listMonetizationLedger } from "@/lib/admin/monetization/ledger.functions";
import { billingKeys } from "@/lib/billing/keys";
import {
  MONETIZATION_SECTIONS,
  type EnvironmentFilter,
  type MonetizationSection,
} from "@/lib/admin/monetization/model";
import { AdminOnlyNotice } from "@/components/admin/billing/AdminOnlyNotice";
import { useAdminOnly } from "@/components/admin/billing/useAdminOnly";
import { AdminPagination } from "@/components/admin/molecules/AdminPagination";
import { Button } from "@/components/ui/button";
import { EnvironmentFilterTabs } from "../molecules/EnvironmentFilterTabs";
import { LedgerSummaryCards } from "../molecules/LedgerSummaryCards";
import { DonationsLedgerTable } from "../molecules/DonationsLedgerTable";
import { GrantsLedgerTable } from "../molecules/GrantsLedgerTable";
import { GiftLinksLedgerTable } from "../molecules/GiftLinksLedgerTable";

export function AdminMonetizationLedger() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language?.startsWith("en") ? "en" : "pl";
  const allowed = useAdminOnly();
  // Domyślnie wpłaty produkcyjne: testowe obok prawdziwych myliły liczniki.
  const [environment, setEnvironment] = useState<EnvironmentFilter>("live");
  const [section, setSection] = useState<MonetizationSection>("donations");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const now = new Date();

  const ledger = useQuery({
    queryKey: [...billingKeys.admin.monetizationLedger(environment), { section, page, pageSize }],
    queryFn: () => listMonetizationLedger({ data: { environment, section, page, pageSize } }),
    staleTime: 30_000,
    enabled: allowed,
    placeholderData: keepPreviousData,
  });
  // Poprzednia odpowiedź zostaje na ekranie tylko w obrębie tego samego
  // środowiska i sekcji - inaczej kwoty testowe stałyby pod etykietą produkcji.
  const current = ledger.data?.environment === environment ? ledger.data : undefined;
  const table = current?.section === section ? current : undefined;

  return (
    <div>
      <AdminPageHeader
        title={t("adminMonetization.title", { lng: lang })}
        description={t("adminMonetization.intro", { lng: lang })}
      />

      {!allowed ? (
        <AdminOnlyNotice />
      ) : (
        <>
          <div className="mb-5">
            <EnvironmentFilterTabs
              value={environment}
              onChange={(next) => {
                setEnvironment(next);
                setPage(1);
              }}
            />
          </div>

          {ledger.isError ? (
            <div className="flex items-center gap-3">
              <p className="text-sm text-destructive">
                {t("adminMonetization.error", { lng: lang })}
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void ledger.refetch()}
              >
                {t("adminMonetization.retry", { lng: lang })}
              </Button>
            </div>
          ) : (
            <>
              {current ? (
                <LedgerSummaryCards
                  summary={current.summary}
                  environment={environment}
                  lang={lang}
                />
              ) : null}
              <div
                role="tablist"
                className="mb-3 inline-flex rounded-[6px] border border-border p-0.5"
              >
                {MONETIZATION_SECTIONS.map((option) => (
                  <button
                    key={option}
                    type="button"
                    role="tab"
                    aria-selected={section === option}
                    onClick={() => {
                      setSection(option);
                      setPage(1);
                    }}
                    className={`h-8 rounded-[6px] px-3 text-sm font-medium transition-colors ${
                      section === option
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {t(`adminMonetization.sections.${option}`, { lng: lang })}
                  </button>
                ))}
              </div>
              {!table ? (
                <p className="text-sm text-muted-foreground">
                  {t("adminMonetization.loading", { lng: lang })}
                </p>
              ) : (
                <>
                  <div className="overflow-x-auto" aria-busy={ledger.isPlaceholderData}>
                    {table.section === "donations" ? (
                      <DonationsLedgerTable rows={table.rows} lang={lang} />
                    ) : table.section === "grants" ? (
                      <GrantsLedgerTable rows={table.rows} lang={lang} now={now} />
                    ) : (
                      <GiftLinksLedgerTable rows={table.rows} lang={lang} now={now} />
                    )}
                  </div>
                  <AdminPagination
                    page={page}
                    pageSize={pageSize}
                    total={table.total}
                    onPageChange={setPage}
                    onPageSizeChange={(size) => {
                      setPageSize(size);
                      setPage(1);
                    }}
                  />
                </>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
