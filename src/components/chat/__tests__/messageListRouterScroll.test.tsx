// Zmiana rozmowy na stronie skrzynki przy przywracaniu przewinięcia przez router.
//
// Router zapamiętuje przewinięcie elementu pod jego miejscem w dokumencie, a wątek
// każdej rozmowy stoi w tym samym miejscu. Bez własnego znacznika rozmowa otwierała
// się więc w pozycji poprzedniej, zamiast na ostatniej wiadomości.
//
// happy-dom nie liczy układu, dlatego wysokości wątku są podstawione.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
  useSearch,
} from "@tanstack/react-router";
import "@/lib/i18n-chat";
import { CHAT_IDS, chatMessage } from "@/test/chat/fixtures";
import { MessageList } from "../MessageList";

const HEIGHT: Record<string, number> = { a: 1000, b: 4000 };
const VIEWPORT = 400;

const thread = () => screen.getByRole("log");
const heightOf = (el: Element) =>
  HEIGHT[el.getAttribute("data-scroll-restoration-id")?.slice("chat-".length) ?? ""] ?? 0;

beforeEach(() => {
  vi.stubGlobal("scrollTo", vi.fn());
  vi.spyOn(Element.prototype, "scrollHeight", "get").mockImplementation(function (this: Element) {
    return heightOf(this);
  });
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(function (
    this: Element,
  ) {
    return heightOf(this) && VIEWPORT;
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function openInbox() {
  const root = createRootRoute();
  const inbox = createRoute({
    getParentRoute: () => root,
    path: "/",
    validateSearch: (search: Record<string, unknown>) => ({ c: String(search.c) }),
    component: function Inbox() {
      const { c = "a" } = useSearch({ strict: false });
      return (
        <MessageList
          key={c}
          conversationId={c}
          lang="pl"
          myUserId={CHAT_IDS.me}
          messages={[chatMessage({ id: `${c}-1`, conversation_id: c })]}
          reactions={new Map()}
          peerName="Zofia Testowa"
          peerAvatarUrl={null}
          peerLastReadAt={null}
          peerTyping={false}
          hasOlder={false}
          loadingOlder={false}
          onLoadOlder={vi.fn()}
          onReact={vi.fn()}
          onReply={vi.fn()}
          onEdit={vi.fn()}
          onDelete={vi.fn()}
          onDiscardFailed={vi.fn()}
          canEdit={() => false}
        />
      );
    },
  });
  const router = createRouter({
    routeTree: root.addChildren([inbox]),
    history: createMemoryHistory({ initialEntries: ["/?c=a"] }),
    scrollRestoration: true,
  });
  render(<RouterProvider router={router as never} />);
  await waitFor(() => expect(thread()).toHaveAttribute("data-scroll-restoration-id", "chat-a"));
  return async (c: string) => {
    await act(() => router.navigate({ to: "/", search: { c } } as never));
    await waitFor(() =>
      expect(thread()).toHaveAttribute("data-scroll-restoration-id", `chat-${c}`),
    );
  };
}

it("kolejna rozmowa staje na swoim dnie, a nie tam, gdzie stała poprzednia", async () => {
  const open = await openInbox();
  const bottom = thread().scrollTop;
  expect(bottom).toBeGreaterThanOrEqual(HEIGHT.a - VIEWPORT);

  fireEvent.scroll(thread());
  await open("b");
  expect(thread().scrollTop).toBeGreaterThanOrEqual(HEIGHT.b - VIEWPORT);

  fireEvent.scroll(thread());
  await open("a");
  expect(thread().scrollTop).toBe(bottom);
});
