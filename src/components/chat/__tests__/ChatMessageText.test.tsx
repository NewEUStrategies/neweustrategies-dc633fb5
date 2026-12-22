// Treść wiadomości z linkami (`ChatMessageText`). Reguły WYKRYWANIA adresu mają
// osobną tabelę w `src/lib/chat/__tests__/messageLinks.test.ts`; tutaj dowodzimy,
// w CO zamienia się wykryty adres: gdzie się otwiera, co mówi czytnikowi ekranu
// i że cudzy tekst nigdy nie staje się znacznikiem HTML.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@/lib/i18n-chat";
import { chatPl } from "@/lib/i18n-chat";

const navigate = vi.hoisted(() => vi.fn());

vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  useRouter: () => ({ navigate, preloadRoute: vi.fn(async () => undefined) }),
}));

import { ChatMessageText } from "../ChatMessageText";

const NEW_TAB = chatPl.chat.linkNewTab;
const here = (path: string) => `${window.location.origin}${path}`;

function link(): HTMLAnchorElement {
  const anchor = document.querySelector("a");
  if (!anchor) throw new Error("test: treść nie dała linku");
  return anchor;
}

beforeEach(() => navigate.mockReset());
afterEach(cleanup);

describe("adres zewnętrzny", () => {
  it("otwiera nową kartę bez dostępu do okna i bez przekazania rangi", () => {
    render(<ChatMessageText text="Zobacz https://example.org/raport?x=1#a." />);
    const anchor = link();
    expect(anchor.getAttribute("href")).toBe("https://example.org/raport?x=1#a");
    expect(anchor.target).toBe("_blank");
    expect(new Set(anchor.rel.split(" "))).toEqual(
      new Set(["noopener", "noreferrer", "nofollow", "ugc"]),
    );
  });

  it("uprzedza czytnik ekranu o nowej karcie, a na ekranie zostaje sam adres", () => {
    render(<ChatMessageText text="www.example.org/raport" />);
    expect(
      screen.getByRole("link", { name: `www.example.org/raport (${NEW_TAB})` }).textContent,
    ).toBe("www.example.org/raport");
    expect(link().getAttribute("href")).toBe("https://www.example.org/raport");
  });

  it("zachowuje tekst przed, pomiędzy i za adresami", () => {
    const { container } = render(
      <p>
        <ChatMessageText text={"A https://a.example.org,\nB https://b.example.org!"} />
      </p>,
    );
    expect(container.textContent).toBe("A https://a.example.org,\nB https://b.example.org!");
    expect(container.querySelectorAll("a")).toHaveLength(2);
  });
});

describe("adres tej witryny", () => {
  it("przechodzi w tej samej karcie przez router", () => {
    render(<ChatMessageText text={here("/post/analiza?tab=2")} />);
    const anchor = link();
    expect(anchor.target).toBe("");
    expect(anchor.getAttribute("aria-label")).toBeNull();
    fireEvent.click(anchor);
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate.mock.calls[0]?.[0]).toMatchObject({ href: "/post/analiza?tab=2" });
  });

  it.each(["/api/files/raport", "/uploads/raport.pdf", "/uploads/raport.PDF?v=2"])(
    "%s nie jest trasą aplikacji, więc otwiera nową kartę",
    (path) => {
      render(<ChatMessageText text={here(path)} />);
      expect(link().target).toBe("_blank");
    },
  );
});

describe("bezpieczeństwo treści", () => {
  it("znacznik HTML w treści zostaje tekstem", () => {
    const body = '<img src=x onerror="alert(1)"> <b>nie</b>';
    const { container } = render(
      <p>
        <ChatMessageText text={body} />
      </p>,
    );
    expect(container.textContent).toBe(body);
    expect(container.querySelector("img,b")).toBeNull();
  });

  it("adres z innym schematem niż http(s) nie jest klikalny", () => {
    const { container } = render(
      <ChatMessageText text="javascript:alert(1) data:text/html,x mailto:a@example.org" />,
    );
    expect(container.querySelector("a")).toBeNull();
  });
});

describe("menu kontekstowe", () => {
  it.each(["https://example.org", here("/post/analiza")])(
    "na linku %s zostaje menu przeglądarki, nie menu wiadomości",
    (url) => {
      const onContextMenu = vi.fn();
      const onPointerDown = vi.fn();
      render(
        <div onContextMenu={onContextMenu} onPointerDown={onPointerDown}>
          <ChatMessageText text={`Tekst ${url}`} />
        </div>,
      );
      fireEvent.contextMenu(link());
      expect(onContextMenu).not.toHaveBeenCalled();
      // Menu wiadomości otwiera się też z przytrzymania palca, liczonego od
      // `pointerdown` na dymku.
      fireEvent.pointerDown(link(), { pointerType: "touch" });
      expect(onPointerDown).not.toHaveBeenCalled();
    },
  );
});
