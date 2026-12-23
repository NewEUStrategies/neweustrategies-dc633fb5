// Nagłówek i zakładki opcji - ta sama budowa dla sekcji, kolumny, widgetu
// i bloku.
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ElementHeader } from "../ElementHeader";
import { OptionTabs } from "../OptionTabs";
import type { ElementAction } from "../types";

vi.mock("react-i18next", async () => {
  const { reactI18nextStub } = await import("@/test/i18nStub");
  return reactI18nextStub();
});

const Icon = ({ className }: { className?: string }) => <svg className={className} />;
const action = (id: string, rest: Partial<ElementAction> = {}): ElementAction => ({
  id,
  label: id,
  icon: Icon,
  onSelect: vi.fn(),
  ...rest,
});

describe("ElementHeader", () => {
  it("nazywa element i pokazuje, w czym leży", () => {
    const onSection = vi.fn();
    render(
      <TooltipProvider>
        <ElementHeader
          icon={Icon}
          title="Nagłówek"
          subtitle="Raport roczny"
          crumbs={[{ id: "s", label: "Sekcja", onSelect: onSection }]}
          onBack={vi.fn()}
        />
      </TooltipProvider>,
    );
    expect(screen.getByRole("heading", { name: "Nagłówek" })).toBeInTheDocument();
    expect(screen.getByText("Raport roczny")).toBeInTheDocument();
    const path = screen.getByRole("navigation", { name: "editorPanel.options.path" });
    fireEvent.click(within(path).getByRole("button", { name: "Sekcja" }));
    expect(onSection).toHaveBeenCalledOnce();
  });

  it("rzadsze działania są pod „Więcej działań”, reszta od razu na pasku", async () => {
    const duplicate = action("Duplikuj");
    const copyStyle = action("Kopiuj styl", { overflow: true });
    render(
      <TooltipProvider>
        <ElementHeader
          icon={Icon}
          title="Nagłówek"
          actions={[duplicate, action("Ukryj", { pressed: true }), copyStyle]}
          onBack={vi.fn()}
        />
      </TooltipProvider>,
    );
    const bar = screen.getByRole("group", { name: "editorPanel.options.actions" });
    fireEvent.click(within(bar).getByRole("button", { name: "Duplikuj" }));
    expect(duplicate.onSelect).toHaveBeenCalledOnce();
    expect(within(bar).getByRole("button", { name: "Ukryj" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.queryByRole("button", { name: "Kopiuj styl" })).toBeNull();
    fireEvent.click(within(bar).getByRole("button", { name: "editorPanel.options.more" }));
    fireEvent.click(await screen.findByRole("button", { name: "Kopiuj styl" }));
    expect(copyStyle.onSelect).toHaveBeenCalledOnce();
  });
});

describe("OptionTabs", () => {
  const tabs = [
    { id: "content", label: "Treść", content: <p>pola treści</p> },
    { id: "style", label: "Styl", content: <p>pola stylu</p> },
  ];

  it("zakładka zapamiętana przy innym elemencie, której tu nie ma, nie daje pustego panelu", () => {
    render(<OptionTabs tabs={tabs} value="layout" onValueChange={vi.fn()} />);
    expect(screen.getByText("pola treści")).toBeInTheDocument();
  });

  it("przełącza zakładki i trzyma uwagę nad nimi", () => {
    const onValueChange = vi.fn();
    render(
      <OptionTabs
        tabs={tabs}
        value="style"
        onValueChange={onValueChange}
        notice="Widget globalny"
      />,
    );
    expect(screen.getByText("Widget globalny")).toBeInTheDocument();
    expect(screen.getByText("pola stylu")).toBeInTheDocument();
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Treść" }));
    expect(onValueChange).toHaveBeenCalledWith("content");
  });
});
