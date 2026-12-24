// Stany widgetów wydarzeń, w których strona albo kanwa mówiły nieprawdę:
//  - odliczanie po zakończeniu wydarzenia nadal zapraszało do udziału,
//  - lista mówiła „jutro" o wydarzeniu, które jest dziś,
//  - prelegenci wydarzenia byli ucięci do 24 osób bez śladu,
//  - błąd odczytu wyglądał jak brak wydarzeń albo terminów,
//  - szkic wydarzenia wyglądał w kanwie jak brak wyboru.
// Zegar jest zamrożony, bo wszystkie fazy zależą od „teraz".
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import { fail, ok, supabaseFromStub, type SupabaseFromStub } from "@/test/supabaseChain";
import { renderWithQueryClient } from "@/test/renderWithQueryClient";
import { BuilderModeProvider } from "@/lib/content-model/editorCanvas";
import { eventsListInput } from "@/lib/builder/eventsQuery";
import { meetingSlotsInput } from "@/lib/builder/meetingsQuery";
import { speakersInput } from "@/lib/builder/speakersQuery";
import type { WidgetContent } from "@/lib/builder/types";

const db: { from: SupabaseFromStub; rpc: (fn: string, args: unknown) => unknown } = {
  from: supabaseFromStub(),
  rpc: () => ok([]),
};

vi.mock("react-i18next", async () => (await import("@/test/i18nReal")).reactI18nextMock("pl"));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: null }) }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => db.from.from(table),
    rpc: async (fn: string, args: unknown) => db.rpc(fn, args),
  },
}));

import { EventCountdownView } from "../EventCountdownView";
import { EventCountdownCardView } from "../EventCountdownCardView";
import { EventsListView } from "../EventsListView";
import { MeetingBookingView } from "../MeetingBookingView";
import { SpeakersWidget } from "../SpeakersWidget";
// Za widokami: słownik panelu nie może wczytać się przed atrapą react-i18next.
import "@/lib/i18n-builder";

const NOW = "2026-12-22T09:00:00.000Z";
const LOAD_FAILED = /Nie udało się wczytać danych tego widgetu/;

const event = (over: Record<string, unknown> = {}) => ({
  id: "e-1",
  slug: "szczyt",
  title_pl: "Szczyt",
  title_en: "Summit",
  description_pl: null,
  description_en: null,
  starts_at: "2026-12-22T17:00:00.000Z",
  ends_at: null,
  timezone: "Europe/Warsaw",
  location: null,
  kind: "in_person",
  capacity: null,
  cover_url: null,
  visibility: "public",
  status: "published",
  ...over,
});

const onPage = (ui: ReactElement) => renderWithQueryClient(ui);
const inCanvas = (ui: ReactElement) =>
  renderWithQueryClient(<BuilderModeProvider mode="light">{ui}</BuilderModeProvider>);
const speakers = (content: WidgetContent) => (
  <SpeakersWidget node={{ id: "w", kind: "widget", type: "speakers", content }} lang="pl" />
);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
  vi.setSystemTime(new Date(NOW));
  db.from = supabaseFromStub();
  db.rpc = () => ok([]);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe.each([
  ["odliczanie", EventCountdownView],
  ["karta odliczania", EventCountdownCardView],
] as const)("%s - fazy wydarzenia", (_name, View) => {
  const content = (over: WidgetContent = {}): WidgetContent => ({
    mode: "event",
    eventId: "e-1",
    doneText_pl: "Wydarzenie trwa!",
    ctaLabel_pl: "Zapisz się",
    href: "/zapisy",
    ...over,
  });

  it("w trakcie zaprasza, po `ends_at` mówi o zakończeniu i prowadzi do strony wydarzenia", async () => {
    db.from.setResponse(
      "events",
      ok(event({ starts_at: "2026-12-22T08:00:00.000Z", ends_at: "2026-12-22T10:00:00.000Z" })),
    );
    onPage(<View c={content()} lang="pl" />);
    expect(await screen.findByText("Wydarzenie trwa!")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Zapisz się/ })).toHaveAttribute("href", "/zapisy");

    act(() => {
      vi.advanceTimersByTime(61 * 60_000);
    });
    expect(screen.getByRole("status")).toHaveTextContent("Wydarzenie się zakończyło");
    expect(screen.queryByText("Wydarzenie trwa!")).toBeNull();
    expect(screen.queryByText(/Dołącz/)).toBeNull();
    expect(screen.getByRole("link", { name: /Zobacz wydarzenie/ })).toHaveAttribute(
      "href",
      "/events/szczyt",
    );
  });

  it("bez godziny końca trwa do końca dnia w strefie serwisu", async () => {
    db.from.setResponse("events", ok(event({ starts_at: "2026-12-21T17:00:00.000Z" })));
    onPage(<View c={content()} lang="pl" />);
    expect(await screen.findByText("Wydarzenie się zakończyło")).toBeInTheDocument();
  });

  it("własny tekst po zakończeniu i ukrycie widgetu", async () => {
    db.from.setResponse("events", ok(event({ starts_at: "2026-12-19T09:00:00.000Z" })));
    const own = onPage(<View c={content({ endedText_pl: "Dziękujemy!" })} lang="pl" />);
    expect(await screen.findByText("Dziękujemy!")).toBeInTheDocument();
    own.unmount();

    const hidden = onPage(<View c={content({ hideAfterEnd: true })} lang="pl" />);
    await waitFor(() => expect(db.from.chainsFor("events").length).toBeGreaterThan(1));
    await waitFor(() => expect(hidden.container).toBeEmptyDOMElement());
    hidden.unmount();

    inCanvas(<View c={content({ hideAfterEnd: true })} lang="pl" />);
    expect(await screen.findByText(/na stronie ten widget jest ukryty/)).toBeInTheDocument();
  });

  it("ręczna data: tekst redaktora zostaje, fabryczne „trwa” znika następnego dnia", () => {
    const past = { mode: "custom", targetAt: "2026-12-20T09:00:00.000Z" };
    const own = onPage(<View c={{ ...past, doneText_pl: "Nabór zamknięty" }} lang="pl" />);
    expect(screen.getByRole("status")).toHaveTextContent("Nabór zamknięty");
    own.unmount();
    onPage(<View c={{ ...past, doneText_pl: "Wydarzenie trwa!" }} lang="pl" />);
    expect(screen.getByRole("status")).toHaveTextContent("Wydarzenie się zakończyło");
  });

  it("kanwa odróżnia brak wyboru, szkic, usunięte wydarzenie i błąd", async () => {
    const empty = inCanvas(<View c={{ mode: "event" }} lang="pl" />);
    expect(screen.getByText("Wybierz wydarzenie w panelu widgetu.")).toBeInTheDocument();
    empty.unmount();

    db.from.setResponse("events", ok(event({ status: "draft" })));
    const draft = inCanvas(<View c={content()} lang="pl" />);
    expect(await screen.findByText(/nie jest opublikowane/)).toBeInTheDocument();
    expect(screen.getByRole("timer")).toBeInTheDocument();
    draft.unmount();

    db.from.setResponse("events", ok(null));
    const missing = inCanvas(<View c={content()} lang="pl" />);
    expect(await screen.findByText(/Wybrane wydarzenie nie istnieje/)).toBeInTheDocument();
    missing.unmount();

    db.from.setResponse("events", fail("padło"));
    inCanvas(<View c={content()} lang="pl" />);
    expect(await screen.findByText(LOAD_FAILED)).toBeInTheDocument();
  });

  it("strona nie pyta o szkic i nie pokazuje podpowiedzi", async () => {
    db.from.setResponse("events", ok(null));
    const { container } = onPage(<View c={content()} lang="pl" />);
    await waitFor(() => expect(db.from.chainsFor("events")).toHaveLength(1));
    expect(
      db.from.lastChain("events")?.calls.some((x) => x.method === "eq" && x.args[0] === "status"),
    ).toBe(true);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("lista wydarzeń - etykieta terminu", () => {
  it.each([
    ["dziś wieczorem", { starts_at: "2026-12-22T17:00:00.000Z" }, "Dziś", "Today"],
    ["jutro rano", { starts_at: "2026-12-23T07:00:00.000Z" }, "Jutro", "Tomorrow"],
    ["pojutrze rano", { starts_at: "2026-12-24T07:00:00.000Z" }, "Za 2 dni", "In 2 days"],
    [
      "trwa drugi dzień",
      { starts_at: "2026-12-21T08:00:00.000Z", ends_at: "2026-12-23T16:00:00.000Z" },
      "Trwa teraz",
      "Happening now",
    ],
  ])("%s", async (_label, over, pl, en) => {
    db.from.setResponse("events", ok([event(over)]));
    const view = onPage(<EventsListView c={{}} lang="pl" />);
    expect(await screen.findByText(pl)).toBeInTheDocument();
    view.unmount();
    onPage(<EventsListView c={{ variant: "list" }} lang="en" />);
    expect(await screen.findByText(en)).toBeInTheDocument();
  });

  it("wydarzenie zakończone nie ma etykiety", async () => {
    db.from.setResponse("events", ok([event({ starts_at: "2026-12-20T08:00:00.000Z" })]));
    onPage(<EventsListView c={{ scope: "past" }} lang="pl" />);
    expect(await screen.findByText("Szczyt")).toBeInTheDocument();
    expect(screen.queryByText(/Trwa teraz|Dziś|Jutro|Za /)).toBeNull();
  });
});

describe("błąd odczytu nie udaje braku treści", () => {
  it("lista wydarzeń: na stronie cisza, w kanwie przyczyna", async () => {
    db.from.setResponse("events", fail("padło"));
    const { container, unmount } = onPage(<EventsListView c={{ heading_pl: "Plan" }} lang="pl" />);
    await waitFor(() => expect(container).toBeEmptyDOMElement());
    unmount();
    inCanvas(<EventsListView c={{}} lang="pl" />);
    expect(await screen.findByText(LOAD_FAILED)).toBeInTheDocument();
  });

  it("prelegenci: na stronie cisza, w kanwie przyczyna", async () => {
    db.rpc = () => fail("padło");
    const { container, unmount } = onPage(speakers({ source: "directory" }));
    await waitFor(() => expect(container).toBeEmptyDOMElement());
    unmount();
    inCanvas(speakers({ source: "directory" }));
    expect(await screen.findByText(LOAD_FAILED)).toBeInTheDocument();
  });

  it("spotkania: gość może ponowić odczyt terminów", async () => {
    db.rpc = () => fail("padło");
    onPage(<MeetingBookingView c={{ mode: "host", hostUserId: "h" }} lang="pl" />);
    expect(await screen.findByText("Nie udało się wczytać terminów.")).toBeInTheDocument();
    expect(screen.queryByText("Brak dostępnych terminów.")).toBeNull();
    expect(screen.queryByText(LOAD_FAILED)).toBeNull();

    db.rpc = () => ok([]);
    fireEvent.click(screen.getByRole("button", { name: "Spróbuj ponownie" }));
    expect(await screen.findByText("Brak dostępnych terminów.")).toBeInTheDocument();
  });
});

describe("prelegenci wydarzenia", () => {
  const roster = (count: number) =>
    Array.from({ length: count }, (_, i) => ({
      speaker_profile_id: `sp-${i}`,
      user_id: `u-${i}`,
      display_name: `Osoba ${i}`,
    }));

  it("30 osób mimo zapisanego w treści domyślnego limitu 24", async () => {
    db.rpc = (fn, args) => {
      if (fn !== "event_speakers_public") return ok([]);
      const limit = (args as { p_payload: { limit: number } }).p_payload.limit;
      return ok(roster(30).slice(0, limit));
    };
    const { container } = onPage(speakers({ source: "event", eventId: "e-1", limit: 24 }));
    expect(await screen.findByText("30 prelegentów")).toBeInTheDocument();
    expect(container.querySelectorAll("article")).toHaveLength(30);
  });

  it.each([
    [1, "1 prelegent"],
    [2, "2 prelegentów"],
    [5, "5 prelegentów"],
  ])("licznik odmienia się dla %s", (count, label) => {
    onPage(speakers({ speakers: roster(count).map((r) => ({ id: r.user_id, name: "Osoba" })) }));
    expect(screen.getByText(label)).toBeInTheDocument();
  });

  it("wystąpienia i opinie na karcie odmieniają się", () => {
    onPage(speakers({ speakers: [{ id: "a", name: "A", gigs: 1, reviews: 1 }] }));
    expect(screen.getByText("1 wystąpienie")).toBeInTheDocument();
    expect(screen.getByText("(1 opinia)")).toBeInTheDocument();
  });
});

describe("wyczyszczone pole liczbowe znaczy wartość domyślną", () => {
  it.each([null, ""])("%o", async (empty) => {
    expect(eventsListInput({ limit: empty }).limit).toBe(6);
    expect(speakersInput({ limit: empty }).limit).toBe(24);
    expect(meetingSlotsInput({ daysAhead: empty }).daysAhead).toBe(14);

    db.from.setResponse("events", ok([event()]));
    const list = onPage(<EventsListView c={{ columns: empty }} lang="pl" />);
    await screen.findByText("Szczyt");
    expect(list.container.querySelector('[data-widget-grid="3"]')).not.toBeNull();

    const grid = onPage(speakers({ columns: empty, speakers: [{ id: "a", name: "A" }] }));
    expect(grid.container.querySelector('[data-widget-grid="3"]')).not.toBeNull();
  });
});
