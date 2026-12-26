// Ocena treści otwartej w edytorze: cel, ustawienia serwisu i silnik złożone
// w jedno miejsce dla pełnego panelu i dla zakładki obok pisanego tekstu.
import { useDeferredValue, useMemo } from "react";
import type { ActiveContent } from "@/lib/content/contentEngine";
import {
  analyzeContent,
  defaultStage,
  suggestName,
  type AnalysisInput,
  type AnalysisLang,
} from "@/lib/seo/contentAnalysis";
import { analysisInput } from "@/lib/seo/contentAnalysis/source";
import type { SeoEntityType } from "@/lib/seo/entitySeo";
import { resolveSerpText } from "@/lib/seo/serpText";
import {
  DEFAULT_SEO_SETTINGS,
  effectiveSiteName,
  effectiveTitleSuffix,
  SEO_SETTINGS_KEY,
  SeoSettingsSchema,
} from "@/lib/seo/settings";
import { useTenantPublicOrigin } from "@/lib/seo/useTenantPublicOrigin";
import { useSiteSetting } from "@/lib/useSiteSetting";
import { useContentPath } from "../useContentPath";
import { useContentTargets, useKeyphraseUsage } from "./useContentTargets";
import { useScoreHistory } from "./useScoreHistory";

interface Localized<T> {
  pl: T;
  en: T;
}

/** Treść w obu językach tak, jak stoi teraz w formularzu. */
export interface AnalyzedContent {
  entity: { kind: "post" | "page"; id: string };
  /**
   * Wydarzenie, kategoria, program albo profil autora. Silnik ocenia je jak
   * stronę, a cel zapisuje się pod ich typem. Baza nie prowadzi dla nich historii
   * ocen, zmian ani skutków czytania, więc te części się nie pokazują.
   */
  target?: { type: SeoEntityType; path: string };
  slug: string;
  pathSourcePageId: string | null;
  homepage?: boolean;
  noindex: boolean;
  title: Localized<string>;
  excerpt: Localized<string | null>;
  seoTitle: Localized<string | null>;
  seoDescription: Localized<string | null>;
  content: Localized<ActiveContent>;
  takeaways: Localized<readonly string[] | null | undefined>;
  /** Tylko wpisy: strona nie ma autora w układzie. */
  authorCount?: number;
  published: boolean;
  publishedAt: string | null;
  updatedAt: string | null;
  /** Formularz bez niezapisanych zmian - tylko wtedy ocena opisuje publiczną wersję. */
  saved: boolean;
}

export function useContentAnalysis(props: AnalyzedContent, lang: AnalysisLang) {
  const { entity, target, slug, homepage = false, noindex, authorCount, updatedAt } = props;
  const measured = target ? null : entity;
  const targetEntity = target ? { kind: target.type, id: entity.id } : entity;
  const settings = useSiteSetting(SEO_SETTINGS_KEY, DEFAULT_SEO_SETTINGS, SeoSettingsSchema);
  const origin = useTenantPublicOrigin();
  const { path: contentPath, known } = useContentPath({
    kind: entity.kind,
    slug,
    pathSourcePageId: props.pathSourcePageId,
    homepage,
  });
  const path = target?.path ?? contentPath;
  const api = useContentTargets(targetEntity);
  const { targets } = api;
  const keyphrase = targets.keyphrase[lang];
  const keyphraseUsedBy = useKeyphraseUsage(targetEntity, lang, keyphrase);

  // Rodzic tworzy nowe obiekty przy każdym renderze, a analiza chodzi po całym
  // dokumencie - wejście zależy więc od pojedynczych pól, nie od `props`.
  const { kind } = entity;
  const { published, publishedAt } = props;
  const title = props.title[lang];
  const { html, blocks, builder } = props.content[lang];
  const takeaways = props.takeaways[lang];
  const brand = effectiveSiteName(settings);
  const suffix = effectiveTitleSuffix(settings);
  const stage = targets.stage ?? defaultStage(kind);
  const serp = resolveSerpText({ ...props, homepage, settings }, lang);
  const { title: serpTitle, description: serpDescription } = serp;
  const input = useMemo<AnalysisInput>(
    () =>
      analysisInput({
        lang,
        kind,
        title,
        serpTitle,
        serpDescription,
        slug,
        homepage,
        noindex,
        content: { html, blocks, builder },
        takeaways,
        authorCount,
        published,
        publishedAt,
        updatedAt,
        origin,
        brand,
        targets,
        keyphraseUsedBy,
      }),
    [
      lang,
      kind,
      title,
      serpTitle,
      serpDescription,
      slug,
      homepage,
      noindex,
      html,
      blocks,
      builder,
      takeaways,
      authorCount,
      published,
      publishedAt,
      updatedAt,
      origin,
      brand,
      targets,
      keyphraseUsedBy,
    ],
  );
  // Odroczenie trzyma pisanie płynnym także w długim dokumencie.
  const deferred = useDeferredValue(input);
  const analysis = useMemo(() => analyzeContent(deferred), [deferred]);
  const name = useMemo(
    () => suggestName({ lang, kind, stage, intent: targets.intent, keyphrase, slug, suffix }),
    [lang, kind, stage, targets.intent, keyphrase, slug, suffix],
  );
  const previous = useScoreHistory({
    entity: measured,
    analysis,
    updatedAt,
    // Bez wiedzy, czy fraza się powtarza, jedna reguła milczy i ocena wyszłaby
    // inna niż w przeglądzie wszystkich treści.
    ready:
      published &&
      props.saved &&
      known &&
      (api.state === "idle" || api.state === "saved") &&
      (keyphrase.trim() === "" || keyphraseUsedBy !== undefined),
  });
  return {
    analysis,
    previous,
    name,
    api,
    keyphrase,
    measured,
    path,
    /** Pełny adres w tej wersji językowej; `null`, gdy treść go jeszcze nie ma. */
    pageUrl: origin && known ? `${origin}/${lang === "en" ? `en/${path}` : path}` : null,
  };
}
