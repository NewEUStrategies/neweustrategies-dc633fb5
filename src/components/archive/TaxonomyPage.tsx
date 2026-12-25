// Wspólny widok archiwum taksonomii (kategoria/tag) - dotąd żył jako
// EKSPORT w src/routes/category.$slug.tsx, importowany przez tag.$slug.
// Eksportowanego wiązania splitter tras nie może wynieść do chunka
// komponentu, więc cały rejestr layoutów archiwum (6 layoutów + ArchiveSidebar
// + NewsletterForm...) siedział w eager-owym bundlu wejściowym KAŻDEJ strony.
// Jako zwykły moduł komponentu jest importowany nazwaniem w obu trasach i
// trafia do współdzielonego, leniwego chunka tras archiwum.
import { useNavigate, useRouter } from "@tanstack/react-router";
import { useSuspenseQuery, useQuery } from "@tanstack/react-query";
import { useTransition } from "react";
import { useTranslation } from "react-i18next";
import { BuilderRenderer } from "@/components/builder/organisms/BuilderRenderer";
import { PublicNotFound } from "@/components/molecules/PublicNotFound";
import { CurrentPostProvider } from "@/lib/content-model/postContext";
import { buildArchiveCtx } from "@/lib/builder/archiveContext";
import { taxonomyArchiveQueryOptions, type ArchiveSort } from "@/lib/queries/archives";
import { podcastsByCategoryQueryOptions } from "@/lib/queries/podcastsByCategory";
import { PodcastEpisodeStrip } from "@/components/podcast/PodcastEpisodeStrip";
import { archiveLayoutQueryOptions } from "@/lib/archive-layout-settings";
import { getLayoutComponent } from "@/components/archive/layouts/registry";
import { ensureI18n as ensureArchiveLayoutI18n } from "@/lib/i18n-archive-layout";
import { useDegradedUntilHealed } from "@/lib/ssr/useDegradedUntilHealed";
import { DegradedDataNotice } from "@/components/molecules/DegradedDataNotice";

export function TaxonomyPage({
  kind,
  slug,
  page,
  sort,
  initialDegraded = false,
}: {
  kind: "category" | "tag";
  slug: string;
  page: number;
  sort: ArchiveSort;
  initialDegraded?: boolean;
}) {
  // Rejestracja słowników w chunku tras archiwum (nie w entry).
  ensureArchiveLayoutI18n();
  const navigate = useNavigate();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const { data: settings } = useSuspenseQuery(archiveLayoutQueryOptions(kind));
  const archiveOptions = taxonomyArchiveQueryOptions(kind, slug, {
    page,
    pageSize: settings.posts_per_page,
    sort,
  });
  const { data } = useSuspenseQuery(archiveOptions);
  const { degraded, retry } = useDegradedUntilHealed(archiveOptions.queryKey, initialDegraded);
  const { t, i18n } = useTranslation();
  const lang: "pl" | "en" = i18n.language === "en" ? "en" : "pl";
  const podcastsQ = useQuery({
    ...podcastsByCategoryQueryOptions(data?.taxonomy.id ?? ""),
    enabled: kind === "category" && !!data?.taxonomy.id && settings.show_podcasts,
  });

  // Powrót na górę po zmianie strony robi router (`scrollRestoration`
  // w `src/router.tsx`): nowy wpis historii zaczyna od góry, a „wstecz"
  // przywraca zapamiętaną pozycję. Dawny `scrollTo({ behavior: "smooth" })`
  // przy `page > 1` dublował ten reset (przewinięcie z 0 na 0), ignorował
  // „ogranicz ruch" i przy kroku „wstecz" nadpisywał przywróconą pozycję.

  // Keep the query mounted while showing the SSR fallback so hydration can
  // recover it. Returning from the route before this component prevented
  // both the refetch and removal of the immutable loader error flag.
  if (degraded) {
    return (
      <div className="container mx-auto max-w-3xl px-4 py-12">
        <DegradedDataNotice variant="page" onRetry={retry} />
      </div>
    );
  }
  if (!data) return <PublicNotFound />;
  const { taxonomy, posts, total, page: currentPage, pageSize, sort: currentSort } = data;

  const LayoutComponent = getLayoutComponent(settings.layout_variant);

  const emptyText = t("archive.empty");

  const extraBelow =
    kind === "category" && settings.show_podcasts && podcastsQ.data && podcastsQ.data.length > 0 ? (
      <div className="pt-10">
        <PodcastEpisodeStrip
          episodes={podcastsQ.data}
          lang={lang}
          title={lang === "en" ? "Podcasts" : "Podcasty"}
        />
      </div>
    ) : null;

  // Wartości domyślne (page 1 / sort "newest") zostają NIEjawne także przy
  // nawigacji imperatywnej - URL strony pierwszej to czysty adres archiwum,
  // bez duplikatu `?page=1` obok wersji kanonicznej.
  const to = kind === "category" ? ("/category/$slug" as const) : ("/tag/$slug" as const);
  const searchFor = (nextPage: number, nextSort: ArchiveSort) => ({
    page: nextPage > 1 ? nextPage : undefined,
    sort: nextSort !== "newest" ? nextSort : undefined,
  });
  // SEO: realne adresy stron wyników dla linkowej paginacji (ArchivePagination).
  // buildLocation().publicHref przechodzi przez rewrite routera, więc href
  // niesie właściwy prefiks języka (/en/...) - dokładnie jak <Link>.
  const hrefFor = (nextPage: number) =>
    router.buildLocation({ to, params: { slug }, search: searchFor(nextPage, currentSort) })
      .publicHref;
  const onSortChange = (next: ArchiveSort) =>
    startTransition(() => {
      void navigate({ to, params: { slug }, search: searchFor(1, next) });
    });
  const onPageChange = (nextPage: number) =>
    startTransition(() => {
      void navigate({ to, params: { slug }, search: searchFor(nextPage, currentSort) });
    });

  return (
    <>
      {taxonomy.featured_section && (
        <section className="border-b border-border">
          <CurrentPostProvider value={buildArchiveCtx(kind, taxonomy, total, lang)}>
            {/* Sekcja wyróżniona otwiera stronę archiwum - jej renderer jest
                właścicielem kandydata LCP (P1.4), jak przed falą 1 sekcja 0. */}
            <BuilderRenderer
              doc={{ version: 1, sections: [taxonomy.featured_section] }}
              lang={lang}
              lcpOwner
              deviceFromWindow
            />
          </CurrentPostProvider>
        </section>
      )}
      <LayoutComponent
        kind={kind}
        taxonomy={taxonomy}
        posts={posts}
        lang={lang}
        settings={settings}
        page={currentPage}
        pageSize={pageSize}
        total={total}
        sort={currentSort}
        onPageChange={onPageChange}
        onSortChange={onSortChange}
        hrefFor={hrefFor}
        isPending={isPending}
        emptyText={emptyText}
        extraBelow={extraBelow}
      />
    </>
  );
}
