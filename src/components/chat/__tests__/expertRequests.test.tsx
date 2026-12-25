// Formularz „Zapytanie do eksperta" od kliknięcia do RPC oraz skrzynka zapytań
// w czacie na prawdziwych hakach.
//
// CO JEST PRZEDMIOTEM DOWODU. Ta ścieżka jest PŁATNA i JEDNOKIERUNKOWA:
// wysłane zapytanie zjada miesięczną pulę nadawcy i nie wraca nawet po
// wycofaniu. Dowodzimy więc rzeczy, których czysta reguła nie dowiedzie:
//   * powód, dla którego zapytania nie da się wysłać (moduł, ekspert, pula),
//     pada PRZED formularzem,
//   * prefill ląduje w polu tematu, a zmiana odbiorcy NIE przenosi treści
//     pisanej dla kogoś innego,
//   * błędne pole zatrzymuje wysyłkę, mówi co poprawić i dostaje fokus,
//     a za długi tekst nie jest ucinany,
//   * `send_expert_request` dostaje KOMPLET i NAZWY argumentów,
//   * odmowa serwera zostawia treść w polach i mówi, co się stało,
//   * skrzynka czyta `received` i oddaje rozmowę założoną przez serwer.
//
// ŚWIADOMIE POZA ZAKRESEM (mają własne dowody):
//   * mechanika szyny: `src/lib/chat/__tests__/chatBuses.test.ts`,
//   * tabela dopasowań błędów: `src/lib/chat/__tests__/expertRequestErrors.test.ts`,
//   * granice pól: `src/lib/chat/__tests__/expertRequestForm.test.ts`,
//   * karta i decyzje: `expertRequestList.test.tsx`, `expertRequestCancel.test.tsx`,
//   * autoryzacja, granica tenanta i pula - mieszkają w SECURITY DEFINER RPC.
//
// RODO: wszystkie osoby, tematy i treści są zmyślone, linki wskazują wyłącznie
// na `example.org`, identyfikatory pochodzą z `CHAT_IDS`.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { renderWithQueryClient } from "@/test/renderWithQueryClient";
import { smallTouchTargets } from "@/test/touchTargets";
import { CHAT_IDS, type SupabaseRpcStub } from "@/test/chat/fixtures";
import type { ExpertRequestQuota, ExpertRequestRow } from "@/lib/chat/useExpertRequests";

// UWAGA: fabryka `vi.hoisted` biegnie PRZED importami pliku, więc nie wolno
// jej czytać `CHAT_IDS` - tożsamość ustawia `beforeEach`.
const h = vi.hoisted(() => ({
  user: null as { id: string } | null,
  modules: { chat_enabled: true, expert_requests_enabled: true },
  /** Wiersz `profiles_public` odbiorcy. */
  recipient: null as Record<string, unknown> | null,
  /** Wstrzymuje odpowiedź na wysyłkę. */
  gate: null as Promise<void> | null,
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}));

const stubs = vi.hoisted(() => ({ rpc: null as SupabaseRpcStub | null }));

vi.mock("@/integrations/supabase/client", async () => {
  const fixtures = await import("@/test/chat/fixtures");
  const rpc = fixtures.supabaseRpcStub();
  stubs.rpc = rpc;
  return {
    supabase: {
      rpc: async (name: string, args?: Record<string, unknown>) => {
        const answer = await rpc.rpc(name, args);
        if (name === "send_expert_request" && h.gate) await h.gate;
        return answer;
      },
      from: (table: string) => {
        if (table !== "profiles_public") throw new Error(`test: nieoczekiwana tabela ${table}`);
        return {
          select: () => ({
            eq: () => ({ maybeSingle: async () => ({ data: h.recipient, error: null }) }),
          }),
        };
      },
    },
  };
});

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: h.user, tenantId: CHAT_IDS.tenant }),
}));
vi.mock("@/lib/community/useCommunityModules", () => ({ useCommunityModules: () => h.modules }));
vi.mock("sonner", () => ({ toast: { success: h.toastSuccess, error: h.toastError } }));
vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  Link: (await import("@/test/routerLinkStub")).RouterLinkStub,
}));

import i18n from "@/lib/i18n";
import { expertRequestPl } from "@/lib/i18n-expert-request";
import { EXPERT_REQUEST_LIMITS } from "@/lib/chat/expertRequestForm";
import { ExpertRequestDialog, type ExpertRequestDialogProps } from "../ExpertRequestDialog";
import { ExpertRequestDialogHost } from "../ExpertRequestDialogHost";
import { ExpertRequestsInbox } from "../ExpertRequestsInbox";
import {
  closeExpertRequestDialog,
  openExpertRequestDialog,
  subscribeExpertRequestDialog,
  type ExpertRequestPrefill,
} from "@/lib/chat/expertRequestDialogBus";

const T = expertRequestPl.expertRequest;
/** Minimum, które przepuszcza formularz (temat z prefillu + powód). */
const REASON = "Chcielibyśmy poznać stanowisko wobec projektu rozporządzenia.";

function rpc(): SupabaseRpcStub {
  const stub = stubs.rpc;
  if (!stub) throw new Error("test: atrapa RPC nie została utworzona przez fabrykę vi.mock");
  return stub;
}

function quotaOf(overrides: Partial<ExpertRequestQuota> = {}): ExpertRequestQuota {
  return { quota: 5, used: 1, remaining: 4, unlimited: false, direct: false, ...overrides };
}

function prefillOf(overrides: Partial<ExpertRequestPrefill> = {}): ExpertRequestPrefill {
  return {
    recipientId: CHAT_IDS.peer,
    recipientName: "Zofia Testowa",
    recipientAvatar: null,
    subject: "Pakiet energetyczny 2030",
    ...overrides,
  };
}

/** Wiersz w PEŁNYM kształcie funkcji bazy - brakująca kolumna ma być błędem typów. */
function requestRow(overrides: Partial<ExpertRequestRow> = {}): ExpertRequestRow {
  return {
    id: "req-1",
    sender_id: CHAT_IDS.peer,
    recipient_id: CHAT_IDS.me,
    counterpart_name: "Zofia Testowa",
    counterpart_avatar: null,
    counterpart_slug: "zofia-testowa",
    counterpart_title: null,
    counterpart_company: null,
    subject: "Konsultacja regulacyjna",
    reason: "Prośba o rozmowę o skutkach projektu rozporządzenia dla sektora.",
    questions: [],
    expected_answers: null,
    external_links: [],
    status: "pending",
    decline_reason: null,
    responded_at: null,
    converted_conversation_id: null,
    created_at: "2026-08-30T10:00:00.000Z",
    updated_at: "2026-08-30T10:00:00.000Z",
    ...overrides,
  };
}

beforeEach(() => {
  h.user = { id: CHAT_IDS.me };
  h.modules = { chat_enabled: true, expert_requests_enabled: true };
  h.recipient = {
    display_name: "Zofia Testowa",
    avatar_url: null,
    job_title: "Ekspertka ds. energii",
    current_company: "Instytut Przykładowy",
    expert_requests_enabled: true,
  };
  h.gate = null;
  h.toastSuccess.mockClear();
  h.toastError.mockClear();
  rpc().reset();
  rpc().setData("my_expert_request_quota", quotaOf());
  rpc().setData("send_expert_request", "req-nowe");
  rpc().setData("list_my_expert_requests", []);
  // Szyna trzyma stan modułowy (zaległy prefill do odtworzenia), więc każdy
  // test zaczyna od czystej karty.
  const off = subscribeExpertRequestDialog(() => {});
  off();
  closeExpertRequestDialog();
});

afterEach(() => cleanup());

function renderDialog(overrides: Partial<ExpertRequestDialogProps> = {}) {
  const props: ExpertRequestDialogProps = {
    open: true,
    onOpenChange: vi.fn(),
    prefill: prefillOf(),
    ...overrides,
  };
  const view = renderWithQueryClient(<ExpertRequestDialog {...props} />);
  /** Podmiana propsów BEZ gubienia klienta zapytań (a więc i cache puli). */
  const rerenderWith = (next: Partial<ExpertRequestDialogProps>) =>
    view.rerender(
      <QueryClientProvider client={view.queryClient}>
        <ExpertRequestDialog {...{ ...props, ...next }} />
      </QueryClientProvider>,
    );
  return { ...view, props, rerenderWith };
}

// Pole wymagane ma w etykiecie gwiazdkę, więc szukamy po początku nazwy.
const field = (label: string) =>
  screen.getByRole("textbox", { name: (name) => name.startsWith(label) });
const subject = () => field(T.fields.subject);
const reason = () => field(T.fields.reason);
const question = (n: number) => field(i18n.t("expertRequest.fields.questionPlaceholder", { n }));
const link = (n: number) => field(i18n.t("expertRequest.fields.linkPlaceholder", { n }));
const type = (target: HTMLElement, value: string) =>
  fireEvent.change(target, { target: { value } });
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const sends = () => rpc().callsFor("send_expert_request");

describe("ExpertRequestDialog - otwarcie", () => {
  it("prefill wypełnia temat i nazywa odbiorcę, a uzasadnienie zostaje puste", async () => {
    renderDialog();

    expect(screen.getByRole("dialog", { name: T.dialogTitle })).toBeInTheDocument();
    expect(screen.getByText("Zofia Testowa")).toBeInTheDocument();
    expect(await screen.findByText("Ekspertka ds. energii, Instytut Przykładowy")).toBeVisible();
    expect(subject()).toHaveValue("Pakiet energetyczny 2030");
    expect(reason()).toHaveValue("");
    expect(smallTouchTargets(screen.getByRole("dialog"))).toEqual([]);
  });

  it("nazwę odbiorcy dowozi profil, a gdy go nie widać - neutralne określenie", async () => {
    const { unmount } = renderDialog({ prefill: prefillOf({ recipientName: null }) });
    expect(await screen.findByText("Zofia Testowa")).toBeVisible();
    unmount();

    h.recipient = null;
    renderDialog({ prefill: prefillOf({ recipientName: null }) });
    expect(screen.getByText(T.unknownPerson)).toBeVisible();
  });

  it("zamknięte okno nie renderuje formularza", () => {
    renderDialog({ open: false });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("ZMIANA ODBIORCY czyści treść pisaną dla poprzedniego eksperta", () => {
    const { rerenderWith } = renderDialog();
    type(reason(), "Treść przeznaczona dla pierwszego odbiorcy - poufna.");

    rerenderWith({
      prefill: prefillOf({ recipientId: CHAT_IDS.peerTwo, subject: "Rewizja taksonomii" }),
    });

    expect(subject()).toHaveValue("Rewizja taksonomii");
    expect(reason()).toHaveValue("");
  });
});

describe("ExpertRequestDialog - powód odmowy przed formularzem", () => {
  const expectNoForm = () => {
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("button", { name: T.submit })).toBeNull();
  };

  it.each([
    [true, false],
    [false, true],
  ])("moduł wyłączony w organizacji (czat %s, zapytania %s)", (chat, requests) => {
    h.modules = { chat_enabled: chat, expert_requests_enabled: requests };
    const { props } = renderDialog();
    expect(screen.getByText(T.unavailable.module)).toBeVisible();
    expectNoForm();
    // Okno ma też krzyżyk o tej samej nazwie.
    fireEvent.click(screen.getByText(T.close, { selector: "button" }));
    expect(props.onOpenChange).toHaveBeenCalledWith(false);
  });

  it("ekspert nie przyjmuje zapytań", async () => {
    h.recipient = { ...h.recipient, expert_requests_enabled: false };
    renderDialog();
    expect(await screen.findByText(T.unavailable.recipient)).toBeVisible();
    expectNoForm();
    // Inny plan tego nie zmieni, więc cennika tu nie ma.
    expect(screen.queryByRole("link")).toBeNull();
  });

  it.each([
    [
      "pula wyczerpana",
      quotaOf({ quota: 3, used: 3, remaining: 0 }),
      () => i18n.t("expertRequest.quota.exhausted", { quota: 3 }),
      T.plansWithMore,
    ],
    [
      "plan bez zapytań",
      quotaOf({ quota: 0, used: 0, remaining: 0 }),
      () => i18n.t("expertRequest.quota.none"),
      T.plansWithRequests,
    ],
  ])("%s: powód i droga do cennika, bez formularza", async (_label, quota, text, link) => {
    rpc().setData("my_expert_request_quota", quota);
    const { props } = renderDialog();

    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(text()));
    expectNoForm();
    // Okno nie może zostać nad cennikiem.
    fireEvent.click(screen.getByRole("link", { name: link }));
    expect(props.onOpenChange).toHaveBeenCalledWith(false);
  });

  it("pula dostępna: ile zostało, kiedy się odnowi i że wycofane też się liczą", async () => {
    renderDialog();
    const status = await screen.findByRole("status");
    expect(status).toHaveTextContent(
      i18n.t("expertRequest.quota.remaining", { remaining: 4, quota: 5 }),
    );
    expect(status).toHaveTextContent(/Pula odnowi się 1 \p{L}+/u);
    expect(status).toHaveTextContent(T.quota.cancelledCounts);
  });

  it("plan z pisaniem wprost nie widzi licznika ani cennika", async () => {
    rpc().setData("my_expert_request_quota", quotaOf({ quota: 100000, direct: true }));
    renderDialog();
    const status = await screen.findByRole("status");
    expect(status).toHaveTextContent(T.quota.direct);
    expect(status.textContent).not.toMatch(/\d/);
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByRole("button", { name: T.submit })).toBeEnabled();
  });
});

describe("ExpertRequestDialog - bramka wysyłki", () => {
  it("puste i za krótkie pola: komunikat przy każdym, fokus na pierwszym, zero RPC", () => {
    renderDialog({ prefill: prefillOf({ subject: "" }) });
    type(reason(), "Za krótko");
    click(T.submit);

    expect(screen.getByText(T.validation.subject)).toBeVisible();
    expect(screen.getByText(T.validation.reason)).toBeVisible();
    expect(screen.getByText(T.validation.summary)).toBeVisible();
    expect(subject()).toHaveFocus();
    expect(subject()).toHaveAttribute("aria-invalid", "true");

    // Poprawione pole przestaje świecić od razu, bez kolejnego kliknięcia.
    type(subject(), "Pakiet energetyczny");
    expect(screen.queryByText(T.validation.subject)).toBeNull();
    expect(sends()).toHaveLength(0);
  });

  it("za długi tekst NIE jest ucinany: licznik pokazuje nadmiar i zatrzymuje wysyłkę", () => {
    renderDialog();
    const long = "x".repeat(EXPERT_REQUEST_LIMITS.question.max + 1);
    type(reason(), REASON);
    type(question(1), long);
    click(T.submit);

    expect(question(1)).toHaveValue(long);
    expect(screen.getByText("501/500")).toBeVisible();
    expect(screen.getByText(T.validation.question)).toBeVisible();
    expect(question(1)).toHaveFocus();
    expect(sends()).toHaveLength(0);
  });

  it("link bez schematu http(s) zatrzymuje wysyłkę", () => {
    renderDialog();
    type(reason(), REASON);
    click(T.fields.addLink);
    type(link(1), "example.org/analiza");
    click(T.submit);
    expect(screen.getByText(T.validation.link)).toBeVisible();
    expect(sends()).toHaveLength(0);
  });

  it("w trakcie wysyłania drugi klik nie wysyła drugiego zapytania", async () => {
    h.gate = new Promise(() => {});
    renderDialog();
    type(reason(), REASON);
    click(T.submit);

    const busy = await screen.findByRole("button", { name: T.sending });
    expect(busy).toBeDisabled();
    const form = document.querySelector("form");
    if (!form) throw new Error("test: brak formularza");
    fireEvent.submit(form);
    expect(sends()).toHaveLength(1);
  });
});

describe("ExpertRequestDialog - kontrakt wywołania send_expert_request", () => {
  it("wysyłka niesie KOMPLET argumentów, przycięte napisy i tylko wypełnione pytania", async () => {
    const { props } = renderDialog();
    type(subject(), "   Pakiet energetyczny 2030   ");
    type(reason(), `  ${REASON}  `);
    type(question(1), "Jaki jest harmonogram prac nad projektem?");
    // Drugie pytanie zostaje PUSTE - pusty wiersz formularza nie jest pytaniem.
    click(T.fields.addQuestion);
    type(field(T.fields.expectedAnswers), "Krótka lista rekomendacji.");
    click(T.fields.addLink);
    type(link(1), "https://example.org/analiza");
    click(T.submit);

    await waitFor(() => expect(h.toastSuccess).toHaveBeenCalledWith(T.sentToast));
    expect(sends().map((call) => call.args)).toEqual([
      {
        p_recipient_id: CHAT_IDS.peer,
        p_subject: "Pakiet energetyczny 2030",
        p_reason: REASON,
        p_questions: ["Jaki jest harmonogram prac nad projektem?"],
        p_external_links: ["https://example.org/analiza"],
        p_expected_answers: "Krótka lista rekomendacji.",
      },
    ]);
    expect(props.onOpenChange).toHaveBeenCalledWith(false);
  });

  it("nieużyte pola opcjonalne NIE jadą do serwera jako puste napisy", async () => {
    renderDialog();
    type(reason(), REASON);
    click(T.submit);

    await waitFor(() => expect(sends()).toHaveLength(1));
    const [call] = sends();
    expect(call.arg("p_questions")).toEqual([]);
    expect(call.arg("p_external_links")).toEqual([]);
    expect(call.has("p_expected_answers")).toBe(false);
  });

  it("zamknięcie okna w trakcie wysyłania nie zjada potwierdzenia", async () => {
    let answer: () => void = () => {};
    h.gate = new Promise((resolve) => {
      answer = resolve;
    });
    const { unmount } = renderDialog();
    type(reason(), REASON);
    click(T.submit);
    await waitFor(() => expect(sends()).toHaveLength(1));
    unmount();
    answer();
    await waitFor(() => expect(h.toastSuccess).toHaveBeenCalledWith(T.sentToast));
  });

  it.each([
    ["expert_request: recipient not accepting requests", T.error.recipientDisabled],
    ["expert_request: monthly quota exceeded", T.error.monthlyQuota],
    ["expert_request: feature disabled", T.error.featureDisabled],
    ["coś poszło nie tak po stronie bazy", T.error.generic],
  ])("odmowa „%s”: zdanie przy przycisku, okno i treść zostają", async (message, expected) => {
    rpc().setError("send_expert_request", message);
    const { props } = renderDialog();
    type(reason(), REASON);
    click(T.submit);

    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(expected));
    expect(reason()).toHaveValue(REASON);
    expect(props.onOpenChange).not.toHaveBeenCalled();
    expect(h.toastSuccess).not.toHaveBeenCalled();
  });

  it("Anuluj nie wysyła niczego, a klik obok okna nie kasuje pisanej treści", () => {
    const { props } = renderDialog();
    type(reason(), REASON);
    fireEvent.pointerDown(document.body);
    fireEvent.click(document.body);
    expect(props.onOpenChange).not.toHaveBeenCalled();

    click(T.cancel);
    expect(props.onOpenChange).toHaveBeenCalledWith(false);
    expect(sends()).toHaveLength(0);
  });
});

describe("ExpertRequestDialog - pytania i linki", () => {
  it("najwyżej pięć pytań; ostatniego nie da się usunąć, a przyciski mówią, które pole", () => {
    renderDialog();
    const remove = (n: number) => i18n.t("expertRequest.fields.removeQuestion", { n });
    expect(screen.queryByRole("button", { name: remove(1) })).toBeNull();

    for (let i = 0; i < 4; i += 1) click(T.fields.addQuestion);
    expect(screen.queryByRole("button", { name: T.fields.addQuestion })).toBeNull();

    type(question(1), "Pierwsze pytanie");
    type(question(2), "Drugie pytanie");
    click(remove(1));
    expect(question(1)).toHaveValue("Drugie pytanie");
    expect(screen.getByRole("button", { name: T.fields.addQuestion })).toBeVisible();
  });

  it("najwyżej trzy linki, a każdy da się usunąć", () => {
    renderDialog();
    for (let i = 0; i < 3; i += 1) click(T.fields.addLink);
    expect(link(3)).toBeVisible();
    expect(screen.queryByRole("button", { name: T.fields.addLink })).toBeNull();
    for (let i = 0; i < 3; i += 1) click(i18n.t("expertRequest.fields.removeLink", { n: 1 }));
    expect(screen.queryByRole("textbox", { name: /Link 1/ })).toBeNull();
  });
});

describe("ExpertRequestDialogHost", () => {
  it("bez żądania z szyny nie renderuje nic widocznego", () => {
    renderWithQueryClient(<ExpertRequestDialogHost />);
    expect(screen.queryByText(T.dialogTitle)).not.toBeInTheDocument();
  });

  it("żądanie z szyny otwiera dialog z prefillem odbiorcy", async () => {
    renderWithQueryClient(<ExpertRequestDialogHost />);

    act(() => {
      openExpertRequestDialog(prefillOf({ subject: "Rewizja taksonomii" }));
    });

    expect(await screen.findByText(T.dialogTitle)).toBeInTheDocument();
    expect(screen.getByText("Zofia Testowa")).toBeInTheDocument();
    expect(subject()).toHaveValue("Rewizja taksonomii");
  });

  it("zamknięcie dialogu przez formularz kasuje żądanie w hoście", async () => {
    renderWithQueryClient(<ExpertRequestDialogHost />);
    act(() => {
      openExpertRequestDialog(prefillOf());
    });
    expect(await screen.findByText(T.dialogTitle)).toBeInTheDocument();

    click(T.cancel);

    await waitFor(() => expect(screen.queryByText(T.dialogTitle)).not.toBeInTheDocument());
  });

  it("zamknięcie z szyny (null) też gasi dialog", async () => {
    renderWithQueryClient(<ExpertRequestDialogHost />);
    act(() => {
      openExpertRequestDialog(prefillOf());
    });
    expect(await screen.findByText(T.dialogTitle)).toBeInTheDocument();

    act(() => {
      closeExpertRequestDialog();
    });

    await waitFor(() => expect(screen.queryByText(T.dialogTitle)).not.toBeInTheDocument());
  });

  it("ODMONTOWANIE hosta zdejmuje subskrypcję szyny", () => {
    const { unmount } = renderWithQueryClient(<ExpertRequestDialogHost />);
    unmount();

    // Gdyby host nie odsubskrybował, emisja trafiłaby do jego (martwego)
    // nasłuchu zamiast zostać zapamiętana do odtworzenia. Odebranie prefillu
    // przez ŚWIEŻEGO subskrybenta jest więc dowodem posprzątania.
    const seen: Array<ExpertRequestPrefill | null> = [];
    openExpertRequestDialog(prefillOf({ subject: "Po odmontowaniu" }));
    const off = subscribeExpertRequestDialog((value) => seen.push(value));

    expect(seen).toEqual([prefillOf({ subject: "Po odmontowaniu" })]);
    off();
  });
});

describe("ExpertRequestsInbox - skrzynka w czacie", () => {
  it("czyta WYŁĄCZNIE skrzynkę odbiorcy (`received`)", async () => {
    renderWithQueryClient(<ExpertRequestsInbox onOpenConversation={vi.fn()} />);
    expect(await screen.findByText(T.box.emptyReceived)).toBeVisible();
    expect(rpc().lastCall("list_my_expert_requests")?.args).toEqual({ p_box: "received" });
  });

  it("przyjęcie woła RPC i oddaje rozmowę założoną przez serwer", async () => {
    rpc().setData("list_my_expert_requests", [requestRow({ id: "req-77" })]);
    rpc().setData("resolve_expert_request", {
      status: "approved",
      conversation_id: CHAT_IDS.conversation,
    });
    const onOpenConversation = vi.fn();
    renderWithQueryClient(<ExpertRequestsInbox onOpenConversation={onOpenConversation} />);

    fireEvent.click(await screen.findByRole("button", { name: T.actions.approve }));

    await waitFor(() => expect(onOpenConversation).toHaveBeenCalledWith(CHAT_IDS.conversation));
    expect(rpc().lastCall("resolve_expert_request")?.args).toEqual({
      p_request_id: "req-77",
      p_action: "approve",
    });
  });
});
