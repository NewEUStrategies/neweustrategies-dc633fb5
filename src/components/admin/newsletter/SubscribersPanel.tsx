// /admin/newsletter/subscribers - tabela (strony z bazy) + filtry + eksport CSV.
// Wyodrebnione z bylego admin.newsletter.tsx (Tura 1).
import { AdminPageHeader } from "@/components/admin/shell/AdminPageHeader";
import { useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Download, MailX, RotateCcw, Search, Trash2, Upload } from "lucide-react";
import { useTranslation } from "react-i18next";
import { ensureI18n as ensureNewsletterAdminI18n } from "@/lib/i18n-newsletter-admin";
import { newsletterKeys } from "@/lib/newsletter/keys";
import { invalidateAudienceQueries } from "@/lib/newsletter/settingsQueries";
import { useCurrentTenantId } from "@/lib/tenant";
import { useAuth } from "@/hooks/useAuth";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import type { RpcCallable } from "@/lib/revenue/rpcCallable";
import { isMigrationPending } from "@/lib/supabase/migrationPending";
import { AdminPagination } from "@/components/admin/molecules/AdminPagination";
import { DisabledReason } from "@/components/admin/pricing/atoms/DisabledReason";
import { ImportCsvDialog } from "./subscribers/ImportCsvDialog";
import { SubscriberDetailDialog } from "./subscribers/SubscriberDetailDialog";
import {
  csvFileName,
  fetchAllSubscribers,
  fetchSubscriberPage,
  subscribersToCsv,
  type LanguageFilter,
  type StatusFilter,
  type SubscriberRow,
} from "./subscribers/subscriberTable";

import { confirmDialog } from "@/lib/appDialogs";

export function SubscribersPanel() {
  const qc = useQueryClient();
  const tenantId = useCurrentTenantId();
  const [q, setQ] = useState("");
  ensureNewsletterAdminI18n();
  const { t } = useTranslation();
  const [status, setStatus] = useState<StatusFilter>("all");
  const [lang, setLang] = useState<LanguageFilter>("all");
  const [importOpen, setImportOpen] = useState(false);
  // Ta sama reguła co bramka serwera (`requireAdminEditor`): autor nie dopisuje
  // adresów, więc dowiaduje się tego przed wgraniem pliku, a nie po nim.
  const { isAdmin, roles } = useAuth();
  const canImport = isAdmin || roles.includes("editor");
  const [detailId, setDetailId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [exporting, setExporting] = useState(false);
  const phrase = useDebouncedValue(q.trim(), 250);
  const filters = { q: phrase, status, lang };

  const list = useQuery({
    queryKey: [...newsletterKeys.subscribersAll(), { ...filters, page, pageSize }],
    queryFn: () => fetchSubscriberPage(filters, page, pageSize),
    placeholderData: keepPreviousData,
  });
  const rows = list.data?.rows ?? [];
  const total = list.data?.total ?? 0;

  // Plik obejmuje WSZYSTKICH pasujących do filtrów, nie tylko widoczną stronę.
  const exportCsv = async () => {
    setExporting(true);
    try {
      const blob = new Blob([subscribersToCsv(await fetchAllSubscribers(filters))], {
        type: "text/csv;charset=utf-8",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = csvFileName(new Date().toISOString());
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error(t("adminNewsletter.subscribers.exportError"));
    } finally {
      setExporting(false);
    }
  };

  // Miekki wypis zamiast twardego DELETE: zachowuje dowod zgody i historie,
  // a trigger newsletter_to_lead loguje cofniecie zgody.
  const unsubscribe = async (id: string) => {
    const { data, error } = await supabase
      .from("newsletter_subscribers")
      .update({ status: "unsubscribed", unsubscribed_at: new Date().toISOString() })
      .eq("id", id)
      .select("id");
    // RLS nie zgłasza błędu, tylko zmienia zero wierszy.
    if (error || !data?.length) {
      toast.error(t("adminNewsletter.subscribers.actionError"));
      return;
    }
    toast.success(t("adminNewsletter.subscribers.unsubscribed"));
    // Subskrybent i lead CRM to ta sama osoba (def. 17): wypis albo powrót
    // zmienia też listę leadów i lejek CRM, nie tylko tabelę newslettera.
    void invalidateAudienceQueries(qc, tenantId);
  };

  // Wypisanie to decyzja tej osoby, więc powrót wymaga potwierdzenia i idzie
  // przez RPC, które w jednej transakcji zmienia status i zapisuje w rejestrze,
  // że zgodę wpisał personel. Zwykły UPDATE nie zostawiał żadnego śladu.
  const restore = async (row: SubscriberRow) => {
    const confirmed = await confirmDialog({
      title: t("adminNewsletter.subscribers.resubscribeTitle", { email: row.email }),
      description: t("adminNewsletter.subscribers.resubscribeWarning"),
      confirmLabel: t("adminNewsletter.subscribers.resubscribeConfirm"),
    });
    if (!confirmed) return;
    const client = supabase as unknown as RpcCallable;
    const { data, error } = await client.rpc("newsletter_subscriber_staff_restore", {
      p_subscriber_id: row.id,
    });
    if (error) {
      toast.error(
        isMigrationPending(error)
          ? t("adminNewsletter.subscribers.resubscribeUnavailable")
          : t("adminNewsletter.subscribers.actionError"),
      );
      return;
    }
    if ((data as { suppressed?: boolean } | null)?.suppressed) {
      toast.warning(t("adminNewsletter.subscribers.resubscribedSuppressed"));
    } else {
      toast.success(t("adminNewsletter.subscribers.resubscribed"));
    }
    void invalidateAudienceQueries(qc, tenantId);
  };

  const remove = async (id: string) => {
    if (
      !(await confirmDialog({
        title: t("adminNewsletter.subscribers.deleteTitle"),
        destructive: true,
        confirmLabel: t("adminNewsletter.subscribers.deleteConfirmLabel"),
      }))
    )
      return;
    const { data, error } = await supabase
      .from("newsletter_subscribers")
      .delete()
      .eq("id", id)
      .select("id");
    if (error) {
      toast.error(error.message);
      return;
    }
    if (!data?.length) {
      toast.error(t("adminNewsletter.subscribers.deleteDenied"));
      return;
    }
    toast.success(t("adminNewsletter.subscribers.deleted"));
    void invalidateAudienceQueries(qc, tenantId);
  };

  return (
    <div className="space-y-4">
      <AdminPageHeader
        title={
          list.data
            ? t("adminNewsletter.subscribers.heading", { count: total })
            : t("adminNewsletter.subscribers.headingPlain")
        }
        description={t("adminNewsletter.subscribers.subtitle")}
        actions={
          <>
            <DisabledReason
              reason={canImport ? null : t("adminNewsletter.subscribers.importRoleRequired")}
            >
              <Button variant="outline" onClick={() => setImportOpen(true)} disabled={!canImport}>
                <Upload className="w-4 h-4 mr-2" />
                Import CSV
              </Button>
            </DisabledReason>
            <Button
              variant="outline"
              onClick={() => void exportCsv()}
              disabled={total === 0 || exporting}
            >
              <Download className="w-4 h-4 mr-2" />
              {exporting
                ? t("adminNewsletter.subscribers.exporting")
                : t("adminNewsletter.subscribers.exportCsv")}
            </Button>
          </>
        }
      />
      <ImportCsvDialog open={importOpen} onOpenChange={setImportOpen} />

      <div className="grid grid-cols-1 md:grid-cols-[1fr_180px_180px] gap-2">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            aria-label={t("adminNewsletter.subscribers.searchPlaceholder")}
            placeholder={t("adminNewsletter.subscribers.searchPlaceholder")}
            className="icon-input"
          />
        </div>
        <Select
          value={status}
          onValueChange={(v) => {
            setStatus(v as StatusFilter);
            setPage(1);
          }}
        >
          <SelectTrigger>
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("adminNewsletter.subscribers.allStatuses")}</SelectItem>
            <SelectItem value="subscribed">
              {t("adminNewsletter.subscribers.statusActive")}
            </SelectItem>
            <SelectItem value="pending">
              {t("adminNewsletter.subscribers.statusPending")}
            </SelectItem>
            <SelectItem value="unsubscribed">
              {t("adminNewsletter.subscribers.statusUnsubscribed")}
            </SelectItem>
          </SelectContent>
        </Select>
        <Select
          value={lang}
          onValueChange={(v) => {
            setLang(v as LanguageFilter);
            setPage(1);
          }}
        >
          <SelectTrigger>
            <SelectValue placeholder={t("adminNewsletter.subscribers.langPlaceholder")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("adminNewsletter.subscribers.allLangs")}</SelectItem>
            <SelectItem value="pl">PL</SelectItem>
            <SelectItem value="en">EN</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="bg-card border border-border rounded-xl overflow-hidden">
        <div className="overflow-auto">
          <table className="w-full text-sm">
            <thead className="text-xs text-muted-foreground border-b border-border bg-muted/40">
              <tr>
                <th className="text-left p-3">E-mail</th>
                <th className="text-left p-3">{t("adminNewsletter.subscribers.colName")}</th>
                <th className="text-left p-3">{t("adminNewsletter.subscribers.colLang")}</th>
                <th className="text-left p-3">Status</th>
                <th className="text-left p-3">{t("adminNewsletter.subscribers.colSource")}</th>
                <th className="text-left p-3">{t("adminNewsletter.subscribers.colDate")}</th>
                <th className="p-3"></th>
              </tr>
            </thead>
            <tbody>
              {list.isPending && (
                <tr>
                  <td colSpan={7} className="p-6 text-center text-muted-foreground">
                    {t("adminNewsletter.subscribers.loading")}
                  </td>
                </tr>
              )}
              {list.isError && (
                <tr>
                  <td colSpan={7} role="alert" className="p-8 text-center text-destructive">
                    {t("adminNewsletter.subscribers.loadError")}
                  </td>
                </tr>
              )}
              {list.isSuccess && !rows.length && (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-muted-foreground">
                    {canImport
                      ? t("adminNewsletter.subscribers.emptyFiltered")
                      : t("adminNewsletter.subscribers.noAccess")}
                  </td>
                </tr>
              )}
              {rows.map((s) => (
                <tr
                  key={s.id}
                  className="border-b border-border/60 hover:bg-muted/30 cursor-pointer"
                  onClick={() => setDetailId(s.id)}
                >
                  <td className="p-3 font-mono text-xs">{s.email}</td>
                  <td className="p-3">{s.display_name ?? "-"}</td>
                  <td className="p-3 uppercase text-xs">{s.language}</td>
                  <td className="p-3">
                    <StatusBadge status={s.status} />
                  </td>
                  <td className="p-3 text-muted-foreground text-xs">{s.source ?? "-"}</td>
                  <td className="p-3 text-muted-foreground text-xs whitespace-nowrap">
                    {new Date(s.created_at).toLocaleDateString()}
                  </td>
                  <td className="p-3 text-right whitespace-nowrap">
                    {s.status === "unsubscribed" ? (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          void restore(s);
                        }}
                        className="text-muted-foreground hover:bg-muted p-1.5 rounded-[6px]"
                        aria-label={t("adminNewsletter.subscribers.resubscribeAction")}
                        title={t("adminNewsletter.subscribers.resubscribeAction")}
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                      </button>
                    ) : (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          void unsubscribe(s.id);
                        }}
                        className="text-muted-foreground hover:bg-muted p-1.5 rounded-[6px]"
                        aria-label={t("adminNewsletter.subscribers.unsubscribeAction")}
                        title={t("adminNewsletter.subscribers.unsubscribeAction")}
                      >
                        <MailX className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {/* Baza pozwala usuwać tylko administratorowi (polityka DELETE). */}
                    {isAdmin && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          void remove(s.id);
                        }}
                        className="text-destructive hover:bg-destructive/10 p-1.5 rounded"
                        aria-label={t("adminNewsletter.subscribers.deleteAria")}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <AdminPagination
          page={list.data?.page ?? page}
          pageSize={pageSize}
          total={total}
          onPageChange={setPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setPage(1);
          }}
        />
      </div>
      <SubscriberDetailDialog
        subscriberId={detailId}
        onOpenChange={(o) => !o && setDetailId(null)}
      />
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const style =
    status === "subscribed"
      ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
      : status === "pending"
        ? "bg-brand/10 text-brand-ink dark:text-brand"
        : "bg-muted text-muted-foreground";
  return (
    <span className={`text-[11px] px-2 py-0.5 rounded-[6px] font-medium ${style}`}>{status}</span>
  );
}
