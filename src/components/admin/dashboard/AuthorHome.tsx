// Ekran startowy autora: jego wpisy i co się z nimi dzieje.
//
// PO CO OSOBNY EKRAN. Raporty kokpitu (`admin_dashboard_*`) baza oddaje tylko
// administratorowi i redaktorowi, więc autor zaczynał dzień od ośmiu komunikatów
// „Nie udało się wczytać danych" z przyciskiem, który nie mógł zadziałać.
//
// Liczniki to osobne `count` w bazie, a nie długość pobranej listy - PostgREST ucina
// odpowiedź na 1000 wierszy.
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { FilePenLine, Newspaper, Plus, RotateCw, Send, Timer } from "lucide-react";
import { useTranslation } from "react-i18next";
import { StatusBadge } from "@/components/admin/atoms/StatusBadge";
import { AdminMetricTile } from "@/components/admin/molecules/AdminMetricTile";
import { AdminPageHeader } from "@/components/admin/shell/AdminPageHeader";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth, useRequiredTenant } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { formatDateTime } from "@/lib/i18n/format";
import { ensureI18n } from "@/lib/i18n-admin-dashboard";

const TILES = [
  { status: "draft", icon: FilePenLine },
  { status: "pending_review", icon: Send },
  { status: "scheduled", icon: Timer },
  { status: "published", icon: Newspaper },
] as const;

const RECENT_LIMIT = 8;

async function fetchOwnPosts(tenantId: string, userId: string) {
  const countOf = (status: (typeof TILES)[number]["status"]) =>
    supabase
      .from("posts")
      .select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantId)
      .eq("author_id", userId)
      .is("deleted_at", null)
      .eq("status", status);

  const [recent, ...counts] = await Promise.all([
    supabase
      .from("posts")
      .select("id, slug, title_pl, title_en, status, updated_at")
      .eq("tenant_id", tenantId)
      .eq("author_id", userId)
      .is("deleted_at", null)
      .order("updated_at", { ascending: false })
      .limit(RECENT_LIMIT),
    ...TILES.map(({ status }) => countOf(status)),
  ]);
  if (recent.error) throw recent.error;
  for (const { error } of counts) if (error) throw error;
  return { recent: recent.data, counts: counts.map(({ count }) => count ?? 0) };
}

export function AuthorHome() {
  ensureI18n();
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const tenantId = useRequiredTenant();
  const userId = user?.id;
  const posts = useQuery({
    queryKey: ["admin-author-home", tenantId, userId],
    queryFn: () => fetchOwnPosts(tenantId, userId ?? ""),
    enabled: Boolean(userId),
  });
  const english = i18n.language.startsWith("en");

  return (
    <div data-author-home className="space-y-4">
      <AdminPageHeader
        title={t("adminDashboard.author.title")}
        description={t("adminDashboard.author.subtitle")}
        actions={
          <Button asChild>
            <Link to="/admin/posts/new">
              <Plus aria-hidden="true" />
              {t("adminDashboard.author.newPost")}
            </Link>
          </Button>
        }
      />

      {posts.isError ? (
        <Card role="alert" className="flex flex-wrap items-center gap-3 p-3 text-sm">
          <span>{t("adminDashboard.state.error")}</span>
          <Button variant="outline" onClick={() => void posts.refetch()}>
            <RotateCw aria-hidden="true" />
            {t("adminDashboard.state.retry")}
          </Button>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {TILES.map(({ status, icon }, index) => (
              <AdminMetricTile
                key={status}
                icon={icon}
                label={t(`admin.status.${status}`)}
                value={posts.data?.counts[index]}
              />
            ))}
          </div>

          <section aria-labelledby="author-recent" aria-busy={posts.isPending || undefined}>
            <div className="mb-2 flex items-center justify-between gap-2">
              <h2 id="author-recent" className="m-0 font-display text-base font-bold">
                {t("adminDashboard.author.recent")}
              </h2>
              <Button asChild variant="ghost">
                <Link to="/admin/posts">{t("adminDashboard.nav.openPosts")}</Link>
              </Button>
            </div>
            <Card className="overflow-hidden">
              {posts.isPending ? (
                <div role="status" aria-label={t("adminDashboard.state.loading")} className="p-3">
                  {Array.from({ length: 4 }, (_, index) => (
                    <Skeleton key={index} className="my-2 h-6" />
                  ))}
                </div>
              ) : posts.data.recent.length === 0 ? (
                <p className="m-0 p-6 text-center text-sm text-muted-foreground">
                  {t("adminDashboard.author.empty")}
                </p>
              ) : (
                <ul className="m-0 list-none divide-y divide-border p-0">
                  {posts.data.recent.map((post) => (
                    <li key={post.id}>
                      <Link
                        to="/admin/posts/$slug"
                        params={{ slug: post.slug }}
                        className="flex min-h-11 items-center gap-3 px-3 py-2 text-sm transition-colors hover:bg-muted focus-visible:bg-muted"
                      >
                        <span className="min-w-0 flex-1 truncate font-medium">
                          {(english ? post.title_en || post.title_pl : post.title_pl) || post.slug}
                        </span>
                        <span className="hidden shrink-0 text-xs tabular-nums text-muted-foreground sm:block">
                          {formatDateTime(post.updated_at, i18n.language)}
                        </span>
                        <StatusBadge
                          status={post.status}
                          label={t(`admin.status.${post.status}`)}
                          className="shrink-0"
                        />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </section>
        </>
      )}
    </div>
  );
}
