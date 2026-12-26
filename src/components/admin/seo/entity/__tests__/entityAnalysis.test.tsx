// Analiza treści dla encji spoza wpisów i stron: ten sam silnik i ten sam cel,
// ale bez części, których baza dla niej nie prowadzi. Do tego okno z listy.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import i18n from "@/lib/i18n";
import "@/lib/i18n-admin-core";
import { renderWithQueryClient } from "@/test/renderWithQueryClient";
import type { EntitySeoCardProps } from "../EntitySeoCard";

const h = vi.hoisted(() => ({
  /** Kolejne odczyty: tabela i filtry. */
  asked: [] as string[],
  leave: true,
  card: null as EntitySeoCardProps | null,
}));

const NAMES: Record<string, object> = {
  events: { title_pl: "Szczyt", title_en: "Summit" },
  categories: { name_pl: "Energia", name_en: "" },
  programs: { name_pl: "Program", name_en: "Program EN" },
  author_profiles: { user_id: "u-1" },
  profiles: { display_name: "Anna Nowak" },
};
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => {
      const query = {
        select: () => query,
        neq: () => query,
        ilike: () => query,
        eq: (column: string, value: string) => {
          h.asked.push(`${table}.${column}=${value}`);
          return query;
        },
        in: (_column: string, ids: string[]) => {
          h.asked.push(`${table}:${ids.join()}`);
          return Promise.resolve({ data: [NAMES[table]], error: null });
        },
        limit: () => Promise.resolve({ data: [], error: null }),
        maybeSingle: () =>
          Promise.resolve({
            data: {
              keyphrase_pl: "energia",
              keyphrase_en: null,
              synonyms_pl: [],
              synonyms_en: [],
              funnel_stage: null,
              search_intent: null,
              pillar: false,
            },
            error: null,
          }),
      };
      return query;
    },
  },
}));
vi.mock("@/lib/tenant", () => ({ useCurrentTenantId: () => "t-1" }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ isAdmin: false }) }));
vi.mock("@/lib/useSiteSetting", () => ({
  useSiteSetting: <T extends object>(_key: string, defaults: T): T => defaults,
}));
vi.mock("@/lib/seo/useTenantPublicOrigin", () => ({
  useTenantPublicOrigin: () => "https://example.com",
}));
vi.mock("@/lib/seo/contentMeasurements", () => ({
  contentScoresKey: () => ["content-scores"],
  fetchPreviousScore: () => {
    h.asked.push("content_scores");
    return Promise.resolve(null);
  },
  saveScores: () => {
    h.asked.push("content_scores zapis");
    return Promise.resolve();
  },
}));
vi.mock("@/lib/unsavedChanges", () => ({
  requestLeaveConfirmation: () => Promise.resolve(h.leave),
}));
vi.mock("../EntitySeoCard", () => ({
  default: (props: EntitySeoCardProps) => {
    h.card = props;
    return <p>karta</p>;
  },
}));

const { ContentAnalysisPanel } =
  await import("@/components/admin/seo/content-analysis/ContentAnalysisPanel");
const { entityTitles } = await import("@/components/admin/seo/content-analysis/entityTitles");
const { loadAnalysisCopy } = await import("@/lib/seo/contentAnalysis/loadCopy");
await loadAnalysisCopy("pl");
const { EntitySeoButton } = await import("../EntitySeo");

const both = <T,>(value: T) => ({ pl: value, en: value });

beforeEach(async () => {
  Object.assign(h, { asked: [], leave: true, card: null });
  await i18n.changeLanguage("pl");
});

describe("analiza encji", () => {
  const mount = () =>
    renderWithQueryClient(
      <ContentAnalysisPanel
        entity={{ kind: "page", id: "k-1" }}
        target={{ type: "category", path: "category/energia" }}
        slug="energia"
        pathSourcePageId={null}
        noindex={false}
        title={both("Energia")}
        excerpt={both(null)}
        seoTitle={both("Energia - kategoria")}
        seoDescription={both("Opis")}
        content={both({ html: "<p>Energia w Unii.</p>", blocks: null, builder: null })}
        takeaways={both(null)}
        published
        publishedAt="2026-01-01T00:00:00Z"
        updatedAt="2026-01-02T00:00:00Z"
        saved
      />,
    );

  it("cel zapisuje się pod typem encji, a historia ocen w ogóle nie jest pytana", async () => {
    mount();
    expect(await screen.findByDisplayValue("energia")).toBeInTheDocument();
    expect(h.asked).toEqual([
      "content_seo_targets.entity_type=category",
      "content_seo_targets.entity_id=k-1",
    ]);
  });

  it("nie ma widoku wyników w Google - te dane czytamy tylko dla wpisów i stron", async () => {
    mount();
    await screen.findByDisplayValue("energia");
    const views = screen.getAllByRole("tab").map((tab) => tab.textContent);
    expect(views).toContain("Wszystkie reguły");
    expect(views).not.toContain("Wyniki w Google");
  });

  it("ta sama fraza w innych encjach jest wskazana po nazwie w języku analizy", async () => {
    const rows = ["event", "category", "program", "author"].map((entity_type, i) => ({
      entity_type,
      entity_id: `id-${i}`,
    }));
    expect(await entityTitles(rows, "pl")).toEqual(["Szczyt", "Energia", "Program", "Anna Nowak"]);
    // Kategoria bez nazwy angielskiej zostaje przy polskiej - jak na stronie.
    expect(await entityTitles(rows, "en")).toEqual([
      "Summit",
      "Energia",
      "Program EN",
      "Anna Nowak",
    ]);
    expect(h.asked).toContain("author_profiles:id-3");
    expect(h.asked).toContain("profiles:u-1");
    expect(h.asked.some((read) => /^(posts|pages)/.test(read))).toBe(false);
  });
});

describe("okno SEO z listy", () => {
  it("niezapisane zmiany pytają przed zamknięciem", async () => {
    renderWithQueryClient(<EntitySeoButton type="program" id="p-1" name="Energia" />);
    fireEvent.click(screen.getByRole("button", { name: "SEO: Energia" }));
    expect(await screen.findByText("karta")).toBeInTheDocument();
    expect(h.card).toMatchObject({ type: "program", id: "p-1" });

    h.card?.onDirtyChange?.(true);
    h.leave = false;
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await Promise.resolve();
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    h.leave = true;
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});
