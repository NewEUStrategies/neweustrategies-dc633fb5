// BRAMKA OPCJI BLOKU: każde pole lewego panelu zmienia stronę, a panel pokazuje
// tę wartość domyślną, którą strona przyjmuje, gdy pola nie ma w dokumencie.
//
// Odpowiednik `settingsFidelity.gate` z CMS Elementor, ale mierzy SKUTEK, a nie
// odczyt klucza: porównuje HTML serwera (`BlockView` po `prefetchBlockQueries`,
// czyli tą samą drogą co strona) razem z zapytaniami do bazy, bo liczba wpisów
// i kategoria są widoczne w zapytaniu, a nie w znacznikach.
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prerender } from "react-dom/static";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BlockView } from "@/components/blocks/renderer";
import { CurrentPostProvider, type CurrentPostCtx } from "@/lib/content-model/postContext";
import { prefetchBlockQueries } from "@/lib/blocks/prefetch";
import { BLOCK_SPECS, IMPLEMENTED_BLOCKS } from "@/lib/blocks/registry";
import type { BlockType, Json } from "@/lib/blocks/types";
import {
  newsletterInlineSettingsQueryOptions,
  type NewsletterInlineSettings,
} from "@/hooks/useNewsletterSettings";
import { WidgetGateRouter } from "@/test/widgetGateEnvironment";
import type { BlockData } from "../blockFields";
import { BLOCK_FIELDS } from "../blockForms";
import { customFields, fieldCases, filledData, type FieldCase } from "./blockFieldCases";

const calls = vi.hoisted((): unknown[][] => []);

vi.mock("@/integrations/supabase/client", async () => {
  const stub = await import("@/test/widgetDataStub");
  const profile = { linkedin_url: "https://example.org/linkedin" };
  const UNIVERSAL_ROW = { ...stub.UNIVERSAL_ROW, ...profile };
  const UNIVERSAL_ROWS = stub.UNIVERSAL_ROWS.map((row) => ({ ...row, ...profile }));
  const query = (table: string): unknown =>
    new Proxy(
      {},
      {
        get(_target, method: string) {
          if (method === "then") {
            return (resolve: (value: unknown) => unknown) =>
              Promise.resolve(
                resolve({ data: UNIVERSAL_ROWS, error: null, count: UNIVERSAL_ROWS.length }),
              );
          }
          return (...args: unknown[]) => {
            calls.push([table, method, ...args]);
            return method === "single" || method === "maybeSingle"
              ? Promise.resolve({ data: UNIVERSAL_ROW, error: null })
              : query(table);
          };
        },
      },
    );
  return {
    supabase: {
      from: (table: string) => query(table),
      rpc: (name: string, args: unknown) => {
        calls.push([name, args]);
        return Promise.resolve({ data: UNIVERSAL_ROWS, error: null });
      },
      auth: {
        getSession: async () => ({ data: { session: null }, error: null }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
      },
    },
  };
});

vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  Link: (await import("@/test/routerLinkStub")).RouterLinkStub,
}));

vi.mock("@/lib/menus/menu.functions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/menus/menu.functions")>()),
  getMenuWithItems: async ({ data }: { data: { key: string } }) => ({
    id: data.key,
    key: data.key,
    name: `Menu ${data.key}`,
    items: [{ id: "item", position: 0, item_type: "custom", label_pl: "Pozycja", href: "/o-nas" }],
  }),
}));

const POST: CurrentPostCtx = {
  kind: "post",
  id: "gate-post",
  slug: "gate-post",
  title_pl: "Wpis bramki",
  excerpt_pl: "Zajawka bramki.",
  coverUrl: "https://example.org/gate-cover.jpg",
  publishedAt: "2026-01-02T10:00:00.000Z",
  updatedAt: "2026-01-03T10:00:00.000Z",
  readingTimeMin: 7,
  viewCount: 42,
  author: {
    id: "gate-author",
    name: "Autorka Bramki",
    slug: "autorka",
    bio_pl: "Biogram.",
    avatarUrl: "https://example.org/gate-avatar.jpg",
    linkedinUrl: "https://example.org/linkedin",
  },
  categories: [{ slug: "gate-cat", name: "Kategoria" }],
  tags: [{ slug: "gate-tag", name: "Tag" }],
  breadcrumbs: [{ label: "Start", href: "/" }, { label: "Wpis" }],
};

const SITE = {
  name: "Serwis bramki",
  tagline: "Hasło bramki",
  logo_url: "https://example.org/gate-logo.png",
};

const NEWSLETTER: NewsletterInlineSettings = {
  enabled: true,
  mode: "inline",
  inline_doc: null,
  heading_pl: "Newsletter",
  heading_en: "Newsletter",
  description_pl: "Opis newslettera",
  description_en: "Newsletter description",
  policy_html_pl: "",
  policy_html_en: "",
  success_message_pl: "",
  success_message_en: "",
  field_labels: [],
};

/** To, co strona robi z danymi bloku: HTML serwera i zapytania do bazy. */
async function page(type: BlockType, data: BlockData): Promise<string> {
  calls.length = 0;
  const block = { id: "gate-block", type, data };
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(["site_settings_public", "all"], { general: SITE });
  client.setQueryData(newsletterInlineSettingsQueryOptions().queryKey, NEWSLETTER);
  await prefetchBlockQueries(client, { version: 1, blocks: [block] }, "pl", {
    postId: POST.id,
    publishedAt: POST.publishedAt,
    authorId: POST.author?.id,
    categorySlugs: ["gate-cat"],
    tagSlugs: ["gate-tag"],
  });
  const { prelude } = await prerender(
    <WidgetGateRouter>
      <QueryClientProvider client={client}>
        <CurrentPostProvider value={POST}>
          <BlockView
            block={block}
            fnHtml={new Map()}
            lang="pl"
            postId={POST.id}
            allBlocks={[
              block,
              { id: "h2", type: "heading", data: { level: 2, text: "Drugi" } },
              { id: "h3", type: "heading", data: { level: 3, text: "Trzeci" } },
              { id: "h4", type: "heading", data: { level: 4, text: "Czwarty" } },
            ]}
          />
          {type === "heading" ? (
            <BlockView
              block={TOC}
              fnHtml={new Map()}
              lang="pl"
              postId={POST.id}
              allBlocks={[block]}
            />
          ) : null}
        </CurrentPostProvider>
      </QueryClientProvider>
    </WidgetGateRouter>,
  );
  const html = await new Response(prelude).text();
  return `${html}\n${JSON.stringify(calls)}`;
}

/** Źródło w oknie przypisu: opis bibliograficzny, daty, wiarygodność i link. */
const SOURCE_FIELDS = [
  "accessed",
  "author",
  "container",
  "published",
  "publisher",
  "reliability",
  "title",
  "url",
];
/** Objaśnienie wskaźnika w dymku. */
const METRIC_FIELDS = ["caution", "expansion", "formula", "levers", "measures", "reading"];
const inFile = (names: readonly string[], prefix: string, file: string) =>
  Object.fromEntries(names.map((name) => [`${prefix}${name}`, file]));

/**
 * Pola, których skutku nie widać w HTML serwera, bo działają dopiero po
 * kliknięciu, po zalogowaniu albo w czasie - z plikiem testu, który je sprawdza.
 */
const CLIENT_ONLY: Record<string, string> = {
  ...inFile(SOURCE_FIELDS, "chart.sources[].", "../../charts/__tests__/chartSystem"),
  ...inFile(SOURCE_FIELDS, "data-map.sources[].", "../../charts/__tests__/chartSystem"),
  ...inFile(METRIC_FIELDS, "chart.metric.", "../../charts/__tests__/chartHonesty"),
  "chart.animate": "../../charts/__tests__/entryAnimation",
  "chart.band.sourceId": "../../charts/__tests__/chartSystem",
  "chart.direction": "../../charts/__tests__/chartSystem",
  "data-map.animate": "../../charts/__tests__/entryAnimation",
  "post-date.format=relative": "contextPostBlockViews",
  "accordion.allowMultiple": "interactiveViews",
  "contact-form.successMessage": "marketingContactFormView",
  "countdown.targetAt": "countdownMotionGate",
  "countdown.expiredText": "blockViewsDataA11y",
  "image-carousel.autoplay": "marketingSectionViews",
  "image-carousel.interval": "marketingSectionViews",
  "link-preview.items[].imageSrc": "linkingContentBlockViews",
  "liveblog.autoRefresh": "liveBlogBlock",
  "login-form.redirectTo": "authFormBlocks",
  "loginout.showAvatar": "foxizExtraViews",
  "lost-password-form.redirectTo": "authFormBlocks",
  "register-form.redirectTo": "authFormBlocks",
  "reset-password-form.minLength": "authFormBlocks",
  "reset-password-form.redirectTo": "authFormBlocks",
  "reset-password-form.showPasswordConfirm": "authFormBlocks",
  "reset-password-form.showShowPassword": "authFormBlocks",
  "reset-password-form.submitLabel_{lang}": "authFormBlocks",
  "stats-counter.duration": "presentationViews",
  "video-hero.autoplay": "conversionViews",
};

/** Kontrolki, których nie opisuje lista pól - z plikiem testu, który je sprawdza. */
const CUSTOM_CONTROLS: Record<string, string> = {
  "chart.series": "chartForm",
  "chart.seriesColors": "chartForm",
  "data-map.focusCountries": "dataMapForm",
  "data-map.scheme": "dataMapForm",
  "data-map.values": "dataMapForm",
  "register-form.askedFields": "registrationFields",
};

/** Opcja „wybierz za mnie" wygląda jak ta, którą strona właśnie wybiera sama. */
const AUTOMATIC: ReadonlySet<string> = new Set(["chart.accentCategory"]);

/** Bloki, których opcję widać w innym bloku: nagłówek w spisie treści. */
const TOC = { id: "toc", type: "toc", data: { title: "Spis" } } as const;

const short = (value: Json) => JSON.stringify(value)?.slice(0, 60);

async function checkEffect(type: BlockType, { name, field, current, variants, put }: FieldCase) {
  const before = await page(type, put(current));
  const seen = new Map([[before, short(current)]]);
  const dead: string[] = [];
  for (const value of variants) {
    if (Object.hasOwn(CLIENT_ONLY, `${name}=${value}`)) continue;
    const after = await page(type, put(value));
    const twin = seen.get(after);
    const picked = AUTOMATIC.has(name) && twin === short(current);
    if (twin !== undefined && !picked) dead.push(`${name}: ${short(value)} wygląda jak ${twin}`);
    seen.set(after, short(value));
  }
  const fallback = "default" in field ? (field.default as Json | undefined) : undefined;
  if (
    fallback !== undefined &&
    (await page(type, put(undefined))) !== (await page(type, put(fallback)))
  ) {
    dead.push(`${name}: strona ma inną wartość domyślną niż panel (${short(fallback)})`);
  }
  return dead;
}

/**
 * Czy drugi wiersz tekstu z pola wielowierszowego zaczyna na stronie nowy
 * wiersz: osobny element, `<br>` albo CSS, który zachowuje znak nowej linii.
 */
function keepsLines(html: string, [first, second]: readonly [string, string]): boolean {
  const root = new DOMParser().parseFromString(html, "text/html").body;
  for (const hidden of root.querySelectorAll("script, style")) hidden.remove();
  const drawn = [...root.querySelectorAll("*")].filter((element) =>
    // Jeden węzeł tekstowy z obydwoma wierszami; w atrybucie (opis obrazu,
    // adres udostępnienia) i w osobnych elementach nie ma czego sklejać.
    [...element.childNodes].some(
      ({ nodeType, textContent }) =>
        nodeType === Node.TEXT_NODE && textContent?.includes(first) && textContent.includes(second),
    ),
  );
  return drawn.every((element) => element.closest(MULTILINE));
}
const MULTILINE = "pre, textarea, [class*='whitespace-pre']";
const LINES = ["Wiersz pierwszy", "Wiersz drugi"] as const;

async function checkLines(type: BlockType, { name, field, put }: FieldCase): Promise<string[]> {
  if (field.type !== "textarea" || field.mono) return [];
  const html = await page(type, put(LINES.join("\n")));
  return keepsLines(html, LINES) ? [] : [`${name}: podział wierszy ginie na stronie`];
}

/** Pola wielowierszowe, które redaktor pisze wprost na kanwie. */
const CANVAS_TEXT: readonly (readonly [BlockType, string])[] = [
  ["quote", "text"],
  ["pullquote", "text"],
  ["callout", "text"],
];

const TYPES = Object.keys(BLOCK_FIELDS) as BlockType[];

/** Bloki, które od razu po wstawieniu mają co pokazać: dane serwisu, wpisu albo formularz. */
const READY_AT_ONCE: ReadonlySet<BlockType> = new Set<BlockType>([
  "archives",
  "author-bio",
  "breadcrumbs",
  "calendar",
  "categories-list",
  "contact-form",
  "latest-posts",
  "liveblog",
  "login-form",
  "loginout",
  "lost-password-form",
  "map",
  "more-posts",
  "navigation",
  "newsletter",
  "post-author",
  "post-date",
  "post-excerpt",
  "post-navigation-link",
  "post-rating",
  "post-stats",
  "post-terms",
  "post-title",
  "post-views",
  "query-loop",
  "reading-time",
  "register-form",
  "related-posts",
  "reset-password-form",
  "search",
  "share-buttons",
  "site-tagline",
  "site-title",
  "tag-cloud",
  "toc",
]);

/** Nowy wykres i nowa mapa startują z danymi przykładowymi, a panel o tym ostrzega. */
const SAMPLE_DATA: ReadonlySet<BlockType> = new Set<BlockType>(["chart", "data-map"]);

/** Sam HTML strony, bez zapytań do bazy. */
const html = async (type: BlockType, data: BlockData) => {
  const raw = await page(type, data);
  return raw.slice(0, raw.lastIndexOf("\n"));
};

const text = (markup: string) => {
  const box = document.createElement("div");
  box.innerHTML = markup;
  return box.textContent?.trim();
};

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("każda opcja bloku działa na stronie", () => {
  it.each(Object.entries(CLIENT_ONLY))("%s ma własny test", (name, file) => {
    const source = readFileSync(`src/components/blocks/__tests__/${file}.test.tsx`, "utf8");
    expect(source).toContain(name.replace(/^.*[.=]/, "").replace("{lang}", ""));
  });

  it("kontrolki spoza listy pól mają własny test", () => {
    expect(TYPES.flatMap(customFields).sort()).toEqual(Object.keys(CUSTOM_CONTROLS).sort());
    for (const [name, file] of Object.entries(CUSTOM_CONTROLS)) {
      const path = `src/components/admin/blocks/options/__tests__/${file}.test.tsx`;
      expect(readFileSync(path, "utf8")).toContain(name.replace(/^.*[.]/, ""));
    }
  });

  it.each(TYPES)("%s", async (type) => {
    const problems: string[] = [];
    for (const item of fieldCases(type)) {
      if (Object.hasOwn(CLIENT_ONLY, item.name)) continue;
      problems.push(...(await checkEffect(type, item)));
    }
    expect(problems).toEqual([]);
  });
});

describe("tekst w kilku wierszach zostaje w kilku wierszach", () => {
  const multiline = TYPES.filter((type) =>
    fieldCases(type).some(({ field }) => field.type === "textarea" && !field.mono),
  );

  it.each(multiline)("%s", async (type) => {
    const problems: string[] = [];
    for (const item of fieldCases(type)) problems.push(...(await checkLines(type, item)));
    expect(problems).toEqual([]);
  });

  it.each(CANVAS_TEXT)("%s.%s - tekst pisany na kanwie", async (type, key) => {
    const data = { ...filledData(type), [key]: LINES.join("\n") };
    expect(keepsLines(await html(type, data), LINES)).toBe(true);
  });
});

describe("nowy blok", () => {
  const blank = IMPLEMENTED_BLOCKS.filter(
    (type) => !READY_AT_ONCE.has(type) && !SAMPLE_DATA.has(type),
  );

  it.each(blank)("%s: przed wypełnieniem nie publikuje żadnego tekstu", async (type) => {
    expect(text(await html(type, BLOCK_SPECS[type].create().data))).toBe("");
  });

  it.each([...READY_AT_ONCE])("%s: od razu pokazuje dane strony", async (type) => {
    expect(text(await html(type, BLOCK_SPECS[type].create().data))).not.toBe("");
  });
});

describe("adresy w blokach", () => {
  const links = TYPES.flatMap((type) =>
    fieldCases(type)
      .filter(({ field, name }) => field.type === "link" && !Object.hasOwn(CLIENT_ONLY, name))
      .map(({ name, put }) => ({ name, type, put })),
  );

  it.each(links)("$name: niebezpieczny adres nie trafia na stronę", async ({ type, put }) => {
    for (const address of ["javascript:alert(1)", "data:text/html,x", "vbscript:x"]) {
      expect(await html(type, put(address))).not.toContain(address);
    }
  });

  it.each(links)(
    "$name: adres bez „https://” prowadzi do wpisanej strony",
    async ({ type, put }) => {
      expect(await html(type, put("example.org/x"))).toContain('href="https://example.org/x"');
    },
  );
});
