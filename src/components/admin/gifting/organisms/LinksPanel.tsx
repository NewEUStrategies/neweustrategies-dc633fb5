// Organizm: zakladka LINKI panelu prezentow - przeglad i cofanie.
import { confirmDialog } from "@/lib/appDialogs";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-gifting-admin";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Ban, Copy } from "lucide-react";
import {
  AdminFilterChips,
  type AdminFilterChip,
} from "@/components/admin/molecules/AdminFilterChips";
import { AdminLoadError } from "@/components/admin/molecules/AdminLoadError";
import { Button } from "@/components/ui/button";
import { listGiftLinksAdmin, revokeGiftLinkAdmin } from "@/lib/gifting-admin.functions";
import { giftCapExhausted } from "@/lib/gifting/admin-model";
import { useGiftAdminSettingsQuery } from "../hooks";
import { StatusPill } from "../atoms/StatusPill";

export type LinkStatus = "all" | "active" | "revoked" | "expired";

export function LinksPanel({ dateLocale }: { dateLocale: string }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [status, setStatus] = useState<LinkStatus>("all");
  const listLinks = useServerFn(listGiftLinksAdmin);
  const revokeLink = useServerFn(revokeGiftLinkAdmin);
  const { data: settings } = useGiftAdminSettingsQuery();

  const { data, isLoading, isError, isFetching, refetch } = useQuery({
    queryKey: ["gift-admin", "links", status],
    queryFn: () => listLinks({ data: { limit: 100, offset: 0, status } }),
  });

  const revoke = useMutation({
    mutationFn: (link_id: string) => revokeLink({ data: { link_id } }),
    onSuccess: () => {
      toast.success(t("giftingAdmin.links.revoked"));
      qc.invalidateQueries({ queryKey: ["gift-admin", "links"] });
      qc.invalidateQueries({ queryKey: ["gift-admin", "stats"] });
      qc.invalidateQueries({ queryKey: ["gift-admin", "audit"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const fmtDate = (iso: string | null) =>
    iso
      ? new Intl.DateTimeFormat(dateLocale, { dateStyle: "short", timeStyle: "short" }).format(
          new Date(iso),
        )
      : "-";

  const filters: AdminFilterChip<LinkStatus>[] = [
    { id: "all", label: t("giftingAdmin.links.filterAll") },
    { id: "active", label: t("giftingAdmin.links.filterActive") },
    { id: "revoked", label: t("giftingAdmin.links.filterRevoked") },
    { id: "expired", label: t("giftingAdmin.links.filterExpired") },
  ];

  const rows = data?.rows ?? [];
  // Budzet czytamy z LINKU (zamrozony przy tworzeniu), nie z biezacych
  // ustawien tenanta - inaczej kolumna klamalaby po kazdej zmianie suwaka.
  // Ustawienia sluza juz tylko do noty "domyslnie N" nad tabela.
  const defaultCap = settings?.max_redemptions_per_link ?? 0;

  const statusOf = (r: (typeof rows)[number]): "active" | "revoked" | "expired" => {
    if (r.revoked_at) return "revoked";
    if (r.expires_at && new Date(r.expires_at) <= new Date()) return "expired";
    return "active";
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <AdminFilterChips
          label={t("giftingAdmin.links.col.status")}
          options={filters}
          value={status}
          onChange={setStatus}
        />
        {data && data.total > rows.length ? (
          <span className="text-xs tabular-nums text-muted-foreground">
            {t("giftingAdmin.links.shown", { shown: rows.length, total: data.total })}
          </span>
        ) : null}
      </div>

      {isError ? (
        <AdminLoadError
          className="rounded-lg border border-border bg-card p-4 text-sm"
          message={t("giftingAdmin.links.loadError")}
          retrying={isFetching}
          onRetry={() => void refetch()}
        />
      ) : null}

      <div className="overflow-hidden rounded-[6px] border border-border bg-card">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-[11px] uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="text-left px-3 py-2">{t("giftingAdmin.links.col.post")}</th>
                <th className="text-left px-3 py-2">{t("giftingAdmin.links.col.gifter")}</th>
                <th className="text-left px-3 py-2">{t("giftingAdmin.links.col.created")}</th>
                <th className="text-left px-3 py-2">{t("giftingAdmin.links.col.expires")}</th>
                <th className="text-left px-3 py-2">{t("giftingAdmin.links.col.redemptions")}</th>
                <th className="text-left px-3 py-2">{t("giftingAdmin.links.col.status")}</th>
                <th className="text-right px-3 py-2">{t("giftingAdmin.links.col.actions")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {isLoading && (
                <tr>
                  <td colSpan={7} className="px-3 py-6 text-center text-muted-foreground">
                    {t("giftingAdmin.common.loading")}
                  </td>
                </tr>
              )}
              {!isLoading && !isError && rows.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-3 py-6 text-center text-muted-foreground">
                    {t("giftingAdmin.links.empty")}
                  </td>
                </tr>
              )}
              {rows.map((r) => {
                const s = statusOf(r);
                const cap = r.max_redemptions;
                const exhausted = giftCapExhausted(r.redemption_count, cap);
                // Druga linia komorki darczyncy porownuje sie z tym, co
                // NAPRAWDE stanelo w pierwszej - nie z `creator_name`. Konto
                // bez `display_name` ma `creator_name === null`, wiec pierwsza
                // linia pokazuje juz adres; porownanie z nazwa przepuszczalo go
                // po raz drugi (te same dane osobowe dwa razy pod soba).
                const creatorLine = r.creator_name ?? r.creator_email ?? "-";
                return (
                  <tr key={r.id} className="hover:bg-muted/20">
                    <td className="px-3 py-2">
                      <div className="font-medium text-foreground line-clamp-1">
                        {r.post_title || r.post_slug || "-"}
                      </div>
                      <div className="text-[11px] text-muted-foreground line-clamp-1">
                        /{r.post_slug ?? ""}
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      <div className="text-foreground line-clamp-1">{creatorLine}</div>
                      {r.creator_email && r.creator_email !== creatorLine && (
                        <div className="text-[11px] text-muted-foreground line-clamp-1">
                          {r.creator_email}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2 text-muted-foreground">{fmtDate(r.created_at)}</td>
                    <td className="px-3 py-2 text-muted-foreground">
                      {r.expires_at ? fmtDate(r.expires_at) : t("giftingAdmin.links.neverExpires")}
                    </td>
                    <td className="px-3 py-2 tabular-nums">
                      {cap > 0 ? (
                        <span
                          className={exhausted ? "font-semibold text-destructive" : undefined}
                          title={exhausted ? t("giftingAdmin.links.capReached") : undefined}
                        >
                          {r.redemption_count} / {cap}
                        </span>
                      ) : (
                        r.redemption_count
                      )}
                      {/* Unikalni odbiorcy: klikniecia sa deduplikowane, wiec
                        ta liczba mowi, ILU LUDZI realnie otworzylo artykul. */}
                      <span className="ml-1 text-[11px] text-muted-foreground">
                        ({t("giftingAdmin.links.recipients", { count: r.unique_recipients })})
                      </span>
                    </td>
                    <td className="px-3 py-2">
                      <StatusPill status={s} label={t(`giftingAdmin.links.status.${s}`)} />
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={t("giftingAdmin.links.copyCode")}
                          title={t("giftingAdmin.links.copyCode")}
                          onClick={() => {
                            navigator.clipboard.writeText(r.code);
                            toast.success(t("giftingAdmin.links.codeCopied"));
                          }}
                        >
                          <Copy aria-hidden />
                        </Button>
                        {s === "active" && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={t("giftingAdmin.links.revoke")}
                            title={t("giftingAdmin.links.revoke")}
                            disabled={revoke.isPending}
                            onClick={async () => {
                              if (
                                await confirmDialog({
                                  title: t("giftingAdmin.links.confirmRevoke"),
                                  destructive: true,
                                  confirmLabel: t("giftingAdmin.links.revoke"),
                                })
                              ) {
                                revoke.mutate(r.id);
                              }
                            }}
                            className="hover:text-destructive"
                          >
                            <Ban aria-hidden />
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      <p className="m-0 text-xs text-muted-foreground">
        {defaultCap > 0
          ? t("giftingAdmin.links.capNote", { count: defaultCap })
          : t("giftingAdmin.links.capNoteUnlimited")}
      </p>
    </div>
  );
}
