import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { clubGroupRow, clubViewRow } from "@/test/clubs/fixtures";
import { ClubPageFrame } from "../organisms/ClubPageFrame";
const h = vi.hoisted(() => ({
  signedIn: true,
  loaded: true,
  hydrated: true,
  groups: [] as unknown[],
  navigate: vi.fn(),
  events: vi.fn(),
  meeting: vi.fn(),
  context: vi.fn(),
}));
vi.mock("react-i18next", async () => (await import("@/test/i18nStub")).reactI18nextStub());
vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ session: h.signedIn ? { user: { id: "member" } } : null }),
}));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => h.navigate,
  useHydrated: () => h.hydrated,
}));
vi.mock("@/lib/clubs/useClubs", () => ({
  useClubGroups: () => ({ data: h.loaded ? h.groups : undefined }),
}));
vi.mock("@/lib/clubs/useClubWorkspace", () => ({
  useClubDocuments: () => ({ data: h.loaded ? { rows: [], total: 0 } : undefined }),
  useClubEvents: (args: { from: string }) => {
    h.events(args);
    return { data: h.loaded ? [] : undefined };
  },
  useClubMilestones: () => ({ data: h.loaded ? [] : undefined }),
}));
vi.mock("@/components/clubs/molecules/ClubContextLine", () => ({
  ClubContextLine: (props: Record<string, unknown>) => {
    h.context(props);
    return <nav>Club context</nav>;
  },
}));
vi.mock("@/components/clubs/molecules/ClubHubRail", () => ({
  ClubHubRail: ({ onGroupChange }: { onGroupChange: (id: string | null) => void }) => (
    <>
      <button onClick={() => onGroupChange("group-1")}>Change group</button>
      <button onClick={() => onGroupChange(null)}>All groups</button>
    </>
  ),
  ClubHubSectionBar: () => <nav>Sections</nav>,
}));
vi.mock("@/components/clubs/molecules/ClubMeetingPanel", () => ({
  ClubMeetingPanel: (props: Record<string, unknown>) => {
    h.meeting(props);
    return null;
  },
}));
vi.mock("@/components/clubs/molecules/ClubBoardPanel", () => ({ ClubBoardPanel: () => null }));
vi.mock("@/components/clubs/molecules/ClubRosterPanel", () => ({ ClubRosterPanel: () => null }));
vi.mock("@/components/clubs/molecules/ClubSpotlightPanel", () => ({
  ClubSpotlightPanel: () => null,
}));
vi.mock("@/components/clubs/molecules/ClubHubContext", () => ({
  ClubFreshDocsPanel: () => null,
  ClubStagePanel: () => null,
}));
beforeEach(() => {
  vi.clearAllMocks();
  h.signedIn = true;
  h.loaded = true;
  h.hydrated = true;
  h.groups = [];
});
describe("club detail frame", () => {
  it("keeps the event cursor stable and returns group navigation to the club", () => {
    const club = clubViewRow();
    const { rerender } = render(<ClubPageFrame club={club}>Content</ClubPageFrame>);
    const first = h.events.mock.calls[0][0].from;
    rerender(<ClubPageFrame club={club}>Updated content</ClubPageFrame>);
    expect(h.events.mock.calls.at(-1)?.[0].from).toBe(first);
    fireEvent.click(screen.getByRole("button", { name: "Change group" }));
    expect(h.navigate).toHaveBeenLastCalledWith({
      to: "/club/$clubSlug",
      params: { clubSlug: club.slug },
      search: { group: "group-1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "All groups" }));
    expect(h.navigate).toHaveBeenLastCalledWith({
      to: "/club/$clubSlug",
      params: { clubSlug: club.slug },
      search: {},
    });
    expect(screen.getByText("Updated content")).toBeTruthy();
  });

  it("renders while data loads and gates member actions for visitors", () => {
    h.signedIn = false;
    h.loaded = false;
    render(
      <ClubPageFrame
        club={clubViewRow({ can_see_members: true, can_reply: true, can_manage: true })}
      >
        Content
      </ClubPageFrame>,
    );
    expect(h.meeting).toHaveBeenCalledWith(
      expect.objectContaining({
        events: [],
        canSeeMembers: false,
        canRsvp: false,
        canManage: false,
      }),
    );
    expect(screen.getByText("Content")).toBeTruthy();
  });

  it("keeps guest markup until hydration even when the session is already settled", () => {
    const club = clubViewRow({ can_see_members: true, can_reply: true, can_manage: true });
    h.hydrated = false;
    const { rerender } = render(<ClubPageFrame club={club}>Content</ClubPageFrame>);
    expect(h.meeting.mock.calls.at(-1)?.[0]).toMatchObject({ canRsvp: false, canManage: false });

    h.hydrated = true;
    rerender(<ClubPageFrame club={club}>Content</ClubPageFrame>);
    expect(h.meeting.mock.calls.at(-1)?.[0]).toMatchObject({ canRsvp: true, canManage: true });
  });

  it("adds no second <main> and keeps both rails below the site header", () => {
    const { container } = render(<ClubPageFrame club={clubViewRow()}>Content</ClubPageFrame>);
    expect(screen.queryByRole("main")).toBeNull();
    const rails = Array.from(container.querySelectorAll("aside"));
    expect(rails).toHaveLength(2);
    for (const rail of rails) expect(rail.style.top).toContain("var(--sticky-header-h, 4rem)");
  });

  it("puts one context line above the content and the section bar below it", () => {
    render(
      <ClubPageFrame club={clubViewRow()}>
        <h1>Thread title</h1>
      </ClubPageFrame>,
    );
    const title = screen.getByRole("heading", { level: 1 });
    const context = screen.getByText("Club context");
    const sections = screen.getByText("Sections");
    expect(context.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(title.compareDocumentPosition(sections) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("describes the audience of the thread's section and the thread's own attribution rule", () => {
    h.groups = [
      clubGroupRow({ id: "open", visibility: "public" }),
      clubGroupRow({ id: "closed", visibility: "private" }),
    ];
    render(
      <ClubPageFrame
        club={clubViewRow({ visibility: "public", attribution_mode: "attributed" })}
        attributionMode="chatham"
        groupId="closed"
      >
        Content
      </ClubPageFrame>,
    );
    expect(h.context.mock.calls.at(-1)?.[0]).toMatchObject({
      visibility: "private",
      attributionMode: "chatham",
    });
  });

  it.each([
    ["groups are still loading", false, "closed"],
    ["the section is not on the list", true, "removed"],
    ["the page has no section", true, null],
  ])("falls back to the club's visibility when %s", (_label, loaded, groupId) => {
    h.loaded = loaded;
    h.groups = [clubGroupRow({ id: "closed", visibility: "private" })];
    render(
      <ClubPageFrame club={clubViewRow({ visibility: "members" })} groupId={groupId}>
        Content
      </ClubPageFrame>,
    );
    expect(h.context.mock.calls.at(-1)?.[0]).toMatchObject({ visibility: "members" });
  });
});
