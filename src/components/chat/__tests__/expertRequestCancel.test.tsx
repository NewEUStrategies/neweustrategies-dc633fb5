// Ścieżka wycofania zapytania: od migracji 20260806160000 anulowanie NIE zwraca
// puli miesięcznej (licznik liczy wszystkie wysłane, inaczej pętla „wyślij →
// anuluj → wyślij” czyniła limit fikcją). Skoro cena kliknięcia wzrosła, UI
// musi ją pokazać PRZED wywołaniem RPC - te testy pilnują, że przycisk otwiera
// potwierdzenie, a nie od razu mutację, i że komunikat o puli tam jest.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { renderWithQueryClient } from "@/test/renderWithQueryClient";
import type { ExpertRequestBox, ExpertRequestRow } from "@/lib/chat/useExpertRequests";

const h = vi.hoisted(() => ({
  rows: [] as unknown[],
  decisions: [] as unknown[],
  error: null as Error | null,
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  Link: (await import("@/test/routerLinkStub")).RouterLinkStub,
}));
vi.mock("sonner", () => ({ toast: { success: h.toastSuccess, error: h.toastError } }));
vi.mock("@/lib/chat/useExpertRequests", () => ({
  EXPERT_REQUEST_BOX_LIMIT: 200,
  useMyExpertRequests: () => ({ data: h.rows, isPending: false, isError: false }),
  useResolveExpertRequest: () => ({
    isPending: false,
    mutate: (
      vars: unknown,
      options: { onSuccess: (data: unknown) => void; onError: (error: Error) => void },
    ) => {
      h.decisions.push(vars);
      if (h.error) options.onError(h.error);
      else options.onSuccess({ status: "cancelled" });
    },
  }),
}));

import "@/lib/i18n";
import { expertRequestPl } from "@/lib/i18n-expert-request";
import { ExpertRequestList } from "@/components/chat/ExpertRequestList";

const pl = expertRequestPl.expertRequest;

function row(overrides: Partial<ExpertRequestRow> = {}): ExpertRequestRow {
  return {
    id: "req-1",
    sender_id: "user-nadawca",
    recipient_id: "user-odbiorca",
    counterpart_name: "Anna Ekspertka",
    counterpart_avatar: null,
    counterpart_slug: null,
    counterpart_title: null,
    counterpart_company: null,
    subject: "Regulacja AI w UE",
    reason: "Chcę omówić stanowisko branży wobec projektu rozporządzenia.",
    questions: [],
    expected_answers: null,
    external_links: [],
    status: "pending",
    decline_reason: null,
    responded_at: null,
    converted_conversation_id: null,
    created_at: "2026-08-01T10:00:00Z",
    updated_at: "2026-08-01T10:00:00Z",
    ...overrides,
  };
}

const renderBox = (box: ExpertRequestBox) =>
  renderWithQueryClient(<ExpertRequestList box={box} onOpenConversation={vi.fn()} />);
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

beforeEach(() => {
  vi.clearAllMocks();
  h.rows = [row()];
  h.decisions = [];
  h.error = null;
});

describe("wycofanie zapytania (skrzynka „Wysłane”)", () => {
  it("kliknięcie „Wycofaj” NIE wywołuje RPC, tylko otwiera potwierdzenie z ceną", () => {
    renderBox("sent");
    click(pl.actions.cancel);

    expect(h.decisions).toEqual([]);
    expect(screen.getByText(pl.confirmCancel.title)).toBeInTheDocument();
    // Cena operacji: pula NIE wraca. To zdanie jest sednem tego okna.
    expect(screen.getByText(pl.confirmCancel.description)).toBeInTheDocument();
  });

  it("potwierdzenie wysyła akcję cancel dla właściwego wiersza i zamyka okno", () => {
    h.rows = [row({ id: "req-42" })];
    renderBox("sent");
    click(pl.actions.cancel);
    click(pl.confirmCancel.confirm);

    expect(h.decisions).toEqual([{ requestId: "req-42", action: "cancel" }]);
    expect(h.toastSuccess).toHaveBeenCalledWith(pl.confirmCancel.doneToast);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("rezygnacja z potwierdzenia zostawia zapytanie w spokoju", () => {
    renderBox("sent");
    click(pl.actions.cancel);
    click(pl.confirmCancel.keep);
    expect(h.decisions).toEqual([]);
  });

  it("odmowa serwera trafia w konkretny komunikat, nie w „Spróbuj ponownie”", () => {
    h.error = new Error("expert_request: invalid status transition");
    renderBox("sent");
    click(pl.actions.cancel);
    click(pl.confirmCancel.confirm);
    expect(h.toastError).toHaveBeenCalledWith(pl.error.invalidTransition);
  });

  it("skrzynka „Otrzymane” nie oferuje wycofania (to prawo nadawcy)", () => {
    renderBox("received");
    expect(screen.queryByRole("button", { name: pl.actions.cancel })).toBeNull();
  });

  it("wiersz rozstrzygnięty nie ma już akcji (maszyna stanów serwera)", () => {
    h.rows = [row({ status: "approved" })];
    renderBox("sent");
    expect(screen.queryByRole("button", { name: pl.actions.cancel })).toBeNull();
  });
});
