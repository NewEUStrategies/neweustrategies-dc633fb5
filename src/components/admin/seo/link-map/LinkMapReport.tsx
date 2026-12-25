// Organizm: linki wewnętrzne całego serwisu - co naprawić i co podlinkować.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { AdminFilterChips } from "@/components/admin/molecules/AdminFilterChips";
import { AdminLoadError } from "@/components/admin/molecules/AdminLoadError";
import { AdminPagination } from "@/components/admin/molecules/AdminPagination";
import { TermHelp } from "@/components/admin/seo/atoms/TermHelp";
import { Skeleton } from "@/components/ui/skeleton";
import { supabase } from "@/integrations/supabase/client";
import { ensureI18n } from "@/lib/i18n-admin-link-map";
import { getLinkReport } from "@/lib/seo/contentLinks.functions";
import { linkReportKey } from "@/lib/seo/contentMeasurements";
import type { LinkedItem, LinkReport } from "@/lib/server/linkReport.server";
import { BrokenTargets } from "./BrokenTargets";
import { LinkedContentTable } from "./LinkedContentTable";
import { byTarget, countIn, itemsIn, VIEWS, type LinkView } from "@/lib/seo/linkViews";

const PAGE_SIZE = 20;

async function savePillar({ kind, id, pillar }: LinkedItem): Promise<void> {
  const { error } = await supabase
    .from("content_seo_targets")
    .upsert(
      { entity_type: kind, entity_id: id, pillar: !pillar },
      { onConflict: "entity_type,entity_id" },
    );
  if (error) throw error;
}

export function LinkMapReport({ tenantId }: { tenantId: string }) {
  ensureI18n();
  const { t } = useTranslation();
  const qc = useQueryClient();
  const read = useServerFn(getLinkReport);
  const queryKey = linkReportKey(tenantId);
  const report = useQuery({ queryKey, staleTime: 60_000, queryFn: () => read() });
  const [chosen, setView] = useState<LinkView | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZE);

  const pillar = useMutation({
    mutationFn: savePillar,
    // Gwiazdka zmienia się od razu; mapa na serwerze żyje minutę, więc
    // ponowny odczyt pokazałby jeszcze stan sprzed kliknięcia.
    onSuccess: (_, changed) =>
      qc.setQueryData<LinkReport | null>(
        queryKey,
        (old) =>
          old && {
            ...old,
            items: old.items.map((item) =>
              item.id === changed.id ? { ...item, pillar: !changed.pillar } : item,
            ),
          },
      ),
    onError: () => toast.error(t("adminLinkMap.pillarError")),
  });

  if (report.isError) {
    return (
      <AdminLoadError
        className="rounded-[6px] border border-border bg-card p-4 text-sm"
        message={t("adminLinkMap.loadError")}
        retrying={report.isFetching}
        onRetry={() => void report.refetch()}
      />
    );
  }
  if (report.data === undefined) {
    return (
      <div role="status">
        <span className="sr-only">{t("admin.loading")}</span>
        <Skeleton className="h-72" />
      </div>
    );
  }
  if (report.data === null) {
    return (
      <p className="m-0 rounded-[6px] border border-brand/40 bg-brand/5 px-4 py-3 text-sm">
        {t("adminLinkMap.notDeployed")}
      </p>
    );
  }

  const { data } = report;
  const counts = Object.fromEntries(VIEWS.map((view) => [view, countIn(data, view)])) as Record<
    LinkView,
    number
  >;
  // Otwieramy na pierwszej zakładce, w której jest coś do zrobienia.
  const view = chosen ?? VIEWS.find((id) => counts[id] > 0) ?? "all";
  const total = counts[view];
  const shownPage = Math.min(page, Math.max(1, Math.ceil(total / pageSize)));
  const visible = <T,>(rows: readonly T[]): T[] =>
    rows.slice((shownPage - 1) * pageSize, shownPage * pageSize);

  return (
    <div className="flex flex-col gap-4">
      {data.waiting > 0 && (
        <p className="m-0 text-xs text-muted-foreground" role="status">
          {t("adminLinkMap.waiting", { n: data.waiting })}
        </p>
      )}
      <section className="overflow-hidden rounded-[6px] border border-border bg-card">
        <header className="flex flex-col gap-3 border-b border-border px-4 py-3">
          <AdminFilterChips
            label={t("adminLinkMap.filter")}
            value={view}
            onChange={(next) => {
              setView(next);
              setPage(1);
            }}
            options={VIEWS.map((id) => ({
              id,
              label: t(`adminLinkMap.views.${id}.label`),
              count: counts[id],
            }))}
          />
          <p className="m-0 flex items-center gap-1 text-xs text-muted-foreground">
            {t(`adminLinkMap.views.${view}.hint`)}
            {view !== "all" && (
              <TermHelp
                term={t(`adminLinkMap.views.${view}.label`)}
                text={t(`adminLinkMap.help.${view}`)}
              />
            )}
          </p>
        </header>
        {total === 0 ? (
          <p className="m-0 px-4 py-6 text-sm text-muted-foreground">
            {t(`adminLinkMap.views.${view}.empty`)}
          </p>
        ) : (
          <div key={view} className="motion-safe:animate-in motion-safe:fade-in-0 duration-300">
            {view === "broken" || view === "redirect" ? (
              <BrokenTargets targets={visible(byTarget(data.issues, view))} items={data.items} />
            ) : (
              <LinkedContentTable
                items={visible(itemsIn(data.items, view))}
                onPillar={(item) => pillar.mutate(item)}
              />
            )}
            <AdminPagination
              page={shownPage}
              pageSize={pageSize}
              total={total}
              onPageChange={setPage}
              onPageSizeChange={(size) => {
                setPageSize(size);
                setPage(1);
              }}
            />
          </div>
        )}
      </section>
    </div>
  );
}
