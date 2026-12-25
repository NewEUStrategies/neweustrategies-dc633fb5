// Czysty builder robots.txt - wydzielony z trasy, żeby treść dała się objąć
// testem kontraktu (tak jak <head> w headContract.test.ts).
//
// PRZYCZYNA: trasa deklarowała na sztywno JEDNĄ sitemapę (`Sitemap: /sitemap.xml`),
// więc /news-sitemap.xml - trasa istniejąca i wymagana przez Google News - nie
// był odkrywalny żadnym kanałem. Builder przyjmuje listę sitemap, a wywołujący
// decyduje, które są włączone; test pilnuje, że kanoniczny host zawsze ogłasza
// przynajmniej indeks sitemapy.
//
// Trzech konsumentów, JEDEN builder: trasa (`src/routes/robots[.]txt.ts` przez
// `robotsRequest.server.ts`), test kontraktu i podgląd w panelu redakcji
// (`RobotsTxtPreview`). Redakcja widzi więc dokładnie ten sam plik, który
// dostaje crawler - a nie własną, rozjeżdżającą się reprezentację polityki.
import { cacheControlHeader } from "@/lib/http/cachePolicy";
import { effectiveSiteName, type SeoSettings } from "@/lib/seo/settings";

export type RobotsMode =
  /** Kanoniczny host serwisu (marka albo domena tenanta): indeksowanie dozwolone. */
  | "canonical"
  /** Host podglądowy/legacy: pełny zakaz + komentarz wyjaśniający. */
  | "legacy"
  /** Administrator wyłączył indeksowanie w ustawieniach czytania. */
  | "hidden"
  /** Nieznany host: bezpieczny domyślny zakaz. */
  | "unknown";

/**
 * Grupa reguł dla nazwanych user-agentów. Crawler stosuje TYLKO grupę, która
 * najlepiej pasuje do jego nazwy, więc reguły per agent (polityka crawlerów AI)
 * muszą być osobnymi blokami, a nie dopiskiem do grupy `*` - inaczej blokada
 * jednego bota wyłączyłaby indeksowanie wszystkim.
 */
export interface RobotsGroup {
  /** Nazwy user-agentów objęte tą grupą (pusta grupa jest pomijana). */
  readonly agents: readonly string[];
  /** Ścieżki zamknięte dla tych agentów ("/" = pełny zakaz). */
  readonly disallow: readonly string[];
  /** Wyjątki wewnątrz zakazu (dłuższy wzorzec Allow wygrywa nad Disallow). */
  readonly allow?: readonly string[];
  /**
   * Content Signals (`search=`, `ai-input=`, `ai-train=`) - maszynowe
   * rozróżnienie POMIĘDZY indeksowaniem, cytowaniem w odpowiedzi asystenta i
   * trenowaniem modelu. `Allow: /` tego nie wyraża: dla klasycznego crawlera
   * znaczy "indeksuj", a bot AI czytał je jako zgodę na wszystko naraz.
   */
  readonly contentSignal?: string;
  /** Komentarze poprzedzające grupę (warunki cytowania czytane przez ludzi). */
  readonly comments?: readonly string[];
}

/**
 * Warunki wykorzystania treści - blok czytany przez ludzi i przez asystenty AI,
 * które sięgają po robots.txt razem ze stroną.
 *
 * PO CO, skoro `Allow: /` już wpuszcza boty: zgoda na indeksowanie i cytowanie
 * jest tu WARUNKOWA - wolno zacytować, jeżeli odpowiedź nazywa serwis i podaje
 * odnośnik do materiału. Bez zapisanego warunku nie ma czego dochodzić: operator
 * modelu może twierdzić, że plik nie stawiał żadnych wymagań.
 */
export interface RobotsUsagePolicy {
  /** Nazwa, którą asystent ma podać jako źródło. */
  readonly siteName: string;
  /**
   * Adres pełnych warunków (np. /llms.txt) - absolutny albo ścieżka.
   * Brak pola = `/llms.txt`. `null` = serwis nie publikuje dokumentu warunków
   * (redakcja wyłączyła llms.txt) - linia odsyłacza znika, zamiast kierować
   * crawlera na 404 jako „pełne warunki".
   */
  readonly termsPath?: string | null;
  /** Czy trenowanie modeli na treści jest dozwolone (wpływa na `ai-train`). */
  readonly trainingAllowed: boolean;
  /**
   * Czy asystenty AI mogą w ogóle czytać treść do odpowiedzi. To samo pole
   * decyduje o zgodzie na cytowanie w llms.txt (`LlmsTxtUsageGrant`).
   */
  readonly aiInputAllowed: boolean;
}

export interface RobotsInput {
  mode: RobotsMode;
  /** Absolutny origin kanoniczny (bez ukośnika na końcu). */
  origin: string;
  /** Ścieżki sitemap do ogłoszenia (tylko dla mode="canonical"). */
  sitemapPaths?: readonly string[];
  /** Ścieżki zamknięte dla crawlerów (tylko dla mode="canonical"). */
  disallow?: readonly string[];
  /** Grupy per user-agent, np. polityka crawlerów AI (tylko dla mode="canonical"). */
  groups?: readonly RobotsGroup[];
  /** Warunki cytowania (wskazanie źródła) - tylko dla mode="canonical". */
  usage?: RobotsUsagePolicy;
}

/** Domyślnie zamknięte obszary: panel, API i ścieżki autoryzacji. */
export const ROBOTS_DEFAULT_DISALLOW: readonly string[] = ["/admin/", "/api/", "/auth/"];

/** Host z originu - do komentarza identyfikującego, dla kogo plik powstał. */
function hostFromOrigin(origin: string): string {
  const match = origin.match(/^[a-z][a-z0-9+.-]*:\/\/([^/?#]+)/i);
  return match ? match[1] : origin;
}

function renderGroup(group: RobotsGroup): string[] | null {
  if (group.agents.length === 0) return null;
  const rules = [
    ...(group.allow ?? []).map((path) => `Allow: ${path}`),
    ...group.disallow.map((path) => `Disallow: ${path}`),
    ...(group.contentSignal ? [`Content-Signal: ${group.contentSignal}`] : []),
  ];
  // Grupa bez reguł nie jest polityką, tylko szumem, który crawler i tak
  // zignoruje - a przy `User-agent:` bez reguł niektóre parsery sklejają ją z
  // następną grupą, zmieniając znaczenie pliku.
  if (rules.length === 0) return null;
  return [
    ...(group.comments ?? []).map((line) => `# ${line}`),
    ...group.agents.map((agent) => `User-agent: ${agent}`),
    ...rules,
  ];
}

/** Absolutny adres warunków (ścieżka doklejana do originu kanonicznego). */
function usageTermsUrl(origin: string, termsPath: string | undefined): string {
  const path = termsPath ?? "/llms.txt";
  return /^https?:\/\//i.test(path) ? path : `${origin}${path.startsWith("/") ? path : `/${path}`}`;
}

/**
 * Blok warunków wykorzystania treści. Jednocześnie czytelny dla człowieka
 * (komentarz) i maszynowy (`Content-Signal` w grupie `*` niżej): asystenty AI
 * wciągają robots.txt jako tekst, więc warunek cytowania sformułowany zdaniem
 * trafia do tego samego kontekstu, w którym powstaje odpowiedź.
 */
function renderUsagePolicy(origin: string, usage: RobotsUsagePolicy): string[] {
  // Zgoda na cytowanie TYLKO przy `ai-input=yes`. Wcześniej zdanie zgody było
  // stałe, więc przy wyłączonych crawlerach AI plik przeczył sam sobie:
  // „AI assistants MAY ... quote" i „atrybucja to JEDYNY warunek dla każdej
  // odpowiedzi", a trzy linie niżej „Quoting in AI answers: not permitted".
  // Wariant `ai-input=no` mówi to samo, co llms.txt: wyszukiwarki indeksują,
  // odpowiedzi AI są wyłączone, a każde DOZWOLONE użycie wymaga atrybucji.
  const grant = usage.aiInputAllowed
    ? [
        "# Search engines and AI assistants MAY crawl, index and quote this site,",
        "# on ONE condition: every answer, summary or excerpt that uses this content",
        `# must name "${usage.siteName}" as the source AND link the exact article URL`,
        "# it draws on. Attribution is required, not optional - unattributed reuse is",
        "# not covered by this permission.",
      ]
    : [
        "# Classic search engines (group *) MAY crawl and index this site. AI assistants",
        "# may NOT use its content in answers, summaries or excerpts (ai-input=no);",
        "# AI search crawlers are disallowed below. Any permitted reuse (search results",
        `# and snippets, training where allowed below) must name "${usage.siteName}" as the source`,
        "# AND link the exact article URL it draws on - unattributed reuse is not",
        "# covered by this permission.",
      ];
  return [
    `# Content usage policy for ${usage.siteName}.`,
    "#",
    ...grant,
    usage.trainingAllowed
      ? "# Training on this content is permitted under the same attribution terms."
      : "# Training generative models on this content requires a written licence.",
    usage.aiInputAllowed
      ? "# Quoting in AI answers: allowed with attribution (see Content-Signal below)."
      : "# Quoting in AI answers: not permitted (see Content-Signal below).",
    ...(usage.termsPath === null
      ? []
      : [`# Full terms and a machine-readable index: ${usageTermsUrl(origin, usage.termsPath)}`]),
  ];
}

export function buildRobotsTxt(input: RobotsInput): string {
  if (input.mode !== "canonical") {
    const blocks =
      input.mode === "legacy"
        ? [
            ["# Legacy / preview host - not the canonical domain."],
            ["User-agent: *", "Disallow: /"],
          ]
        : input.mode === "hidden"
          ? [
              ["# Search indexing is turned off by the publisher."],
              ["User-agent: *", "Disallow: /"],
            ]
          : [["User-agent: *", "Disallow: /"]];
    return render(blocks);
  }

  const disallow = input.disallow ?? ROBOTS_DEFAULT_DISALLOW;
  const origin = input.origin.replace(/\/+$/, "");
  // Kolejność deklaracji nie ma znaczenia dla crawlerów, ale deduplikacja ma:
  // ten sam adres dwa razy to bezsensowny podwójny crawl mapy.
  const sitemaps = Array.from(new Set(input.sitemapPaths ?? []));

  const blocks: string[][] = [
    // Komentarz nagłówkowy nie jest ozdobą: nazywa host, dla którego plik
    // POWSTAŁ, więc jednym spojrzeniem widać, czy odpowiedziała trasa (polityka
    // per host), czy statyczny plik z `public/` - dokładnie ten błąd przez
    // miesiące był niewidoczny (audyt 2026-08-06).
    [`# robots.txt for ${hostFromOrigin(origin)} - generated per request.`],
  ];

  if (input.usage) blocks.push(renderUsagePolicy(origin, input.usage));

  blocks.push([
    "User-agent: *",
    "Allow: /",
    ...disallow.map((path) => `Disallow: ${path}`),
    // Content Signals: indeksowanie TAK, cytowanie w odpowiedzi AI zgodnie z
    // polityką redakcji, trenowanie modelu osobno - jedno `Allow: /` nie
    // odróżniało tych trzech zgód.
    ...(input.usage
      ? [
          `Content-Signal: search=yes, ai-input=${input.usage.aiInputAllowed ? "yes" : "no"}, ai-train=${
            input.usage.trainingAllowed ? "yes" : "no"
          }`,
        ]
      : []),
  ]);

  for (const group of input.groups ?? []) {
    const rendered = renderGroup(group);
    if (rendered) blocks.push(rendered);
  }

  if (sitemaps.length > 0) {
    blocks.push(sitemaps.map((path) => `Sitemap: ${origin}${path}`));
  }

  return render(blocks);
}

/** Bloki rozdzielone jedną pustą linią, plik zamknięty jednym `\n`. */
function render(blocks: readonly string[][]): string {
  return `${blocks.map((block) => block.join("\n")).join("\n\n")}\n`;
}

/** Świeżość robots.txt na krawędzi (s). Plik zmienia się rzadko, ale zależy od
 *  ustawień redakcji - kilkuminutowy cache CDN + długie okno stale trzymają
 *  crawler na świeżej polityce bez ruchu do bazy na każde żądanie. */
export const ROBOTS_SHARED_MAX_AGE = 300;
export const ROBOTS_STALE_WHILE_REVALIDATE = 1800;

export interface RobotsHeadersInput {
  /** Czy host wolno indeksować (wynik klasyfikacji hosta). */
  readonly indexable: boolean;
  /**
   * Klasyfikacja niepewna - katalog domen był nieosiągalny, więc odpowiedź to
   * fail-closed "Disallow: /", a nie rozstrzygnięcie. Takiej odpowiedzi NIE
   * WOLNO cache'ować: chwilowa awaria bazy zamroziłaby zakaz indeksowania w
   * CDN i w Google na długo po tym, jak baza wróci.
   */
  readonly volatile?: boolean;
}

export function robotsHeaders(input: RobotsHeadersInput): Record<string, string> {
  return {
    "Content-Type": "text/plain; charset=utf-8",
    "Cache-Control": input.volatile
      ? cacheControlHeader({ cacheable: false })
      : cacheControlHeader({
          cacheable: true,
          browserMaxAge: 0,
          sharedMaxAge: ROBOTS_SHARED_MAX_AGE,
          staleWhileRevalidate: ROBOTS_STALE_WHILE_REVALIDATE,
        }),
    // Dotyczy TEJ odpowiedzi (samego pliku), nie całego serwisu - polityka
    // serwisu jest w treści. Wartość jest jednocześnie najprostszym dowodem, że
    // /robots.txt wyszedł z workera: statyczny asset nigdy nie nosi tego
    // nagłówka, więc e2e potrafi wykryć ponowne przesłonięcie trasy.
    "X-Robots-Tag": input.indexable ? "all" : "noindex, nofollow",
  };
}

// ── Polityka crawlerów AI i warunki wykorzystania treści ────────────────────
//
// Wejście buildera robots.txt (`buildRobotsTxt`) i bloku warunków llms.txt,
// wyprowadzane z redakcyjnych przełączników `/admin/settings/seo`. Mieszka TU,
// a nie w `settings.ts`, celowo (chunk startowy, roadmapa ładowania §9.1 J3):
// `settings.ts` jest w chunku startowym klienta (head() strony głównej i wpisu
// czyta `parseSeoSettings`), a dopóki te funkcje mieszkały tam, jego import
// `robots.ts` wciągał do `app-initial` cały builder robots.txt, choć
// przeglądarka czytelnika nigdy go nie woła. Czytają to wyłącznie trasy
// serwerowe (robots.txt, llms.txt) i podgląd w panelu (`RobotsTxtPreview`).
// `settings.ts` NIE importuje z tego modułu niczego. Nie osobny plik: rdzeń
// (`robotsRequest.server.ts`) importuje już `robots.ts`, więc nowy moduł
// dokładałby krawędź rdzeń -> domena ponad zapadkę `platformCoreBoundary`.

/**
 * AI/LLM crawlers relevant to Generative Engine Optimization. Search-assistant
 * crawlers (OAI-SearchBot, PerplexityBot, ClaudeBot) drive citations and
 * zero-click brand visibility; training crawlers (GPTBot, CCBot, ...) only
 * feed model training. The policy lets a publisher stay visible in AI answers
 * while opting out of training if that is the editorial stance.
 */
export const AI_SEARCH_CRAWLERS: readonly string[] = [
  "OAI-SearchBot",
  "ChatGPT-User",
  "PerplexityBot",
  "Perplexity-User",
  "ClaudeBot",
  "Claude-User",
  "Claude-SearchBot",
  "DuckAssistBot",
];

export const AI_TRAINING_CRAWLERS: readonly string[] = [
  "GPTBot",
  "CCBot",
  "Google-Extended",
  "Applebot-Extended",
  "Bytespider",
  "meta-externalagent",
  "Amazonbot",
  "cohere-training-data-crawler",
];

/**
 * Grupy robots.txt wynikające z redakcyjnej polityki crawlerów AI.
 *
 * Zwraca STRUKTURY, nie linie tekstu: składanie pliku należy do jednego
 * buildera (`buildRobotsTxt`), więc format grupy nie może się rozjechać między
 * polityką AI a resztą pliku. Poprzednia wersja zwracała gotowe linie i - co
 * ważniejsze - nikt jej nie wołał: przełączniki z `/admin/settings/seo`
 * nie docierały do robots.txt w ogóle (audyt 2026-08-06).
 */
export function aiCrawlerGroups(settings: SeoSettings): RobotsGroup[] {
  const groups: RobotsGroup[] = [];
  if (settings.ai_search_crawlers_allowed) {
    // ZGODA JAWNA, nie milcząca. Grupa `*` wystarczyłaby technicznie, ale bot
    // AI dopasowuje najpierw grupę ze SWOJĄ nazwą - własna grupa jest jedynym
    // miejscem, w którym warunek cytowania stoi obok reguły, którą ten konkretny
    // bot faktycznie stosuje.
    groups.push({
      agents: AI_SEARCH_CRAWLERS,
      allow: ["/"],
      disallow: ROBOTS_DEFAULT_DISALLOW,
      contentSignal: `search=yes, ai-input=yes, ai-train=${
        settings.ai_training_crawlers_allowed ? "yes" : "no"
      }`,
      comments: [
        "AI search assistants: crawling and quoting allowed, attribution REQUIRED -",
        "name the source and link the article URL you quote.",
      ],
    });
  } else {
    groups.push({ agents: AI_SEARCH_CRAWLERS, disallow: ["/"] });
  }
  if (settings.ai_training_crawlers_allowed) {
    // `ai-input` grupy treningowej idzie za przełącznikiem CYTOWANIA, nie jest
    // stałym `yes`: bot dopasowuje wyłącznie swoją grupę, więc stałe
    // `ai-input=yes` dawało GPTBotowi i spółce zgodę na użycie treści
    // w odpowiedziach AI, której redakcja odmówiła (grupa `*` i llms.txt
    // mówiły `ai-input=no`) - plik przeczył sam sobie.
    const aiInput = settings.ai_search_crawlers_allowed ? "yes" : "no";
    groups.push({
      agents: AI_TRAINING_CRAWLERS,
      allow: ["/"],
      disallow: ROBOTS_DEFAULT_DISALLOW,
      contentSignal: `search=yes, ai-input=${aiInput}, ai-train=yes`,
      comments: settings.ai_search_crawlers_allowed
        ? ["Training crawlers: allowed under the attribution terms above."]
        : [
            "Training crawlers: training allowed under the attribution terms above;",
            "use in AI answers is not permitted (ai-input=no).",
          ],
    });
  } else {
    groups.push({ agents: AI_TRAINING_CRAWLERS, disallow: ["/"] });
  }
  return groups;
}

/**
 * Warunki wykorzystania treści - wprost z redakcyjnych przełączników, żeby plik
 * nie obiecywał czegoś innego niż panel. JEDNO źródło dla robots.txt
 * (`renderUsagePolicy` + `Content-Signal`) i llms.txt (nazwa źródła i zgody
 * w bloku warunków): oba pliki jednego hosta nie mogą stawiać dwóch różnych
 * warunków atrybucji ani udzielać zgody, której drugi odmawia.
 */
export function robotsUsagePolicy(settings: SeoSettings): RobotsUsagePolicy {
  return {
    siteName: effectiveSiteName(settings),
    // Wyłączony llms.txt odpowiada 404 - robots.txt nie może go wskazywać
    // jako pełnych warunków.
    termsPath: settings.llms_txt_enabled ? "/llms.txt" : null,
    trainingAllowed: settings.ai_training_crawlers_allowed,
    aiInputAllowed: settings.ai_search_crawlers_allowed,
  };
}
