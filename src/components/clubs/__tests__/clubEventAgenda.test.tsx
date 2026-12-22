// Agenda spotkania w interfejsie: sekcja na stronie, lista w formularzu
// i kontener, który formularz ładuje i zapisuje.
//
// Radix `Dialog`, `Select` i `Switch` są podmienione na natywne odpowiedniki,
// tak jak w `clubEventForm.test.tsx`; pola, przyciski i fokus są prawdziwe.
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ClubEventUpsertInput } from "@/lib/clubs/workspaceTypes";

const h = vi.hoisted(() => ({
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
  fetchAgenda: vi.fn(),
  lang: "pl",
}));

vi.mock("react-i18next", async () =>
  (await import("@/test/i18nStub")).reactI18nextStub(() => h.lang),
);
vi.mock("sonner", () => ({ toast: { success: h.toastSuccess, error: h.toastError } }));
vi.mock(
  "@/lib/clubs/workspaceApi",
  async () => (await import("@/test/clubs/workspaceApiMock")).workspaceApiMock,
);
vi.mock("@/lib/clubs/agendaApi", () => ({ fetchClubEventAgenda: h.fetchAgenda }));
vi.mock("@/components/ui/select", async () =>
  (await import("@/test/reactStubs")).radixSelectStub(await import("react")),
);
vi.mock("@/components/ui/switch", async () =>
  (await import("@/test/reactStubs")).radixSwitchStub(await import("react")),
);
vi.mock("@/components/ui/dialog", async () => {
  const react = await import("react");
  const box = (props: { children?: ReactNode }) => react.createElement("div", null, props.children);
  return {
    Dialog: (props: { open: boolean; children?: ReactNode }) =>
      props.open ? react.createElement("div", { role: "dialog" }, props.children) : null,
    DialogContent: box,
    DialogHeader: box,
    DialogFooter: box,
    DialogTitle: box,
    DialogDescription: box,
  };
});

import { ClubEventEditor } from "@/components/clubs/molecules/ClubEventEditor";
import { ClubEventForm } from "@/components/clubs/molecules/ClubEventForm";
import { ClubMeetingAgenda } from "@/components/clubs/molecules/ClubMeetingAgenda";
import type { ClubAgendaBlock } from "@/lib/clubs/meetingAgenda";
import type { ClubEventViewRow } from "@/lib/clubs/networkTypes";
import { renderWithQueryClient } from "@/test/renderWithQueryClient";
import { eventViewRow, NET_IDS } from "@/test/clubs/networkScreenFixtures";
import { resetWorkspaceApiMock, workspaceApiMock } from "@/test/clubs/workspaceApiMock";

const block = (title: string, minutes: number | null): ClubAgendaBlock => ({
  title_pl: title,
  title_en: null,
  minutes,
});

const THREE = [block("Otwarcie", 5), block("Dyskusja", 60), block("Synteza", 15)];

beforeEach(() => {
  cleanup();
  h.lang = "pl";
  h.toastSuccess.mockReset();
  h.toastError.mockReset();
  h.fetchAgenda.mockReset().mockResolvedValue([]);
  resetWorkspaceApiMock();
});

// ---------------------------------------------------------------------------

describe("ClubMeetingAgenda - strona spotkania", () => {
  function renderAgenda(event: Partial<ClubEventViewRow>) {
    return renderWithQueryClient(
      <ClubMeetingAgenda
        clubId={NET_IDS.club}
        event={eventViewRow({
          // 18:00 w Warszawie latem, czyli tak, jak pokazuje termin tej strony.
          starts_at: "2026-09-10T16:00:00Z",
          ends_at: "2026-09-10T18:00:00Z",
          can_manage: false,
          ...event,
        })}
      />,
    );
  }

  const rows = () => screen.getAllByRole("listitem").map((item) => item.textContent);

  it("wypisuje bloki po kolei z godziną i długością", () => {
    renderAgenda({ agenda: THREE });
    expect(screen.getByRole("region", { name: "club.agenda.title" })).toBeInTheDocument();
    expect(rows()).toEqual([
      "18:00Otwarcieclub.agenda.minutes(value=5)",
      "18:05Dyskusjaclub.agenda.minutes(value=60)",
      "19:05Syntezaclub.agenda.minutes(value=15)",
    ]);
    expect(screen.getByText("club.agenda.total(value=80)")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("od bloku po bloku bez długości nie ma godzin, a suma jest minimum", () => {
    renderAgenda({ agenda: [THREE[0], block("Dyskusja", null), THREE[2]] });
    expect(rows()).toEqual([
      "18:00Otwarcieclub.agenda.minutes(value=5)",
      "18:05Dyskusja",
      "Syntezaclub.agenda.minutes(value=15)",
    ]);
    expect(screen.getByText("club.agenda.totalAtLeast(value=20)")).toBeInTheDocument();
  });

  it("spotkanie całodniowe nie ma żadnej godziny", () => {
    renderAgenda({ agenda: THREE, all_day: true });
    expect(rows()[0]).toBe("Otwarcieclub.agenda.minutes(value=5)");
  });

  it("tytuł bierze z języka strony, a gdy go nie ma, z drugiego", () => {
    h.lang = "en";
    renderAgenda({
      agenda: [
        { title_pl: "Otwarcie", title_en: "Opening", minutes: null },
        block("Synteza", null),
      ],
    });
    expect(rows()).toEqual(["18:00Opening", "Synteza"]);
  });

  it.each([
    ["pusta agenda", []],
    ["baza bez kolumny", undefined],
  ])("czytelnik nie widzi sekcji: %s", (_name, agenda) => {
    const { container } = renderAgenda({ agenda });
    expect(container).toBeEmptyDOMElement();
  });

  it("prowadzący przy starej bazie też nie widzi sekcji, bo nie miałby gdzie zapisać", () => {
    const { container } = renderAgenda({ agenda: undefined, can_manage: true });
    expect(container).toBeEmptyDOMElement();
  });

  it("ostrzeżenie o zbyt długich blokach widzi tylko prowadzący", () => {
    const agenda = [block("Dyskusja", 150)];
    const { unmount } = renderAgenda({ agenda });
    expect(screen.queryByText(/club\.agenda\.overrun/)).not.toBeInTheDocument();
    unmount();
    renderAgenda({ agenda, can_manage: true });
    expect(screen.getByText("club.agenda.overrun(value=30)")).toBeInTheDocument();
  });

  it("bez godziny końca i przy spotkaniu całodniowym nie ma z czym porównać bloków", () => {
    const agenda = [block("Dyskusja", 480)];
    const { unmount } = renderAgenda({ agenda, can_manage: true, ends_at: null });
    expect(screen.queryByText(/club\.agenda\.overrun/)).not.toBeInTheDocument();
    unmount();
    renderAgenda({ agenda, can_manage: true, all_day: true });
    expect(screen.queryByText(/club\.agenda\.overrun/)).not.toBeInTheDocument();
  });

  it("prowadzący otwiera formularz tego spotkania od razu na agendzie", async () => {
    renderAgenda({ agenda: [], can_manage: true });
    fireEvent.click(screen.getByRole("button", { name: "club.agenda.add" }));
    const add = await screen.findByRole("button", { name: "club.agenda.addBlock" });
    expect(h.fetchAgenda).toHaveBeenCalledWith(NET_IDS.club, "trilog-gazowy");
    // Fokus stoi na sekcji agendy, nie na pierwszym polu okna.
    expect(document.activeElement).toContainElement(add);
    expect(document.activeElement).not.toHaveAttribute("role", "dialog");
  });
});

// ---------------------------------------------------------------------------

describe("ClubEventForm - lista bloków", () => {
  let sent: ClubEventUpsertInput[] = [];

  function renderForm(agenda?: ClubAgendaBlock[] | null, onAgendaRetry?: () => void) {
    sent = [];
    return render(
      <ClubEventForm
        open
        initial={eventViewRow()}
        agenda={agenda}
        onAgendaRetry={onAgendaRetry}
        pending={false}
        onOpenChange={() => undefined}
        onSubmit={(input) => sent.push(input)}
      />,
    );
  }

  const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
  const group = (number: number) =>
    screen.getByRole("group", { name: `club.agenda.block(number=${number})` });
  const field = (number: number, label: string) => within(group(number)).getByLabelText(label);
  const titles = () =>
    screen.getAllByRole("group").map((item) => {
      const input = within(item).getByLabelText("club.eventForm.titlePl");
      return input instanceof HTMLInputElement ? input.value : "";
    });
  const focused = () => document.activeElement?.getAttribute("aria-label");
  const live = () => document.querySelector('[aria-live="polite"]')?.textContent;

  it.each([
    ["odczyt trwa", undefined],
    ["baza bez kolumny", null],
  ])("nie proponuje agendy i nie wysyła jej: %s", (_name, agenda) => {
    renderForm(agenda);
    expect(screen.queryByText("club.agenda.title")).not.toBeInTheDocument();
    press("club.eventForm.save");
    expect(sent).toHaveLength(1);
    expect(sent[0]).not.toHaveProperty("agenda");
  });

  it("nieudany odczyt mówi o tym, daje ponowić i zostawia agendę w spokoju", () => {
    const retry = vi.fn();
    renderForm(undefined, retry);
    expect(screen.getByRole("heading", { name: "club.agenda.title" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "club.agenda.addBlock" })).not.toBeInTheDocument();
    press("club.error.retry");
    expect(retry).toHaveBeenCalledTimes(1);
    // Ponowienie stoi w formularzu, a nie może go wysłać.
    expect(sent).toHaveLength(0);
    press("club.eventForm.save");
    expect(sent[0]).not.toHaveProperty("agenda");
  });

  it("zapis bez dotykania listy nie niesie klucza `agenda`", () => {
    renderForm(THREE);
    expect(titles()).toEqual(["Otwarcie", "Dyskusja", "Synteza"]);
    press("club.eventForm.save");
    expect(sent[0]).not.toHaveProperty("agenda");
  });

  it("dodanie bloku ustawia fokus w jego tytule, a zapis niesie całą listę", () => {
    renderForm([THREE[0]]);
    press("club.agenda.addBlock");
    expect(document.activeElement).toBe(field(2, "club.eventForm.titlePl"));
    fireEvent.change(field(2, "club.eventForm.titleEn"), { target: { value: " Synthesis " } });
    fireEvent.change(field(2, "club.agenda.length"), { target: { value: "15" } });
    press("club.eventForm.save");
    expect(sent[0].agenda).toEqual([
      { title_pl: "Otwarcie", title_en: null, minutes: 5 },
      { title_pl: null, title_en: "Synthesis", minutes: 15 },
    ]);
  });

  it("blok dodany po usunięciu i przestawieniu nie dziedziczy cudzego klucza", () => {
    renderForm(THREE);
    press("club.agenda.moveUp(name=Synteza)");
    press("club.eventForm.delete: Otwarcie");
    press("club.agenda.addBlock");
    expect(titles()).toEqual(["Synteza", "Dyskusja", ""]);
    expect(document.activeElement).toBe(field(3, "club.eventForm.titlePl"));
    const ids = [...document.querySelectorAll("[id]")].map((node) => node.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("przestawianie trzyma fokus na przycisku i ogłasza nowe miejsce", () => {
    renderForm(THREE);
    press("club.agenda.moveDown(name=Otwarcie)");
    expect(titles()).toEqual(["Dyskusja", "Otwarcie", "Synteza"]);
    expect(focused()).toBe("club.agenda.moveDown(name=Otwarcie)");
    expect(live()).toBe("club.agenda.moved(name=Otwarcie,number=2,total=3)");

    // Na końcu listy „niżej" gaśnie, więc fokus przechodzi na „wyżej".
    press("club.agenda.moveDown(name=Otwarcie)");
    expect(titles()).toEqual(["Dyskusja", "Synteza", "Otwarcie"]);
    expect(
      screen.getByRole("button", { name: "club.agenda.moveDown(name=Otwarcie)" }),
    ).toBeDisabled();
    expect(focused()).toBe("club.agenda.moveUp(name=Otwarcie)");

    press("club.agenda.moveUp(name=Synteza)");
    expect(titles()).toEqual(["Synteza", "Dyskusja", "Otwarcie"]);
    expect(focused()).toBe("club.agenda.moveDown(name=Synteza)");
  });

  it("po usunięciu fokus przechodzi na sąsiada, a z pustej listy na „dodaj”", () => {
    renderForm([THREE[0], THREE[1]]);
    press("club.eventForm.delete: Otwarcie");
    expect(focused()).toBe("club.eventForm.delete: Dyskusja");
    press("club.eventForm.delete: Dyskusja");
    expect(document.activeElement).toHaveTextContent("club.agenda.addBlock");
    press("club.eventForm.save");
    expect(sent[0].agenda).toEqual([]);
  });

  it("układ 120 minut wypełnia tylko pustą listę, w obu językach", () => {
    renderForm([]);
    press("club.agenda.insertOutline");
    expect(screen.getAllByRole("group")).toHaveLength(7);
    expect(document.activeElement).toBe(group(1));
    expect(
      screen.queryByRole("button", { name: "club.agenda.insertOutline" }),
    ).not.toBeInTheDocument();
    expect(field(4, "club.eventForm.titlePl")).toHaveValue(
      "club.agenda.outline.discussion(lng=pl)",
    );
    expect(field(4, "club.eventForm.titleEn")).toHaveValue(
      "club.agenda.outline.discussion(lng=en)",
    );
    press("club.eventForm.save");
    expect(sent[0].agenda).toHaveLength(7);
  });

  it("przy dwudziestu blokach nie da się dodać kolejnego", () => {
    renderForm(Array.from({ length: 20 }, (_, index) => block(`Blok ${index}`, 5)));
    expect(screen.getByRole("button", { name: "club.agenda.addBlock" })).toBeDisabled();
  });

  it.each([
    ["club.agenda.length", "999"],
    ["club.agenda.length", "0"],
    ["club.agenda.length", "7.5"],
    ["club.eventForm.titlePl", ""],
    ["club.eventForm.titlePl", "  "],
  ])("nie wysyła bloku z błędnym polem: %s = „%s”", (label, value) => {
    renderForm(THREE);
    fireEvent.change(field(2, label), { target: { value } });
    expect(field(2, label)).toBeInvalid();
    press("club.eventForm.save");
    expect(sent).toHaveLength(0);
  });

  it("wystarczy tytuł w drugim języku, a długość może zostać pusta", () => {
    renderForm(THREE);
    fireEvent.change(field(2, "club.eventForm.titleEn"), { target: { value: "Discussion" } });
    fireEvent.change(field(2, "club.eventForm.titlePl"), { target: { value: "" } });
    fireEvent.change(field(2, "club.agenda.length"), { target: { value: "" } });
    press("club.eventForm.save");
    expect(sent[0].agenda?.[1]).toEqual({
      title_pl: null,
      title_en: "Discussion",
      minutes: null,
    });
  });
});

// ---------------------------------------------------------------------------

describe("ClubEventEditor - odczyt i zapis", () => {
  const onClose = vi.fn();

  beforeEach(() => onClose.mockReset());

  it("zapisuje zmienioną agendę razem ze spotkaniem i zamyka okno", async () => {
    h.fetchAgenda.mockResolvedValue([THREE[0]]);
    workspaceApiMock.upsertClubEvent.mockResolvedValue("event-1");
    renderWithQueryClient(
      <ClubEventEditor clubId={NET_IDS.club} initial={eventViewRow()} onClose={onClose} />,
    );
    fireEvent.click(await screen.findByRole("button", { name: "club.eventForm.delete: Otwarcie" }));
    fireEvent.click(screen.getByRole("button", { name: "club.eventForm.save" }));
    await waitFor(() => expect(h.toastSuccess).toHaveBeenCalledWith("club.eventForm.saved"));
    expect(workspaceApiMock.upsertClubEvent).toHaveBeenCalledWith(
      NET_IDS.club,
      expect.objectContaining({ id: NET_IDS.event, agenda: [] }),
    );
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("nowe spotkanie dostaje agendę od razu, gdy baza ją zna", async () => {
    renderWithQueryClient(
      <ClubEventEditor clubId={NET_IDS.club} initial={null} onClose={onClose} />,
    );
    expect(
      await screen.findByRole("button", { name: "club.agenda.insertOutline" }),
    ).toBeInTheDocument();
    expect(h.fetchAgenda).toHaveBeenCalledWith(NET_IDS.club, "");
  });

  it("nieudany odczyt nie blokuje zapisu reszty pól", async () => {
    h.fetchAgenda.mockRejectedValue(new Error("sieć"));
    workspaceApiMock.upsertClubEvent.mockRejectedValue(new Error("42501"));
    renderWithQueryClient(
      <ClubEventEditor clubId={NET_IDS.club} initial={eventViewRow()} onClose={onClose} />,
    );
    expect(await screen.findByRole("button", { name: "club.error.retry" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "club.eventForm.save" }));
    await waitFor(() => expect(h.toastError).toHaveBeenCalledWith("club.eventForm.failed"));
    expect(workspaceApiMock.upsertClubEvent.mock.calls[0]?.[1]).not.toHaveProperty("agenda");
    expect(onClose).not.toHaveBeenCalled();
  });
});
