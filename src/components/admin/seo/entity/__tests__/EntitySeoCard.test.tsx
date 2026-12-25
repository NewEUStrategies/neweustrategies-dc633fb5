// Karta SEO encji na prawdziwym słowniku: co wysyła zapis, co widzi redakcja po
// odmowie bazy i przed migracją, oraz co z encji dostaje analiza treści.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import i18n from "@/lib/i18n";
import "@/lib/i18n-admin-core";
import type { ContentAnalysisPanelProps } from "@/components/admin/seo/content-analysis/ContentAnalysisPanel";
import type { EntitySeo, SeoEntityType } from "@/lib/seo/entitySeo";
import type { EntitySource } from "@/lib/seo/entitySource";
import { renderWithQueryClient } from "@/test/renderWithQueryClient";

type DbError = { code: string; message: string } | null;

const h = vi.hoisted(() => ({
  source: null as EntitySource | null,
  row: null as EntitySeo | null,
  readError: null as DbError,
  saveError: null as DbError,
  saved: [] as Array<{ row: Record<string, unknown>; onConflict: string }>,
  filters: [] as Array<[string, unknown]>,
  guarded: [] as boolean[],
  analysis: null as ContentAnalysisPanelProps | null,
}));

vi.mock("@/lib/tenant", () => ({ useCurrentTenantId: () => "t-1" }));
vi.mock("@/lib/seo/useTenantPublicOrigin", () => ({
  useTenantPublicOrigin: () => "https://example.com",
}));
vi.mock("@/hooks/useUnsavedChangesGuard", () => ({
  useUnsavedChangesGuard: (when: boolean) => void h.guarded.push(when),
}));
vi.mock("@/lib/seo/entitySource", () => ({
  loadEntitySource: () => Promise.resolve(h.source),
}));
vi.mock("@/components/admin/seo/content-analysis/LazyContentAnalysis", () => ({
  ContentAnalysis: (props: ContentAnalysisPanelProps) => {
    h.analysis = props;
    return null;
  },
}));
vi.mock("@/integrations/supabase/client", () => {
  const table = {
    select: () => table,
    eq: (column: string, value: unknown) => {
      h.filters.push([column, value]);
      return table;
    },
    maybeSingle: () => Promise.resolve({ data: h.row, error: h.readError }),
    upsert: (row: Record<string, unknown>, { onConflict }: { onConflict: string }) => {
      h.saved.push({ row, onConflict });
      return Promise.resolve({ error: h.saveError });
    },
  };
  return { supabase: { from: () => table } };
});

const { default: EntitySeoCard } = await import("../EntitySeoCard");

const SOURCE: EntitySource = {
  id: "k-1",
  slug: "energia",
  path: "category/energia",
  name: { pl: "Energia", en: "Energy" },
  defaults: {
    pl: { title: "Energia - kategoria", description: "Opis z treści." },
    en: { title: "Energy - category", description: "Text from content." },
  },
  html: { pl: "<p>Opis z treści.</p>", en: "" },
  published: true,
  hiddenByRoute: false,
  publishedAt: "2026-01-01T00:00:00Z",
  updatedAt: null,
};
const ROW: EntitySeo = {
  seo_title_pl: "Energia w UE",
  seo_title_en: null,
  seo_description_pl: null,
  seo_description_en: null,
  seo_noindex: false,
};

const mount = (type: SeoEntityType = "category") =>
  renderWithQueryClient(<EntitySeoCard type={type} id="k-1" />);
const titleField = () => screen.findByRole("textbox", { name: /Tytuł SEO/ });
const saveButton = () => screen.getByRole("button", { name: "Zapisz SEO" });
const type = async (text: string) =>
  fireEvent.change(await titleField(), { target: { value: text } });

beforeEach(async () => {
  Object.assign(h, { source: SOURCE, row: ROW, readError: null, saveError: null, analysis: null });
  Object.assign(h, { saved: [], filters: [], guarded: [] });
  await i18n.changeLanguage("pl");
});

describe("karta SEO encji", () => {
  it("pokazuje zapisany tytuł, a przy pustym polu tekst, który poda strona", async () => {
    mount();
    expect(await titleField()).toHaveValue("Energia w UE");
    expect(screen.getByRole("textbox", { name: /Opis meta/ })).toHaveAttribute(
      "placeholder",
      "Opis z treści.",
    );
    expect(h.filters).toEqual([
      ["tenant_id", "t-1"],
      ["entity_type", "category"],
      ["entity_id", "k-1"],
    ]);
    expect(saveButton()).toBeDisabled();
  });

  it("zapisuje cały wiersz pod kluczem encji, bez najemcy i autora z przeglądarki", async () => {
    mount();
    await type("Nowy tytuł");
    fireEvent.click(screen.getByRole("switch"));
    expect(h.guarded.at(-1)).toBe(true);
    fireEvent.click(saveButton());
    expect(await screen.findByText(/^Zapisano\./)).toBeInTheDocument();
    expect(h.saved).toEqual([
      {
        onConflict: "entity_type,entity_id",
        row: {
          ...ROW,
          entity_type: "category",
          entity_id: "k-1",
          seo_title_pl: "Nowy tytuł",
          seo_noindex: true,
        },
      },
    ]);
    expect(saveButton()).toBeDisabled();
    expect(h.guarded.at(-1)).toBe(false);
  });

  it("odmowa bazy zostawia tekst w polu i pozwala spróbować ponownie", async () => {
    h.saveError = { code: "42501", message: "RLS" };
    mount();
    await type("Nowy tytuł");
    fireEvent.click(saveButton());
    expect(await screen.findByRole("alert")).toHaveTextContent("Nie udało się zapisać");
    expect(await titleField()).toHaveValue("Nowy tytuł");
    h.saveError = null;
    fireEvent.click(saveButton());
    expect(await screen.findByText(/^Zapisano\./)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("tytuł ponad miernik Google to ostrzeżenie, a nie blokada zapisu", async () => {
    mount();
    await type("Bardzo długi tytuł strony o polityce energetycznej Unii Europejskiej do roku 2050");
    fireEvent.click(saveButton());
    await waitFor(() => expect(h.saved).toHaveLength(1));
  });

  it("przed migracją pokazuje podgląd i analizę, a zapis wyłącza z wyjaśnieniem", async () => {
    Object.assign(h, { row: null, readError: { code: "PGRST205", message: "brak tabeli" } });
    mount();
    await type("Nowy tytuł");
    expect(saveButton()).toBeDisabled();
    expect(screen.getByText(/po wdrożeniu migracji/)).toBeInTheDocument();
    expect(h.analysis).not.toBeNull();
  });

  it("błąd odczytu daje komunikat z ponowieniem, a nie puste pola", async () => {
    h.readError = { code: "57014", message: "timeout" };
    mount();
    expect(await screen.findByRole("alert")).toHaveTextContent("Nie udało się wczytać");
    h.readError = null;
    fireEvent.click(screen.getByRole("button"));
    expect(await titleField()).toHaveValue("Energia w UE");
  });

  it("osoba bez profilu autora dostaje wskazówkę zamiast pól", async () => {
    h.source = null;
    mount("author");
    expect(await screen.findByText(/nie ma jeszcze profilu autora/)).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("analiza dostaje stronę encji: jej cel, adres i gotowe teksty wyniku", async () => {
    mount();
    await titleField();
    expect(h.analysis).toMatchObject({
      entity: { kind: "page", id: "k-1" },
      target: { type: "category", path: "category/energia" },
      seoTitle: { pl: "Energia w UE", en: "Energy - category" },
      seoDescription: { pl: "Opis z treści.", en: "Text from content." },
      content: { pl: { html: "<p>Opis z treści.</p>" } },
      noindex: false,
      saved: true,
    });
    await type("Inny");
    expect(h.analysis?.saved).toBe(false);
  });
});
