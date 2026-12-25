// Menu rozmowy z klawiatury i ręczne oznaczanie jako przeczytane. Mapowanie
// pozostałych pozycji na mutacje dowodzi `chatWindowMenus.test.tsx`.
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@/lib/i18n-chat";
import { chatPl } from "@/lib/i18n-chat";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ConversationMenu, type ConversationMenuProps } from "../ConversationMenu";

const noop = () => {};

function Menu(overrides: Partial<ConversationMenuProps>) {
  const [open, setOpen] = useState(false);
  return (
    <TooltipProvider>
      <ConversationMenu
        open={open}
        onOpenChange={setOpen}
        isGroup={false}
        pinned={false}
        archived={false}
        muted={false}
        unread={false}
        ttlSeconds={null}
        peerId="peer"
        peerBlocked={false}
        onOpenGroupInfo={noop}
        onOpenAppearance={noop}
        onTogglePin={noop}
        onToggleArchive={noop}
        onMarkRead={noop}
        onMute={noop}
        onSetTtl={noop}
        onOpenBlockDialog={noop}
        onOpenReportDialog={noop}
        onOpenClearDialog={noop}
        {...overrides}
      />
    </TooltipProvider>
  );
}

function openMenu(overrides: Partial<ConversationMenuProps> = {}) {
  render(<Menu {...overrides} />);
  fireEvent.click(screen.getByRole("button", { name: chatPl.chat.menu.title }));
  const menu = screen.getByRole("menu");
  const items = [...menu.querySelectorAll<HTMLElement>('[role^="menuitem"]')];
  return { menu, items };
}

afterEach(() => cleanup());

describe("oznaczanie jako przeczytane", () => {
  it("pozycja jest tylko przy nieprzeczytanych, woła akcję i zamyka menu", () => {
    const onMarkRead = vi.fn();
    openMenu({ unread: true, onMarkRead });
    fireEvent.click(screen.getByRole("menuitem", { name: chatPl.chat.menu.markRead }));
    expect(onMarkRead).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("w przeczytanej rozmowie nie ma czego oznaczać", () => {
    openMenu();
    expect(screen.queryByRole("menuitem", { name: chatPl.chat.menu.markRead })).toBeNull();
  });
});

describe("klawiatura", () => {
  it("otwarcie stawia fokus na pierwszej pozycji, a strzałki chodzą w kółko", () => {
    const { menu, items } = openMenu();
    expect(document.activeElement).toBe(items[0]);
    fireEvent.keyDown(menu, { key: "ArrowDown" });
    expect(document.activeElement).toBe(items[1]);
    fireEvent.keyDown(menu, { key: "End" });
    expect(document.activeElement).toBe(items.at(-1));
    fireEvent.keyDown(menu, { key: "ArrowDown" });
    expect(document.activeElement).toBe(items[0]);
    fireEvent.keyDown(menu, { key: "ArrowUp" });
    expect(document.activeElement).toBe(items.at(-1));
    fireEvent.keyDown(menu, { key: "Home" });
    expect(document.activeElement).toBe(items[0]);
  });

  it("Tab zamyka menu, zamiast wędrować po jego pozycjach", () => {
    const { menu } = openMenu();
    fireEvent.keyDown(menu, { key: "Tab" });
    expect(screen.queryByRole("menu")).toBeNull();
  });
});
