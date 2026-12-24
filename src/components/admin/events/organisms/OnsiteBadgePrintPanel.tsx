// Organizm: GENERATOR IDENTYFIKATORÓW (wybór osób -> wydruk).
//
// WYDANIE ROTUJE KOD IDENTYFIKATORA, NIE BILETU. `admin_event_badge_batch`
// nadpisuje `badge_token_hash` - własne poświadczenie wydrukowanej karty - więc
// poprzedni wydruk tej osoby przestaje wpuszczać (skaner pokazuje przy nim „kod
// zastąpiony" i nie liczy go do blokady), a bilet z e-maila i portfela zostaje
// ważny. Rotacja jest celowa (zgubiony identyfikator ma przestać działać), ale
// znaczy też, że partii nie wolno generować „w tle" przy renderze - dopiero po
// kliknięciu operatora, z ostrzeżeniem przy osobach, które już mają wydruk.
//
// ZGUBIONY IDENTYFIKATOR BEZ PRZEDRUKU. Przy osobie z wydrukiem jest akcja
// „unieważnij identyfikator" (`admin_event_registration_code_invalidate`
// z `credential: badge`): kod karty przestaje wpuszczać od razu, nowy wyda
// dopiero kolejny druk. Bilet tej osoby zostaje nietknięty.
//
// KOD JAWNY ŻYJE TYLKO W PAMIĘCI TEJ STRONY. Baza trzyma sam hash; jawny token
// wraca raz, trafia do obrazka QR i do okna druku, i nigdzie go nie zapisujemy
// (żadnego cache React Query, żadnego localStorage).
//
// DRUK IDZIE W OSOBNYM OKNIE. Aplikacja ma globalny arkusz `@media print`
// przystosowany do artykułów - wydruk identyfikatora przez ten arkusz wychodzi
// w złym rozmiarze. Dokument z `buildBadgePrintDocument` jest samowystarczalny.
//
// REJESTR WYDRUKÓW ZAPISUJEMY PO FAKCIE. `admin_event_badge_print_record` woła
// się per osoba, żeby panel „Wydruki" pokazał wersję szablonu i kto drukował;
// błąd zapisu rejestru nie może cofnąć już wydanego kodu, więc go tylko zgłaszamy.
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import QRCode from "qrcode";
import { Printer, Search, ShieldOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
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
import { FormSelect } from "@/components/atoms/FormSelect";
import { AdminCatalogListState } from "@/components/admin/molecules/AdminCatalogListState";
import { adminOnsiteErrorMessage } from "@/lib/events/adminOnsiteErrors";
import {
  useBadgeTemplates,
  useCheckinSearch,
  useInvalidateRegistrationCode,
  useIssueBadgeBatch,
  useRecordBadgePrint,
} from "@/lib/events/useEventOnsite";
import type { CheckinSearchRow } from "@/lib/events/onsiteApi";
import { badgeLocalized, badgeSizeMm, BADGE_FALLBACK_MM } from "@/lib/events/badgeSheet";
import { buildBadgePrintDocument, type BadgePrintCard } from "@/lib/events/badgePrintDocument";
import { uiLang } from "@/lib/i18n/format";

const NO_TEMPLATE = "__none__";

export function OnsiteBadgePrintPanel({
  eventId,
  eventTitle,
}: {
  eventId: string;
  eventTitle: string;
}) {
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Record<string, { printed: boolean }>>({});
  const [templateId, setTemplateId] = useState(NO_TEMPLATE);

  const searchQ = useCheckinSearch(eventId, query);
  const templatesQ = useBadgeTemplates(eventId);
  const issue = useIssueBadgeBatch(eventId);
  const recordPrint = useRecordBadgePrint(eventId);
  const invalidate = useInvalidateRegistrationCode(eventId);
  const [pendingInvalidate, setPendingInvalidate] = useState<CheckinSearchRow | null>(null);

  const templates = templatesQ.data ?? [];
  const rows = searchQ.data ?? [];
  const selectedIds = useMemo(() => Object.keys(selected), [selected]);

  const template = templates.find((row) => row.id === templateId) ?? null;
  const size =
    template === null
      ? BADGE_FALLBACK_MM
      : badgeSizeMm({
          paperFormat: template.paper_format,
          orientation: template.orientation,
          widthMm: template.width_mm,
          heightMm: template.height_mm,
        });

  const templateOptions = useMemo(
    () => [
      { value: NO_TEMPLATE, label: t("adminEventOnsite.print.templateMissing") },
      ...templates.map((row) => ({
        value: row.id,
        label: `${row.name} (${row.paper_format.toUpperCase()})`,
      })),
    ],
    [templates, t],
  );

  const reprintRisk =
    Object.values(selected).some((person) => person.printed) ||
    rows.some((row) => selected[row.person_id] !== undefined && row.badge_printed === true);

  const toggle = (personId: string, next: boolean, printed: boolean) => {
    setSelected((current) => {
      const selection = { ...current };
      if (next) selection[personId] = { printed };
      else delete selection[personId];
      return selection;
    });
  };

  const confirmInvalidate = () => {
    const row = pendingInvalidate;
    if (row === null || row.registration_id === null) return;
    invalidate.mutate(
      { registrationId: row.registration_id, credential: "badge" },
      {
        onSuccess: () => {
          toast.success(t("adminEventOnsite.print.invalidated"));
          setPendingInvalidate(null);
        },
        onError: (error) => {
          toast.error(adminOnsiteErrorMessage(error));
          setPendingInvalidate(null);
        },
      },
    );
  };

  const run = async () => {
    if (selectedIds.length === 0) return;
    // Okno otwieramy PRZED `await` - przeglądarka wiąże `window.open` z
    // gestem użytkownika i po asynchronicznej przerwie blokuje wywołanie.
    const printWindow = window.open("", "_blank", "width=900,height=700");
    if (printWindow === null) {
      toast.error(t("adminEventOnsite.print.popupBlocked"));
      return;
    }

    try {
      const batch = await issue.mutateAsync({
        eventId,
        personIds: selectedIds,
        templateId: templateId === NO_TEMPLATE ? undefined : templateId,
      });

      const cards: BadgePrintCard[] = await Promise.all(
        batch.badges.map(async (card) => ({
          card,
          qrDataUrl:
            card.qrCode === null
              ? null
              : await QRCode.toDataURL(card.qrCode, { margin: 0, width: 512 }),
          ticketLabel: badgeLocalized(card.ticketNamePl, card.ticketNameEn, lang),
          groupLabel: badgeLocalized(card.groupNamePl, card.groupNameEn, lang),
        })),
      );

      printWindow.document.write(
        buildBadgePrintDocument(cards, {
          widthMm: size.widthMm,
          heightMm: size.heightMm,
          showQr: template === null ? true : template.show_qr,
          qrSizeMm: template === null ? 24 : template.qr_size_mm,
          backgroundColor: template === null ? null : template.background_color,
          eventTitle,
          documentTitle: t("adminEventOnsite.print.documentTitle"),
          noCodeLabel: t("adminEventOnsite.print.noCode"),
        }),
      );
      printWindow.document.close();
      printWindow.focus();
      printWindow.print();

      for (const card of batch.badges) {
        try {
          await recordPrint.mutateAsync({
            eventId,
            personId: card.personId,
            templateId: templateId === NO_TEMPLATE ? undefined : templateId,
            reason: "bulk_preprint",
          });
        } catch (error) {
          toast.error(adminOnsiteErrorMessage(error));
        }
      }

      toast.success(t("adminEventOnsite.print.done", { count: batch.badges.length }));
      setSelected({});
    } catch (error) {
      printWindow.close();
      toast.error(adminOnsiteErrorMessage(error));
    }
  };

  return (
    <section className="space-y-4">
      <header className="space-y-1">
        <h2 className="font-display text-lg">{t("adminEventOnsite.print.title")}</h2>
        <p className="max-w-2xl text-sm text-muted-foreground">
          {t("adminEventOnsite.print.subtitle")}
        </p>
      </header>

      <div className="grid gap-3 md:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="badge-print-search">{t("adminEventOnsite.print.searchLabel")}</Label>
          <div className="relative">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              id="badge-print-search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("adminEventOnsite.print.searchPlaceholder")}
              className="rounded-md pl-9"
            />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="badge-print-template">{t("adminEventOnsite.print.templateLabel")}</Label>
          <FormSelect
            id="badge-print-template"
            value={templateId}
            options={templateOptions}
            onValueChange={setTemplateId}
            aria-label={t("adminEventOnsite.print.templateLabel")}
          />
        </div>
      </div>

      {query.trim().length < 2 ? (
        <p className="text-sm text-muted-foreground">{t("adminEventOnsite.print.searchHint")}</p>
      ) : (
        <AdminCatalogListState
          isLoading={searchQ.isLoading}
          loadingLabel={t("adminEventOnsite.print.searchLoading")}
          errorMessage={
            searchQ.error === null || searchQ.error === undefined
              ? null
              : adminOnsiteErrorMessage(searchQ.error)
          }
          isEmpty={rows.length === 0}
          emptyLabel={t("adminEventOnsite.print.searchEmpty")}
        >
          <div className="overflow-hidden rounded-md border border-border/70">
            <ul className="divide-y divide-border/70">
              {rows.map((row) => {
                const group = badgeLocalized(row.group_name_pl, row.group_name_en, lang);
                return (
                  <li key={row.person_id} className="flex items-center gap-3 p-3">
                    <Checkbox
                      checked={selected[row.person_id] !== undefined}
                      onCheckedChange={(next) =>
                        toggle(row.person_id, next === true, row.badge_printed === true)
                      }
                      aria-label={`${row.first_name} ${row.last_name}`}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">
                        {`${row.first_name} ${row.last_name}`.trim()}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {[row.job_title, row.company].filter((part) => part !== null).join(" · ")}
                      </p>
                    </div>
                    {group === null ? null : (
                      <Badge variant="outline" className="rounded-md">
                        {group}
                      </Badge>
                    )}
                    {row.badge_printed === true ? (
                      <Badge variant="secondary" className="rounded-md">
                        {t("adminEventOnsite.print.alreadyPrinted")}
                      </Badge>
                    ) : null}
                    {row.badge_printed === true && row.registration_id !== null ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="rounded-[6px]"
                        disabled={invalidate.isPending}
                        onClick={() => setPendingInvalidate(row)}
                      >
                        <ShieldOff aria-hidden="true" className="mr-1 size-4" />
                        {t("adminEventOnsite.print.invalidateBadge")}
                      </Button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </div>
        </AdminCatalogListState>
      )}

      {reprintRisk ? (
        <p className="rounded-md border border-brand/40 bg-brand/10 p-3 text-sm">
          {t("adminEventOnsite.print.reprintWarning")}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <p className="text-sm text-muted-foreground">
          {t("adminEventOnsite.print.selected", { count: selectedIds.length })}
        </p>
        <Button
          type="button"
          variant="outline"
          className="rounded-[6px]"
          disabled={rows.length === 0}
          onClick={() =>
            setSelected((current) => {
              const next = { ...current };
              for (const row of rows) next[row.person_id] = { printed: row.badge_printed === true };
              return next;
            })
          }
        >
          {t("adminEventOnsite.print.selectAll")}
        </Button>
        <Button
          type="button"
          variant="ghost"
          className="rounded-[6px]"
          disabled={selectedIds.length === 0}
          onClick={() => setSelected({})}
        >
          {t("adminEventOnsite.print.clear")}
        </Button>
        <Button
          type="button"
          className="rounded-[6px]"
          disabled={selectedIds.length === 0 || issue.isPending}
          onClick={() => void run()}
        >
          <Printer aria-hidden="true" className="mr-2 size-4" />
          {issue.isPending
            ? t("adminEventOnsite.print.generating")
            : t("adminEventOnsite.print.generate")}
        </Button>
      </div>

      <AlertDialog
        open={pendingInvalidate !== null}
        onOpenChange={(next) => (next ? undefined : setPendingInvalidate(null))}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("adminEventOnsite.print.invalidateTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("adminEventOnsite.print.invalidateDescription", {
                name:
                  pendingInvalidate === null
                    ? ""
                    : `${pendingInvalidate.first_name} ${pendingInvalidate.last_name}`.trim(),
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("adminEventOnsite.actions.cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={confirmInvalidate} disabled={invalidate.isPending}>
              {t("adminEventOnsite.print.invalidateConfirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
