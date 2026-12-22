// Blok „Dyskusja w klubie" pod artykułem: kto co widzi i kiedy blok MILCZY.
//
// Najważniejsze są tu dowody ciszy. Blok, który przy błędzie albo braku dostępu
// powie cokolwiek, zdradza istnienie klubu zamkniętego albo straszy czytelnika
// na każdym artykule - a tego nie widać w żadnym teście „pokazuje listę".
//
// Router i i18next są PRAWDZIWE: przedmiotem dowodu jest adres, pod który
// trafi czytelnik (z parametrami podpowiedzi), i napis z tego słownika.
// Atrapą jest klient bazy, więc test widzi, ile i jakich RPC poszło.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { useState, type ReactElement } from "react";

const h = vi.hoisted(() => ({
  user: null as { id: string } | null,
  loading: false,
}));

vi.mock("@/integrations/supabase/client", async () => ({
  ...(await import("@/test/clubs/fixtures")).clubSupabaseMock,
}));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: h.user, loading: h.loading }) }));

import "@/test/i18nReal";
import { PostClubDiscussion } from "@/components/post/PostClubDiscussion";
import {
  PostClubDiscussionSlot,
  type PostClubDiscussionProps,
} from "@/components/post/PostClubDiscussionSlot";
import { clubKeys } from "@/lib/clubs/queryKeys";
import type { ClubMembershipRow } from "@/lib/clubs/types";
import { CLUB_BASE_ISO, CLUB_IDS, clubRpc, clubViewRow, resetClubRpc } from "@/test/clubs/fixtures";
import { clubAnchorHit } from "@/test/clubs/threadWorkspaceFixtures";

const POST = "3f2b1c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";
const TITLE = "Rynek mocy po 2030 roku";

const THREADS = "club_threads_for_anchor";
const MEMBERSHIPS = "club_my_memberships";
const CLUB_VIEW = "club_view";

function membership(overrides: Partial<ClubMembershipRow> = {}): ClubMembershipRow {
  return {
    club_id: CLUB_IDS.club,
    slug: "klub-energetyczny",
    name_pl: "Klub energetyczny",
    name_en: "Energy club",
    role: "member",
    status: "active",
    accent_color: "#0f766e",
    icon: "zap",
    last_activity_at: CLUB_BASE_ISO,
    last_read_at: CLUB_BASE_ISO,
    member_count: 42,
    notify_level: "all",
    role_expires_at: "",
    thread_count: 12,
    unread_count: 0,
    ...overrides,
  };
}

/** Prawo pisania per klub; brak wpisu = `club_view` bez wiersza. */
function clubRights(rights: Record<string, boolean>): void {
  clubRpc.setResponse(CLUB_VIEW, (call) => {
    const slug = String(call.arg("p_slug"));
    if (!(slug in rights)) return { data: [], error: null };
    return {
      data: [
        clubViewRow({
          id: slug,
          slug,
          name_pl: `Klub ${slug}`,
          name_en: `Club ${slug}`,
          can_post_thread: rights[slug],
        }),
      ],
      error: null,
    };
  });
}

function signIn(): void {
  h.user = { id: CLUB_IDS.me };
}

async function mount(ui: ReactElement) {
  const router = createRouter({
    routeTree: createRootRoute({ component: () => <main>{ui}</main> }),
    history: createMemoryHistory({ initialEntries: ["/analizy/rynek-mocy"] }),
  });
  await router.load();
  // Ponowienia ustawia sam blok - klient nie ma ich wyłączonych, bo to, ILE razy
  // pytamy o brakującą funkcję, jest tu przedmiotem dowodu.
  const queryClient = new QueryClient({ defaultOptions: { queries: { retryDelay: 1 } } });
  const view = render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { ...view, queryClient, main: () => screen.getByRole("main") };
}

const block = (props: Partial<PostClubDiscussionProps> = {}) => (
  <PostClubDiscussion postId={POST} title={TITLE} lang="pl" canStart {...props} />
);

/** Czeka, aż wszystkie zapytania się rozstrzygną (także ponowienia). */
async function settle(queryClient: QueryClient): Promise<void> {
  await waitFor(() => {
    const states = queryClient
      .getQueryCache()
      .getAll()
      .map((query) => query.state);
    expect(states.length).toBeGreaterThan(0);
    expect(states.every((state) => state.fetchStatus === "idle")).toBe(true);
  });
}

function linkUrl(link: HTMLElement): URL {
  return new URL(link.getAttribute("href") ?? "", "https://example.org");
}

let consoleError: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  resetClubRpc();
  h.user = null;
  h.loading = false;
  clubRpc.setData(THREADS, []);
  clubRpc.setData(MEMBERSHIPS, []);
  clubRights({});
  consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  cleanup();
  consoleError.mockRestore();
  vi.unstubAllGlobals();
});

describe("miejsce na blok w stopce artykułu", () => {
  it("nie pyta bazy, dopóki czytelnik nie zbliży się do końca tekstu", async () => {
    let notify: IntersectionObserverCallback = () => undefined;
    let options: IntersectionObserverInit | undefined;
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(callback: IntersectionObserverCallback, init?: IntersectionObserverInit) {
          notify = callback;
          options = init;
        }
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    clubRpc.setData(THREADS, [clubAnchorHit()]);

    const view = await mount(
      <PostClubDiscussionSlot postId={POST} title={TITLE} lang="pl" canStart />,
    );
    const slot = view.main().firstElementChild;
    expect(slot).toBeEmptyDOMElement();
    expect(options).toMatchObject({ rootMargin: "600px 0px", threshold: 0 });
    expect(clubRpc.calls).toEqual([]);

    act(() =>
      notify([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver),
    );

    expect(await screen.findByRole("heading", { name: "Dyskusja w klubie" })).toBeInTheDocument();
    expect(clubRpc.callsFor(THREADS)).toHaveLength(1);
  });
});

describe("gość", () => {
  it("widzi czytelne dla siebie wątki z klubem, liczbą odpowiedzi i ostatnią aktywnością", async () => {
    clubRpc.setData(THREADS, [
      clubAnchorHit({ reply_count: 3, last_reply_at: "2026-12-12T09:00:00.000Z" }),
      clubAnchorHit({
        thread_id: "thread-2",
        thread_slug: "ceny-energii",
        title: "Ceny energii",
        reply_count: 1,
      }),
    ]);

    await mount(block());

    const list = await screen.findByRole("list", {
      name: "Wątki klubowe powiązane z tym artykułem",
    });
    const [first, second] = within(list).getAllByRole("listitem");
    expect(within(first).getByRole("link", { name: "Rynek mocy po 2030" })).toHaveAttribute(
      "href",
      "/club/klub-energetyczny/t/rynek-mocy",
    );
    expect(first).toHaveTextContent("Klub energetyczny");
    expect(first).toHaveTextContent("3 odpowiedzi");
    expect(first).toHaveTextContent("Ostatnia aktywność: 12 gru 2026");
    expect(first.querySelector("time")).toHaveAttribute("datetime", "2026-12-12");
    expect(second).toHaveTextContent("1 odpowiedź");

    // Bez konta nie ma czego rozpoczynać ani o co pytać.
    expect(screen.queryByText("Rozpocznij dyskusję w klubie")).toBeNull();
    expect(clubRpc.names()).toEqual([THREADS]);
    expect(clubRpc.lastCall(THREADS)?.args).toEqual({
      p_anchor_type: "post",
      p_anchor_id: POST,
      p_limit: 3,
    });
  });

  it("wątek bez odpowiedzi nie udaje daty", async () => {
    clubRpc.setData(THREADS, [{ ...clubAnchorHit({ reply_count: 0 }), last_reply_at: null }]);

    await mount(block());

    const row = await screen.findByRole("listitem");
    expect(row).toHaveTextContent("0 odpowiedzi");
    expect(row).not.toHaveTextContent("Ostatnia aktywność");
    expect(row.querySelector("time")).toBeNull();
  });
});

describe("cisza", () => {
  it("trwające zapytanie nie rysuje szkieletu", async () => {
    clubRpc.setResponse(THREADS, () => new Promise(() => undefined));
    const view = await mount(block());
    await waitFor(() => expect(clubRpc.callsFor(THREADS)).toHaveLength(1));
    expect(view.main()).toBeEmptyDOMElement();
  });

  it("dopóki sesja się rozstrzyga, nie idzie żadne RPC", async () => {
    h.loading = true;
    signIn();
    const view = await mount(block());
    expect(view.main()).toBeEmptyDOMElement();
    expect(clubRpc.calls).toEqual([]);
  });

  it("brak wątków i wątki ukryte wyglądają tak samo: nie ma nic", async () => {
    const view = await mount(block());
    await settle(view.queryClient);
    expect(view.main()).toBeEmptyDOMElement();
    expect(consoleError).not.toHaveBeenCalled();
  });

  it("awaria daje ciszę po jednym ponowieniu", async () => {
    clubRpc.setError(THREADS, "canceling statement due to statement timeout", "57014");
    const view = await mount(block());
    await waitFor(() => expect(clubRpc.callsFor(THREADS)).toHaveLength(2));
    await settle(view.queryClient);
    expect(view.main()).toBeEmptyDOMElement();
    expect(consoleError).not.toHaveBeenCalled();
  });

  it("baza bez tej funkcji jest pytana RAZ i też daje ciszę", async () => {
    signIn();
    clubRpc.setError(THREADS, "Could not find the function", "PGRST202");
    clubRpc.setError(MEMBERSHIPS, "Could not find the function", "PGRST202");
    const view = await mount(block());
    await waitFor(() => expect(clubRpc.names().sort()).toEqual([MEMBERSHIPS, THREADS]));
    await settle(view.queryClient);
    expect(clubRpc.calls).toHaveLength(2);
    expect(view.main()).toBeEmptyDOMElement();
    expect(consoleError).not.toHaveBeenCalled();
  });
});

describe("członek klubu", () => {
  beforeEach(signIn);

  it("jeden klub: link do formularza z artykułem i tytułem", async () => {
    clubRpc.setData(MEMBERSHIPS, [membership()]);
    clubRights({ "klub-energetyczny": true });

    await mount(block());

    const url = linkUrl(await screen.findByRole("link", { name: "Rozpocznij dyskusję w klubie" }));
    expect(url.pathname).toBe("/club/klub-energetyczny/new");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      anchorType: "post",
      anchorId: POST,
      title: TITLE,
    });
    // Bez wątków zamiast listy stoi jedno zdanie zachęty.
    expect(screen.getByText("Omów ten artykuł z członkami swojego klubu.")).toBeInTheDocument();
    expect(screen.queryByRole("list")).toBeNull();
  });

  it("artykuł bez tytułu nie dokleja pustego parametru", async () => {
    clubRpc.setData(MEMBERSHIPS, [membership()]);
    clubRights({ "klub-energetyczny": true });
    await mount(block({ title: "   " }));
    const url = linkUrl(await screen.findByRole("link", { name: "Rozpocznij dyskusję w klubie" }));
    expect(url.searchParams.has("title")).toBe(false);
    expect(url.searchParams.get("anchorId")).toBe(POST);
  });

  it("kilka klubów: przycisk rozwija listę tylko tych, w których wolno pisać", async () => {
    clubRpc.setData(MEMBERSHIPS, [
      membership({ club_id: "a", slug: "energia", role: "lead" }),
      membership({ club_id: "b", slug: "tylko-czytam" }),
      membership({ club_id: "c", slug: "cyfrowy", role: "moderator" }),
    ]);
    clubRights({ energia: true, "tylko-czytam": false, cyfrowy: true });

    await mount(block());

    const toggle = await screen.findByRole("button", { name: "Rozpocznij dyskusję w klubie" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("list")).toBeNull();

    fireEvent.click(toggle);

    expect(toggle).toHaveAttribute("aria-expanded", "true");
    const list = screen.getByRole("list", {
      name: "Wybierz klub, w którym chcesz rozpocząć dyskusję",
    });
    expect(document.getElementById(toggle.getAttribute("aria-controls") ?? "")).toContainElement(
      list,
    );
    const links = within(list).getAllByRole("link");
    expect(links.map((link) => link.getAttribute("aria-label"))).toEqual([
      "Rozpocznij dyskusję w klubie: Klub energia",
      "Rozpocznij dyskusję w klubie: Klub cyfrowy",
    ]);
    expect(linkUrl(links[1]).pathname).toBe("/club/cyfrowy/new");
    // Poza klubem `--primary` to pomarańcz marki (2,3:1 na bieli), więc monogram
    // przynosi własny, neutralny zakres koloru.
    for (const item of links) {
      expect(item.querySelector("[aria-hidden]")).toHaveAttribute("data-club-neutral");
    }
    expect(linkUrl(links[1]).searchParams.get("title")).toBe(TITLE);

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("list")).toBeNull();
  });

  it("wątki i zaproszenie pojawiają się RAZEM, dopiero po ostatnim zapytaniu", async () => {
    let answer: (allowed: boolean) => void = () => undefined;
    clubRpc.setData(THREADS, [clubAnchorHit()]);
    clubRpc.setData(MEMBERSHIPS, [membership()]);
    clubRpc.setResponse(
      CLUB_VIEW,
      () =>
        new Promise((resolve) => {
          answer = (allowed) =>
            resolve({ data: [clubViewRow({ can_post_thread: allowed })], error: null });
        }),
    );

    const view = await mount(block());
    await waitFor(() => expect(clubRpc.callsFor(CLUB_VIEW)).toHaveLength(1));
    expect(view.main()).toBeEmptyDOMElement();

    await act(async () => answer(true));

    expect(await screen.findByText("Rynek mocy po 2030")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Rozpocznij dyskusję w klubie" })).toBeInTheDocument();
  });

  it("REGRESJA: odblokowanie tekstu dokłada zaproszenie, nie chowając wątków na czas pytań", async () => {
    let answer: () => void = () => undefined;
    clubRpc.setData(THREADS, [clubAnchorHit()]);
    clubRights({ "klub-energetyczny": true });
    clubRpc.setResponse(
      MEMBERSHIPS,
      () =>
        new Promise((resolve) => {
          answer = () => resolve({ data: [membership()], error: null });
        }),
    );
    let unlock: () => void = () => undefined;
    function Gated() {
      const [unlocked, setUnlocked] = useState(false);
      unlock = () => setUnlocked(true);
      return block({ canStart: unlocked });
    }

    await mount(<Gated />);
    const thread = await screen.findByRole("link", { name: "Rynek mocy po 2030" });
    act(() => thread.focus());

    act(() => unlock());
    await waitFor(() => expect(clubRpc.callsFor(MEMBERSHIPS)).toHaveLength(1));
    expect(thread).toHaveFocus();

    await act(async () => answer());
    expect(
      await screen.findByRole("link", { name: "Rozpocznij dyskusję w klubie" }),
    ).toBeInTheDocument();
    expect(thread).toHaveFocus();
  });

  it("REGRESJA: nowe członkostwo nie chowa bloku, dopóki baza nie odpowie o tym klubie", async () => {
    clubRpc.setData(THREADS, [clubAnchorHit()]);
    clubRpc.setData(MEMBERSHIPS, [membership({ slug: "energia" })]);
    clubRights({ energia: true });
    const view = await mount(block());
    const thread = await screen.findByRole("link", { name: "Rynek mocy po 2030" });

    clubRpc.setData(MEMBERSHIPS, [
      membership({ slug: "energia" }),
      membership({ club_id: "b", slug: "cyfrowy" }),
    ]);
    clubRpc.setResponse(CLUB_VIEW, () => new Promise(() => undefined));
    await act(async () => {
      await view.queryClient.refetchQueries({ queryKey: clubKeys.memberships() });
    });
    await waitFor(() => expect(clubRpc.callsFor(CLUB_VIEW)).toHaveLength(2));

    expect(thread).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Rozpocznij dyskusję w klubie" })).toBeInTheDocument();
  });

  it("zmiana widza zaczyna od nowa: cudze wątki nie zostają na czas pytania", async () => {
    clubRpc.setData(THREADS, [clubAnchorHit()]);
    let rerender: () => void = () => undefined;
    function Host() {
      const [, tick] = useState(0);
      rerender = () => tick((n) => n + 1);
      return block({ canStart: false });
    }
    const view = await mount(<Host />);
    await screen.findByText("Rynek mocy po 2030");

    clubRpc.setResponse(THREADS, () => new Promise(() => undefined));
    h.user = { id: "11111111-2222-4333-8444-555555555555" };
    act(() => rerender());
    await waitFor(() => expect(clubRpc.callsFor(THREADS)).toHaveLength(2));
    expect(view.main()).toBeEmptyDOMElement();
  });

  it.each([
    ["prośba o dołączenie w toku", membership({ status: "pending" }), true],
    ["zaproszenie bez odpowiedzi", membership({ status: "invited" }), true],
    ["obserwator", membership({ role: "observer" }), true],
    ["klub, w którym piszą tylko prowadzący", membership(), false],
    ["klub niewidoczny w `club_view`", membership({ slug: "zniknal" }), true],
  ])("bez zaproszenia: %s", async (_label, row, allowed) => {
    clubRpc.setData(MEMBERSHIPS, [row]);
    clubRights({ "klub-energetyczny": allowed });
    const view = await mount(block());
    await waitFor(() => expect(clubRpc.callsFor(MEMBERSHIPS)).toHaveLength(1));
    await settle(view.queryClient);
    expect(view.main()).toBeEmptyDOMElement();
  });

  it("awaria listy wątków nie zabiera zaproszenia", async () => {
    clubRpc.setError(THREADS, "Could not find the function", "PGRST202");
    clubRpc.setData(MEMBERSHIPS, [membership()]);
    clubRights({ "klub-energetyczny": true });
    await mount(block());
    expect(await screen.findByRole("link", { name: "Rozpocznij dyskusję w klubie" })).toBeVisible();
  });

  it("awaria członkostw nie zabiera wątków", async () => {
    clubRpc.setData(THREADS, [clubAnchorHit()]);
    clubRpc.setError(MEMBERSHIPS, "connection reset", "08006");
    await mount(block());
    expect(await screen.findByText("Rynek mocy po 2030")).toBeInTheDocument();
    expect(screen.queryByText("Rozpocznij dyskusję w klubie")).toBeNull();
  });

  it("treść za bramką: wątki tak, zaproszenie i pytanie o kluby nie", async () => {
    clubRpc.setData(THREADS, [clubAnchorHit()]);
    clubRpc.setData(MEMBERSHIPS, [membership()]);
    clubRights({ "klub-energetyczny": true });
    await mount(block({ canStart: false }));
    expect(await screen.findByText("Rynek mocy po 2030")).toBeInTheDocument();
    expect(screen.queryByText("Rozpocznij dyskusję w klubie")).toBeNull();
    expect(clubRpc.names()).toEqual([THREADS]);
  });

  it("sprawdza najwyżej pięć klubów", async () => {
    const slugs = ["k1", "k2", "k3", "k4", "k5", "k6", "k7"];
    clubRpc.setData(
      MEMBERSHIPS,
      slugs.map((slug) => membership({ club_id: slug, slug })),
    );
    clubRights(Object.fromEntries(slugs.map((slug) => [slug, true])));
    await mount(block());
    await screen.findByRole("button", { name: "Rozpocznij dyskusję w klubie" });
    expect(clubRpc.callsFor(CLUB_VIEW).map((call) => call.arg("p_slug"))).toEqual(
      slugs.slice(0, 5),
    );
  });

  it("artykuł po angielsku mówi po angielsku, także przy polskim interfejsie", async () => {
    clubRpc.setData(THREADS, [
      clubAnchorHit({ reply_count: 1, last_reply_at: "2026-12-12T09:00:00.000Z" }),
    ]);
    clubRpc.setData(MEMBERSHIPS, [
      membership({ club_id: "a", slug: "energia" }),
      membership({ club_id: "b", slug: "cyfrowy" }),
    ]);
    clubRights({ energia: true, cyfrowy: true });

    await mount(block({ lang: "en", title: "Capacity market after 2030" }));

    expect(await screen.findByRole("heading", { name: "Club discussion" })).toBeInTheDocument();
    const row = within(
      screen.getByRole("list", { name: "Club threads linked to this article" }),
    ).getByRole("listitem");
    expect(row).toHaveTextContent("Energy club");
    expect(row).toHaveTextContent("1 reply");
    expect(row).toHaveTextContent("Last activity: 12 Dec 2026");

    fireEvent.click(screen.getByRole("button", { name: "Start a club discussion" }));
    expect(
      screen.getByRole("link", { name: "Start a discussion in the club: Club energia" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Choose the club where you want to start the discussion"),
    ).toBeInTheDocument();
  });
});
