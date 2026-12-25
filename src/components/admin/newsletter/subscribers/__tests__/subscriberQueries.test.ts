// Odczyt subskrybentów ponad sufit wierszy PostgREST.
//
// Do 24.12.2026 panel prosił o 5000 wierszy i dostawał 1000: starsi subskrybenci
// nie istnieli dla listy, wyszukiwarki i eksportu, a ostrzeżenie o ucięciu
// czekało na 5000. Atrapa niżej ma ten sam sufit co produkcja.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fail, supabaseFromStub } from "@/test/supabaseChain";
import { pagedTableResult } from "@/test/pagedTable";

const h = vi.hoisted(() => ({ from: (_table: string): unknown => ({}) }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: (table: string) => h.from(table) },
}));

import {
  fetchAllSubscribers,
  fetchSubscriberPage,
} from "@/components/admin/newsletter/subscribers/subscriberTable";

const db = supabaseFromStub();
const ALL = { q: "", status: "all", lang: "all" } as const;

/** 1300 osób; import nadał im jeden `created_at`, więc porządek rozstrzyga `id`. */
const PEOPLE = Array.from({ length: 1300 }, (_, i) => ({
  id: `s-${String(i).padStart(5, "0")}`,
  email: `osoba${i}@example.test`,
  display_name: null as string | null,
  first_name: null as string | null,
  last_name: null as string | null,
  language: i % 2 ? "en" : "pl",
  status: i % 10 === 0 ? "pending" : "subscribed",
  source: "import",
  created_at: "2026-08-01T10:00:00.000Z",
  confirmed_at: null,
}));

beforeEach(() => {
  db.reset();
  h.from = db.from;
  db.setResponse("newsletter_subscribers", (chain) => pagedTableResult(chain, PEOPLE));
});

describe("fetchSubscriberPage", () => {
  it("oddaje stronę i liczbę WSZYSTKICH, nie liczbę pobranych", async () => {
    const page = await fetchSubscriberPage(ALL, 1, 50);
    expect(page.total).toBe(1300);
    expect(page.rows).toHaveLength(50);
  });

  it("kolejne strony pokrywają zbiór bez luk i powtórek", async () => {
    const seen: string[] = [];
    for (let n = 1; n <= 7; n += 1) {
      seen.push(...(await fetchSubscriberPage(ALL, n, 200)).rows.map((r) => r.id));
    }
    expect(seen).toHaveLength(1300);
    expect(new Set(seen).size).toBe(1300);
  });

  it("szuka w całej bazie, także za tysięcznym wierszem", async () => {
    const page = await fetchSubscriberPage({ ...ALL, q: "osoba1299@" }, 1, 50);
    expect(page.rows.map((r) => r.email)).toEqual(["osoba1299@example.test"]);
    expect(page.total).toBe(1);
  });

  it("imię i nazwisko z dwóch kolumn oraz dosłowny podkreślnik", async () => {
    const people = [
      {
        ...PEOPLE[0]!,
        id: "a",
        first_name: "Anna",
        last_name: "Kowalska",
        email: "a_k@example.test",
      },
      { ...PEOPLE[0]!, id: "b", first_name: "Anna", last_name: "Nowak", email: "axk@example.test" },
    ];
    db.setResponse("newsletter_subscribers", (chain) => pagedTableResult(chain, people));
    const byName = await fetchSubscriberPage({ ...ALL, q: "anna Kowalska" }, 1, 50);
    expect(byName.rows.map((r) => r.id)).toEqual(["a"]);
    const byMail = await fetchSubscriberPage({ ...ALL, q: "a_k@" }, 1, 50);
    expect(byMail.rows.map((r) => r.id)).toEqual(["a"]);
  });

  it("status i język zawężają razem", async () => {
    const page = await fetchSubscriberPage({ q: "", status: "pending", lang: "pl" }, 1, 200);
    expect(page.total).toBe(130);
    expect(page.rows.every((r) => r.status === "pending" && r.language === "pl")).toBe(true);
  });

  it("strona za końcem zbioru wraca na pierwszą, a inny błąd jest rzucany", async () => {
    db.setResponse("newsletter_subscribers", (chain) =>
      chain.argsOf("range")?.[0] === 0
        ? pagedTableResult(chain, PEOPLE)
        : fail("Requested range not satisfiable", "PGRST103"),
    );
    expect((await fetchSubscriberPage(ALL, 99, 50)).page).toBe(1);
    db.setResponse("newsletter_subscribers", fail("odmowa", "42501"));
    await expect(fetchSubscriberPage(ALL, 1, 50)).rejects.toThrow("odmowa");
  });
});

describe("fetchAllSubscribers - eksport", () => {
  it("oddaje wszystkie wiersze, choć API daje po 1000", async () => {
    const rows = await fetchAllSubscribers(ALL);
    expect(rows).toHaveLength(1300);
    expect(new Set(rows.map((r) => r.id)).size).toBe(1300);
  });

  it("trzyma się filtrów i układa od najnowszych", async () => {
    const people = [
      { ...PEOPLE[0]!, id: "a", status: "subscribed", created_at: "2026-01-01T00:00:00.000Z" },
      { ...PEOPLE[0]!, id: "b", status: "subscribed", created_at: "2026-05-01T00:00:00.000Z" },
      { ...PEOPLE[0]!, id: "c", status: "pending", created_at: "2026-06-01T00:00:00.000Z" },
    ];
    db.setResponse("newsletter_subscribers", (chain) => pagedTableResult(chain, people));
    const rows = await fetchAllSubscribers({ ...ALL, status: "subscribed" });
    expect(rows.map((r) => r.id)).toEqual(["b", "a"]);
  });

  it("błąd jednej strony przerywa eksport - niepełny plik nie udaje pełnego", async () => {
    db.setResponse("newsletter_subscribers", (chain) =>
      chain.has("gt") ? fail("timeout") : pagedTableResult(chain, PEOPLE),
    );
    await expect(fetchAllSubscribers(ALL)).rejects.toThrow("timeout");
  });
});
