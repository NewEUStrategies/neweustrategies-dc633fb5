// Nagłówek kreatora zgłoszenia - wygląd ukończonego kroku. Nawigację po krokach
// dowodzi `careersApplyForm.test.tsx` na prawdziwym formularzu.
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("react-i18next", async () => (await import("@/test/i18nStub")).reactI18nextStub());

import { CareerFormStepper } from "@/components/careers/molecules/CareerFormStepper";

describe("CareerFormStepper", () => {
  it("REGRESJA: ukończony krok jest wypełniony i nie ma osobnej ramki", () => {
    // Wypełnienie i ramka biorą kolor z dwóch różnych zmiennych motywu, więc
    // ramka odcinała się, gdy tylko się różniły (np. kolor po najechaniu).
    render(<CareerFormStepper current={1} maxVisited={1} onStepSelect={() => {}} />);

    const [ukonczony, biezacy] = screen
      .getAllByRole("button")
      .map((krok) => krok.querySelector("span"));
    expect(ukonczony).toHaveClass("border-transparent", "bg-primary");
    expect(biezacy).toHaveClass("border-primary", "bg-primary/10");
  });
});
