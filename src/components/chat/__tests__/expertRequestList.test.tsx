// Skrzynka zapytań do ekspertów: „otrzymane" i „wysłane" - jedna lista dla
// profilu i dla czatu.
//
// CO JEST PRZEDMIOTEM DOWODU: kto pisze do kogo i z czym (cała treść, nie
// urywek), jakie decyzje widzi odbiorca, a jakie nadawca, co leci do mutacji,
// co mówi odmowa oraz wejście z powiadomienia. Wycofanie zapytania pilnuje
// `expertRequestCancel.test.tsx`.
//
// Decyzje są nieodwracalne z punktu widzenia nadawcy (odrzucenie zużywa jego
// pulę), więc odrzucenie pyta o potwierdzenie, a drugi klik niczego nie wysyła.
//
// RODO: osoby, tematy i treści są zmyślone.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";
import { smallTouchTargets } from "@/test/touchTargets";
import { renderWithQueryClient } from "@/test/renderWithQueryClient";
import type { ExpertRequestRow } from "@/lib/chat/useExpertRequests";

const h = vi.hoisted(() => ({
  query: {} as Record<string, unknown>,
  refetch: vi.fn(),
  decisions: [] as unknown[],
  outcome: { data: null } as { data: unknown } | { error: Error },
  isPending: false,
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
  scrolled: [] as unknown[],
}));

vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  Link: (await import("@/test/routerLinkStub")).RouterLinkStub,
}));
vi.mock("sonner", () => ({ toast: { success: h.toastSuccess, error: h.toastError } }));
vi.mock("@/lib/chat/useExpertRequests", () => ({
  EXPERT_REQUEST_BOX_LIMIT: 3,
  useMyExpertRequests: () => h.query,
  useResolveExpertRequest: () => ({
    isPending: h.isPending,
    mutate: (
      vars: unknown,
      options: { onSuccess: (data: unknown) => void; onError: (error: Error) => void },
    ) => {
      h.decisions.push(vars);
      if ("error" in h.outcome) options.onError(h.outcome.error);
      else options.onSuccess(h.outcome.data);
    },
  }),
}));

import "@/lib/i18n";
import { EXPERT_REQUEST_LIMITS } from "@/lib/chat/expertRequestForm";
import { expertRequestPl } from "@/lib/i18n-expert-request";
import { ExpertRequestList, type ExpertRequestListProps } from "../ExpertRequestList";

const pl = expertRequestPl.expertRequest;

/** Wiersz w PEŁNYM kształcie funkcji bazy - brakująca kolumna ma być błędem typów. */
function row(overrides: Partial<ExpertRequestRow> = {}): ExpertRequestRow {
  return {
    id: "req-1",
    sender_id: "user-nadawca",
    recipient_id: "user-odbiorca",
    counterpart_name: "Jan Pytający",
    counterpart_avatar: null,
    counterpart_slug: "jan-pytajacy",
    counterpart_title: "Analityk",
    counterpart_company: "Instytut Przykładowy",
    subject: "Konsultacja regulacyjna",
    reason: "Prośba o rozmowę na temat projektu rozporządzenia.",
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

function rows(data: ExpertRequestRow[] | undefined, extra: Record<string, unknown> = {}) {
  h.query = { data, isPending: false, isError: false, refetch: h.refetch, ...extra };
}

const onOpenConversation = vi.fn();
function renderList(props: Partial<ExpertRequestListProps> = {}) {
  return renderWithQueryClient(
    <ExpertRequestList box="received" onOpenConversation={onOpenConversation} {...props} />,
  );
}

const button = (name: string) => screen.getByRole("button", { name });

beforeEach(() => {
  vi.clearAllMocks();
  rows([row()]);
  h.decisions = [];
  h.outcome = { data: null };
  h.isPending = false;
  h.scrolled = [];
  // happy-dom nie implementuje `scrollIntoView`.
  Object.defineProperty(Element.prototype, "scrollIntoView", {
    configurable: true,
    writable: true,
    value: (options: unknown) => h.scrolled.push(options),
  });
});

describe("kto pisze do kogo i z czym", () => {
  it.each([
    ["received", pl.inbox.from],
    ["sent", pl.inbox.to],
  ] as const)("skrzynka „%s”: osoba, stanowisko i odnośnik do profilu", (box, label) => {
    renderList({ box });
    const item = screen.getByRole("listitem");
    expect(item).toHaveTextContent(`${label} Jan Pytający`);
    expect(item).toHaveTextContent("Analityk, Instytut Przykładowy");
    expect(within(item).getByRole("link", { name: "Jan Pytający" })).toHaveAttribute(
      "href",
      "/people/jan-pytajacy",
    );
    // Nazwisko to odnośnik w zdaniu - ma 24 px; pozostałe cele mają 44 px.
    expect(smallTouchTargets(item)).toEqual(["Jan Pytający"]);
  });

  it("osoba bez profilu i bez nazwy nie daje pustego wiersza ani odnośnika w nikąd", () => {
    rows([row({ counterpart_name: null, counterpart_slug: null, counterpart_title: null })]);
    renderList();
    expect(screen.getByText(pl.unknownPerson)).toBeVisible();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("rozwinięcie pokazuje CAŁĄ treść: pytania, oczekiwaną odpowiedź i linki z adresem", () => {
    rows([
      row({
        questions: ["Kogo obejmą opłaty?", "  ", "Od kiedy?"],
        expected_answers: "Krótka opinia na piśmie.",
        external_links: ["https://example.com/projekt", "javascript:alert(1)"],
      }),
    ]);
    renderList();
    expect(screen.getByText("Kogo obejmą opłaty?")).not.toBeVisible();

    const more = button(pl.inbox.more);
    expect(more).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(more);

    expect(screen.getByText("Kogo obejmą opłaty?")).toBeVisible();
    expect(screen.getByText("Od kiedy?")).toBeVisible();
    expect(screen.getByText("Krótka opinia na piśmie.")).toBeVisible();
    // Host na widoku i `noopener`; adres, który nie jest http(s), nie staje się linkiem.
    const links = screen
      .getAllByRole("link")
      .filter((link) => link.getAttribute("target") === "_blank");
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute("href", "https://example.com/projekt");
    expect(links[0]).toHaveTextContent("example.com");
    expect(links[0].getAttribute("rel")).toContain("noopener");
    expect(button(pl.inbox.less)).toHaveAttribute("aria-expanded", "true");
  });

  it("odrzucone pokazuje powód, a bez powodu mówi to wprost", () => {
    rows([
      row({ id: "a", status: "declined", decline_reason: "To nie moja dziedzina." }),
      row({ id: "b", status: "declined" }),
    ]);
    renderList({ box: "sent" });
    expect(screen.getByText(/To nie moja dziedzina/)).toBeVisible();
    expect(screen.getByText(pl.inbox.noDeclineReason)).toBeVisible();
  });
});

describe("decyzje odbiorcy", () => {
  const confirmDecline = () => {
    fireEvent.click(button(pl.actions.decline));
    return screen.getByRole("alertdialog");
  };

  it("oczekujące zapytanie daje PARĘ decyzji, nie wycofanie", () => {
    renderList();
    expect(button(pl.actions.approve)).toBeEnabled();
    expect(button(pl.actions.decline)).toBeEnabled();
    expect(screen.queryByRole("button", { name: pl.actions.cancel })).toBeNull();
  });

  it("przyjęcie działa od razu i otwiera rozmowę, którą założył serwer", () => {
    h.outcome = { data: { status: "approved", conversation_id: "conv-9" } };
    renderList();
    fireEvent.click(button(pl.actions.approve));

    expect(h.decisions).toEqual([{ requestId: "req-1", action: "approve" }]);
    expect(h.toastSuccess).toHaveBeenCalledWith(pl.inbox.openedToast);
    expect(onOpenConversation).toHaveBeenCalledWith("conv-9");
  });

  it("odrzucenie pyta, zanim cokolwiek wyśle, i przekazuje powód", () => {
    renderList();
    const question = confirmDecline();
    expect(question).toHaveTextContent("Konsultacja regulacyjna");
    expect(question).toHaveTextContent(pl.confirmDecline.description);
    expect(h.decisions).toEqual([]);

    fireEvent.change(within(question).getByRole("textbox"), {
      target: { value: "  To nie moja dziedzina.  " },
    });
    fireEvent.click(within(question).getByRole("button", { name: pl.confirmDecline.confirm }));

    expect(h.decisions).toEqual([
      { requestId: "req-1", action: "decline", note: "To nie moja dziedzina." },
    ]);
    expect(h.toastSuccess).toHaveBeenCalledWith(pl.confirmDecline.doneToast);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(onOpenConversation).not.toHaveBeenCalled();
  });

  it("powód jest nieobowiązkowy, ale za długi nie wyjdzie", () => {
    renderList();
    const question = confirmDecline();
    const confirm = within(question).getByRole("button", { name: pl.confirmDecline.confirm });
    const reason = within(question).getByRole("textbox");

    fireEvent.change(reason, { target: { value: "x".repeat(EXPERT_REQUEST_LIMITS.note + 1) } });
    expect(confirm).toBeDisabled();
    expect(within(question).getByText(pl.confirmDecline.tooLong)).toBeVisible();

    fireEvent.change(reason, { target: { value: "" } });
    fireEvent.click(confirm);
    expect(h.decisions).toEqual([{ requestId: "req-1", action: "decline" }]);
  });

  it("odmowa serwera nie udaje sukcesu i nie zamyka okna z powodem", () => {
    h.outcome = { error: new Error("expert_request: invalid status transition") };
    renderList();
    const question = confirmDecline();
    fireEvent.click(within(question).getByRole("button", { name: pl.confirmDecline.confirm }));

    expect(h.toastError).toHaveBeenCalledWith(pl.error.invalidTransition);
    expect(h.toastSuccess).not.toHaveBeenCalled();
    expect(screen.getByRole("alertdialog")).toBeVisible();
  });

  it("decyzja w locie blokuje przyciski - drugi klik nie wysyła drugiej", () => {
    h.isPending = true;
    renderList();
    expect(button(pl.actions.approve)).toBeDisabled();
    expect(button(pl.actions.decline)).toBeDisabled();
  });

  it("zapytanie rozstrzygnięte nie ma decyzji, za to prowadzi do rozmowy", () => {
    rows([row({ status: "approved", converted_conversation_id: "conv-3" })]);
    renderList();
    expect(screen.getByText(pl.status.approved)).toBeVisible();
    expect(screen.queryByRole("button", { name: pl.actions.approve })).toBeNull();
    fireEvent.click(button(pl.actions.openConversation));
    expect(onOpenConversation).toHaveBeenCalledWith("conv-3");
  });
});

describe("stany skrzynki", () => {
  it("wczytywanie jest ogłaszane", () => {
    rows(undefined, { isPending: true });
    renderList();
    expect(screen.getByRole("status")).toHaveTextContent(pl.box.loading);
  });

  it("awaria to nie pusta skrzynka i daje się ponowić", () => {
    rows(undefined, { isError: true });
    renderList();
    expect(screen.getByRole("alert")).toHaveTextContent(pl.box.loadError);
    fireEvent.click(button(pl.box.retry));
    expect(h.refetch).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["received", pl.box.emptyReceived],
    ["sent", pl.box.emptySent],
  ] as const)("pusta skrzynka „%s” ma swoje zdanie", (box, text) => {
    rows([]);
    renderList({ box });
    expect(screen.getByText(text)).toBeVisible();
    expect(screen.queryByRole("list")).toBeNull();
  });

  it("odebrane: czekające na decyzję stoją przed nowszymi rozstrzygniętymi", () => {
    rows([
      row({ id: "nowsze", subject: "Nowsze", status: "approved", created_at: "2026-08-09" }),
      row({ id: "czeka", subject: "Czeka", created_at: "2026-08-02" }),
    ]);
    renderList();
    const subjects = screen.getAllByRole("listitem").map((item) => item.textContent);
    expect(subjects[0]).toContain("Czeka");
  });

  it("lista ucięta przez serwer mówi, że starszych nie widać", () => {
    rows([row({ id: "a" }), row({ id: "b" })]);
    const { unmount } = renderList();
    expect(screen.queryByText(pl.box.limited)).toBeNull();
    unmount();

    rows([row({ id: "a" }), row({ id: "b" }), row({ id: "c" })]);
    renderList();
    expect(screen.getByText(pl.box.limited)).toBeVisible();
  });
});

describe("wejście z powiadomienia", () => {
  const TWO = [
    row(),
    row({ id: "req-2", subject: "Drugie zapytanie", questions: ["Od kiedy obowiązuje?"] }),
  ];

  it("wskazane zapytanie jest podświetlone, rozwinięte i przewinięte na środek", () => {
    rows(TWO);
    renderList({ highlightId: "req-2" });

    // `center`, nie domyślne „start" - wiersz chowałby się pod nagłówkiem profilu.
    expect(h.scrolled).toEqual([{ block: "center" }]);
    expect(screen.getByText("Od kiedy obowiązuje?")).toBeVisible();
    const highlighted = screen
      .getAllByRole("listitem")
      .filter((item) => item.className.includes("ring-1"));
    expect(highlighted.map((item) => item.textContent)).toEqual([
      expect.stringContaining("Drugie zapytanie"),
    ]);
  });

  it.each([undefined, "req-nieistniejace"])(
    "bez wskazania i przy obcym wskazaniu (%s) nic się nie przewija",
    (highlightId) => {
      rows(TWO);
      renderList({ highlightId });
      expect(h.scrolled).toEqual([]);
      expect(screen.getByText("Konsultacja regulacyjna")).toBeVisible();
    },
  );
});
