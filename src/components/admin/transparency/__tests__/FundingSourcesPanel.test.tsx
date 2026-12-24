// Zakładka „Finansowanie" panelu /admin/transparency.
//
// CO DOWODZI TEN PLIK:
//   * panel czyta WSZYSTKIE wiersze tenanta (także szkice) - redakcja pracuje
//     na szkicach, a strona publiczna filtruje opublikowane osobno,
//   * zapis wpłaty anonimowej NIE wysyła nazwy, nawet wpisanej wcześniej
//     w pole (więz bazy i tak by ją odrzucił - tu nie dochodzi do błędu 23514),
//   * błąd walidacji jest pokazany i nie wysyła żadnego zapisu,
//   * przełącznik publikacji zapisuje odwrotność bieżącego stanu wiersza.
//
// Asercje idą po KLUCZACH i18n (stub), nie po polskim copy.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithQueryClient } from "@/test/renderWithQueryClient";
import { fail, ok, type SupabaseFromStub } from "@/test/supabaseChain";

const stubs = vi.hoisted(() => ({ from: null as unknown, toast: null as unknown }));

vi.mock("@/integrations/supabase/client", async () => {
  const { supabaseFromStub } = await import("@/test/supabaseChain");
  const from = supabaseFromStub();
  stubs.from = from;
  return { supabase: { from: from.from } };
});

vi.mock("react-i18next", async () =>
  (await import("@/test/post-editor/fixtures")).reactI18nextStub(),
);

vi.mock("sonner", async () => {
  const { toastStub } = await import("@/test/post-editor/fixtures");
  const toast = toastStub();
  stubs.toast = toast;
  return { toast, Toaster: () => null };
});

vi.mock("@/lib/appDialogs", () => ({ confirmDialog: vi.fn(async () => true) }));

import { FundingSourcesPanel } from "../FundingSourcesPanel";

const db = stubs.from as SupabaseFromStub;
const toast = () =>
  stubs.toast as ReturnType<typeof import("@/test/post-editor/fixtures").toastStub>;
const TABLE = "transparency_funding_sources";

const draftRow = {
  id: "f-1",
  fiscal_year: 2025,
  source_type: "company",
  funder_name: "Spółka Testowa",
  is_anonymous: false,
  amount_pln: 5000,
  purpose_pl: "",
  purpose_en: null,
  source_url: null,
  sort_order: 0,
  is_published: false,
};

function labelled(key: string): HTMLElement {
  return screen.getByLabelText(key);
}

beforeEach(() => {
  db.reset();
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("FundingSourcesPanel", () => {
  it("czyta wszystkie wiersze tenanta, także szkice (bez filtra is_published)", async () => {
    db.setResponse(TABLE, ok([draftRow]));
    renderWithQueryClient(<FundingSourcesPanel defaultYear={2026} />);
    expect(await screen.findByText("Spółka Testowa")).toBeInTheDocument();
    expect(screen.getByText("adminTransparency.common.draft")).toBeInTheDocument();
    const read = db.chainsFor(TABLE).find((c) => c.has("select"));
    expect(read?.has("eq")).toBe(false);
  });

  it("wpłata anonimowa zapisuje się BEZ nazwy darczyńcy", async () => {
    db.setResponse(TABLE, ok([]));
    renderWithQueryClient(<FundingSourcesPanel defaultYear={2026} />);
    fireEvent.click(await screen.findByRole("button", { name: /adminTransparency.common.add/ }));
    fireEvent.change(labelled("adminTransparency.funding.funderName"), {
      target: { value: "Jan Kowalski" },
    });
    fireEvent.click(labelled("adminTransparency.funding.anonymous"));
    fireEvent.change(labelled("adminTransparency.funding.amount"), {
      target: { value: "1 200,50" },
    });
    fireEvent.click(screen.getByRole("button", { name: "adminTransparency.common.save" }));

    await waitFor(() => expect(db.chainsFor(TABLE).some((c) => c.has("insert"))).toBe(true));
    const insert = db.chainsFor(TABLE).find((c) => c.has("insert"));
    expect(insert?.argsOf("insert")?.[0]).toMatchObject({
      fiscal_year: 2026,
      funder_name: null,
      is_anonymous: true,
      amount_pln: 1200.5,
      is_published: false,
    });
  });

  it("błąd walidacji jest POKAZANY i nic nie jest zapisywane", async () => {
    db.setResponse(TABLE, ok([]));
    renderWithQueryClient(<FundingSourcesPanel defaultYear={2026} />);
    fireEvent.click(await screen.findByRole("button", { name: /adminTransparency.common.add/ }));
    fireEvent.change(labelled("adminTransparency.funding.funderName"), {
      target: { value: "Firma" },
    });
    fireEvent.change(labelled("adminTransparency.funding.amount"), {
      target: { value: "-5" },
    });
    fireEvent.click(screen.getByRole("button", { name: "adminTransparency.common.save" }));

    await waitFor(() =>
      expect(toast().error).toHaveBeenCalledWith("adminTransparency.errors.amount"),
    );
    expect(db.chainsFor(TABLE).some((c) => c.has("insert"))).toBe(false);
  });

  it("przełącznik publikacji zapisuje odwrotność stanu wiersza", async () => {
    db.setResponse(TABLE, ok([draftRow]));
    renderWithQueryClient(<FundingSourcesPanel defaultYear={2026} />);
    fireEvent.click(
      await screen.findByRole("button", { name: "adminTransparency.common.publish" }),
    );
    await waitFor(() => expect(db.chainsFor(TABLE).some((c) => c.has("update"))).toBe(true));
    const update = db.chainsFor(TABLE).find((c) => c.has("update"));
    expect(update?.argsOf("update")?.[0]).toEqual({ is_published: true });
    expect(update?.argsOf("eq")).toEqual(["id", "f-1"]);
  });

  it("publikacja z zerem zmienionych wierszy to odmowa, nie cisza", async () => {
    db.setResponse(TABLE, (chain) => ok(chain.has("update") ? [] : [draftRow]));
    renderWithQueryClient(<FundingSourcesPanel defaultYear={2026} />);
    fireEvent.click(
      await screen.findByRole("button", { name: "adminTransparency.common.publish" }),
    );
    await waitFor(() =>
      expect(toast().error).toHaveBeenCalledWith(expect.stringMatching(/Nic nie zmieniono/)),
    );
  });

  it("nieudany odczyt pokazuje błąd, a nie pustą listę", async () => {
    db.setResponse(TABLE, fail("test: awaria", "XX000"));
    renderWithQueryClient(<FundingSourcesPanel defaultYear={2026} />);
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.queryByText("adminTransparency.common.empty")).toBeNull();
  });
});
