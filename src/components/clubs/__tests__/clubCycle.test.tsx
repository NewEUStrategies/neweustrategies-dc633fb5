// Cykl pracy klubu na ekranie: pasek nad strumieniem, sekcja harmonogramu,
// karta, zgoda na rolę, pozycja menu i formularz.
//
// CO TU SIĘ REALNIE PSUJE. (1) Pasek jest dodatkiem do strumienia: przy braku
// cyklu, błędzie i bazie bez funkcji nie może zostawić śladu. (2) Nazwisko
// pokazuje się dopiero po zgodzie, a pytanie o zgodę widzi tylko ta osoba.
// (3) Zapis bez wiedzy prowadzącego nie może zdjąć roli osoby ukrytej.
//
// Teksty idą z PRAWDZIWEGO słownika, więc brak klucza oblewa test.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

const h = vi.hoisted(() => ({
  userId: "user-me" as string | null,
  cycles: { data: undefined, isPending: true, isError: false } as {
    data: { available: boolean; rows: unknown[] } | undefined;
    isPending: boolean;
    isError: boolean;
  },
  milestonesPending: false,
  documents: [] as unknown[],
  members: [] as unknown[],
  saveError: null as unknown,
  respond: vi.fn(),
  remove: vi.fn(),
  save: vi.fn(),
  addDocument: vi.fn(),
  addPending: false,
  refetch: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
  dialogLoaded: vi.fn(),
}));

vi.mock("react-i18next", async () => (await import("@/test/i18nReal")).reactI18nextMock("pl"));
vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  Link: (await import("@/test/routerLinkStub")).RouterLinkStub,
}));
vi.mock("sonner", () => ({ toast: { success: h.toastSuccess, error: h.toastError } }));
vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: h.userId === null ? null : { id: h.userId } }),
}));
vi.mock("@/components/ui/select", async () =>
  (await import("@/test/reactStubs")).radixSelectStub(await import("react")),
);
vi.mock("@/lib/clubs/useClubCycles", () => ({
  useClubCycles: () => ({ ...h.cycles, refetch: h.refetch }),
  useRespondClubCycleRole: () => ({ mutate: h.respond, isPending: false }),
  useDeleteClubCycle: () => ({ mutate: h.remove, isPending: false }),
  useUpsertClubCycle: () => ({
    mutate: h.save,
    isPending: false,
    isError: h.saveError !== null,
    error: h.saveError,
  }),
}));
vi.mock("@/lib/clubs/useClubWorkspace", () => ({
  useClubMilestones: () => ({ data: [], isPending: h.milestonesPending }),
  useClubDocuments: () => ({ data: { rows: h.documents, total: h.documents.length } }),
  useClubEvents: () => ({ data: [] }),
  useUpsertClubDocument: () => ({ mutate: h.addDocument, isPending: h.addPending }),
}));
vi.mock("@/lib/clubs/useClubs", () => ({
  useClubMembers: () => ({ data: { rows: h.members, total: h.members.length } }),
  useClubThreads: () => ({ data: { pages: [{ rows: [] }] } }),
}));
vi.mock("@/components/clubs/molecules/ClubCycleDialog", async (importOriginal) => {
  h.dialogLoaded();
  return await importOriginal<typeof import("@/components/clubs/molecules/ClubCycleDialog")>();
});

import { ClubCycleMenuItem } from "@/components/clubs/molecules/ClubCycleMenuItem";
import { ClubCycleSection } from "@/components/clubs/organisms/ClubCycleSection";
import { ClubCycleStrip } from "@/components/clubs/organisms/ClubCycleStrip";
import type { ClubCycle } from "@/lib/clubs/cycleTypes";
import { ensureClubI18n } from "@/lib/i18n-club";
import { axeViolations, summarize } from "@/test/axe";
import { CLUB_IDS } from "@/test/clubs/fixtures";
import { clubCycleRow, clubDocumentRow } from "@/test/clubs/hubFixtures";

const LONG_QUESTION =
  "Jak państwa regionu mają wspólnie zamawiać amunicję, aby skrócić dostawy z dwóch lat do dziewięciu miesięcy bez podnoszenia ceny?";

function give(rows: ClubCycle[]): void {
  h.cycles = { data: { available: true, rows }, isPending: false, isError: false };
}

const strip = (streamReady = true) => (
  <ClubCycleStrip clubId={CLUB_IDS.club} clubSlug="klub" streamReady={streamReady} />
);
const section = (canManage = false) => (
  <ClubCycleSection clubId={CLUB_IDS.club} clubSlug="klub" canManage={canManage} />
);
const me = (confirmed: boolean) => ({ user_id: "user-me", name: "Ja Sam", confirmed });

beforeEach(() => {
  ensureClubI18n();
  vi.clearAllMocks();
  h.userId = "user-me";
  h.cycles = { data: undefined, isPending: true, isError: false };
  h.addPending = false;
  h.milestonesPending = false;
  h.documents = [];
  h.members = [];
  h.saveError = null;
});

describe("ClubCycleStrip", () => {
  it.each([
    ["w trakcie wczytywania", { data: undefined, isPending: true, isError: false }],
    ["po błędzie", { data: undefined, isPending: false, isError: true }],
    [
      "bez funkcji w bazie",
      { data: { available: false, rows: [] }, isPending: false, isError: false },
    ],
    ["bez cykli", { data: { available: true, rows: [] }, isPending: false, isError: false }],
  ])("nie zostawia nic %s", (_label, state) => {
    h.cycles = state;
    const { container } = render(strip());
    expect(container).toBeEmptyDOMElement();
  });

  it("zamknięty cykl nie wraca na stronę klubu", () => {
    give([clubCycleRow({ status: "closed" })]);
    expect(render(strip()).container).toBeEmptyDOMElement();
  });

  it("cała linia prowadzi do harmonogramu i niesie pełne pytanie", async () => {
    give([clubCycleRow({ question_pl: LONG_QUESTION })]);
    const { container } = render(strip());
    const link = screen.getByRole("link");
    expect(link).toHaveAttribute("href", "/club/klub/schedule");
    expect(link).toHaveTextContent("Cykl · do 30 wrz 2099 ·");
    expect(link).toHaveTextContent(LONG_QUESTION);
    expect(link).toHaveTextContent("Zobacz harmonogram");
    expect(screen.queryByRole("button")).toBeNull();
    expect(summarize(await axeViolations(container))).toBe("");
  });

  it("czeka na strumień, a potem zostaje mimo ponownego szkieletu", () => {
    give([clubCycleRow()]);
    const { rerender } = render(strip(false));
    expect(screen.queryByTestId("club-cycle-strip")).toBeNull();
    rerender(strip(true));
    expect(screen.getByTestId("club-cycle-strip")).toBeInTheDocument();
    rerender(strip(false));
    expect(screen.getByTestId("club-cycle-strip")).toBeInTheDocument();
  });

  it("mówi o terminie i o cyklu, który dopiero się zacznie", () => {
    give([clubCycleRow({ ends_on: "2020-01-31" })]);
    const { unmount } = render(strip());
    expect(screen.getByRole("link")).toHaveTextContent("Po terminie");
    unmount();
    give([clubCycleRow({ status: "planned" })]);
    render(strip());
    expect(screen.getByRole("link")).toHaveTextContent("Cykl · Zaplanowany · do 30 wrz 2099");
  });

  it("pytanie o zgodę widzi tylko ta osoba i odpowiada na nie od razu", () => {
    give([clubCycleRow({ rapporteur: me(false), my_role_pending: true })]);
    render(strip());
    const consent = screen.getByTestId("club-cycle-consent");
    expect(consent).toHaveTextContent("Po zgodzie członkowie zobaczą Twoje nazwisko.");
    fireEvent.click(within(consent).getByRole("button", { name: "Zgadzam się" }));
    expect(h.respond).toHaveBeenCalledWith({ cycleId: "cycle-1", accept: true }, expect.anything());
    fireEvent.click(within(consent).getByRole("button", { name: "Nie zgadzam się" }));
    expect(h.respond).toHaveBeenLastCalledWith(
      { cycleId: "cycle-1", accept: false },
      expect.anything(),
    );
    h.respond.mock.calls[0][1].onSuccess();
    expect(h.toastSuccess).toHaveBeenCalledWith("Zgoda została zapisana.");
    h.respond.mock.calls[1][1].onError();
    expect(h.toastError).toHaveBeenCalledWith("Nie udało się zapisać zmian. Spróbuj ponownie.");
  });

  it("po odpowiedzi fokus zostaje w pasku, a z innego miejsca go nie wyrywa", () => {
    give([clubCycleRow({ rapporteur: me(false), my_role_pending: true })]);
    render(
      <>
        {strip()}
        <input aria-label="gdzie indziej" />
      </>,
    );
    const yes = screen.getByRole("button", { name: "Zgadzam się" });
    const answer = () => {
      fireEvent.click(yes);
      return h.respond.mock.calls.at(-1)?.[1];
    };

    act(() => yes.focus());
    act(() => answer().onSuccess());
    expect(screen.getByRole("link")).toHaveFocus();

    // Przeglądarka zdejmuje fokus z przycisku na czas zapisu.
    act(() => screen.getByRole("link").blur());
    act(() => answer().onError());
    expect(screen.getByRole("link")).toHaveFocus();

    act(() => screen.getByRole("textbox").focus());
    act(() => answer().onSuccess());
    expect(screen.getByRole("textbox")).toHaveFocus();
  });

  it("przyjęta rola nie dokłada na stronie klubu żadnych przycisków", () => {
    give([clubCycleRow({ moderator: me(true) })]);
    render(strip());
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("odmowa osoby, która jedną rolę już ma, ostrzega o utracie obu", async () => {
    give([clubCycleRow({ moderator: me(true), rapporteur: me(false), my_role_pending: true })]);
    render(strip());
    fireEvent.click(screen.getByRole("button", { name: "Nie zgadzam się" }));
    expect(h.respond).not.toHaveBeenCalled();
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Wycofaj zgodę" }));
    expect(h.respond).toHaveBeenCalledWith(
      { cycleId: "cycle-1", accept: false },
      expect.anything(),
    );
  });
});

describe("ClubCycleMenuItem", () => {
  const item = <ClubCycleMenuItem clubId="c" clubSlug="klub" className="x" onSelect={vi.fn()} />;

  it("prowadzi do harmonogramu, a bez funkcji w bazie nie istnieje", () => {
    give([]);
    const { unmount } = render(<ul>{item}</ul>);
    expect(screen.getByRole("link", { name: "Cykl pracy klubu" })).toHaveAttribute(
      "href",
      "/club/klub/schedule",
    );
    unmount();
    h.cycles = { data: { available: false, rows: [] }, isPending: false, isError: false };
    render(<ul>{item}</ul>);
    expect(screen.queryByRole("link")).toBeNull();
  });
});

describe("ClubCycleSection", () => {
  it("czeka na etapy i milczy bez funkcji w bazie", () => {
    give([clubCycleRow()]);
    h.milestonesPending = true;
    const { container, rerender } = render(section(true));
    expect(container).toBeEmptyDOMElement();
    h.milestonesPending = false;
    h.cycles = { data: { available: false, rows: [] }, isPending: false, isError: false };
    rerender(section(true));
    expect(container).toBeEmptyDOMElement();
  });

  it("awaria daje komunikat z ponowieniem", () => {
    h.cycles = { data: undefined, isPending: false, isError: true };
    render(section());
    fireEvent.click(screen.getByRole("button"));
    expect(h.refetch).toHaveBeenCalled();
  });

  it("klub bez cykli: czytelnik nie widzi nic, prowadzący dostaje przycisk", () => {
    give([]);
    const { container, unmount } = render(section(false));
    expect(container).toBeEmptyDOMElement();
    unmount();
    render(section(true));
    expect(screen.getByText("Klub nie prowadzi teraz żadnego cyklu.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Dodaj cykl" })).toBeInTheDocument();
  });

  it("karta pokazuje osoby po zgodzie, oczekiwanie i link do materiału", async () => {
    give([
      clubCycleRow({
        moderator: { user_id: "u1", name: "Anna Nowak", confirmed: true },
        rapporteur: { user_id: null, name: null, confirmed: false },
        briefing: {
          id: "d1",
          title_pl: "Materiał",
          title_en: "Material",
          file_url: null,
          external_url: "https://e.org/a",
          kind: "brief",
          status: "published",
          visibility: "club",
        },
        thread: { id: "t1", slug: "watek", title: "Wątek główny" },
        event: {
          id: "e1",
          slug: "sesja",
          title_pl: "Sesja",
          title_en: "Session",
          starts_at: null,
          status: "scheduled",
        },
      }),
    ]);
    const { container } = render(section());
    const card = screen.getByTestId("club-cycle-card");
    expect(card).toHaveTextContent("Anna Nowak");
    expect(card).toHaveTextContent("Rola zaproponowana · Czeka na zgodę");
    expect(within(card).getByRole("link", { name: "Materiał" })).toHaveAttribute(
      "href",
      "https://e.org/a",
    );
    expect(within(card).getByRole("link", { name: "Wątek główny" })).toHaveAttribute(
      "href",
      "/club/klub/t/watek",
    );
    expect(within(card).getByRole("link", { name: "Sesja" })).toHaveAttribute(
      "href",
      "/club/klub/e/sesja",
    );
    expect(within(card).queryByRole("button")).toBeNull();
    expect(summarize(await axeViolations(container))).toBe("");
  });

  it("archiwum mówi wprost, że dokumentu końcowego nie ma", () => {
    give([clubCycleRow({ status: "closed" })]);
    render(section());
    expect(screen.getByText("Zakończone cykle (1)")).toBeInTheDocument();
    expect(screen.getByText("Dokument końcowy nie został opublikowany.")).toBeInTheDocument();
    expect(screen.getByText("Klub nie prowadzi teraz żadnego cyklu.")).toBeInTheDocument();
  });

  it("archiwum zwija się, gdy trwa cykl, a otwarte stoi tylko krótkie i samotne", () => {
    const archive = () => screen.getByText(/^Zakończone cykle/).closest("details");
    const closed = (id: string) => clubCycleRow({ id, status: "closed" });
    give([clubCycleRow({ id: "a" }), closed("b")]);
    const { unmount } = render(section());
    expect(archive()).not.toHaveAttribute("open");
    unmount();
    give(["a", "b", "c"].map(closed));
    const three = render(section());
    expect(archive()).toHaveAttribute("open");
    three.unmount();
    give(["a", "b", "c", "d"].map(closed));
    render(section());
    expect(archive()).not.toHaveAttribute("open");
  });

  it("pytanie o zgodę w zamkniętym cyklu otwiera archiwum", () => {
    give([
      clubCycleRow({ id: "a" }),
      clubCycleRow({ id: "b", status: "closed", moderator: me(false), my_role_pending: true }),
    ]);
    render(section());
    expect(screen.getByText(/^Zakończone cykle/).closest("details")).toHaveAttribute("open");
  });

  it("po wycofaniu zgody fokus idzie na kartę, a po rezygnacji wraca na przycisk", async () => {
    give([clubCycleRow({ moderator: me(true) })]);
    render(section());
    const withdraw = screen.getByRole("button", { name: "Wycofaj zgodę" });
    const confirm = async (name: string) => {
      act(() => withdraw.focus());
      fireEvent.click(withdraw);
      const dialog = await screen.findByRole("alertdialog");
      fireEvent.click(within(dialog).getByRole("button", { name }));
    };
    await confirm("Anuluj");
    await waitFor(() => expect(withdraw).toHaveFocus());
    expect(h.respond).not.toHaveBeenCalled();
    await confirm("Wycofaj zgodę");
    await waitFor(() =>
      expect(screen.getByRole("article", { name: "Wspólne zakupy amunicji" })).toHaveFocus(),
    );
  });

  it("wycofanie zgody działa także po zamknięciu i wymaga potwierdzenia", async () => {
    give([clubCycleRow({ status: "closed", moderator: me(true) })]);
    render(section());
    fireEvent.click(screen.getByRole("button", { name: "Wycofaj zgodę" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("Twoje nazwisko zniknie z tego cyklu");
    fireEvent.click(within(dialog).getByRole("button", { name: "Wycofaj zgodę" }));
    expect(h.respond).toHaveBeenCalledWith(
      { cycleId: "cycle-1", accept: false },
      expect.anything(),
    );
  });

  it("usunąć można tylko zaplanowany cykl, po potwierdzeniu", async () => {
    give([
      clubCycleRow({ id: "a", title_pl: "Bieżący", can_manage: true }),
      clubCycleRow({ id: "p", title_pl: "Przyszły", status: "planned", can_manage: true }),
    ]);
    render(section(true));
    expect(screen.getAllByRole("button", { name: /^Edytuj cykl/ })).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Usuń: Przyszły" }));
    expect(screen.queryByRole("button", { name: "Usuń: Bieżący" })).toBeNull();
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Usuń" }));
    expect(h.remove).toHaveBeenCalledWith("p", expect.anything());
    // Przycisk usuwania zniknie razem z kartą.
    await waitFor(() => expect(screen.getByRole("button", { name: "Dodaj cykl" })).toHaveFocus());
  });
});

describe("ClubCycleDialog", () => {
  const open = async (rows: ClubCycle[], button: RegExp | string) => {
    give(rows);
    render(section(true));
    fireEvent.click(screen.getByRole("button", { name: button }));
    return await screen.findByRole("dialog");
  };
  const type = (label: string, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });

  it("kod formularza przyjeżdża dopiero po kliknięciu", async () => {
    give([]);
    render(section(true));
    // Pierwszy test, który otwiera formularz: przed kliknięciem moduł nie istnieje.
    expect(h.dialogLoaded).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Dodaj cykl" }));
    await screen.findByRole("dialog");
    expect(h.dialogLoaded).toHaveBeenCalledTimes(1);
  });

  it("pokazuje błędy dopiero po próbie i zapisuje sam uzupełniony szkic", async () => {
    h.members = [{ user_id: "u1", display_name: "Anna Nowak" }];
    const dialog = await open([], "Dodaj cykl");
    expect(dialog).toHaveTextContent("Nie podawaj w nim, kto co powiedział.");
    expect(dialog).toHaveTextContent("dopiero po wyrażeniu zgody");
    expect(within(dialog).queryByRole("alert")).toBeNull();

    fireEvent.click(within(dialog).getByRole("button", { name: "Zapisz" }));
    expect(
      within(dialog)
        .getAllByRole("alert")
        .map((node) => node.textContent),
    ).toEqual([
      "Tytuł musi mieć od 2 do 200 znaków.",
      "Pytanie przewodnie musi mieć od 10 do 400 znaków.",
      "Podaj datę początku i datę końca.",
    ]);
    expect(h.save).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Tytuł (PL)")).toHaveFocus();

    type("Tytuł (PL)", "Zakupy");
    fireEvent.click(within(dialog).getByRole("button", { name: "Zapisz" }));
    expect(screen.getByLabelText("Pytanie przewodnie (PL)")).toHaveFocus();
    type("Pytanie przewodnie (PL)", "Jak kupować razem?");
    type("Początek", "2026-10-01");
    type("Koniec", "2026-12-31");
    type("Osoba prowadząca", "u1");
    fireEvent.click(within(dialog).getByRole("button", { name: "Zapisz" }));
    expect(h.save).toHaveBeenCalledWith(
      {
        title_pl: "Zakupy",
        title_en: "Zakupy",
        question_pl: "Jak kupować razem?",
        question_en: "Jak kupować razem?",
        starts_on: "2026-10-01",
        ends_on: "2026-12-31",
        status: "planned",
        moderator_id: "u1",
      },
      expect.anything(),
    );
    act(() => h.save.mock.calls[0][1].onSuccess());
    expect(h.toastSuccess).toHaveBeenCalledWith("Cykl został zapisany.");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("edycja nie dotyka roli osoby ukrytej, a bez zmian nie pisze do bazy", async () => {
    const dialog = await open(
      [
        clubCycleRow({
          can_manage: true,
          rapporteur: { user_id: null, name: null, confirmed: false },
        }),
      ],
      /^Edytuj cykl/,
    );
    expect(screen.getByLabelText("Osoba opracowująca wnioski")).toHaveDisplayValue(
      "Rola zaproponowana",
    );
    type("Koniec", "2099-12-31");
    fireEvent.click(within(dialog).getByRole("button", { name: "Zapisz" }));
    expect(h.save).toHaveBeenCalledWith(
      { id: "cycle-1", ends_on: "2099-12-31" },
      expect.anything(),
    );

    h.save.mockClear();
    type("Koniec", "2099-09-30");
    fireEvent.click(within(dialog).getByRole("button", { name: "Zapisz" }));
    expect(h.save).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("po zapisie, który przeniósł kartę, fokus nie spada na początek strony", async () => {
    const running = clubCycleRow({ can_manage: true });
    give([running]);
    const { rerender } = render(section(true));
    const edit = screen.getByRole("button", { name: /^Edytuj cykl/ });
    act(() => edit.focus());
    fireEvent.click(edit);
    const dialog = await screen.findByRole("dialog");
    type("Stan", "closed");
    fireEvent.click(within(dialog).getByRole("button", { name: "Zapisz" }));
    expect(h.save.mock.calls[0][0]).toEqual({ id: "cycle-1", status: "closed" });
    give([{ ...running, status: "closed" }]);
    rerender(section(true));
    expect(edit).not.toBeInTheDocument();
    act(() => h.save.mock.calls[0][1].onSuccess());
    await waitFor(() => expect(screen.getByRole("button", { name: "Dodaj cykl" })).toHaveFocus());
  });

  it("wpisany, a niedodany link zatrzymuje zapis, zamiast przepaść", async () => {
    const dialog = await open([clubCycleRow({ can_manage: true })], /^Edytuj cykl/);
    fireEvent.click(within(dialog).getAllByRole("button", { name: "Dodaj link do dokumentu" })[1]);
    expect(screen.getByLabelText("Tytuł dokumentu")).toHaveFocus();
    type("Adres dokumentu (https)", "https://e.org/a");
    fireEvent.click(within(dialog).getByRole("button", { name: "Zapisz" }));
    expect(within(dialog).getByRole("alert")).toHaveTextContent(
      "Ten link nie został jeszcze dodany.",
    );
    expect(screen.getByLabelText("Tytuł dokumentu")).toHaveFocus();
    expect(h.save).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    // Puste pola niczego nie gubią, a „Anuluj" przy linku oddaje fokus liście.
    fireEvent.click(within(dialog).getAllByRole("button", { name: "Anuluj" })[0]);
    expect(within(dialog).queryByRole("alert")).toBeNull();
    expect(screen.getByLabelText("Dokument końcowy")).toHaveFocus();
    type("Koniec", "2099-12-31");
    fireEvent.click(within(dialog).getByRole("button", { name: "Zapisz" }));
    expect(h.save).toHaveBeenCalledTimes(1);
  });

  it("drugi Enter przed odpowiedzią nie dodaje drugiego takiego samego dokumentu", async () => {
    const dialog = await open([clubCycleRow({ can_manage: true })], /^Edytuj cykl/);
    fireEvent.click(within(dialog).getAllByRole("button", { name: "Dodaj link do dokumentu" })[1]);
    type("Tytuł dokumentu", "Wnioski");
    type("Adres dokumentu (https)", "https://e.org/a");
    const enter = () =>
      fireEvent.keyDown(screen.getByLabelText("Adres dokumentu (https)"), { key: "Enter" });
    enter();
    enter();
    expect(h.addDocument).toHaveBeenCalledTimes(1);
    // Po odmowie można spróbować jeszcze raz.
    act(() => {
      h.addDocument.mock.calls[0][1].onError();
      h.addDocument.mock.calls[0][1].onSettled();
    });
    expect(within(dialog).getByRole("alert")).toHaveTextContent("Nie udało się zapisać zmian.");
    enter();
    expect(h.addDocument).toHaveBeenCalledTimes(2);
  });

  it('dokumentu w drodze do biblioteki nie da się już „anulować"', async () => {
    h.addPending = true;
    const dialog = await open([clubCycleRow({ can_manage: true })], /^Edytuj cykl/);
    fireEvent.click(within(dialog).getAllByRole("button", { name: "Dodaj link do dokumentu" })[1]);
    const [linkCancel, formCancel] = within(dialog).getAllByRole("button", { name: "Anuluj" });
    expect(linkCancel).toBeDisabled();
    expect(formCancel).toBeEnabled();
  });

  it("odmowa bazy mówi, co zrobić", async () => {
    h.saveError = { code: "23505", message: "clubs: another cycle is in progress" };
    const dialog = await open([clubCycleRow({ can_manage: true })], /^Edytuj cykl/);
    expect(within(dialog).getByRole("alert")).toHaveTextContent(
      "Klub ma już trwający cykl. Zakończ go, zanim rozpoczniesz następny.",
    );
  });

  it("ostrzega przy dokumencie, którego członkowie nie zobaczą", async () => {
    h.documents = [clubDocumentRow({ id: "d-draft", title_pl: "Szkic", status: "draft" })];
    await open([clubCycleRow({ can_manage: true })], /^Edytuj cykl/);
    expect(screen.queryByText(/Członkowie nie zobaczą tego dokumentu/)).toBeNull();
    type("Dokument końcowy", "d-draft");
    expect(screen.getByText(/Członkowie nie zobaczą tego dokumentu/)).toBeInTheDocument();
  });

  it("dodaje link do biblioteki tylko przez https i od razu go wybiera", async () => {
    const dialog = await open([clubCycleRow({ can_manage: true })], /^Edytuj cykl/);
    const add = () => within(dialog).getAllByRole("button", { name: "Dodaj link do dokumentu" });
    // Drugie pole to dokument końcowy.
    fireEvent.click(add()[1]);
    type("Tytuł dokumentu", "Wnioski klubu");
    type("Adres dokumentu (https)", "http://e.org/a");
    fireEvent.click(add()[1]);
    expect(within(dialog).getByRole("alert")).toHaveTextContent(
      "Podaj pełny adres zaczynający się od https://.",
    );
    expect(h.addDocument).not.toHaveBeenCalled();

    type("Adres dokumentu (https)", "https://e.org/a");
    // Enter w polu adresu dodaje dokument, a nie zapisuje cały cykl.
    fireEvent.keyDown(screen.getByLabelText("Adres dokumentu (https)"), { key: "Enter" });
    expect(h.save).not.toHaveBeenCalled();
    expect(h.addDocument.mock.calls[0][0]).toMatchObject({
      title_pl: "Wnioski klubu",
      kind: "policy_brief",
      external_url: "https://e.org/a",
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Zapisz" }));
    expect(h.save).not.toHaveBeenCalled();
  });

  it("po dodaniu dokumentu zapis cyklu niesie jego id", async () => {
    h.addDocument.mockImplementation((_input, options) => options.onSuccess("doc-new"));
    const dialog = await open([clubCycleRow({ can_manage: true })], /^Edytuj cykl/);
    fireEvent.click(within(dialog).getAllByRole("button", { name: "Dodaj link do dokumentu" })[1]);
    type("Tytuł dokumentu", "Wnioski klubu");
    type("Adres dokumentu (https)", "https://e.org/a");
    fireEvent.keyDown(screen.getByLabelText("Adres dokumentu (https)"), { key: "Enter" });
    expect(screen.getByLabelText("Dokument końcowy")).toHaveDisplayValue("Wnioski klubu");
    fireEvent.click(within(dialog).getByRole("button", { name: "Zapisz" }));
    expect(h.save).toHaveBeenCalledWith(
      { id: "cycle-1", outcome_document_id: "doc-new" },
      expect.anything(),
    );
  });
});
