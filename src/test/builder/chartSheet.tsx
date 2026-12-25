// Otwarty arkusz danych wykresu z rodzicem, który jak builder oddaje mu ostatni
// zapis. Plik testu sam podmienia `Chart` i listy wyboru (`vi.mock`).
import { useState } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { ChartDataSpreadsheetDialog } from "@/components/admin/builder/ui/molecules/ChartDataSpreadsheetDialog";
import type { ContentPatch } from "@/lib/builder/schemas";

type Content = Record<string, unknown>;

function patched(content: Content, patch: ContentPatch): Content {
  return Object.fromEntries(
    Object.entries({ ...content, ...patch }).filter(([, value]) => value !== undefined),
  );
}

export const openChartSheet = () =>
  fireEvent.click(screen.getByRole("button", { name: "Otwórz arkusz" }));

/** „Zamknij" ze stopki; krzyżyk okna nazywa się tak samo, ale nie ma napisu. */
export const closeChartSheet = () =>
  fireEvent.click(screen.getByText("Zamknij", { selector: "button" }));

export function mountChartSheet(start: Content, lang: "pl" | "en" = "pl") {
  const patches: ContentPatch[] = [];
  let replace: (next: Content) => void = () => {};
  function Host() {
    const [content, setContent] = useState(start);
    replace = setContent;
    return (
      <ChartDataSpreadsheetDialog
        value={typeof content.data === "string" ? content.data : ""}
        content={content}
        lang={lang}
        onPatch={(patch) => {
          patches.push(patch);
          setContent((current) => patched(current, patch));
        }}
      />
    );
  }
  render(<Host />);
  return {
    /** Każdy zapis po kolei - jeden zapis to jeden krok cofania. */
    patches,
    /** Treść podmieniona z zewnątrz, np. „Cofnij". */
    replace: (next: Content) => act(() => replace(next)),
  };
}
