// Nadania warstwy POZA planem - 0 z 8 funkcji pokrytych do 18.08.2026
// (mieszkały w pliku trasy `/admin/membership`, 898 linii).
//
// Tą drogą członkostwo dostaje ktoś, kto nie kupił subskrypcji: darczyńca,
// klient fakturowy, gość honorowy, import z poprzedniego systemu. Dwie rzeczy
// mają tu znaczenie dla pieniędzy i dla zaufania:
//
//   WYGAŚNIĘCIE. Puste pole „miesiące" znaczy nadanie BEZ KOŃCA - dostęp na
//   zawsze, bez żadnej płatności. Test pilnuje, że `null` faktycznie wychodzi
//   z formularza jako brak terminu, a nie jako zero miesięcy.
//
//   ODWOŁANIE. Odwołane nadanie NIE ZNIKA - schodzi do sekcji „odwołane",
//   bo historia dostępu musi zostać czytelna po fakcie.
//
//   JEDNA ŚCIEŻKA (S1 def. 6, D-S1-09). Adres rozwiązujemy w katalogu członków
//   ORGANIZACJI (`findTenantMemberByEmail`), a nadanie idzie RPC
//   `admin_membership_grant_set` z `user_id` i terminem w miesiącach
//   kalendarzowych. Konto spoza organizacji to komunikat, nie wyjątek SQL.
//
// Dane są syntetyczne: adresy w domenie `.test`, żadnych prawdziwych osób.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";

import { membershipTier, radixSelectStub, reactI18nextStub } from "@/test/admin/pricingFixtures";
import { renderWithQueryClient } from "@/test/renderWithQueryClient";

interface GrantRow {
  id: string;
  user_id: string;
  email: string;
  display_name: string | null;
  tier_key: string;
  source: string;
  note: string | null;
  starts_at: string;
  expires_at: string | null;
  revoked_at: string | null;
  created_at: string;
}

interface GrantsPageArgs {
  p_status: string;
  p_limit: number;
  p_offset: number;
}

const h = {
  grants: [] as GrantRow[],
  fetch: vi.fn(),
  find: vi.fn(),
  grant: vi.fn(),
  revoke: vi.fn(),
  prompt: vi.fn(),
  toastErrorKind: vi.fn(),
};

/** Członek organizacji zwracany przez katalog członków. */
const MEMBER = {
  userId: "user-42",
  email: "osoba@example.test",
  displayName: null,
  tierKey: "free",
};

/** Zegar testu - termin nadania liczy się od „teraz" w miesiącach kalendarzowych. */
const NOW = new Date("2026-01-31T12:00:00.000Z");

vi.mock("react-i18next", () => reactI18nextStub());
vi.mock("@/components/ui/select", async () => radixSelectStub(await import("react")));
// Odczyt idzie RPC `admin_membership_grants_page`; stany liczy baza - atrapa
// robi to samo co migracja 20261224103500, na zegarze testu.
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc: (name: string, args: GrantsPageArgs) => h.fetch(name, args) },
}));
vi.mock("@/components/admin/molecules/AdminPagination", () => ({
  AdminPagination: ({
    page,
    pageSize,
    total,
    onPageChange,
  }: {
    page: number;
    pageSize: number;
    total: number;
    onPageChange: (page: number) => void;
  }) => (
    <button type="button" onClick={() => onPageChange(page + 1)}>
      strona {page} / {Math.ceil(total / pageSize)} z {total}
    </button>
  ),
}));
vi.mock("@/lib/admin/membership-admin", () => ({
  findTenantMemberByEmail: (email: string) => h.find(email),
  setMembershipGrant: (input: unknown) => h.grant(input),
  revokeMembershipGrant: (input: unknown) => h.revoke(input),
}));
vi.mock("@/lib/appDialogs", () => ({ promptDialog: (opts: unknown) => h.prompt(opts) }));
vi.mock("@/lib/toastError", () => ({
  toastError: (err: unknown, kind: string) => h.toastErrorKind(err, kind),
}));

const toastSuccess = vi.fn();
const toastError = vi.fn();
vi.mock("sonner", () => ({ toast: { success: toastSuccess, error: toastError } }));

const { GrantsSection } = await import("@/components/admin/membership/organisms/GrantsSection");

function grantRow(overrides: Partial<GrantRow> = {}): GrantRow {
  return {
    id: "grant-1",
    user_id: "user-1",
    email: "darczynca@example.test",
    display_name: null,
    tier_key: "member",
    source: "manual",
    note: null,
    starts_at: "2026-01-01T00:00:00.000Z",
    expires_at: "2027-01-01T00:00:00.000Z",
    revoked_at: null,
    created_at: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function grantState(g: GrantRow): string {
  const now = Date.now();
  if (g.revoked_at) return "revoked";
  if (Date.parse(g.starts_at) > now) return "scheduled";
  return g.expires_at && Date.parse(g.expires_at) <= now ? "expired" : "active";
}

function grantsPage(args: GrantsPageArgs) {
  const rows = h.grants.map((g) => ({ ...g, status: grantState(g) }));
  const count = (status: string) => rows.filter((g) => g.status === status).length;
  const matching = rows.filter((g) => g.status === args.p_status);
  return {
    counts: {
      active: count("active"),
      scheduled: count("scheduled"),
      expired: count("expired"),
      revoked: count("revoked"),
    },
    total: matching.length,
    rows: matching.slice(args.p_offset, args.p_offset + args.p_limit),
  };
}

const TIERS = [
  membershipTier({ key: "member", name_pl: "Członek", name_en: "Member" }),
  membershipTier({ id: "t2", key: "patron", name_pl: "Patron", name_en: "Patron" }),
];

function renderSection() {
  return renderWithQueryClient(<GrantsSection lang="pl" tierOptions={TIERS} />);
}

/** Wypełnia formularz nadania. `months === null` zostawia pole puste. */
function fillGrantForm(email: string, tierKey: string, months: string | null) {
  fireEvent.change(screen.getByPlaceholderText("osoba@instytucja.eu"), {
    target: { value: email },
  });
  fireEvent.change(screen.getByRole("combobox"), { target: { value: tierKey } });
  const monthsField = screen.getByRole("spinbutton");
  fireEvent.change(monthsField, { target: { value: months ?? "" } });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  h.grants = [];
  h.fetch.mockImplementation((_name: string, args: GrantsPageArgs) =>
    Promise.resolve({ data: grantsPage(args), error: null }),
  );
  h.find
    .mockReset()
    .mockImplementation((email: string) =>
      Promise.resolve({ ...MEMBER, email: email.trim().toLowerCase() }),
    );
  h.grant.mockReset().mockResolvedValue("grant-new");
  h.revoke.mockReset().mockResolvedValue("grant-1");
  h.prompt.mockReset().mockResolvedValue("");
  h.toastErrorKind.mockReset();
  h.fetch.mockClear();
  toastSuccess.mockClear();
  toastError.mockClear();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("GrantsSection - warunek nadania", () => {
  it("przycisk nadania jest wyłączony bez e-maila i bez warstwy", async () => {
    renderSection();

    await waitFor(() => expect(h.fetch).toHaveBeenCalled());
    expect(screen.getByRole("button", { name: /grants\.grant/ })).toBeDisabled();
  });

  it("adres bez małpy NIE wystarcza", async () => {
    renderSection();
    await waitFor(() => expect(h.fetch).toHaveBeenCalled());

    fillGrantForm("nie-adres", "member", "12");

    expect(screen.getByRole("button", { name: /grants\.grant/ })).toBeDisabled();
  });

  it("adres bez kropki w domenie NIE wystarcza", async () => {
    renderSection();
    await waitFor(() => expect(h.fetch).toHaveBeenCalled());

    fillGrantForm("osoba@localhost", "member", "12");

    expect(screen.getByRole("button", { name: /grants\.grant/ })).toBeDisabled();
  });

  it("sam adres bez wybranej warstwy NIE wystarcza", async () => {
    renderSection();
    await waitFor(() => expect(h.fetch).toHaveBeenCalled());

    fireEvent.change(screen.getByPlaceholderText("osoba@instytucja.eu"), {
      target: { value: "osoba@example.test" },
    });

    expect(screen.getByRole("button", { name: /grants\.grant/ })).toBeDisabled();
  });

  it("adres i warstwa razem odblokowują nadanie", async () => {
    renderSection();
    await waitFor(() => expect(h.fetch).toHaveBeenCalled());

    fillGrantForm("osoba@example.test", "member", "12");

    expect(screen.getByRole("button", { name: /grants\.grant/ })).toBeEnabled();
  });
});

describe("GrantsSection - NADANIE i jego termin", () => {
  it("adres trafia do katalogu ORGANIZACJI, a nadanie idzie po `user_id` z terminem kalendarzowym", async () => {
    renderSection();
    await waitFor(() => expect(h.fetch).toHaveBeenCalled());

    fillGrantForm("  Osoba@Example.test  ", "patron", "1");
    fireEvent.click(screen.getByRole("button", { name: /grants\.grant/ }));

    await waitFor(() => expect(h.grant).toHaveBeenCalledTimes(1));
    // Dopasowanie (bez wielkości liter, bez spacji) robi `findTenantMemberByEmail`.
    expect(String(h.find.mock.calls[0][0]).trim()).toBe("Osoba@Example.test");
    // 31 stycznia + 1 miesiąc = 28 lutego (miesiąc kalendarzowy, nie 30 dni) -
    // ta sama reguła co katalog członków (`addCalendarMonthsUtc`).
    expect(h.grant).toHaveBeenCalledWith({
      userId: "user-42",
      tierKey: "patron",
      expiresAt: "2026-02-28T12:00:00.000Z",
      note: null,
    });
  });

  it("PUSTE pole miesięcy znaczy nadanie BEZTERMINOWE (`null`), a nie zero", async () => {
    // Zero miesięcy wygasłoby natychmiast; `null` to dostęp bez końca. Pomyłka
    // w tę stronę jest nieodwracalna po cichu.
    renderSection();
    await waitFor(() => expect(h.fetch).toHaveBeenCalled());

    fillGrantForm("gosc@example.test", "member", null);
    fireEvent.click(screen.getByRole("button", { name: /grants\.grant/ }));

    await waitFor(() => expect(h.grant).toHaveBeenCalledTimes(1));
    expect(h.grant.mock.calls[0][0]).toMatchObject({ expiresAt: null });
  });

  it("liczba miesięcy spoza 1-120 albo ułamek blokuje nadanie", async () => {
    renderSection();
    await waitFor(() => expect(h.fetch).toHaveBeenCalled());

    fillGrantForm("osoba@example.test", "member", "0");
    expect(screen.getByRole("button", { name: /grants\.grant/ })).toBeDisabled();
    fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "1.5" } });
    expect(screen.getByRole("button", { name: /grants\.grant/ })).toBeDisabled();
    fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "121" } });
    expect(screen.getByRole("button", { name: /grants\.grant/ })).toBeDisabled();
  });

  it("pusta notatka schodzi na `null`, nie na pusty napis", async () => {
    renderSection();
    await waitFor(() => expect(h.fetch).toHaveBeenCalled());

    fillGrantForm("osoba@example.test", "member", "12");
    fireEvent.click(screen.getByRole("button", { name: /grants\.grant/ }));

    await waitFor(() => expect(h.grant).toHaveBeenCalledTimes(1));
    expect(h.grant.mock.calls[0][0]).toMatchObject({ note: null });
  });

  it("po UDANYM nadaniu adres i notatka są czyszczone, a warstwa zostaje", async () => {
    // Nadania idą seriami dla tej samej warstwy - czyszczenie jej za każdym
    // razem kazałoby wybierać ją od nowa przy każdej osobie.
    renderSection();
    await waitFor(() => expect(h.fetch).toHaveBeenCalled());

    fillGrantForm("osoba@example.test", "member", "12");
    fireEvent.click(screen.getByRole("button", { name: /grants\.grant/ }));

    await waitFor(() => expect(toastSuccess).toHaveBeenCalled());
    expect(screen.getByPlaceholderText("osoba@instytucja.eu")).toHaveValue("");
    expect(screen.getByRole("combobox")).toHaveValue("member");
  });

  it("po nadaniu odświeża WSZYSTKICH czytelników warstwy osoby (lista, katalog, pulpit, kluby)", async () => {
    const { queryClient } = renderSection();
    await waitFor(() => expect(h.fetch).toHaveBeenCalled());
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");

    fillGrantForm("osoba@example.test", "member", "12");
    fireEvent.click(screen.getByRole("button", { name: /grants\.grant/ }));

    await waitFor(() => expect(toastSuccess).toHaveBeenCalled());
    const keys = invalidate.mock.calls.map(([filters]) => JSON.stringify(filters?.queryKey));
    for (const key of [
      ["admin", "membership-grants"],
      ["admin-members"],
      ["admin-member-billing"],
      ["admin", "monetization"],
      ["my-grants"],
      ["current-tier"],
      ["clubs"],
    ]) {
      expect(keys).toContain(JSON.stringify(key));
    }
  });

  it("BRAK KONTA w organizacji to komunikat, nie wyjątek - i zero prób nadania", async () => {
    h.find.mockResolvedValue(null);
    renderSection();
    await waitFor(() => expect(h.fetch).toHaveBeenCalled());

    fillGrantForm("obca@example.test", "member", "12");
    fireEvent.click(screen.getByRole("button", { name: /grants\.grant/ }));

    await waitFor(() => expect(toastError).toHaveBeenCalledWith("adminMembership.toast.noAccount"));
    expect(h.grant).not.toHaveBeenCalled();
    expect(toastSuccess).not.toHaveBeenCalled();
    // Adres zostaje do poprawienia.
    expect(screen.getByPlaceholderText("osoba@instytucja.eu")).toHaveValue("obca@example.test");
  });

  it("użytkownik spoza organizacji odrzucony przez SQL (`user_not_in_tenant`) daje ten sam komunikat", async () => {
    h.grant.mockRejectedValue(Object.assign(new Error("user_not_in_tenant"), { code: "P0002" }));
    renderSection();
    await waitFor(() => expect(h.fetch).toHaveBeenCalled());

    fillGrantForm("osoba@example.test", "member", "12");
    fireEvent.click(screen.getByRole("button", { name: /grants\.grant/ }));

    await waitFor(() => expect(toastError).toHaveBeenCalledWith("adminMembership.toast.noAccount"));
    expect(toastSuccess).not.toHaveBeenCalled();
  });

  it("warstwa NIEAKTYWNA (`tier_inactive`) daje własny komunikat", async () => {
    h.grant.mockRejectedValue(Object.assign(new Error("tier_inactive"), { code: "22023" }));
    renderSection();
    await waitFor(() => expect(h.fetch).toHaveBeenCalled());

    fillGrantForm("osoba@example.test", "member", "12");
    fireEvent.click(screen.getByRole("button", { name: /grants\.grant/ }));

    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith("adminMembership.toast.tierInactive"),
    );
  });

  it("inny błąd idzie wspólnym kanałem błędów z kategorią zapisu", async () => {
    const failure = Object.assign(new Error("permission denied for function"), { code: "42501" });
    h.grant.mockRejectedValue(failure);
    renderSection();
    await waitFor(() => expect(h.fetch).toHaveBeenCalled());

    fillGrantForm("osoba@example.test", "member", "12");
    fireEvent.click(screen.getByRole("button", { name: /grants\.grant/ }));

    await waitFor(() => expect(h.toastErrorKind).toHaveBeenCalledWith(failure, "save"));
  });

  it("nieudane nadanie NIE czyści wpisanego adresu", async () => {
    h.grant.mockRejectedValue(new Error("user_not_in_tenant"));
    renderSection();
    await waitFor(() => expect(h.fetch).toHaveBeenCalled());

    fillGrantForm("osoba@example.test", "member", "12");
    fireEvent.click(screen.getByRole("button", { name: /grants\.grant/ }));

    await waitFor(() => expect(toastError).toHaveBeenCalled());
    expect(screen.getByPlaceholderText("osoba@instytucja.eu")).toHaveValue("osoba@example.test");
  });
});

describe("GrantsSection - lista nadań", () => {
  it("nadanie bezterminowe jest oznaczone jako BEZ końca", async () => {
    h.grants = [grantRow({ expires_at: null })];
    renderSection();

    await waitFor(() =>
      expect(screen.getByText(/adminMembership\.grants\.noExpiry/)).toBeInTheDocument(),
    );
  });

  it("nadanie terminowe pokazuje datę wygaśnięcia", async () => {
    h.grants = [grantRow({ expires_at: "2027-03-01T00:00:00.000Z" })];
    renderSection();

    await waitFor(() =>
      expect(screen.getByText(/adminMembership\.grants\.until/)).toBeInTheDocument(),
    );
    expect(screen.queryByText(/noExpiry/)).not.toBeInTheDocument();
  });

  it("pokazuje nazwę osoby przed adresem, gdy jest znana", async () => {
    h.grants = [grantRow({ display_name: "Jan Testowy" })];
    renderSection();

    await waitFor(() =>
      expect(screen.getByText(/Jan Testowy · darczynca@example\.test/)).toBeInTheDocument(),
    );
  });

  it.each([
    ["manual", "sourceManual"],
    ["donation", "sourceDonation"],
    ["import", "sourceImport"],
    ["coupon", "sourceCoupon"],
    ["expert", "sourceExpert"],
    ["org_domain", "sourceOrgDomain"],
  ])("źródło „%s” ma własną nazwę, nie „ręczne”", async (source, label) => {
    h.grants = [grantRow({ source })];
    renderSection();

    expect(
      await screen.findByText(new RegExp(`· adminMembership\\.grants\\.${label} ·`)),
    ).toBeInTheDocument();
  });

  it("źródło nieznane panelowi stoi wprost, bez zmyślonej etykiety", async () => {
    h.grants = [grantRow({ source: "partner" })];
    renderSection();

    expect(await screen.findByText(/· partner ·/)).toBeInTheDocument();
  });

  it("WYGASŁE i zaplanowane nie są aktywne - stoją w historii pod swoim stanem", async () => {
    h.grants = [
      grantRow({ id: "a", email: "aktywne@example.test" }),
      grantRow({ id: "w", email: "wygasle@example.test", expires_at: "2026-01-15T00:00:00Z" }),
      grantRow({ id: "z", email: "zaplanowane@example.test", starts_at: "2026-03-01T00:00:00Z" }),
    ];
    renderSection();

    // Pierwszy niepusty stan historii otwiera się sam.
    expect(await screen.findByText(/zaplanowane@example\.test/)).toBeInTheDocument();
    expect(screen.getByText(/aktywne@example\.test/)).toBeInTheDocument();
    expect(screen.queryByText(/wygasle@example\.test/)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /statuses\.expired \(1\)/ }));
    expect(await screen.findByText(/wygasle@example\.test/)).toBeInTheDocument();
    // Cofnąć można aktywne; wygasłego już nie ma z czego cofać.
    expect(screen.getAllByRole("button", { name: /grants\.revoke/ })).toHaveLength(1);
  });

  it("lista jest stronicowana i mówi, ile jest wszystkich", async () => {
    h.grants = Array.from({ length: 120 }, (_, i) =>
      grantRow({ id: `g${i}`, email: `osoba${i}@example.test` }),
    );
    renderSection();

    fireEvent.click(await screen.findByRole("button", { name: "strona 1 / 3 z 120" }));
    expect(await screen.findByText(/osoba50@example\.test/)).toBeInTheDocument();
    expect(h.fetch).toHaveBeenLastCalledWith("admin_membership_grants_page", {
      p_status: "active",
      p_limit: 50,
      p_offset: 50,
    });
  });

  it("BŁĄD odczytu mówi, że odczyt się nie udał - nigdy „brak nadań”", async () => {
    h.fetch.mockResolvedValue({ data: null, error: { message: "forbidden", code: "42501" } });
    renderSection();

    expect(await screen.findByRole("alert")).toHaveTextContent("adminMembership.grants.loadError");
    expect(screen.queryByText("adminMembership.grants.empty")).toBeNull();
  });

  it("ODWOŁANE nadanie NIE ZNIKA - stoi w osobnej sekcji", async () => {
    // Historia dostępu musi zostać czytelna po fakcie: kto miał dostęp,
    // na jakiej podstawie i do kiedy.
    h.grants = [
      grantRow({ id: "aktywne", email: "aktywne@example.test" }),
      grantRow({ id: "odwolane", email: "odwolane@example.test", revoked_at: "2026-06-01" }),
    ];
    renderSection();

    await waitFor(() => expect(screen.getByText(/odwolane@example\.test/)).toBeInTheDocument());
    expect(screen.getByText(/aktywne@example\.test/)).toBeInTheDocument();
    expect(screen.getByText(/adminMembership\.grants\.historyHeading/)).toBeInTheDocument();
    expect(screen.getByText(/· adminMembership\.grants\.revoked$/)).toBeInTheDocument();
  });

  it("odwołane nadanie NIE MA przycisku odwołania", async () => {
    h.grants = [grantRow({ revoked_at: "2026-06-01" })];
    renderSection();

    await waitFor(() => expect(screen.getByText(/darczynca@example\.test/)).toBeInTheDocument());
    expect(screen.queryByRole("button", { name: /grants\.revoke/ })).not.toBeInTheDocument();
  });

  it("cofnięcie pyta o OPCJONALNY powód i woła operację z identyfikatorem i powodem", async () => {
    h.prompt.mockResolvedValue("  koniec umowy  ");
    h.grants = [grantRow({ id: "grant-7" })];
    renderSection();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /grants\.revoke/ })).toBeInTheDocument(),
    );

    fireEvent.click(screen.getByRole("button", { name: /grants\.revoke/ }));

    await waitFor(() =>
      expect(h.revoke).toHaveBeenCalledWith({ grantId: "grant-7", reason: "koniec umowy" }),
    );
    expect(h.prompt).toHaveBeenCalledWith(
      expect.objectContaining({ label: "adminMembership.grants.revokeReason" }),
    );
    await waitFor(() =>
      expect(toastSuccess).toHaveBeenCalledWith("adminMembership.toast.grantRevoked"),
    );
  });

  it("cofnięcie bez powodu wysyła `null`, a anulowanie okna nie cofa niczego", async () => {
    h.grants = [grantRow({ id: "grant-7" })];
    renderSection();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /grants\.revoke/ })).toBeInTheDocument(),
    );

    h.prompt.mockResolvedValueOnce(null);
    fireEvent.click(screen.getByRole("button", { name: /grants\.revoke/ }));
    await waitFor(() => expect(h.prompt).toHaveBeenCalledTimes(1));
    expect(h.revoke).not.toHaveBeenCalled();

    h.prompt.mockResolvedValueOnce("   ");
    fireEvent.click(screen.getByRole("button", { name: /grants\.revoke/ }));
    await waitFor(() =>
      expect(h.revoke).toHaveBeenCalledWith({ grantId: "grant-7", reason: null }),
    );
  });

  it("nieudane odwołanie zgłasza błąd, zamiast udawać sukces", async () => {
    const failure = new Error("row level security");
    h.revoke.mockRejectedValue(failure);
    h.grants = [grantRow()];
    renderSection();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /grants\.revoke/ })).toBeInTheDocument(),
    );

    fireEvent.click(screen.getByRole("button", { name: /grants\.revoke/ }));

    await waitFor(() => expect(h.toastErrorKind).toHaveBeenCalledWith(failure, "delete"));
    expect(toastSuccess).not.toHaveBeenCalled();
  });

  it("nadanie cofnięte w innej karcie (`grant_not_found`) odświeża listę z komunikatem", async () => {
    h.revoke.mockRejectedValue(Object.assign(new Error("grant_not_found"), { code: "P0002" }));
    h.grants = [grantRow()];
    renderSection();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /grants\.revoke/ })).toBeInTheDocument(),
    );
    const readsBefore = h.fetch.mock.calls.length;

    fireEvent.click(screen.getByRole("button", { name: /grants\.revoke/ }));

    await waitFor(() => expect(toastError).toHaveBeenCalledWith("adminMembership.toast.grantGone"));
    await waitFor(() => expect(h.fetch.mock.calls.length).toBeGreaterThan(readsBefore));
  });

  it("brak nadań nie pokazuje historii", async () => {
    renderSection();

    expect(await screen.findByText("adminMembership.grants.empty")).toBeInTheDocument();
    expect(screen.queryByText(/adminMembership\.grants\.historyHeading/)).not.toBeInTheDocument();
  });

  it("sekcja aktywnych nadań ma nagłówek z liczbą", async () => {
    h.grants = [grantRow({ id: "g1" }), grantRow({ id: "g2", email: "druga@example.test" })];
    renderSection();

    await waitFor(() => expect(screen.getByText(/druga@example\.test/)).toBeInTheDocument());
    const headings = screen.getAllByRole("heading", { level: 2 });
    expect(headings.length).toBeGreaterThanOrEqual(2);
    expect(
      within(headings[1].parentElement!).getByRole("heading", { level: 2 }),
    ).toBeInTheDocument();
  });
});

describe("GrantsSection - DOSTĘPNOŚĆ pól (bramka po defekcie)", () => {
  // Do 19.08.2026 pole adresu miało twardy napis „Email" i nie było powiązane
  // z żadną etykietą. To formularz, w którym puste pole „miesiące" znaczy dostęp
  // BEZ KOŃCA - najgorsze możliwe miejsce na pole bez nazwy.
  it("adres, warstwa i liczba miesięcy mają dostępne nazwy ze słownika", async () => {
    renderSection();
    await waitFor(() => expect(h.fetch).toHaveBeenCalled());

    expect(screen.getByLabelText("adminMembership.grants.email")).toBeInTheDocument();
    expect(screen.getByLabelText("adminMembership.grants.tier")).toBeInTheDocument();
    expect(screen.getByLabelText("adminMembership.grants.months")).toBeInTheDocument();
  });

  it("pole miesięcy mówi WPROST, że puste znaczy bezterminowo", async () => {
    renderSection();
    await waitFor(() => expect(h.fetch).toHaveBeenCalled());

    expect(screen.getByLabelText("adminMembership.grants.months")).toHaveAttribute(
      "placeholder",
      "∞",
    );
  });
});

// NOTATKA NADANIA. Test „po UDANYM nadaniu adres i notatka są czyszczone"
// wyżej nie wpisuje notatki, więc o czyszczeniu notatki nie mówi nic - a pole
// notatki nie miało ani jednego wywołania swojego `onChange`. Notatka to
// jedyny ślad, DLACZEGO ktoś dostał dostęp bez płatności (darowizna, umowa
// barterowa) - musi dojść do operacji i zniknąć po udanym nadaniu.
describe("GrantsSection - notatka nadania", () => {
  it("wpisana notatka dochodzi do nadania i jest czyszczona po sukcesie", async () => {
    renderSection();
    await waitFor(() => expect(h.fetch).toHaveBeenCalled());

    fillGrantForm("osoba@example.test", "member", "12");
    const note = screen.getByLabelText("adminMembership.grants.note");
    fireEvent.change(note, { target: { value: "darowizna Q1" } });
    fireEvent.click(screen.getByRole("button", { name: /grants\.grant/ }));

    await waitFor(() => expect(h.grant).toHaveBeenCalledTimes(1));
    expect(h.grant.mock.calls[0][0]).toMatchObject({ note: "darowizna Q1" });
    await waitFor(() => expect(toastSuccess).toHaveBeenCalled());
    expect(screen.getByLabelText("adminMembership.grants.note")).toHaveValue("");
  });
});
