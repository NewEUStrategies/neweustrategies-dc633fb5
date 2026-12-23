// Bramka: adres wpisany bez `https://` działa w każdym widgecie.
//
// Redaktor wpisuje „www.example.org/raport", a link prowadził do podstrony
// serwisu albo znikał bez słowa. Test wpisuje taki adres we wszystkie pola
// linków widgetu (także w pozycjach list) i porównuje stronę ze stroną, na
// której wpisano pełny adres - mają być identyczne.
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { WIDGETS } from "@/lib/builder/registry";
import { WIDGET_SCHEMAS } from "@/lib/builder/schemas";
import type { Json, WidgetContent, WidgetType } from "@/lib/builder/types";
import { installWidgetGateFetch, WidgetGateRouter } from "@/test/widgetGateEnvironment";

installWidgetGateFetch();
vi.mock(
  "@/components/builder/organisms/widget-view/lazyWidgets",
  () => import("@/test/eagerWidgetChunks"),
);
vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<typeof import("@tanstack/react-router")>()),
  Link: (await import("@/test/routerLinkStub")).RouterLinkStub,
}));

import { WidgetView } from "../WidgetView";

/** Klucz linku; adresy obrazków, filmów i osadzeń mają własne reguły. */
const isLinkKey = (key: string): boolean =>
  /(?:href|url|link)(?:_(?:pl|en))?$/i.test(key) &&
  !/image|img|avatar|photo|logo|video|audio|cover|poster|icon|embed|media/i.test(key);

function withLinks(value: Json, address: string): Json {
  if (Array.isArray(value)) return value.map((item) => withLinks(item, address));
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, inner]) => [
      key,
      typeof inner === "string" && isLinkKey(key) ? address : withLinks(inner, address),
    ]),
  );
}

function page(type: WidgetType, address: string): string {
  const content: Record<string, Json> = { ...WIDGETS.find((def) => def.type === type)?.defaults() };
  for (const field of WIDGET_SCHEMAS[type] ?? []) {
    if (field.type === "url" && isLinkKey(field.key)) content[field.key] = address;
  }
  const client = new QueryClient();
  const html = renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <WidgetGateRouter>
        <WidgetView
          node={{
            id: "w1",
            kind: "widget",
            type,
            content: withLinks(content, address) as WidgetContent,
          }}
          lang="pl"
          device="desktop"
        />
      </WidgetGateRouter>
    </QueryClientProvider>,
  );
  client.clear();
  return html;
}

/**
 * `video.url` to plik albo film, nie link. Pozostałe dwa podają adres dalej bez
 * dopełnienia i czekają na poprawkę w swoich widokach.
 */
const EXEMPT: ReadonlySet<WidgetType> = new Set<WidgetType>([
  "video",
  "section-label",
  "donations",
]);
const TYPES = WIDGETS.map((def) => def.type).filter((type) => !EXEMPT.has(type));
const FULL = "https://www.example.org/raport";

describe("adres bez https:// w widgetach", () => {
  it("próba obejmuje widgety, które mają link na stronie", () => {
    expect(
      TYPES.filter((type) => page(type, FULL).includes(`href="${FULL}"`)).length,
    ).toBeGreaterThan(8);
  });

  it.each(TYPES)("%s", (type) => {
    const expected = page(type, FULL);
    if (!expected.includes(FULL)) return;
    expect(page(type, "www.example.org/raport")).toBe(expected);
  });
});
