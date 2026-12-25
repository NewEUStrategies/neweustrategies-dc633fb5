// Zakładka „Ocena" w edytorze: poprawki trafiają w pisany tekst, a serwer
// dostaje jego bieżącą wersję, nie zapisaną.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import i18n from "@/lib/i18n";
import { renderWithQueryClient } from "@/test/renderWithQueryClient";
import type { HtmlEdit } from "@/lib/content/editText";
import { EMPTY_TARGETS } from "@/lib/seo/contentAnalysis/targets";
import type { ContentLinks } from "@/lib/server/linkReport.server";
import type { AnalyzedContent } from "../useContentAnalysis";

const h = vi.hoisted(() => ({
  links: null as ContentLinks | null,
  asked: [] as Array<Record<string, unknown>>,
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

vi.mock("../useContentTargets", () => ({
  useContentTargets: () => ({
    targets: EMPTY_TARGETS,
    state: "idle",
    change: () => {},
    retry: () => {},
  }),
  useKeyphraseUsage: () => [],
}));
vi.mock("../useScoreHistory", () => ({ useScoreHistory: () => null }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc: () => Promise.resolve({ data: "analizy", error: null }) },
}));
vi.mock("@/lib/useSiteSetting", () => ({
  useSiteSetting: <T extends object>(_key: string, defaults: T): T => defaults,
}));
vi.mock("@/lib/seo/useTenantPublicOrigin", () => ({
  useTenantPublicOrigin: () => "https://example.com",
}));
vi.mock("@/lib/tenant", () => ({ useCurrentTenantId: () => "t-1" }));
vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useServerFn: (fn: unknown) => fn,
}));
vi.mock("@/lib/seo/contentLinks.functions", () => ({
  getContentLinks: ({ data }: { data: Record<string, unknown> }) => {
    h.asked.push(data);
    return Promise.resolve(h.links);
  },
}));
vi.mock("@/components/admin/seo/InternalLinkSuggestions", () => ({
  InternalLinkSuggestions: () => null,
}));
vi.mock("@/components/admin/seo/link-map/EditorLink", () => ({
  EditorLink: ({ item }: { item: { slug: string } }) => <a href="/x">{item.slug}</a>,
}));
vi.mock("sonner", () => ({ toast: h.toast }));

const { ContentReview } = await import("../ContentReview");
const { loadAnalysisCopy } = await import("@/lib/seo/contentAnalysis/loadCopy");
await loadAnalysisCopy("pl");

const TEXT =
  '<p>Raport opisuje <a href="/stary">budżet Unii</a> oraz politykę spójności w regionach.</p>';

const content = (html: string): AnalyzedContent => ({
  entity: { kind: "post", id: "p-1" },
  slug: "raport",
  pathSourcePageId: "blog",
  noindex: false,
  title: { pl: "Raport o budżecie", en: null },
  excerpt: { pl: null, en: null },
  seoTitle: { pl: null, en: null },
  seoDescription: { pl: null, en: null },
  content: {
    pl: { html, blocks: null, builder: null },
    en: { html: null, blocks: null, builder: null },
  },
  takeaways: { pl: [], en: [] },
  authorCount: 1,
  published: true,
  publishedAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
  saved: true,
});

/** Atrapa pola edytora: ta sama umowa, co w edytorach bloków i układu. */
function mount({ editable = true, html = TEXT } = {}) {
  const state = { html };
  const showText = vi.fn(() => Promise.resolve(false));
  const editText = (edit: HtmlEdit) => {
    const next = edit(state.html);
    if (next !== null) state.html = next;
    return next !== null;
  };
  renderWithQueryClient(
    <ContentReview
      {...content(html)}
      frame={{ lang: "pl", showText, editText: editable ? editText : null }}
    />,
  );
  return { state, showText };
}

beforeEach(async () => {
  await i18n.changeLanguage("pl");
  h.asked = [];
  h.toast.success.mockReset();
  h.toast.error.mockReset();
  h.toast.info.mockReset();
  h.links = {
    inbound: [],
    inMenu: false,
    issues: [{ href: "/stary", status: "redirect", moved: "/analizy/budzet" }],
    opportunities: [
      {
        key: "post/x",
        title: { pl: "Spójność", en: "" },
        path: "/analizy/spojnosc",
        anchor: "politykę spójności",
        pillar: true,
        inbound: 0,
      },
    ],
  } as unknown as ContentLinks;
});

describe("ContentReview", () => {
  it("poprawia przekierowujący adres bez zmiany tekstu linku", async () => {
    const { state } = mount();
    fireEvent.click(await screen.findByRole("button", { name: "Popraw adres" }));
    expect(state.html).toContain('<a href="/analizy/budzet">budżet Unii</a>');
    expect(h.toast.success).toHaveBeenCalledTimes(1);
  });

  it("wstawia link na słowach, które już stoją w tekście", async () => {
    const { state } = mount();
    fireEvent.click(await screen.findByRole("button", { name: "Wstaw link do: Spójność" }));
    expect(state.html).toContain('<a href="/analizy/spojnosc">politykę spójności</a>');
    expect(state.html).toContain("Raport opisuje");
  });

  it("wysyła serwerowi linki i zdania pisanej wersji", async () => {
    mount();
    await waitFor(() => expect(h.asked.length).toBeGreaterThan(0));
    expect(h.asked[0]).toMatchObject({ kind: "post", id: "p-1", lang: "pl", hrefs: ["/stary"] });
    expect((h.asked[0].texts as string[]).join(" ")).toContain("politykę spójności");
  });

  it("w Markdownie pokazuje miejsca, ale nie podmienia składni", async () => {
    mount({ editable: false });
    expect(await screen.findByText("„politykę spójności”")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Wstaw link|Popraw adres/ })).toBeNull();
  });

  it("fragment, którego nie ma na kanwie, kończy się wyjaśnieniem", async () => {
    const { showText } = mount();
    const offer = (await screen.findByText("„politykę spójności”")).closest("li") as HTMLElement;
    fireEvent.click(within(offer).getByRole("button", { name: /politykę spójności/ }));
    expect(showText).toHaveBeenCalledWith("politykę spójności");
    await waitFor(() => expect(h.toast.info).toHaveBeenCalledTimes(1));
  });
});
