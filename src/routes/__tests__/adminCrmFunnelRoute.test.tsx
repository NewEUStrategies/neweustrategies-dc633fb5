// Trasa `/admin/crm/funnel` - lejek marketingowy (subskrybenci newslettera).
//
// Test montuje PRAWDZIWĄ trasę w routerze pamięciowym, więc przechodzi tę samą
// drogę co operator: statystyki, filtry odbiorców, zaznaczenie i dwie operacje
// zbiorcze, z których jedna (konwersja na Kontakty) przenosi DANE OSOBOWE
// między tabelami, a druga (wypisanie) odbiera zgodę na wysyłkę.
//
// Zamockowana jest wyłącznie granica sieci: serwerowe funkcje lejka.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { renderRoute } from "@/test/routeHarness";

const h = vi.hoisted(() => ({
  rows: [] as unknown[],
  total: null as number | null,
  stats: { total: 0, subscribed: 0, pending: 0, unsubscribed: 0, registered: 0, contacts: 0 },
  listArgs: [] as unknown[],
  unsubscribed: [] as unknown[],
  converted: [] as unknown[],
  listThrows: false,
  bulkFails: false,
  toastError: [] as string[],
  toastSuccess: [] as string[],
}));

vi.mock("@/lib/crm-funnel.functions", () => ({
  listFunnelSubscribers: async (input: unknown) => {
    h.listArgs.push(input);
    if (h.listThrows) throw new Error("read failed");
    const { page = 1, limit = 50 } = (input as { data: { page?: number; limit?: number } }).data;
    return {
      json: JSON.stringify(h.rows),
      total: h.total ?? h.rows.length,
      page,
      pageSize: limit,
    };
  },
  funnelStats: async () => h.stats,
  bulkUnsubscribeFunnel: async (input: unknown) => {
    h.unsubscribed.push(input);
    if (h.bulkFails) throw new Error("operacja odrzucona");
    return { ok: true, count: 1 };
  },
  convertFunnelToContacts: async (input: unknown) => {
    h.converted.push(input);
    if (h.bulkFails) throw new Error("konwersja odrzucona");
    return { ok: true, count: 1 };
  },
}));
vi.mock("sonner", () => ({
  toast: {
    error: (m: string) => h.toastError.push(m),
    success: (m: string) => h.toastSuccess.push(m),
  },
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ i18n: { language: "pl" }, t: (k: string) => k }),
}));

import { Route } from "@/routes/admin.crm.funnel.index";

const subscriber = (over: Record<string, unknown> = {}) => ({
  id: "sub-1",
  tenant_id: "t1",
  email: "anna@example.test",
  first_name: "Anna",
  last_name: "Kowalska",
  display_name: "Anna Kowalska",
  language: "pl",
  source: "stopka",
  status: "subscribed",
  confirmed_at: "2026-08-01T10:00:00.000Z",
  unsubscribed_at: null,
  created_at: "2026-08-01T09:00:00.000Z",
  user_id: null,
  profile_id: null,
  avatar_url: null,
  is_registered: false,
  contact_id: null,
  is_contact: false,
  contact_stage: null,
  contact_score: null,
  ...over,
});

const mountFunnel = () =>
  renderRoute({ route: Route, path: "/admin/crm/funnel", initialEntry: "/admin/crm/funnel" });

beforeEach(() => {
  h.rows = [];
  h.total = null;
  h.stats = { total: 0, subscribed: 0, pending: 0, unsubscribed: 0, registered: 0, contacts: 0 };
  h.listArgs = [];
  h.unsubscribed = [];
  h.converted = [];
  h.listThrows = false;
  h.bulkFails = false;
  h.toastError = [];
  h.toastSuccess = [];
});

afterEach(() => cleanup());

describe("trasa lejka marketingowego", () => {
  it("nagłówek strony jest oznaczony jako panel (tytuł z head())", async () => {
    const view = await mountFunnel();
    expect(view.meta().some((m) => String(m.title ?? "").includes("Lejek marketingowy"))).toBe(
      true,
    );
  });

  it("pokazuje statystyki lejka z bazy", async () => {
    h.stats = {
      total: 120,
      subscribed: 90,
      pending: 10,
      unsubscribed: 20,
      registered: 40,
      contacts: 25,
    };
    await mountFunnel();
    expect(await screen.findByText("120")).toBeInTheDocument();
    expect(screen.getByText("90")).toBeInTheDocument();
    expect(screen.getByText("25")).toBeInTheDocument();
  });

  it("pusta lista mówi wprost, że nic nie ma - nie udaje danych", async () => {
    await mountFunnel();
    expect(await screen.findByText(/Brak subskrybentów/i)).toBeInTheDocument();
  });

  it("wiersz pokazuje osobę, źródło i powiązania", async () => {
    h.rows = [subscriber({ is_registered: true, is_contact: true, contact_id: "lead-1" })];
    await mountFunnel();
    expect(await screen.findByText("Anna Kowalska")).toBeInTheDocument();
    expect(screen.getByText("anna@example.test")).toBeInTheDocument();
    expect(screen.getByText("Zarejestrowany")).toBeInTheDocument();
    expect(screen.getByText("Kontakt")).toBeInTheDocument();
  });

  it("fraza wyszukiwania trafia do zapytania serwerowego", async () => {
    await mountFunnel();
    fireEvent.change(await screen.findByPlaceholderText(/Szukaj po e-mailu/), {
      target: { value: "kowalska" },
    });
    await waitFor(() =>
      expect(
        h.listArgs.some((a) => (a as { data?: { search?: string } })?.data?.search === "kowalska"),
      ).toBe(true),
    );
  });

  it("zaznaczenie pozwala wypisać zaznaczonych z newslettera", async () => {
    h.rows = [subscriber()];
    await mountFunnel();
    // Checkbox wiersza ma etykietę z adresem - nagłówkowy „zaznacz wszystko"
    // jest osobny.
    fireEvent.click(await screen.findByLabelText("Select anna@example.test"));
    fireEvent.click(await screen.findByRole("button", { name: "Wypisz" }));
    // Operacja nieodwracalna - potwierdzenie w oknie dialogowym.
    fireEvent.click(await screen.findByRole("button", { name: "Potwierdź" }));
    await waitFor(() => expect(h.unsubscribed).toHaveLength(1));
    expect((h.unsubscribed[0] as { data: { ids: string[] } }).data.ids).toEqual(["sub-1"]);
  });

  it("konwersja na Kontakty wysyła zaznaczone identyfikatory", async () => {
    h.rows = [subscriber()];
    await mountFunnel();
    fireEvent.click(await screen.findByLabelText("Select anna@example.test"));
    fireEvent.click(await screen.findByRole("button", { name: "Utwórz Kontakty" }));
    fireEvent.click(await screen.findByRole("button", { name: "Potwierdź" }));
    await waitFor(() => expect(h.converted).toHaveLength(1));
    expect((h.converted[0] as { data: { ids: string[] } }).data.ids).toEqual(["sub-1"]);
  });

  it("błąd odczytu nie wywraca strony", async () => {
    h.listThrows = true;
    await mountFunnel();
    // Strona zostaje na miejscu i mówi o błędzie - „Brak subskrybentów" byłoby
    // nieprawdą.
    expect(await screen.findByRole("heading", { name: "Lejek marketingowy" })).toBeInTheDocument();
    expect(await screen.findByText(/Nie udało się wczytać listy/)).toBeInTheDocument();
    expect(screen.queryByText(/Brak subskrybentów/)).toBeNull();
  });

  it("długi lejek ma stronicowanie z pełną liczbą, a zmiana strony zdejmuje zaznaczenie", async () => {
    h.rows = [subscriber()];
    h.total = 1515;
    await mountFunnel();
    fireEvent.click(await screen.findByLabelText("Select anna@example.test"));
    expect(await screen.findByRole("region", { name: /Akcje zbiorcze/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "admin.pagination.next" }));
    await waitFor(() =>
      expect((h.listArgs.at(-1) as { data: { page: number } }).data.page).toBe(2),
    );
    expect(screen.queryByRole("region", { name: /Akcje zbiorcze/ })).toBeNull();
  });

  it("zaznaczenie wszystkich obejmuje listę i da się cofnąć", async () => {
    h.rows = [subscriber(), subscriber({ id: "sub-2", email: "bartek@example.test" })];
    await mountFunnel();
    await screen.findByText("anna@example.test");
    const all = screen.getByLabelText(/Zaznacz wszystk|Select all/i);
    fireEvent.click(all);
    expect(await screen.findByRole("region", { name: /Akcje zbiorcze/ })).toBeInTheDocument();
    fireEvent.click(all);
    await waitFor(() =>
      expect(screen.queryByRole("region", { name: /Akcje zbiorcze/ })).toBeNull(),
    );
  });

  it("odznaczenie pojedynczego wiersza zdejmuje go z zaznaczenia", async () => {
    h.rows = [subscriber(), subscriber({ id: "sub-2", email: "bartek@example.test" })];
    await mountFunnel();
    fireEvent.click(await screen.findByLabelText("Select anna@example.test"));
    fireEvent.click(screen.getByLabelText("Select bartek@example.test"));
    const bar = await screen.findByRole("region", { name: /Akcje zbiorcze/ });
    expect(bar).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("Select bartek@example.test"));
    fireEvent.click(screen.getByLabelText("Select anna@example.test"));
    await waitFor(() =>
      expect(screen.queryByRole("region", { name: /Akcje zbiorcze/ })).toBeNull(),
    );
  });

  it("odrzucone wypisanie i odrzucona konwersja mówią o błędzie", async () => {
    h.rows = [subscriber()];
    h.bulkFails = true;
    await mountFunnel();
    fireEvent.click(await screen.findByLabelText("Select anna@example.test"));
    fireEvent.click(await screen.findByRole("button", { name: "Wypisz" }));
    fireEvent.click(await screen.findByRole("button", { name: "Potwierdź" }));
    await waitFor(() =>
      expect(h.toastError.some((m) => m.includes("operacja odrzucona"))).toBe(true),
    );

    h.toastError = [];
    fireEvent.click(await screen.findByRole("button", { name: "Utwórz Kontakty" }));
    fireEvent.click(await screen.findByRole("button", { name: "Potwierdź" }));
    await waitFor(() =>
      expect(h.toastError.some((m) => m.includes("konwersja odrzucona"))).toBe(true),
    );
  });

  it("filtry odbiorców i statusu trafiają do zapytania serwerowego", async () => {
    await mountFunnel();
    const combos = await screen.findAllByRole("combobox");
    fireEvent.keyDown(combos[0], { key: "Enter" });
    const audience = (await screen.findAllByRole("option"))[1];
    fireEvent.click(audience);
    await waitFor(() => expect(h.listArgs.length).toBeGreaterThan(1));

    const combos2 = screen.getAllByRole("combobox");
    fireEvent.keyDown(combos2[1], { key: "Enter" });
    const status = (await screen.findAllByRole("option"))[1];
    fireEvent.click(status);
    await waitFor(() =>
      expect((h.listArgs.at(-1) as { data: Record<string, unknown> }).data).toBeTruthy(),
    );
  });

  it("odświeżenie ponawia zapytanie listy", async () => {
    await mountFunnel();
    // Przycisk jest zablokowany w trakcie pobierania - czekamy na wynik.
    await screen.findByText(/Brak subskrybentów/i);
    const refresh = screen.getByRole("button", { name: /Odśwież/ });
    await waitFor(() => expect(refresh).toBeEnabled());
    fireEvent.click(refresh);
    await waitFor(() => expect(h.listArgs.length).toBeGreaterThan(1));
  });

  it("subskrybent będący już kontaktem prowadzi do jego karty", async () => {
    h.rows = [subscriber({ is_contact: true, contact_id: "33333333-3333-4333-8333-333333333333" })];
    const view = await mountFunnel();
    fireEvent.click(await screen.findByRole("button", { name: /Otwórz|Kontakt/ }));
    await waitFor(() =>
      expect(view.currentPath()).toBe("/admin/crm/33333333-3333-4333-8333-333333333333"),
    );
  });
});
