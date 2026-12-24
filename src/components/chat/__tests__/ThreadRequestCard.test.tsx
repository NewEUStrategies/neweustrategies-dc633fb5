// Karta zapytania do eksperta w wątku: kto pytał kogo, o co i dlaczego.
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@/lib/i18n-chat";
import { chatPl } from "@/lib/i18n-chat";
import type { ExpertRequestBox, ExpertRequestRow } from "@/lib/chat/useExpertRequests";
import { ThreadRequestCard } from "../ThreadRequestCard";

const copy = chatPl.chat.thread;

function renderCard(box: ExpertRequestBox, over: Partial<ExpertRequestRow> = {}) {
  const row = {
    subject: "Rynek mocy po 2030 roku",
    reason: "Przygotowuję opinię dla komisji.",
    counterpart_name: "Anna Nowak",
    ...over,
  } as ExpertRequestRow;
  return render(<ThreadRequestCard row={row} box={box} />);
}

afterEach(() => cleanup());

describe("ThreadRequestCard", () => {
  it("mówi, w którą stronę szło zapytanie", () => {
    renderCard("sent");
    expect(screen.getByText(copy.requestTo.replace("{{name}}", "Anna Nowak"))).toBeTruthy();
    cleanup();
    renderCard("received");
    expect(screen.getByText(copy.requestFrom.replace("{{name}}", "Anna Nowak"))).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Rynek mocy po 2030 roku" })).toBeTruthy();
  });

  it("osoba bez profilu ma słowną nazwę, a nie pusty podpis", () => {
    renderCard("sent", { counterpart_name: null } as Partial<ExpertRequestRow>);
    expect(screen.getByText(copy.requestTo.replace("{{name}}", "Osoba niedostępna"))).toBeTruthy();
  });

  it("krótki powód nie ma czego rozwijać, długi rozwija się na życzenie", () => {
    renderCard("sent");
    expect(screen.queryByRole("button")).toBeNull();
    cleanup();

    renderCard("sent", { reason: "Długi powód. ".repeat(30) });
    const more = screen.getByRole("button", { name: copy.requestMore });
    expect(more).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(more);
    const less = screen.getByRole("button", { name: copy.requestLess });
    expect(less).toHaveAttribute("aria-expanded", "true");
    expect(document.getElementById(less.getAttribute("aria-controls")!)?.className).not.toContain(
      "line-clamp",
    );
  });
});
