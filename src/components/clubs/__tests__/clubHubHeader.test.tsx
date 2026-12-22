// Niski nagłówek huba klubu (`ClubHubHeader`).
//
// CO TEN PLIK DOWODZI.
//  1. PIERWSZY RENDER JEST RENDEREM GOŚCIA. Serwer nie zna sesji, więc wejście
//     do klubu stoi już w jego HTML-u, a pozycje menu zależne od uprawnień -
//     nie. Inaczej hydratacja przebudowywałaby cały układ pod nagłówkiem.
//  2. MENU „..." NIESIE TYLKO TO, CO WOLNO: wyjście - członkowi, okładka -
//     moderatorowi, dane klubu - temu, kto nimi zarządza, zasady - klubowi,
//     który je spisał.
//  3. WEJŚCIE I WYJŚCIE wołają RPC z identyfikatorem TEGO klubu i mówią, co się
//     stało: `pending` to prośba, a nie wejście.
//  4. ZASADY ROZMOWY stoją przy nazwie, zanim ktokolwiek zacznie pisać.
//
// CZEGO ŚWIADOMIE NIE DUBLUJE.
//  - Reguł „dołącz / poproś / wyjdź” i kluczy komunikatów (`aboutView.test.ts`)
//    ani reguły edycji (`memberRoster.test.ts`): nagłówek ich UŻYWA.
//  - `ClubMark` i `ClubRegimeBadges`: atomy z własnymi testami.
//  - UPRAWNIEŃ: `can_*` i `my_status` liczy baza, nagłówek je czyta.
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { renderToString } from "react-dom/server";

interface MutationHandlers {
  onSuccess?: (status: string) => void;
  onError?: (error: unknown) => void;
}

const h = vi.hoisted(() => ({
  lang: "pl" as string,
  session: null as { user: { id: string } } | null,
  join: vi.fn<(clubId: string, handlers?: MutationHandlers) => void>(),
  leave: vi.fn<(clubId: string, handlers?: MutationHandlers) => void>(),
  success: vi.fn(),
  error: vi.fn(),
  cycles: { available: true, rows: [] } as { available: boolean; rows: unknown[] } | undefined,
}));

vi.mock("react-i18next", async () =>
  (await import("@/test/i18nStub")).reactI18nextStub(() => h.lang),
);

vi.mock("@tanstack/react-router", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-router")>();
  const { RouterLinkStub } = await import("@/test/routerLinkStub");
  return {
    ...actual,
    Link: (props: { hash?: string; hashScrollIntoView?: boolean; search?: { next?: string } }) => (
      <RouterLinkStub
        {...props}
        data-hash={props.hash}
        data-hash-scroll={props.hashScrollIntoView}
        data-next={props.search?.next}
      />
    ),
  };
});

vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ session: h.session }) }));

vi.mock("@/lib/clubs/useClubs", () => ({
  useJoinClub: () => ({ mutate: h.join, isPending: false }),
  useLeaveClub: () => ({ mutate: h.leave, isPending: false }),
}));

vi.mock("@/lib/clubs/useClubCycles", () => ({ useClubCycles: () => ({ data: h.cycles }) }));

vi.mock("sonner", () => ({ toast: { success: h.success, error: h.error } }));

import { ClubHubHeader } from "@/components/clubs/molecules/ClubHubHeader";
import { CLUB_RULES_ANCHOR } from "@/lib/clubs/aboutView";
import type { ClubViewRow } from "@/lib/clubs/types";
import { axeViolations, summarize } from "@/test/axe";
import { CLUB_IDS, clubViewRow } from "@/test/clubs/fixtures";
import { renderWithQueryClient } from "@/test/renderWithQueryClient";

const OUTSIDER: Partial<ClubViewRow> = { my_status: "", my_role: "", can_post_thread: false };

function mount(overrides: Partial<ClubViewRow> = {}) {
  const onEdit = vi.fn<() => void>();
  const view = renderWithQueryClient(
    <ClubHubHeader club={clubViewRow(overrides)} onEdit={onEdit} />,
  );
  return { ...view, onEdit };
}

async function openMenu(): Promise<void> {
  fireEvent.click(screen.getByRole("button", { name: "club.hub.identity.moreActions" }));
  await screen.findByRole("dialog", { name: "club.hub.identity.moreActions" });
}

function signIn(): void {
  h.session = { user: { id: "user-me" } };
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  h.lang = "pl";
  h.session = null;
});

describe("ClubHubHeader - tożsamość w jednym rzędzie", () => {
  it("nazwa klubu jest jedynym <h1> i jedzie w języku interfejsu", () => {
    h.lang = "en-GB";
    mount({ name_pl: "Klub Energetyczny", name_en: "Energy club" });
    const headings = screen.getAllByRole("heading");
    expect(headings).toHaveLength(1);
    expect(headings[0].tagName).toBe("H1");
    expect(headings[0]).toHaveTextContent("Energy club");
  });

  it("liczby i zasady rozmowy stoją przy nazwie, zanim ktoś zacznie pisać", () => {
    mount({ visibility: "private", attribution_mode: "chatham" });
    expect(screen.getByText(/^club\.membersCount/)).toBeVisible();
    expect(screen.getByText(/^club\.threadsCount/)).toBeVisible();
    expect(screen.getByText("club.visibility.private")).toBeVisible();
    expect(screen.getByText("club.attribution.chatham")).toBeVisible();
  });

  it("okładka jest dekoracyjną miniaturą w zapisanym kadrze, a bez niej stoi monogram", () => {
    const withCover = mount({
      cover_image_url: "https://obrazy.example/okladka.jpg",
      cover_position_y: 20,
    });
    const img = withCover.container.querySelector("img");
    expect(img).toHaveAttribute("alt", "");
    expect(img?.style.objectPosition).toBe("center 20%");
    // Miniatura nie konkuruje o pierwsze pobranie z treścią strony.
    expect(img).not.toHaveAttribute("fetchpriority", "high");
    cleanup();

    const without = mount({ cover_image_url: "" });
    expect(without.container.querySelector("img")).toBeNull();
    expect(without.container.querySelector("header")).toHaveTextContent(/^KE/);
  });
});

describe("ClubHubHeader - gość", () => {
  it("wejście do klubu stoi już w HTML-u serwera, menu członka - nie", () => {
    // Klient JUŻ zna sesję; serwer i hydratacja mają to zignorować.
    signIn();
    const html = renderToString(
      <ClubHubHeader
        club={clubViewRow({ can_moderate: true, join_policy: "open" })}
        onEdit={vi.fn()}
      />,
    );
    expect(html).toContain("/login");
    expect(html).toContain("club.join");
    expect(html).not.toContain("club.leave");
    expect(html).not.toContain("club.hub.identity.editCover");
  });

  it.each([
    ["open", "club.join"],
    ["request", "club.requestJoin"],
  ] as const)("przy wejściu „%s” prowadzi do logowania z powrotem do klubu", (policy, label) => {
    mount({ ...OUTSIDER, join_policy: policy });
    const link = screen.getByRole("link", { name: label });
    expect(link).toHaveAttribute("href", "/login");
    expect(link).toHaveAttribute("data-next", "/club/klub-energetyczny");
  });

  it("klub na zaproszenie nie obiecuje wejścia", () => {
    mount({ ...OUTSIDER, join_policy: "invite" });
    expect(screen.queryByRole("link", { name: /club\.(join|requestJoin)/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /club\.(join|requestJoin)/ })).toBeNull();
  });

  it("w menu ma powrót do klubów, opis i zasady - bez czynności członka", async () => {
    mount({ ...OUTSIDER, can_moderate: true, can_manage: true, rules_pl: "Szanuj rozmówcę." });
    await openMenu();
    const rules = screen.getByRole("link", { name: "club.rules" });
    expect(rules).toHaveAttribute("data-hash", CLUB_RULES_ANCHOR);
    expect(rules).toHaveAttribute("data-hash-scroll", "true");
    expect(screen.queryByText("club.leave")).toBeNull();
    expect(screen.queryByText("club.settings.action")).toBeNull();
    expect(screen.queryByText("club.hub.identity.editCover")).toBeNull();
  });
});

describe("ClubHubHeader - wejście i wyjście", () => {
  it.each([
    ["active", "club.joined"],
    ["pending", "club.joinRequested"],
  ])("dołączenie ze statusem „%s” mówi, co się stało", (status, toast) => {
    signIn();
    h.join.mockImplementation((_clubId, handlers) => handlers?.onSuccess?.(status));
    mount({ ...OUTSIDER, join_policy: "open" });

    fireEvent.click(screen.getByRole("button", { name: "club.join" }));
    expect(h.join.mock.calls[0][0]).toBe(CLUB_IDS.club);
    expect(h.success).toHaveBeenCalledExactlyOnceWith(toast);
  });

  it("wysłana prośba jest STANEM, nie zachętą do wysłania drugiej", () => {
    signIn();
    mount({ ...OUTSIDER, my_status: "pending", join_policy: "request" });

    expect(screen.queryByRole("button", { name: "club.requestJoin" })).toBeNull();
    const state = screen.getByRole("button", { name: "club.hub.identity.requestSent" });
    // `aria-disabled`, nie `disabled`: przycisk właśnie kliknięty zachowuje fokus.
    expect(state).toHaveAttribute("aria-disabled", "true");
    expect(state).not.toBeDisabled();
    fireEvent.click(state);
    expect(h.join).not.toHaveBeenCalled();
  });

  it("czekający wchodzi od razu, gdy klub w międzyczasie otworzył wejście", () => {
    signIn();
    mount({ ...OUTSIDER, my_status: "pending", join_policy: "open" });
    fireEvent.click(screen.getByRole("button", { name: "club.join" }));
    expect(h.join.mock.calls[0][0]).toBe(CLUB_IDS.club);
  });

  it("odmowa wejścia dostaje zdanie, nie surowy tekst bazy", () => {
    signIn();
    h.join.mockImplementation((_clubId, handlers) => handlers?.onError?.(new Error("SQLSTATE")));
    mount({ ...OUTSIDER, join_policy: "open" });

    fireEvent.click(screen.getByRole("button", { name: "club.join" }));
    expect(h.error).toHaveBeenCalledExactlyOnceWith("adminClubs.saveFailed");
  });

  it("członek nie widzi wejścia, a z menu wychodzi z TEGO klubu", async () => {
    signIn();
    h.leave.mockImplementation((_clubId, handlers) => handlers?.onSuccess?.("left"));
    mount();
    expect(screen.queryByRole("button", { name: /club\.(join|requestJoin)/ })).toBeNull();

    await openMenu();
    fireEvent.click(screen.getByRole("button", { name: "club.leave" }));
    expect(h.leave.mock.calls[0][0]).toBe(CLUB_IDS.club);
    expect(h.success).toHaveBeenCalledExactlyOnceWith("club.leftClub");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("nieudane wyjście zostawia menu otwarte i mówi o błędzie", async () => {
    signIn();
    h.leave.mockImplementation((_clubId, handlers) => handlers?.onError?.(new Error("sieć")));
    mount();
    await openMenu();
    fireEvent.click(screen.getByRole("button", { name: "club.leave" }));
    expect(h.error).toHaveBeenCalledExactlyOnceWith("adminClubs.saveFailed");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});

describe("ClubHubHeader - pozycje zależne od uprawnień", () => {
  it("moderator dostaje drogę do okładki na stronie „O klubie”", async () => {
    signIn();
    mount({ can_moderate: true });
    await openMenu();
    expect(screen.getByRole("link", { name: "club.hub.identity.editCover" })).toHaveAttribute(
      "href",
      "/club/klub-energetyczny/about",
    );
    expect(screen.queryByText("club.settings.action")).toBeNull();
    // Dodawanie cyklu stoi w harmonogramie - menu tylko tam prowadzi.
    expect(screen.getByRole("link", { name: "club.cycle.title" })).toHaveAttribute(
      "href",
      "/club/klub-energetyczny/schedule",
    );
  });

  it("zarządzający otwiera edycję danych, a menu ustępuje oknu", async () => {
    signIn();
    const { onEdit } = mount({ can_manage: true });
    const more = screen.getByRole("button", { name: "club.hub.identity.moreActions" });
    // Okno zapamiętuje fokus z chwili otwarcia i tam go oddaje: pozycja menu
    // wtedy już nie istnieje, więc fokus spadłby na <body>.
    let focusedOnOpen: Element | null = null;
    onEdit.mockImplementation(() => {
      focusedOnOpen = document.activeElement;
    });
    await openMenu();
    const edit = screen.getByRole("button", { name: "club.settings.action" });
    edit.focus();
    fireEvent.click(edit);
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(focusedOnOpen).toBe(more);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("zwykły członek nie widzi ani okładki, ani edycji, ani zasad, których nie ma", async () => {
    signIn();
    mount({ can_moderate: false, can_manage: false, rules_pl: " ", rules_en: "" });
    await openMenu();
    for (const key of [
      "club.hub.identity.editCover",
      "club.settings.action",
      "club.rules",
      "club.cycle.title",
    ]) {
      expect(screen.queryByText(key)).toBeNull();
    }
  });

  it("„Nowy temat” stoi tylko przy prawie do tematu", () => {
    signIn();
    mount({ can_post_thread: true });
    expect(screen.getByRole("link", { name: "club.newThread" })).toHaveAttribute(
      "href",
      "/club/klub-energetyczny/new",
    );
    cleanup();
    mount({ can_post_thread: false });
    expect(screen.queryByRole("link", { name: "club.newThread" })).toBeNull();
  });

  it("nagłówek z otwartym menu nie ma naruszeń dostępności", async () => {
    signIn();
    mount({ can_moderate: true, can_manage: true, rules_pl: "Szanuj rozmówcę." });
    await openMenu();
    const violations = await axeViolations(document.body, { region: { enabled: false } });
    expect(violations, summarize(violations)).toEqual([]);
  });
});
