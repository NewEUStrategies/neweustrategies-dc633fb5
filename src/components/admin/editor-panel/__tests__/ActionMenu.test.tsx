// Menu działań: nazwa dla czytnika ekranu, zamknięcie po wyborze i to, komu
// oddaje fokus.
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ActionMenu } from "../ActionMenu";

const Icon = ({ className }: { className?: string }) => <svg className={className} />;

function renderMenu(props: { keepFocus?: boolean; onSelect?: () => void } = {}) {
  const onCanvasClick = vi.fn();
  const onSelect = props.onSelect ?? vi.fn();
  render(
    <div onClick={onCanvasClick}>
      <input aria-label="tekst" />
      <ActionMenu
        label="Przekształć w"
        titled
        keepFocus={props.keepFocus}
        actions={[
          { id: "h", label: "Nagłówek", icon: Icon, onSelect },
          { id: "x", label: "Usuń", icon: Icon, onSelect: vi.fn(), disabled: true },
        ]}
      >
        ikona
      </ActionMenu>
    </div>,
  );
  const trigger = screen.getByRole("button", { name: "Przekształć w" });
  fireEvent.click(trigger);
  onCanvasClick.mockClear();
  return { trigger, onSelect, onCanvasClick };
}

const list = () => screen.findByRole("dialog", { name: "Przekształć w" });

describe("ActionMenu", () => {
  it("wykonuje działanie, zamyka się i nie zaznacza elementu pod spodem", async () => {
    const { trigger, onSelect, onCanvasClick } = renderMenu();
    fireEvent.click(within(await list()).getByRole("button", { name: "Nagłówek" }));
    expect(onSelect).toHaveBeenCalledOnce();
    expect(onCanvasClick).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(trigger).toHaveFocus();
  });

  it("niedostępne działanie jest na liście, ale nie da się go wybrać", async () => {
    renderMenu();
    expect(within(await list()).getByRole("button", { name: "Usuń" })).toBeDisabled();
  });

  it("działanie, które samo ustawia karetkę w tekście, nie traci jej na rzecz przycisku", async () => {
    renderMenu({
      keepFocus: true,
      onSelect: () => screen.getByRole("textbox", { name: "tekst" }).focus(),
    });
    fireEvent.click(within(await list()).getByRole("button", { name: "Nagłówek" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByRole("textbox", { name: "tekst" })).toHaveFocus();
  });
});
