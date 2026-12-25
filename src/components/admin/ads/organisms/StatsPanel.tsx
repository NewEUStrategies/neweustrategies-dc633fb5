// Organizm: zakladka STATYSTYKI panelu reklam.
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-ads-admin";
import { AdminLoadError } from "@/components/admin/molecules/AdminLoadError";
import { supabase } from "@/integrations/supabase/client";
import { AD_SLOT_PICKER_COLUMNS, type AdSlotPickerRow } from "@/lib/ads/adminFields";

// Impressions / clicks / CTR per slot. Reads ad_events via the staff-read RLS
// (tenant-scoped); table not in generated types yet -> cast. A handful of slots,
// so two head-count queries per slot is cheap.
export function StatsPanel() {
  const { t } = useTranslation();
  const [rows, setRows] = useState<
    { slot: AdSlotPickerRow; impressions: number; clicks: number }[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    // Odmowa odczytu nie może wyglądać jak raport z samymi zerami - reklamodawca
    // dostałby wtedy „0 wyświetleń" zamiast informacji o awarii.
    const stop = (message: string) => {
      if (cancelled) return;
      setRows([]);
      setLoadError(message);
      setLoading(false);
    };
    (async () => {
      const { data, error } = await supabase
        .from("ad_slots")
        .select(AD_SLOT_PICKER_COLUMNS)
        .order("name");
      if (error) return stop(error.message);
      const slots = (data as AdSlotPickerRow[] | null) ?? [];
      const withCounts = await Promise.all(
        slots.map(async (s) => {
          const [impressions, clicks] = await Promise.all([
            supabase
              .from("ad_events")
              .select("*", { count: "exact", head: true })
              .eq("slot_id", s.id)
              .eq("kind", "impression"),
            supabase
              .from("ad_events")
              .select("*", { count: "exact", head: true })
              .eq("slot_id", s.id)
              .eq("kind", "click"),
          ]);
          return {
            slot: s,
            impressions: impressions.count ?? 0,
            clicks: clicks.count ?? 0,
            error: impressions.error ?? clicks.error,
          };
        }),
      );
      const failed = withCounts.find((row) => row.error);
      if (failed?.error) return stop(failed.error.message);
      if (!cancelled) {
        setRows(withCounts);
        setLoadError(null);
        setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  // Znak braku danych z klucza slownika, nie literal: pauza (U+2014) wpisana
  // wprost rozjezdzala sie z reszta panelu (dywiz ASCII), rozsypywala sie przy
  // eksporcie raportu do arkusza reklamodawcy i nie dawala sie przetlumaczyc.
  const ctr = (imp: number, clk: number) =>
    imp > 0 ? `${((clk / imp) * 100).toFixed(1)}%` : t("adsAdmin.stats.noData");

  if (loadError) {
    return (
      <AdminLoadError
        className="rounded-lg border border-border bg-card p-4 text-sm"
        message={`${t("adsAdmin.stats.loadError")} ${loadError}`}
        retrying={loading}
        onRetry={() => setAttempt((n) => n + 1)}
      />
    );
  }

  return (
    <section className="border border-border rounded-lg bg-card overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-xs text-muted-foreground border-b border-border">
          <tr>
            <th className="text-left p-3">{t("adsAdmin.stats.columnSlot")}</th>
            <th className="text-right p-3">{t("adsAdmin.stats.impressions")}</th>
            <th className="text-right p-3">{t("adsAdmin.stats.clicks")}</th>
            <th className="text-right p-3">{t("adsAdmin.stats.columnCtr")}</th>
          </tr>
        </thead>
        <tbody>
          {loading ? (
            <tr>
              <td colSpan={4} className="p-6 text-center text-muted-foreground">
                {t("adsAdmin.stats.loading")}
              </td>
            </tr>
          ) : rows.length === 0 ? (
            <tr>
              <td colSpan={4} className="p-6 text-center text-muted-foreground">
                {t("adsAdmin.stats.empty")}
              </td>
            </tr>
          ) : (
            rows.map((r) => (
              <tr key={r.slot.id} className="border-b border-border">
                <td className="p-3 font-medium">{r.slot.name}</td>
                <td className="p-3 text-right tabular-nums">{r.impressions}</td>
                <td className="p-3 text-right tabular-nums">{r.clicks}</td>
                <td className="p-3 text-right tabular-nums">{ctr(r.impressions, r.clicks)}</td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </section>
  );
}
