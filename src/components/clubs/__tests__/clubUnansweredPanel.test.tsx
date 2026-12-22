// Wpisy bez odpowiedzi - panel prowadzącego (`ClubUnansweredPanel`) i wejście
// do niego poniżej `xl` (`ClubUnansweredEntry`).
//
// CO TEN PLIK DOWODZI.
// (1) MILCZENIE. Ładowanie, pustka, awaria i baza przed migracją nie zostawiają
//     po sobie ani panelu, ani przycisku.
// (2) LICZNIK JEST SUMĄ Z BAZY, nie liczbą wierszy na liście.
// (3) WIERSZ ZAMASKOWANY nie zdradza niczego o autorze: podpis „autor
//     anonimowy", bez inicjałów i bez znacznika nowej osoby.
// (4) LINKI prowadzą prosto do pisania: wątek z `reply: true`, wpis ściany
//     z `post: id` i `reply: true`, bez powrotu na górę strony.
// (5) Panel i przycisk na jednym ekranie to JEDNO zapytanie.
// (6) WARSTWA NIE ODBIERA FOKUSU: wraca on na przycisk tylko wtedy, gdy
//     naprawdę przepadł, a po opustoszeniu listy warstwa nie otwiera się sama.
// (7) SZYNA POKAZUJE TRZY WPISY i rozwija resztę w miejscu; warstwa - wszystkie.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { AnchorHTMLAttributes } from "react";

vi.mock("react-i18next", async () => (await import("@/test/i18nStub")).reactI18nextStub());
vi.mock(
  "@/integrations/supabase/client",
  async () => (await import("@/test/clubs/fixtures")).clubSupabaseMock,
);
vi.mock("@tanstack/react-router", async (importOriginal) => {
  const { RouterLinkStub } = await import("@/test/routerLinkStub");
  return {
    ...(await importOriginal<typeof import("@tanstack/react-router")>()),
    Link: ({
      search,
      resetScroll,
      ...rest
    }: AnchorHTMLAttributes<HTMLAnchorElement> & {
      search?: Record<string, string>;
      resetScroll?: boolean;
    }) => (
      <RouterLinkStub
        {...rest}
        // Zapis adresu, nie JSON: cudzysłowy w atrybucie wywracają selektory axe
        // pod happy-dom.
        data-search={new URLSearchParams(search).toString()}
        data-reset-scroll={String(resetScroll)}
      />
    ),
  };
});

import {
  ClubUnansweredEntry,
  ClubUnansweredPanel,
} from "@/components/clubs/molecules/ClubUnansweredPanel";
import { axeViolations, summarize } from "@/test/axe";
import { clubKeys } from "@/lib/clubs/queryKeys";
import { clubEn, clubPl } from "@/lib/i18n-club";
import { CLUB_BASE_ISO, CLUB_IDS, clubRpc, resetClubRpc } from "@/test/clubs/fixtures";
import { renderWithQueryClient } from "@/test/renderWithQueryClient";

const RPC = "club_unanswered_list";
const SLUG = "klub-energetyczny";

function row(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    item_type: "thread",
    item_id: "thread-1",
    thread_slug: "temat-1",
    title: "Czy rezerwy wystarczą?",
    excerpt: "Pierwsze zdanie.",
    group_name_pl: "Przemysł",
    group_name_en: "Industry",
    is_masked: false,
    author_name: "Osoba Testowa",
    author_avatar: null,
    is_newcomer: false,
    created_at: CLUB_BASE_ISO,
    total_count: 9,
    ...overrides,
  };
}

const post = (overrides: Record<string, unknown> = {}) =>
  row({
    item_type: "post",
    item_id: "post-1",
    thread_slug: null,
    title: null,
    group_name_pl: null,
    group_name_en: null,
    ...overrides,
  });

const panel = () => <ClubUnansweredPanel clubId={CLUB_IDS.club} clubSlug={SLUG} />;
const entry = () => <ClubUnansweredEntry clubId={CLUB_IDS.club} clubSlug={SLUG} />;

const items = (): HTMLElement[] => screen.getAllByRole("listitem");
const link = (label: string): HTMLElement =>
  screen.getByRole("link", { name: `club.hub.unanswered.replyAria(title=${label})` });

beforeEach(() => resetClubRpc());
afterEach(() => cleanup());

describe("ClubUnansweredPanel - kiedy go nie ma", () => {
  it.each([
    ["pusta lista", () => clubRpc.setData(RPC, [])],
    ["baza przed migracją", () => clubRpc.setError(RPC, "brak funkcji", "PGRST202")],
    ["awaria", () => clubRpc.setError(RPC, "odmowa", "42501")],
  ])("%s: ani panelu, ani przycisku, jedno zapytanie", async (_name, arrange) => {
    arrange();
    const { container, queryClient } = renderWithQueryClient(
      <>
        {panel()}
        {entry()}
      </>,
    );
    // Ładowanie wygląda tak samo jak pustka.
    expect(container).toBeEmptyDOMElement();

    // Dopiero PO odpowiedzi: wcześniej pusto jest zawsze i test nic nie mówi.
    const state = () => queryClient.getQueryState(clubKeys.unanswered(CLUB_IDS.club, 5));
    await waitFor(() => expect(state()?.status).toMatch(/success|error/));
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    expect(container).toBeEmptyDOMElement();
    expect(clubRpc.callsFor(RPC)).toHaveLength(1);
  });
});

describe("ClubUnansweredPanel - wiersze", () => {
  it("licznik pokazuje WSZYSTKIE czekające wpisy, nie długość listy", async () => {
    clubRpc.setData(RPC, [row(), post()]);
    renderWithQueryClient(panel());

    expect(await screen.findByText("club.hub.unanswered.count(count=9)")).toBeInTheDocument();
    expect(items()).toHaveLength(2);
    expect(
      screen.getByRole("heading", { level: 2, name: "club.hub.unanswered.title" }),
    ).toBeInTheDocument();
  });

  it("podpisany wiersz: nazwisko, dział i znacznik nowej osoby", async () => {
    clubRpc.setData(RPC, [row({ is_newcomer: true }), post()]);
    renderWithQueryClient(panel());

    await screen.findByRole("list");
    const [first, second] = items();
    expect(within(first!).getByText("Osoba Testowa")).toBeInTheDocument();
    expect(first).toHaveTextContent("Przemysł");
    expect(within(first!).getByText("club.hub.unanswered.newcomer")).toBeInTheDocument();
    expect(within(second!).queryByText("club.hub.unanswered.newcomer")).toBeNull();
  });

  it("wiersz zamaskowany nie zdradza autora, nawet gdy odpowiedź go niesie", async () => {
    clubRpc.setData(RPC, [
      row({
        is_masked: true,
        is_newcomer: true,
        author_avatar: "https://example.test/a.png",
      }),
    ]);
    const { container } = renderWithQueryClient(panel());

    expect(await screen.findByText("club.hub.unanswered.anonymousAuthor")).toBeInTheDocument();
    expect(container.textContent).not.toContain("Osoba Testowa");
    // Inicjały też są podpowiedzią - zostaje neutralny znak.
    expect(container.textContent).not.toContain("OT");
    expect(container.querySelector("img")).toBeNull();
    expect(screen.queryByText("club.hub.unanswered.newcomer")).toBeNull();
  });

  it("wątek otwiera się w miejscu pisania, wpis ściany - w hubie, bez powrotu na górę", async () => {
    clubRpc.setData(RPC, [row(), post()]);
    renderWithQueryClient(panel());
    await screen.findByRole("list");

    const thread = link("Czy rezerwy wystarczą?");
    expect(thread).toHaveAttribute("href", `/club/${SLUG}/t/temat-1`);
    expect(thread).toHaveAttribute("data-search", "reply=true");

    const wall = link("Pierwsze zdanie.");
    expect(wall).toHaveAttribute("href", `/club/${SLUG}`);
    expect(wall).toHaveAttribute("data-search", "post=post-1&reply=true");
    expect(wall).toHaveAttribute("data-reset-scroll", "false");
  });

  it("wpis bez tekstu ma podpis zastępczy, a autor bez nazwy - konto usunięte", async () => {
    clubRpc.setData(RPC, [post({ excerpt: null, author_name: null })]);
    renderWithQueryClient(panel());

    expect(await screen.findByText("club.hub.unanswered.attachmentPost")).toBeInTheDocument();
    expect(screen.getByText("club.deletedAuthor")).toBeInTheDocument();
  });

  it("nie ma naruszeń dostępności", async () => {
    clubRpc.setData(RPC, [row({ is_newcomer: true }), row({ item_id: "t2", is_masked: true })]);
    const { container } = renderWithQueryClient(panel());
    await screen.findByRole("list");

    const violations = await axeViolations(container);
    expect(violations, summarize(violations)).toEqual([]);
  });
});

describe("ClubUnansweredPanel - trzy pierwsze wpisy w szynie", () => {
  const rows = (count: number) =>
    Array.from({ length: count }, (_, i) => row({ item_id: `t${i}`, title: `Pytanie ${i + 1}` }));
  const shown = () =>
    items().map((item) => /Pytanie \d/.exec(item.textContent ?? "")?.[0] ?? item.textContent);

  it("resztę rozwija przycisk, który mówi, ile jej jest, i trzyma fokus", async () => {
    clubRpc.setData(RPC, rows(5));
    const { container } = renderWithQueryClient(panel());

    const button = await screen.findByRole("button", {
      name: "club.hub.unanswered.more(count=2)",
    });
    expect(shown()).toEqual(["Pytanie 1", "Pytanie 2", "Pytanie 3"]);
    expect(screen.queryByText("club.hub.unanswered.lead")).toBeNull();
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(button).toHaveAttribute("aria-controls", screen.getByRole("list").id);

    act(() => button.focus());
    fireEvent.click(button);
    expect(shown()).toHaveLength(5);
    expect(button).toHaveFocus();
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(button).toHaveTextContent("club.hub.unanswered.less");
    const violations = await axeViolations(container);
    expect(violations, summarize(violations)).toEqual([]);

    fireEvent.click(button);
    expect(shown()).toHaveLength(3);
    expect(button).toHaveFocus();
  });

  it("trzy wpisy mieszczą się bez przycisku", async () => {
    clubRpc.setData(RPC, rows(3));
    renderWithQueryClient(panel());
    await screen.findByRole("list");
    expect(items()).toHaveLength(3);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("warstwa poniżej `xl` pokazuje od razu wszystkie", async () => {
    clubRpc.setData(RPC, rows(5));
    renderWithQueryClient(entry());
    fireEvent.click(await screen.findByRole("button"));
    const layer = await screen.findByRole("dialog");
    expect(within(layer).getAllByRole("listitem")).toHaveLength(5);
    expect(within(layer).getByText("club.hub.unanswered.lead")).toBeInTheDocument();
    expect(within(layer).queryByRole("button")).toBeNull();
  });

  it("przycisk odmienia liczbę po polsku i po angielsku", () => {
    const pl = clubPl.club.hub.unanswered;
    const en = clubEn.club.hub.unanswered;
    expect([pl.more_one, pl.more_few, pl.more_many, pl.more_other]).toEqual([
      "Pokaż jeszcze {{count}} wpis",
      "Pokaż jeszcze {{count}} wpisy",
      "Pokaż jeszcze {{count}} wpisów",
      "Pokaż jeszcze {{count}} wpisów",
    ]);
    expect([en.more_one, en.more_other]).toEqual([
      "Show {{count}} more post",
      "Show {{count}} more posts",
    ]);
  });
});

describe("ClubUnansweredEntry - wejście poniżej `xl`", () => {
  it("przycisk mówi, ile wpisów czeka, a lista otwiera się w miejscu", async () => {
    clubRpc.setData(RPC, [row(), post()]);
    renderWithQueryClient(entry());

    const trigger = await screen.findByRole("button", {
      name: "club.hub.unanswered.count(count=9)",
    });
    // Od `xl` tę samą listę pokazuje szyna.
    expect(trigger.className).toContain("xl:hidden");
    expect(screen.queryByRole("list")).toBeNull();

    fireEvent.click(trigger);
    const layer = await screen.findByRole("dialog", { name: "club.hub.unanswered.title" });
    expect(within(layer).getAllByRole("listitem")).toHaveLength(2);
    // Warstwa stoi poza powłoką klubu, więc skalę pisma niesie sama.
    expect(layer).toHaveAttribute("data-club-typography");
    expect(clubRpc.callsFor(RPC)).toHaveLength(1);
  });

  it("wejście w pozycję zamyka warstwę i oddaje fokus przyciskowi bez przewijania", async () => {
    clubRpc.setData(RPC, [post()]);
    renderWithQueryClient(entry());
    const trigger = await screen.findByRole("button");
    fireEvent.click(trigger);
    await screen.findByRole("dialog");
    const focus = vi.spyOn(trigger, "focus");

    fireEvent.click(link("Pierwsze zdanie."));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(focus).toHaveBeenCalled());
    expect(focus.mock.calls).toEqual([[{ preventScroll: true }]]);
  });

  it("dotknięcie pola obok zamyka warstwę i ZOSTAWIA fokus w tym polu", async () => {
    clubRpc.setData(RPC, [post()]);
    renderWithQueryClient(
      <>
        <input aria-label="szukaj" />
        {entry()}
      </>,
    );
    fireEvent.click(await screen.findByRole("button"));
    await screen.findByRole("dialog");
    // Radix zakłada nasłuch „obok warstwy" w następnym zadaniu.
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));

    const field = screen.getByLabelText("szukaj");
    fireEvent.pointerDown(field);
    fireEvent.click(field);
    act(() => field.focus());

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    // Oddanie fokusu przez Radix też jest osobnym zadaniem.
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    expect(field).toHaveFocus();
  });

  it("lista opustoszała pod otwartą warstwą: kolejny wpis przywraca przycisk, nie warstwę", async () => {
    clubRpc.setData(RPC, [post()]);
    const { queryClient } = renderWithQueryClient(entry());
    fireEvent.click(await screen.findByRole("button"));
    await screen.findByRole("dialog");
    const refresh = () =>
      act(() => queryClient.invalidateQueries({ queryKey: clubKeys.unansweredAll(CLUB_IDS.club) }));

    clubRpc.setData(RPC, []);
    await refresh();
    await waitFor(() => expect(screen.queryByRole("button")).toBeNull());
    expect(screen.queryByRole("dialog")).toBeNull();

    clubRpc.setData(RPC, [post({ item_id: "post-2" })]);
    await refresh();
    expect(await screen.findByRole("button")).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("otwarta warstwa nie ma naruszeń dostępności", async () => {
    clubRpc.setData(RPC, [row({ is_newcomer: true }), post({ is_masked: true })]);
    renderWithQueryClient(entry());
    fireEvent.click(await screen.findByRole("button"));

    const violations = await axeViolations(await screen.findByRole("dialog"));
    expect(violations, summarize(violations)).toEqual([]);
  });
});
