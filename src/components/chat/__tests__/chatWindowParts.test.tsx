// Małe części okna rozmowy bez warstwy danych: przycisk ikonowy, nagłówek,
// okno potwierdzenia i pasek blokady.
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { smallTouchTargets } from "@/test/touchTargets";
import { Images, Minus, Search } from "lucide-react";
import "@/lib/i18n-chat";
import { chatPl } from "@/lib/i18n-chat";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { HeaderSubtitle } from "@/lib/chat/thread";

vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  Link: (await import("@/test/routerLinkStub")).RouterLinkStub,
}));

import { BlockedComposerNotice } from "../BlockedComposerNotice";
import { ChatConfirmDialog } from "../ChatConfirmDialog";
import {
  CHAT_ICON_BUTTON_CLASS,
  CHAT_ICON_BUTTON_PRESSED_CLASS,
  ChatIconButton,
} from "../ChatIconButton";
import { ChatWindowHeader, type ChatWindowHeaderProps } from "../ChatWindowHeader";

function withTooltips(ui: React.ReactElement) {
  return render(<TooltipProvider delayDuration={0}>{ui}</TooltipProvider>);
}

afterEach(() => cleanup());

describe("ChatIconButton", () => {
  it("przycisk PRZEŁĄCZAJĄCY ogłasza stan i podświetla tło", () => {
    withTooltips(<ChatIconButton icon={Search} label="Szukaj" onClick={() => {}} pressed={true} />);
    const button = screen.getByRole("button", { name: "Szukaj" });
    expect(button.getAttribute("aria-pressed")).toBe("true");
    expect(button.className).toContain(CHAT_ICON_BUTTON_PRESSED_CLASS);
  });

  it("przycisk AKCJI nie udaje stanu, którego nie ma", () => {
    withTooltips(<ChatIconButton icon={Minus} label="Minimalizuj" onClick={() => {}} />);
    const button = screen.getByRole("button", { name: "Minimalizuj" });
    expect(button.hasAttribute("aria-pressed")).toBe(false);
    expect(button.className).toContain(CHAT_ICON_BUTTON_CLASS);
    expect(button.className).not.toContain(CHAT_ICON_BUTTON_PRESSED_CLASS);
  });

  it("ikona jest dekoracją - etykieta niesie znaczenie", () => {
    withTooltips(<ChatIconButton icon={Images} label="Media" onClick={() => {}} />);
    const icon = screen.getByRole("button", { name: "Media" }).querySelector("svg");
    expect(icon?.getAttribute("aria-hidden")).toBe("true");
  });

  it("deklaruje `aria-haspopup`, gdy otwiera menu", () => {
    withTooltips(<ChatIconButton icon={Search} label="Menu" onClick={() => {}} hasPopup="menu" />);
    expect(screen.getByRole("button", { name: "Menu" }).getAttribute("aria-haspopup")).toBe("menu");
  });

  it("woła akcję na kliknięciu", () => {
    const onClick = vi.fn();
    withTooltips(<ChatIconButton icon={Search} label="Szukaj" onClick={onClick} />);
    fireEvent.click(screen.getByRole("button", { name: "Szukaj" }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

describe("ChatWindowHeader", () => {
  const directSubtitle: HeaderSubtitle = { kind: "direct", online: false };

  function headerProps(overrides: Partial<ChatWindowHeaderProps> = {}): ChatWindowHeaderProps {
    return {
      name: "Anna Nowak",
      avatarUrl: null,
      slug: null,
      isGroup: false,
      peerOnline: false,
      subtitle: directSubtitle,
      profileMeta: null,
      muted: false,
      pinned: false,
      onOpenGroupInfo: () => {},
      actions: <button type="button">akcje</button>,
      ...overrides,
    };
  }

  it("podtytuł wątku bezpośredniego przełącza online/offline", () => {
    withTooltips(<ChatWindowHeader {...headerProps()} />);
    expect(screen.getByText(chatPl.chat.offline)).toBeTruthy();
    cleanup();

    withTooltips(
      <ChatWindowHeader {...headerProps({ subtitle: { kind: "direct", online: true } })} />,
    );
    expect(screen.getByText(chatPl.chat.online)).toBeTruthy();
  });

  it("wątek bezpośredni pokazuje stanowisko i firmę z profilu zamiast statusu", () => {
    withTooltips(
      <ChatWindowHeader {...headerProps({ profileMeta: "Analityczka - Instytut Przykładowy" })} />,
    );
    expect(screen.getByText("Analityczka - Instytut Przykładowy")).toBeTruthy();
    expect(screen.getByText(chatPl.chat.offline).classList.contains("sr-only")).toBe(true);
  });

  it("podtytuł kręgu podaje liczbę uczestników, a online dokłada dopiero od jedynki", () => {
    withTooltips(
      <ChatWindowHeader
        {...headerProps({
          isGroup: true,
          name: "Krąg energetyczny",
          subtitle: { kind: "group", members: 4, online: 0 },
        })}
      />,
    );
    const withoutOnline = screen.getByText(/4/);
    expect(withoutOnline.textContent).not.toContain("·");
    cleanup();

    withTooltips(
      <ChatWindowHeader
        {...headerProps({
          isGroup: true,
          name: "Krąg energetyczny",
          subtitle: { kind: "group", members: 4, online: 2 },
        })}
      />,
    );
    expect(screen.getByText(/·/).textContent).toContain("2");
  });

  it("wyciszenie i przypięcie są opisanymi obrazami, nie samym kształtem", () => {
    withTooltips(<ChatWindowHeader {...headerProps({ pinned: true, muted: true })} />);
    expect(screen.getByRole("img", { name: chatPl.chat.menu.pinnedBadge })).toBeTruthy();
    expect(screen.getByRole("img", { name: chatPl.chat.menu.mutedBadge })).toBeTruthy();
  });

  it("znaczki stoją w drugim wierszu i nie zabierają miejsca nazwie", () => {
    withTooltips(<ChatWindowHeader {...headerProps({ pinned: true, muted: true })} />);
    const badge = screen.getByRole("img", { name: chatPl.chat.menu.pinnedBadge });
    expect(badge.parentElement).toContainElement(screen.getByText(chatPl.chat.offline));
    expect(badge.parentElement).not.toContainElement(screen.getByText("Anna Nowak"));
  });

  it("krąg i rozmowa dwóch osób mają zdjęcie tej samej wielkości i ten sam odstęp", () => {
    const layout = (isGroup: boolean) => {
      const { container, unmount } = withTooltips(
        <ChatWindowHeader {...headerProps({ isGroup, name: "Krąg" })} />,
      );
      const photo = container.querySelector(".h-10.w-10");
      const row = photo?.closest(".flex-1");
      unmount();
      return [!!photo, row?.classList.contains("gap-2"), row?.classList.contains("sm:gap-2.5")];
    };
    expect(layout(true)).toEqual([true, true, true]);
    expect(layout(false)).toEqual(layout(true));
  });

  it("tożsamość kręgu otwiera jego informacje, a nazwą przycisku jest nazwa kręgu", () => {
    const onOpenGroupInfo = vi.fn();
    withTooltips(
      <ChatWindowHeader {...headerProps({ isGroup: true, name: "Krąg", onOpenGroupInfo })} />,
    );
    const identity = screen.getByRole("button", { name: /^Krąg/ });
    expect(identity).toHaveAttribute("aria-haspopup", "dialog");
    expect(identity).toHaveAttribute("title", chatPl.chat.group.info);
    expect(identity).toHaveClass("pointer-coarse:min-h-11");
    fireEvent.click(identity);
    expect(onOpenGroupInfo).toHaveBeenCalled();
  });

  it("wątek bezpośredni NIE ma klikalnej tożsamości (nie ma czego otwierać)", () => {
    withTooltips(<ChatWindowHeader {...headerProps()} />);
    expect(screen.queryByRole("button", { name: /Anna Nowak/ })).toBeNull();
  });

  it("slug zamienia avatar w link do profilu publicznego", () => {
    const { container } = withTooltips(
      <ChatWindowHeader {...headerProps({ slug: "anna-nowak" })} />,
    );
    const profile = container.querySelector('a[href="/people/anna-nowak"]');
    expect(profile).toHaveClass("pointer-coarse:min-h-11", "pointer-coarse:min-w-11");
  });

  it("bez sluga avatar nie jest linkiem", () => {
    const { container } = withTooltips(<ChatWindowHeader {...headerProps()} />);
    expect(container.querySelector('a[href^="/people/"]')).toBeNull();
  });

  it("powrót do listy jest tylko z handlerem", () => {
    const onBack = vi.fn();
    withTooltips(<ChatWindowHeader {...headerProps({ onBack })} />);
    fireEvent.click(screen.getByRole("button", { name: chatPl.chat.inbox.backToList }));
    expect(onBack).toHaveBeenCalled();
    cleanup();

    withTooltips(<ChatWindowHeader {...headerProps()} />);
    expect(screen.queryByRole("button", { name: chatPl.chat.inbox.backToList })).toBeNull();
  });

  it("krąg nie dostaje kropki presence na avatarze, wątek bezpośredni owszem", () => {
    // Liczba online kręgu żyje w podtytule; kropka na avatarze kręgu
    // twierdziłaby, że „krąg jest online", co nie znaczy nic.
    const group = withTooltips(
      <ChatWindowHeader
        {...headerProps({
          isGroup: true,
          peerOnline: true,
          subtitle: { kind: "group", members: 3, online: 3 },
        })}
      />,
    );
    expect(group.container.querySelectorAll("span.bg-emerald-500")).toHaveLength(0);
    cleanup();

    const direct = withTooltips(<ChatWindowHeader {...headerProps({ peerOnline: true })} />);
    expect(direct.container.querySelectorAll("span.bg-emerald-500")).toHaveLength(1);
  });

  it("renderuje slot akcji przekazany przez organizm", () => {
    withTooltips(<ChatWindowHeader {...headerProps()} />);
    expect(screen.getByRole("button", { name: "akcje" })).toBeTruthy();
  });
});

describe("ChatConfirmDialog", () => {
  const props = {
    open: true,
    onOpenChange: () => {},
    title: "Wyczyść historię",
    description: "Zniknie tylko u Ciebie.",
    confirmLabel: "Wyczyść",
    cancelLabel: "Zamknij",
    onConfirm: () => {},
  };

  it("pokazuje tytuł, opis i OBA wyjścia", () => {
    render(<ChatConfirmDialog {...props} />);
    expect(screen.getByText("Wyczyść historię")).toBeTruthy();
    expect(screen.getByText("Zniknie tylko u Ciebie.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Wyczyść" })).toBeTruthy();
    // Potwierdzenie BEZ anulowania to pułapka - operacji nie da się cofnąć.
    expect(screen.getByRole("button", { name: "Zamknij" })).toBeTruthy();
  });

  it("zamknięty nie renderuje niczego", () => {
    render(<ChatConfirmDialog {...props} open={false} />);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("potwierdzenie woła akcję, anulowanie zgłasza zamknięcie", () => {
    const onConfirm = vi.fn();
    const onOpenChange = vi.fn();
    render(<ChatConfirmDialog {...props} onConfirm={onConfirm} onOpenChange={onOpenChange} />);

    fireEvent.click(screen.getByRole("button", { name: "Wyczyść" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Zamknij" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});

describe("BlockedComposerNotice", () => {
  it("nazywa przyczynę i daje jedyną sensowną akcję", () => {
    const onUnblock = vi.fn();
    render(<BlockedComposerNotice onUnblock={onUnblock} pending={false} />);
    expect(screen.getByText(chatPl.chat.block.composerNotice)).toBeTruthy();
    expect(smallTouchTargets(document.body)).toEqual([]);

    fireEvent.click(screen.getByRole("button", { name: chatPl.chat.block.unblock }));
    expect(onUnblock).toHaveBeenCalledTimes(1);
  });

  it("mutacja w locie BLOKUJE przycisk, nie tylko go przygasza", () => {
    const onUnblock = vi.fn();
    render(<BlockedComposerNotice onUnblock={onUnblock} pending={true} />);
    const button = screen.getByRole("button", { name: chatPl.chat.block.unblock });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(onUnblock).not.toHaveBeenCalled();
  });
});
