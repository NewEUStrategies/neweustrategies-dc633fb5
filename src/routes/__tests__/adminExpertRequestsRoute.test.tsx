// Trasa `/admin/expert-requests` ZAMONTOWANA - przegląd i rozstrzyganie
// „Zapytań do eksperta" całej organizacji.
//
// REGUŁY, KTÓRYCH ZŁAMANIE KOSZTUJE:
//
//   1. Wiersz mówi, kto pisze do kogo, a nagłówki nazywają kolumny.
//   2. Filtr startuje od oczekujących; „Wszystkie" nie zawęża (statusu „all"
//      nie ma, więc dałby pustą listę).
//   3. Licznik mówi, ile jest zapytań w bazie, a nie ile wczytał panel.
//   4. Przyjęcie działa od razu, odrzucenie pyta o potwierdzenie i powód, bo
//      nadawca nie odzyska zapytania.
//   5. Odmowa serwera to zdanie ze słownika, nie komunikat Postgresa, a brak
//      uprawnień nie wygląda jak pusta lista.
//   6. Decyzja w locie blokuje przyciski.
//
// CZEGO ŚWIADOMIE NIE DUBLUJE.
// - KSZTAŁTU ARGUMENTÓW RPC W HAKACH (`p_limit`, `p_offset`, `p_note`):
//   `src/lib/chat/__tests__/chatPrivacyHooks.test.tsx`. Tu haki biegną
//   PRAWDZIWE (atrapowany jest tylko `supabase.rpc`).
// - TABELI DOPASOWAŃ BŁĘDÓW: `src/lib/chat/__tests__/expertRequestErrors.test.ts`.
// - AUTORYZACJI: rozstrzyga `resolve_expert_request` (SECURITY DEFINER,
//   odbiorca albo superadmin), a wejście do panelu - layout `/admin`.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { SupabaseRpcStub } from "@/test/supabase/rpc";

const h = vi.hoisted(() => ({
  /** Atrapa `supabase.rpc`; wstrzykiwana z fabryki `vi.mock`. */
  rpc: null as SupabaseRpcStub | null,
  /** Wiersze oddawane przez listę panelu. */
  rows: [] as Record<string, unknown>[],
  /** Czy rozstrzygnięcie ma WISIEĆ (dowód blokady przycisków). */
  hangResolve: false,
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
  superAdmin: true,
}));

vi.mock("sonner", () => ({ toast: { success: h.toastSuccess, error: h.toastError } }));
vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: null, isSuperAdmin: h.superAdmin, loading: false }),
}));
vi.mock("@/integrations/supabase/client", async () => {
  const { supabaseRpcStub } = await import("@/test/supabase/rpc");
  const stub = supabaseRpcStub();
  h.rpc = stub;
  /** Wiszące rozstrzygnięcie: wywołanie JEST zapisane, odpowiedź nie wraca. */
  const rpc = (name: string, args?: Record<string, unknown>) => {
    const answer = stub.rpc(name, args);
    if (h.hangResolve && name === "resolve_expert_request") return new Promise(() => {});
    return answer;
  };
  return { supabase: { rpc } };
});
// Radix Select nie otwiera listy pod happy-dom - podmiana na natywny `<select>`.
// Przedmiotem dowodu jest wartość filtra, która trafia do RPC.
vi.mock("@/components/ui/select", async () => {
  const { radixSelectStub } = await import("@/test/reactStubs");
  return radixSelectStub(await import("react"));
});

import "@/test/i18nReal";
import i18n from "@/lib/i18n";
import { expertRequestPl } from "@/lib/i18n-expert-request";
import { expertRequestErrorI18nKey } from "@/lib/chat/expertRequestErrors";
import { renderRoute, routeMeta } from "@/test/routeHarness";
import { Route as AdminExpertRequestsRoute } from "@/routes/admin.expert-requests";

const PATH = "/admin/expert-requests";
const pl = expertRequestPl.expertRequest;
const REQUEST_ID = "00000000-0000-4000-8000-0000000000a1";

/** Wiersz zapytania. Tematy i uzasadnienia WYMYŚLONE (RODO w fixtures). */
function request(patch: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: REQUEST_ID,
    subject: "Sankcje wtórne a handel z Azją Centralną",
    reason: "Przygotowuję analizę dla zespołu regionalnego.",
    sender_name: "Jan Pytający",
    recipient_name: "Anna Ekspertka",
    decline_reason: null,
    questions: ["Które towary są objęte sankcjami wtórnymi?"],
    created_at: "2026-12-20T10:00:00.000Z",
    status: "pending",
    total_count: 1,
    ...patch,
  };
}

function rpc(): SupabaseRpcStub {
  if (!h.rpc) throw new Error("test: atrapa RPC nie została ustawiona");
  return h.rpc;
}

const listCalls = () => rpc().callsFor("admin_list_expert_requests");
const resolveCalls = () => rpc().callsFor("resolve_expert_request");

/** Plan odpowiedzi rozstrzygnięcia: dane albo odmowa serwera. */
function planResolve(answer: { data: unknown } | { error: string }) {
  if ("error" in answer) rpc().setError("resolve_expert_request", answer.error);
  else rpc().setData("resolve_expert_request", answer.data);
}

async function mount() {
  const view = await renderRoute({
    route: AdminExpertRequestsRoute,
    path: PATH,
    initialEntry: PATH,
  });
  await waitFor(() => expect(listCalls().length).toBeGreaterThan(0));
  return view;
}

/** Wiersz tabeli po temacie - z twardym błędem zamiast cichego `null`. */
function rowOf(subject: string): HTMLElement {
  const row = screen.getByText(subject).closest("tr");
  if (!(row instanceof HTMLElement)) throw new Error(`test: brak wiersza "${subject}"`);
  return row;
}

beforeEach(async () => {
  vi.clearAllMocks();
  await i18n.changeLanguage("pl");
  rpc().reset();
  h.rows = [request()];
  h.hangResolve = false;
  h.superAdmin = true;
  rpc().setResponse("admin_list_expert_requests", () => ({ data: h.rows, error: null }));
  planResolve({ data: { status: "approved", conversation_id: "c1" } });
});

afterEach(async () => {
  cleanup();
  await i18n.changeLanguage("pl");
});

describe("admin.expert-requests - dostęp", () => {
  it("bez roli super_admin odsyła do panelu i nie pyta bazy o zapytania", async () => {
    h.superAdmin = false;
    const view = await renderRoute({
      route: AdminExpertRequestsRoute,
      path: PATH,
      initialEntry: PATH,
    });
    await waitFor(() => expect(view.currentPath()).toBe("/admin"));
    expect(listCalls()).toHaveLength(0);
  });
});

describe("admin.expert-requests - tabela", () => {
  it.each([
    ["pl", ["Nadawca i odbiorca", "Temat rozmowy", "Wysłano", "Status", "Akcje"]],
    ["en", ["Sender and recipient", "Subject", "Sent", "Status", "Actions"]],
  ])("nagłówki kolumn nazywają kolumny (%s)", async (language, expected) => {
    await i18n.changeLanguage(language);
    await mount();
    await screen.findByText("Sankcje wtórne a handel z Azją Centralną");

    const headers = screen.getAllByRole("columnheader").map((cell) => cell.textContent);
    expect(headers).toEqual(expected);
  });

  it("wiersz mówi, kto pisze do kogo, także gdy konta już nie ma", async () => {
    h.rows = [request({ recipient_name: null })];
    await mount();
    await screen.findByText("Sankcje wtórne a handel z Azją Centralną");

    const row = rowOf("Sankcje wtórne a handel z Azją Centralną");
    expect(row).toHaveTextContent(`${pl.inbox.from} Jan Pytający`);
    expect(row).toHaveTextContent(`${pl.inbox.to} ${pl.unknownPerson}`);
    expect(row.querySelector("time")).toHaveAttribute(
      "datetime",
      expect.stringContaining("2026-12-20"),
    );
    expect(row).toHaveTextContent("Które towary są objęte sankcjami wtórnymi?");
  });

  it("odrzucone zapytanie pokazuje powód", async () => {
    h.rows = [request({ status: "declined", decline_reason: "To temat dla innego zespołu." })];
    await mount();
    expect(await screen.findByText(/To temat dla innego zespołu/)).toBeVisible();
  });

  it("przyciski rozstrzygnięcia są TYLKO przy oczekujących zapytaniach", async () => {
    h.rows = [
      request(),
      request({ id: "r2", subject: "Taryfy CBAM w praktyce", status: "approved" }),
    ];
    await mount();
    await screen.findByText("Taryfy CBAM w praktyce");

    expect(within(rowOf("Taryfy CBAM w praktyce")).queryAllByRole("button")).toEqual([]);
    expect(within(rowOf("Taryfy CBAM w praktyce")).getByText(pl.status.approved)).toBeVisible();
    expect(
      within(rowOf("Sankcje wtórne a handel z Azją Centralną")).getAllByRole("button"),
    ).toHaveLength(2);
  });

  it("pusta lista mówi o pustce, a licznik pokazuje zero", async () => {
    h.rows = [];
    await mount();

    expect(await screen.findByText(pl.admin.empty)).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(
      i18n.t("expertRequest.admin.countTotal", { count: 0 }),
    );
  });

  it("licznik mówi, ile jest zapytań w bazie, a dalsze strony dochodzą na żądanie", async () => {
    h.rows = [request({ total_count: 2 })];
    await mount();
    expect(
      await screen.findByText(i18n.t("expertRequest.admin.countTotal", { count: 2 })),
    ).toBeVisible();

    h.rows = [request({ id: "r2", subject: "Taryfy CBAM w praktyce", total_count: 2 })];
    fireEvent.click(screen.getByRole("button", { name: pl.admin.loadMore }));

    expect(await screen.findByText("Taryfy CBAM w praktyce")).toBeVisible();
    expect(listCalls().at(-1)?.arg("p_offset")).toBe(1);
    expect(screen.getByText("Sankcje wtórne a handel z Azją Centralną")).toBeVisible();
    expect(screen.queryByRole("button", { name: pl.admin.loadMore })).toBeNull();
  });

  it("brak uprawnień mówi o uprawnieniach i nie proponuje ponowienia", async () => {
    rpc().setError("admin_list_expert_requests", "expert_request: forbidden");
    await mount();

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(pl.error.forbidden);
    expect(within(alert).queryByRole("button")).toBeNull();
    expect(screen.queryByText(pl.admin.empty)).toBeNull();
  });

  it("awaria odczytu daje się ponowić", async () => {
    rpc().setError("admin_list_expert_requests", "Failed to fetch");
    await mount();
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(pl.box.loadError);

    rpc().setResponse("admin_list_expert_requests", () => ({ data: h.rows, error: null }));
    fireEvent.click(within(alert).getByRole("button", { name: pl.box.retry }));
    expect(await screen.findByText("Sankcje wtórne a handel z Azją Centralną")).toBeVisible();
  });
});

describe("admin.expert-requests - filtr statusu", () => {
  it("startuje od oczekujących: pierwsze RPC niesie `p_status: pending`", async () => {
    // REGUŁA 2. Panel jest kolejką pracy - start od wszystkich chowałby
    // oczekujące między setkami rozstrzygniętych.
    await mount();

    expect(listCalls()[0].arg("p_status")).toBe("pending");
  });

  it("„Wszystkie” pyta BEZ `p_status`, a nie o status o nazwie „all”", async () => {
    await mount();
    fireEvent.change(screen.getByLabelText("Status"), { target: { value: "all" } });

    await waitFor(() => expect(listCalls().length).toBeGreaterThan(1));
    expect(listCalls().at(-1)?.has("p_status")).toBe(false);
  });

  it("wybór konkretnego statusu zawęża RPC do niego", async () => {
    await mount();
    fireEvent.change(screen.getByLabelText("Status"), { target: { value: "declined" } });

    await waitFor(() => expect(listCalls().at(-1)?.arg("p_status")).toBe("declined"));
  });

  it("lista wyboru ma dostępną nazwę z etykiety i komplet statusów", async () => {
    await mount();
    const filter = screen.getByLabelText("Status");

    const options = [...filter.querySelectorAll("option")].map((option) => option.value);
    expect(options).toEqual(["all", "pending", "approved", "declined", "answered", "cancelled"]);
  });
});

describe("admin.expert-requests - rozstrzyganie", () => {
  const approve = () => screen.getByRole("button", { name: pl.admin.approve });
  const decline = () => screen.getByRole("button", { name: pl.actions.decline });

  async function mountWithRow(): Promise<void> {
    await mount();
    await screen.findByText("Sankcje wtórne a handel z Azją Centralną");
  }

  it("przyjęcie woła RPC z `approve` i id wiersza", async () => {
    await mountWithRow();
    fireEvent.click(approve());

    await waitFor(() => expect(h.toastSuccess).toHaveBeenCalledWith(pl.admin.doneApprove));
    expect(resolveCalls().map((call) => call.args)).toEqual([
      { p_request_id: REQUEST_ID, p_action: "approve" },
    ]);
    expect(h.toastError).not.toHaveBeenCalled();
  });

  it("odrzucenie najpierw pyta, a powód trafia do nadawcy", async () => {
    planResolve({ data: { status: "declined" } });
    await mountWithRow();
    fireEvent.click(decline());

    const question = await screen.findByRole("alertdialog");
    expect(question).toHaveTextContent("Sankcje wtórne a handel z Azją Centralną");
    expect(resolveCalls()).toEqual([]);

    fireEvent.change(within(question).getByRole("textbox"), {
      target: { value: "  To temat dla innego zespołu.  " },
    });
    fireEvent.click(within(question).getByRole("button", { name: pl.confirmDecline.confirm }));

    await waitFor(() => expect(h.toastSuccess).toHaveBeenCalledWith(pl.confirmDecline.doneToast));
    expect(resolveCalls().map((call) => call.args)).toEqual([
      {
        p_request_id: REQUEST_ID,
        p_action: "decline",
        p_note: "To temat dla innego zespołu.",
      },
    ]);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("odmowa przy odrzucaniu zostawia okno z wpisanym powodem", async () => {
    planResolve({ error: "expert_request: invalid status transition" });
    await mountWithRow();
    fireEvent.click(decline());
    const question = await screen.findByRole("alertdialog");
    fireEvent.change(within(question).getByRole("textbox"), { target: { value: "Powód" } });
    fireEvent.click(within(question).getByRole("button", { name: pl.confirmDecline.confirm }));

    await waitFor(() => expect(h.toastError).toHaveBeenCalledWith(pl.error.invalidTransition));
    expect(within(screen.getByRole("alertdialog")).getByRole("textbox")).toHaveValue("Powód");
  });

  it.each([
    ["expert_request: invalid status transition"],
    ["expert_request: forbidden"],
    ["connection reset by peer"],
  ])("odmowa „%s” → toast z klucza expertRequestErrorI18nKey", async (message) => {
    planResolve({ error: message });
    await mountWithRow();
    fireEvent.click(approve());

    const expected = i18n.t(expertRequestErrorI18nKey(new Error(message)));
    await waitFor(() => expect(h.toastError).toHaveBeenCalledWith(expected));
    expect(expected).not.toContain(message);
    expect(h.toastSuccess).not.toHaveBeenCalled();
  });

  it("w trakcie rozstrzygania oba przyciski są zablokowane - drugi klik nie woła RPC", async () => {
    h.hangResolve = true;
    await mountWithRow();
    fireEvent.click(approve());

    await waitFor(() => expect(approve()).toBeDisabled());
    expect(decline()).toBeDisabled();
    fireEvent.click(approve());
    fireEvent.click(decline());
    expect(resolveCalls()).toHaveLength(1);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("udane rozstrzygnięcie przeładowuje listę - wiersz znika z kolejki", async () => {
    await mountWithRow();
    fireEvent.click(approve());
    const before = listCalls().length;
    h.rows = [];

    await waitFor(() => expect(listCalls().length).toBeGreaterThan(before));
    expect(await screen.findByText(pl.admin.empty)).toBeInTheDocument();
  });
});

describe("admin.expert-requests - nagłówek dokumentu", () => {
  it("panel z korespondencją użytkowników jest `noindex, nofollow`", async () => {
    const meta = await routeMeta(AdminExpertRequestsRoute);

    expect(meta).toContainEqual({ name: "robots", content: "noindex, nofollow" });
    for (const entry of meta) {
      if ("title" in entry) expect(entry.title).not.toBe("");
    }
  });
});
