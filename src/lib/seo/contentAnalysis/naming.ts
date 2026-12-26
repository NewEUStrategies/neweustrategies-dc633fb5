// Propozycja nazwy treści: tytuł, tytuł w Google i adres z frazy głównej.
//
// Jeden układ dla wszystkich zamiarów: „fraza główna: co czytelnik dostaje".
// Fraza stoi na początku, bo Google ucina tytuł od końca, a dwukropek zostawia ją
// w mianowniku - szablon nie odmienia cudzej frazy, więc nie robi w niej błędów.
// Część w nawiasach kwadratowych może uzupełnić tylko autor, który zna tekst.
import { slugifyTaxonomy } from "@/lib/content/taxonomySlug";
import { applyTitleSuffix } from "@/lib/seo/fields";
import {
  SERP_TITLE_FONT_PX,
  SERP_TITLE_LIMIT_PX,
  serpTitleMetric,
  truncateToPx,
} from "@/lib/seo/serp";
import { inferIntent } from "./context";
import { buildMatcher, contentWords, matches, sameWord } from "./keyphrase";
import { NORMS } from "./norms";
import type { AnalysisEntityKind, AnalysisLang, FunnelStage, SearchIntent } from "./types";

type Endings = Record<SearchIntent, Record<AnalysisEntityKind, readonly string[]>>;

/** Druga część tytułu w języku treści (nie panelu). Ostatnia zawsze do uzupełnienia. */
const ENDINGS: Record<AnalysisLang, Endings> = {
  pl: {
    informational: {
      post: ["przyczyny, skutki i dane", "najważniejsze fakty i liczby", "[główny wniosek tekstu]"],
      page: ["definicja, zasady i przykłady", "przewodnik", "[co czytelnik tu znajdzie]"],
    },
    commercial: {
      post: ["zalety, wady i koszty", "porównanie {year}", "[wariant A] czy [wariant B]"],
      page: ["warianty i koszty", "dla kogo i na jakich warunkach", "[czym różni się od innych]"],
    },
    transactional: {
      post: ["terminy, koszt i zapisy", "zapisy krok po kroku", "[termin albo cena]"],
      page: ["cena i zapisy", "oferta i warunki", "[co klient dostaje]"],
    },
    navigational: {
      post: ["najważniejsze informacje", "[kim jest albo czym się zajmuje]"],
      page: ["informacje i kontakt", "[kim jest albo czym się zajmuje]"],
    },
  },
  en: {
    informational: {
      post: ["causes, effects and data", "key facts and figures", "[the main finding]"],
      page: ["definition, rules and examples", "a guide", "[what the reader will find here]"],
    },
    commercial: {
      post: ["pros, cons and costs", "comparison {year}", "[option A] or [option B]"],
      page: ["options and costs", "who it is for and on what terms", "[how it differs]"],
    },
    transactional: {
      post: ["dates, cost and registration", "how to register", "[the date or the price]"],
      page: ["price and registration", "offer and terms", "[what the customer gets]"],
    },
    navigational: {
      post: ["key information", "[who they are or what they do]"],
      page: ["information and contact", "[who they are or what they do]"],
    },
  },
};

const PLACEHOLDER: Record<AnalysisLang, string> = {
  pl: "[fraza główna]",
  en: "[focus keyphrase]",
};

/** Zamiar, gdy ani redaktor, ani fraza go nie wskazują. */
const STAGE_INTENT: Record<FunnelStage, SearchIntent> = {
  awareness: "informational",
  consideration: "commercial",
  decision: "transactional",
  retention: "informational",
};

/** Instrukcja („jak napisać wniosek", „how to apply") nie jest pytaniem o fakt. */
const HOW_TO: Record<AnalysisLang, { test: RegExp; ending: string }> = {
  pl: { test: /^jak \S+[ćc](?:\s|$)/iu, ending: "krok po kroku" },
  en: { test: /^how to\s/iu, ending: "step by step" },
};
const QUESTION: Record<AnalysisLang, { test: RegExp; answer: string }> = {
  pl: {
    test: /^(?:co|czym|czy|jak|jaki|jaka|jakie|ile|kto|kiedy|gdzie|dlaczego|po co|na czym)\s/iu,
    answer: "[odpowiedź w kilku słowach]",
  },
  en: {
    test: /^(?:what|how|why|who|when|where|which|is|are|can|does|do|should)\s/iu,
    answer: "[the answer in a few words]",
  },
};

export interface NameIdea {
  title: string;
  /** Tytuł z nazwą serwisu, przycięty tak jak w wyniku wyszukiwania. */
  serpTitle: string;
  /** Sam tytuł mieści się w wyniku; ucięta nazwa serwisu niczego nie zabiera. */
  fits: boolean;
}

export interface NameSuggestion {
  intent: SearchIntent;
  titles: NameIdea[];
  /** Adres z frazy; `null`, gdy nie ma z czego go zbudować. */
  slug: string | null;
  /** Obecny adres zawiera frazę i nie jest za długi - nie ma czego zmieniać. */
  slugIsGood: boolean;
}

export interface NameInput {
  lang: AnalysisLang;
  kind: AnalysisEntityKind;
  stage: FunnelStage;
  intent: SearchIntent | null;
  keyphrase: string;
  slug: string;
  /** Dopisek do tytułu w Google (nazwa serwisu). */
  suffix: string | null;
  now?: Date;
}

const sentenceCase = (text: string): string => text.charAt(0).toLocaleUpperCase() + text.slice(1);

function titlesFor(input: NameInput, intent: SearchIntent, phrase: string): string[] {
  const { lang, kind } = input;
  const start = sentenceCase(phrase);
  const endings = ENDINGS[lang][intent][kind];
  if (HOW_TO[lang].test.test(phrase)) {
    return [HOW_TO[lang].ending, endings[endings.length - 1]].map((end) => `${start}: ${end}`);
  }
  if (QUESTION[lang].test.test(phrase)) {
    return [`${start}?`, `${start}? ${QUESTION[lang].answer}`];
  }
  const year = String((input.now ?? new Date()).getFullYear());
  const own = contentWords(phrase, lang);
  return endings
    .filter((ending) => {
      if (ending.startsWith("[")) return true;
      if (ending.includes("{year}") && /\b(?:19|20)\d\d\b/.test(phrase)) return false;
      // „Cennik szkoleń: cena i zapisy" - druga część ma coś dodawać, nie powtarzać.
      return !contentWords(ending, lang).some((w) => own.some((o) => sameWord(w, o, lang)));
    })
    .map((ending) => `${start}: ${ending.replace("{year}", year)}`);
}

export function suggestName(input: NameInput): NameSuggestion {
  const { lang, suffix } = input;
  const phrase = input.keyphrase.trim().replace(/[?!.:\s]+$/, "");
  const intent = input.intent ?? inferIntent(phrase) ?? STAGE_INTENT[input.stage];
  const matcher = buildMatcher(lang, [phrase]);
  const slug = slugifyTaxonomy(
    contentWords(phrase, lang).slice(0, NORMS.slugWordsSuggested).join(" "),
  );
  const current = input.slug.replace(/[-_/]+/g, " ").trim();
  return {
    intent,
    titles: titlesFor(input, intent, phrase || PLACEHOLDER[lang]).map((title) => ({
      title,
      serpTitle: truncateToPx(
        applyTitleSuffix(title, suffix, false),
        SERP_TITLE_FONT_PX,
        SERP_TITLE_LIMIT_PX,
      ),
      fits: serpTitleMetric(title).grade !== "long",
    })),
    slug: slug || null,
    slugIsGood:
      matcher !== null &&
      input.slug.length <= NORMS.slugCharsMax &&
      current.split(" ").length <= NORMS.slugWordsMax &&
      (matches(matcher, current) || input.slug === slug),
  };
}
