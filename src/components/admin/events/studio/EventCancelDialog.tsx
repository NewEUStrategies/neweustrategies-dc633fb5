// Potwierdzenie odwołania wydarzenia.
//
// DLACZEGO OKNO, SKORO PUBLIKACJA GO NIE MA. Odwołanie zamyka opłacone
// zgłoszenia i zleca zwroty w tej samej chwili; przywrócenie wydarzenia nie
// otwiera ich z powrotem i nie zatrzymuje pieniędzy. Organizator ma zobaczyć
// kwoty PRZED kliknięciem - osobno dla każdej waluty, bo sumy walut nie istnieją.
//
// BRAK LICZB TO NIE „BRAK OPŁACONYCH". Gdy podglądu nie da się policzyć (błąd,
// baza sprzed migracji), okno mówi o tym wprost i dalej pozwala odwołać:
// wydarzenie bywa odwoływane w pośpiechu, a awaria podglądu nie może tego blokować.
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/billing/types";
import {
  cancelTouchesMoney,
  eventCancelPreviewKey,
  fetchEventCancelPreview,
} from "@/lib/events/eventCancelPreviewApi";
import { ensureI18n as ensureAdminEventsI18n } from "@/lib/i18n-admin-events";
import { uiLang } from "@/lib/i18n/format";

const BASE = "adminEvents.studio.cancelDialog";

export function EventCancelDialog({
  eventId,
  open,
  published,
  onOpenChange,
  onConfirm,
}: {
  eventId: string;
  open: boolean;
  /** Szkicu nikt nie widział, więc jego odwołanie nikogo nie zawiadamia. */
  published: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}) {
  ensureAdminEventsI18n();
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const query = useQuery({
    queryKey: eventCancelPreviewKey(eventId),
    queryFn: () => fetchEventCancelPreview(eventId),
    enabled: open,
    retry: false,
    // Liczby sprzed godziny są gorsze niż chwila czekania: ktoś mógł zapłacić.
    staleTime: 0,
    gcTime: 0,
  });
  const preview = query.isFetching ? undefined : query.data;
  const money = preview !== undefined && cancelTouchesMoney(preview);

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t(`${BASE}.title`)}</AlertDialogTitle>
          <AlertDialogDescription>
            {money ? t(`${BASE}.paidDescription`) : t(`${BASE}.description`)}
            {published ? ` ${t(`${BASE}.notified`)}` : null}
          </AlertDialogDescription>
        </AlertDialogHeader>

        {query.isFetching ? (
          <p role="status" className="text-sm text-muted-foreground">
            {t(`${BASE}.loading`)}
          </p>
        ) : query.isError ? (
          <div role="alert" className="space-y-2 text-sm">
            <p>{t(`${BASE}.loadError`)}</p>
            <Button variant="outline" size="sm" onClick={() => void query.refetch()}>
              {t(`${BASE}.retry`)}
            </Button>
          </div>
        ) : null}

        {preview !== undefined && !money ? (
          <p className="text-sm">{t(`${BASE}.nothingPaid`)}</p>
        ) : null}

        {preview !== undefined && money ? (
          <ul className="list-disc space-y-1 pl-5 text-sm">
            <li>{t(`${BASE}.registrations`, { value: preview.paidRegistrations })}</li>
            <li>{t(`${BASE}.packages`, { value: preview.paidPackages })}</li>
            {preview.refunds.map((refund) => (
              <li key={refund.currency}>
                {t(`${BASE}.refund`, { currency: refund.currency })}
                <ul className="list-disc pl-5">
                  {refund.automaticCount > 0 ? (
                    <li>
                      {t(`${BASE}.automatic`, {
                        amount: formatMoney(refund.automaticCents, refund.currency, lang),
                        value: refund.automaticCount,
                      })}
                    </li>
                  ) : null}
                  {refund.reviewCount > 0 ? (
                    <li>
                      {t(`${BASE}.review`, {
                        amount: formatMoney(refund.reviewCents, refund.currency, lang),
                        value: refund.reviewCount,
                      })}
                    </li>
                  ) : null}
                </ul>
              </li>
            ))}
            {preview.reviewWithoutAmount > 0 ? (
              <li>{t(`${BASE}.reviewWithoutAmount`, { value: preview.reviewWithoutAmount })}</li>
            ) : null}
            {preview.eventEnded ? <li>{t(`${BASE}.ended`)}</li> : null}
          </ul>
        ) : null}

        <AlertDialogFooter>
          <AlertDialogCancel>{t(`${BASE}.keep`)}</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm} disabled={query.isFetching}>
            {t(`${BASE}.confirm`)}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
