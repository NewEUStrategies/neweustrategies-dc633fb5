// ReportUserDialog: zgłoszenie osoby albo jednej wiadomości czatu do moderacji
// tenanta. Tryb wiadomości ma na końcu własny blok.
// Dialog jest sterowany z zewnątrz (popover ConnectButton), więc testujemy sam
// dialog. Domknięty słownik powodów jest kontraktem z CHECK-iem w bazie, a
// dedup i limit dzienny egzekwuje RPC - UI musi tylko odróżnić limit od
// zwykłego błędu.
//
// Cztery przypadki `ReportUserButton` odpadły 20260913 razem z komponentem:
// był wyeksportowany i przetestowany, a nie wołał go ŻADEN plik produkcyjny.
// Test kodu bez użytkownika to nie pokrycie, tylko koszt utrzymania, który
// wygląda jak pokrycie.
import { describe, expect, it, vi, beforeEach } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import {
  NETWORK_IDS,
  PEER_NAME,
  failingMutation,
  idleMutation,
  pendingMutation,
  succeedingMutation,
  translateKey as k,
  type MutationStub,
} from "@/test/network/fixtures";

type ReportVars = { userId: string; reason: string; details?: string };
type ReportMessageVars = { messageId: string; reason: string; details?: string };

const h = vi.hoisted(() => ({
  user: { id: "user-me" } as { id: string } | null,
  report: null as unknown,
  reportMessage: null as unknown,
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
  toastErrorMapper: vi.fn(),
}));

vi.mock("react-i18next", async () => (await import("@/test/network/fixtures")).reactI18nextStub());
vi.mock("@/lib/i18n-network", () => ({ ensureI18n: () => {} }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: h.user }) }));
vi.mock("@/lib/network/useConnections", () => ({
  useReportUser: () => h.report,
  useReportMessage: () => h.reportMessage,
}));
vi.mock("@/lib/toastError", () => ({ toastError: h.toastErrorMapper }));
vi.mock("sonner", () => ({ toast: { success: h.toastSuccess, error: h.toastError } }));

import { ReportUserDialog } from "@/components/network/ReportUserDialog";

const report = (): MutationStub<ReportVars, string> => h.report as MutationStub<ReportVars, string>;

const REASONS = ["spam", "harassment", "impersonation", "inappropriate", "other"] as const;

function renderDialog(open = true) {
  const onOpenChange = vi.fn();
  const view = render(
    <ReportUserDialog
      userId={NETWORK_IDS.peer}
      displayName={PEER_NAME}
      open={open}
      onOpenChange={onOpenChange}
    />,
  );
  return { ...view, onOpenChange };
}

function openReasonList(): void {
  fireEvent.keyDown(screen.getByRole("combobox", { name: k("network.reportReasonLabel") }), {
    key: "ArrowDown",
  });
}

function submit(): void {
  fireEvent.click(screen.getByRole("button", { name: k("network.reportSubmit") }));
}

beforeEach(() => {
  h.user = { id: NETWORK_IDS.me };
  h.report = idleMutation<ReportVars, string>();
  h.reportMessage = idleMutation<ReportMessageVars, string>();
  h.toastSuccess.mockClear();
  h.toastError.mockClear();
  h.toastErrorMapper.mockClear();
});

describe("ReportUserDialog", () => {
  it("zamknięty: nic nie renderuje", () => {
    const { container } = renderDialog(false);
    expect(container).toBeEmptyDOMElement();
  });

  it("otwarty: tytuł z nazwą osoby i wyjaśnienie, że zgłoszenie jest niewidoczne dla zgłaszanego", () => {
    renderDialog();
    expect(screen.getByText(k("network.reportTitle", { name: PEER_NAME }))).toBeInTheDocument();
    expect(screen.getByText(k("network.reportBody"))).toBeInTheDocument();
  });

  it("z klawiaturą na małym telefonie treść się przewija, więc tytuł i krzyżyk nie wychodzą poza ekran", () => {
    renderDialog();
    expect(screen.getByRole("dialog").className).toMatch(/max-h-\[90dvh\].*overflow-y-auto/);
  });

  it("słownik powodów jest domknięty i zgodny z CHECK-iem bazy", () => {
    renderDialog();
    openReasonList();
    const options = screen.getAllByRole("option").map((o) => o.textContent);
    expect(options).toEqual(REASONS.map((r) => k(`network.reportReasons.${r}`)));
  });

  it("domyślny powód to spam, a szczegóły mają limit 1000 znaków", () => {
    renderDialog();
    expect(
      screen.getByRole("combobox", { name: k("network.reportReasonLabel") }),
    ).toHaveTextContent(k("network.reportReasons.spam"));
    expect(screen.getByRole("textbox", { name: k("network.reportDetailsLabel") })).toHaveAttribute(
      "maxlength",
      "1000",
    );
  });

  it("wysyłka: RPC dostaje osobę, powód i szczegóły; sukces zamyka dialog", () => {
    h.report = succeedingMutation<ReportVars, string>("report-1");
    const { onOpenChange } = renderDialog();
    fireEvent.change(screen.getByRole("textbox", { name: k("network.reportDetailsLabel") }), {
      target: { value: "Masowe zaproszenia do sieci" },
    });
    submit();

    expect(report().lastVars()).toEqual({
      userId: NETWORK_IDS.peer,
      reason: "spam",
      details: "Masowe zaproszenia do sieci",
    });
    expect(h.toastSuccess).toHaveBeenCalledWith(k("network.reportedToast"));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("zmiana powodu trafia do RPC", () => {
    h.report = succeedingMutation<ReportVars, string>("report-1");
    renderDialog();
    openReasonList();
    fireEvent.click(screen.getByRole("option", { name: k("network.reportReasons.harassment") }));
    submit();
    expect(report().lastVars()?.reason).toBe("harassment");
  });

  it("limit dzienny zgłoszeń: własny komunikat, dialog zostaje otwarty", () => {
    h.report = failingMutation<ReportVars, string>("report_user: rate limited");
    const { onOpenChange } = renderDialog();
    submit();
    expect(h.toastError).toHaveBeenCalledWith(k("network.reportRateLimited"));
    expect(h.toastErrorMapper).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });

  it("inny błąd: generyczny mapper", () => {
    h.report = failingMutation<ReportVars, string>("permission denied");
    renderDialog();
    submit();
    expect(h.toastErrorMapper).toHaveBeenCalledTimes(1);
    expect(h.toastErrorMapper.mock.calls[0][1]).toBe("save");
  });

  it("wysyłka w locie: przycisk zablokowany (dedup i tak jest w bazie)", () => {
    h.report = pendingMutation<ReportVars, string>();
    renderDialog();
    expect(screen.getByRole("button", { name: k("network.reportSubmit") })).toBeDisabled();
  });
});

describe("ReportUserDialog - zgłoszenie wiadomości", () => {
  const MESSAGE = "msg-1";
  const reportMessage = () => h.reportMessage as MutationStub<ReportMessageVars, string>;

  function renderMessageDialog(messageId: string | null = MESSAGE) {
    const onOpenChange = vi.fn();
    const ui = (id: string | null) => (
      <ReportUserDialog messageId={id} open={id !== null} onOpenChange={onOpenChange} />
    );
    const view = render(ui(messageId));
    return { onOpenChange, show: (id: string | null) => view.rerender(ui(id)) };
  }

  const details = () =>
    screen.getByRole<HTMLTextAreaElement>("textbox", { name: k("network.reportDetailsLabel") });

  it("mówi, że moderacja dostanie kopię wiadomości", () => {
    renderMessageDialog();
    expect(screen.getByText(k("network.reportMessageTitle"))).toBeInTheDocument();
    expect(screen.getByText(k("network.reportMessageBody"))).toBeInTheDocument();
  });

  it("bez wiadomości nic nie renderuje", () => {
    renderMessageDialog(null);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("wysyła id wiadomości, a nie osoby; sukces zamyka dialog", () => {
    h.reportMessage = succeedingMutation<ReportMessageVars, string>("report-1");
    const { onOpenChange } = renderMessageDialog();
    fireEvent.change(details(), { target: { value: "Groźba" } });
    submit();

    expect(reportMessage().lastVars()).toEqual({
      messageId: MESSAGE,
      reason: "spam",
      details: "Groźba",
    });
    expect(report().lastVars()).toBeUndefined();
    expect(h.toastSuccess).toHaveBeenCalledWith(k("network.reportedToast"));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("dopisek i powód nie przechodzą na następną wiadomość", () => {
    const { show } = renderMessageDialog();
    fireEvent.change(details(), { target: { value: "Dopisek do pierwszej" } });
    openReasonList();
    fireEvent.click(screen.getByRole("option", { name: k("network.reportReasons.harassment") }));
    show(null);
    show("msg-2");

    expect(details().value).toBe("");
    expect(
      screen.getByRole("combobox", { name: k("network.reportReasonLabel") }),
    ).toHaveTextContent(k("network.reportReasons.spam"));
  });

  it("spóźniona odpowiedź o pierwszej nie zamyka formularza otwartego dla drugiej", () => {
    const { onOpenChange, show } = renderMessageDialog();
    submit();
    const late = reportMessage().mutate.mock.calls[0]?.[1];
    show(null);
    show("msg-2");
    fireEvent.change(details(), { target: { value: "Dopisek do drugiej" } });

    act(() => late?.onSuccess?.("report-1"));
    expect(h.toastSuccess).toHaveBeenCalledWith(k("network.reportedToast"));
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(details().value).toBe("Dopisek do drugiej");
  });

  it("wiadomość już niedostępna: dialog się zamyka i mówi dlaczego", () => {
    h.reportMessage = failingMutation<ReportMessageVars, string>("reports: message not available");
    const { onOpenChange } = renderMessageDialog();
    submit();
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(h.toastError).toHaveBeenCalledWith(k("network.reportMessageGone"));
    expect(h.toastErrorMapper).not.toHaveBeenCalled();
  });

  it("limit dzienny ma ten sam komunikat co zgłoszenie osoby", () => {
    h.reportMessage = failingMutation<ReportMessageVars, string>("reports: rate limited");
    const { onOpenChange } = renderMessageDialog();
    submit();
    expect(h.toastError).toHaveBeenCalledWith(k("network.reportRateLimited"));
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("baza bez tej funkcji: zdanie zamiast formularza i żadnego toasta", () => {
    h.reportMessage = failingMutation<ReportMessageVars, string>(
      Object.assign(new Error("Could not find the function"), { code: "PGRST202" }),
    );
    const { onOpenChange } = renderMessageDialog();
    submit();

    expect(screen.getByRole("status")).toHaveTextContent(k("network.reportMessageUnavailable"));
    expect(screen.queryByRole("button", { name: k("network.reportSubmit") })).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(h.toastError).not.toHaveBeenCalled();
    expect(h.toastErrorMapper).not.toHaveBeenCalled();
  });

  it("inny błąd: generyczny mapper", () => {
    h.reportMessage = failingMutation<ReportMessageVars, string>("permission denied");
    renderMessageDialog();
    submit();
    expect(h.toastErrorMapper.mock.calls[0]?.[1]).toBe("save");
  });

  it("wysyłka w locie blokuje przycisk", () => {
    h.reportMessage = pendingMutation<ReportMessageVars, string>();
    renderMessageDialog();
    expect(screen.getByRole("button", { name: k("network.reportSubmit") })).toBeDisabled();
  });
});
