// Widget „slider” w całości: slajdy z wpisów i własne. Wydzielony z
// mediaWidgets.tsx do osobnego modułu, żeby żył we własnym leniwym chunku:
// ImageWidget (logo/hero, kandydat LCP) musi zostać eager w chrome, a warstwa
// zapytań slidera (posty + profile autorów) nie ma powodu jechać w chunku
// wejściowym stron bez tego widgetu. Ładowany przez rejestr lazyWidgets.
import { useQuery } from "@tanstack/react-query";
import type { WidgetNode, WidgetTypography } from "@/lib/builder/types";
import { getStr, type Lang } from "./frame";
import type { LcpImage } from "@/lib/builder/aboveFold";
import { SLIDER_RATIOS, SLIDER_ROUNDED_VALUES } from "@/lib/builder/sliderOptions";
import { asOneOf } from "@/lib/content-model/contentValue";
import { sliderConfig, storedSlides } from "@/lib/builder/sliderContent";
import { usePublishShownPosts } from "@/lib/builder/usedPostIds";
// Import z `lazySliderRender`, NIE z `lazyWidgets`: ten plik jest sam ładowany
// leniwie z tamtego rejestru, więc import całego rejestru zamykał cykl (w
// testach podmieniających rejestr fabryka `vi.mock` czekała na samą siebie).
import { SliderRender } from "./lazySliderRender";
import {
  sliderPostsQueryOptions,
  sliderShowsExcerpt,
  sliderUsesPostsSource,
} from "@/lib/builder/sliderPostsQuery";
import { sliderAuthorIds, sliderAuthorsQueryOptions } from "@/lib/builder/sliderAuthorsQuery";
import { postHref } from "@/lib/routing/postHref";

interface SliderWidgetProps {
  c: WidgetNode["content"];
  lang: Lang;
  /** Id widgetu w dokumencie - pod nim slider zgłasza pokazane wpisy. */
  widgetId?: string;
  typography?: WidgetTypography;
  /** Priorytet pierwszego slajdu (P1.4, `LcpImage`): kandydat albo pierwsza sekcja renderu klienckiego. */
  lcp?: LcpImage;
}

export function PostsSliderWidget(props: SliderWidgetProps) {
  // Rozstrzygnięcie wspólne z rejestrem prefetchu SSR, więc serwer grzeje
  // dokładnie to zapytanie, które ta gałąź przeczyta.
  return sliderUsesPostsSource(props.c) ? (
    <LatestPostsSlider {...props} />
  ) : (
    <StoredSlidesSlider {...props} />
  );
}

/** Slajdy ułożone w panelu; powiązany wpis dociąga `SliderRender` po `postId`. */
function StoredSlidesSlider({ c, lang, widgetId, typography, lcp = false }: SliderWidgetProps) {
  const slides = storedSlides(c);
  usePublishShownPosts(widgetId, slides.map((slide) => slide.postId?.trim() ?? "").filter(Boolean));
  return <SliderRender config={sliderConfig(c, lang, slides, typography)} lang={lang} lcp={lcp} />;
}

function LatestPostsSlider({ c, lang, widgetId, typography, lcp = false }: SliderWidgetProps) {
  // Ten sam przełącznik co klucz zapytania (P3.7b, T2: wiersze bez zajawki, gdy wyłączona).
  const showExcerpt = sliderShowsExcerpt(c);
  const ctaLabel = getStr(c, `cta_${lang}`) || getStr(c, "cta_pl") || "";

  // Shared with the SSR prefetch registry (lib/builder/prefetch), so the
  // streaming gate warms this exact cache entry and the slider ships as
  // complete server HTML instead of an empty state that pops in later.
  const { data: items = [], isPending } = useQuery(sliderPostsQueryOptions(c, lang));

  // Batch-fetch author profiles for the resolved slider posts so name+avatar
  // propagate live to the byline without one query per slide. Opcje zapytania
  // (klucz + queryFn + izolacja najemcy przez `profiles_public`) mieszkają we
  // współdzielonym `sliderAuthorsQuery`, tym samym, który rozgrzewa prefetch
  // SSR - hero wychodzi z serwera Z byline zamiast doklejać ją po hydratacji.
  const authorIds = sliderAuthorIds(items);
  const { data: authorMap = {} } = useQuery({
    ...sliderAuthorsQueryOptions(authorIds),
    enabled: authorIds.length > 0,
  });

  usePublishShownPosts(
    widgetId,
    items.map((p) => p.id),
  );

  // While the initial fetch is in flight, hold layout with a quiet shimmer
  // instead of flashing the "Dodaj obrazki do slidera" empty state - that
  // message is only true once the query has settled with no posts.
  if (isPending) {
    return (
      <div
        aria-busy="true"
        className="w-full skeleton-shimmer"
        style={{
          aspectRatio: asOneOf(c.ratio, SLIDER_RATIOS, "16/9").replace("/", " / "),
          borderRadius: {
            none: "0px",
            sm: "4px",
            md: "8px",
            lg: "16px",
            xl: "24px",
            full: "9999px",
          }[asOneOf(c.rounded, SLIDER_ROUNDED_VALUES, "md")],
        }}
      />
    );
  }

  // Nie odfiltrowujemy slajdów po braku cover_image_url - inaczej wyłączenie
  // "Pokaż cover" (lub post bez okładki) trwale usuwałoby slajd z karuzeli
  // i nie dałoby się go przywrócić bez ponownego dodania okładki do wpisu.
  const slides = items.map((p) => {
    const author = p.author_id ? authorMap[p.author_id] : undefined;
    return {
      image: p.cover_image_url ?? "",
      title_pl: p.title_pl ?? "",
      title_en: p.title_en ?? p.title_pl ?? "",
      subtitle_pl: showExcerpt ? (p.excerpt_pl ?? "") : "",
      subtitle_en: showExcerpt ? (p.excerpt_en ?? p.excerpt_pl ?? "") : "",
      href: postHref(p),
      cta_pl: ctaLabel,
      cta_en: ctaLabel,
      author: author?.name ?? "",
      authorAvatar: author?.avatar ?? "",
      authorSlug: author?.slug ?? "",
    };
  });
  // `lcp` zawsze jawnie: slider wewnątrz renderera buildera NIE dziedziczy
  // historycznego „slajd 0 zawsze eager/high" (P1.4, werdykt LP-1).
  return <SliderRender config={sliderConfig(c, lang, slides, typography)} lang={lang} lcp={lcp} />;
}
