// Pole pisania w klubie: po której stronie staje lista podpowiedzi @wzmianek.
// Sam pomiar miejsca sprawdza `MentionSuggestionList.test.tsx`.
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";

vi.mock("@/lib/mentions/useMentionSuggestions", () => ({
  MENTION_SUGGESTION_LIMIT: 6,
  useMentionSuggestions: (query: string | null) => ({
    data:
      query === null
        ? []
        : [
            {
              kind: "person",
              slug: "osoba-testowa",
              name: "Osoba Testowa",
              avatarUrl: null,
              logoUrl: null,
              website: null,
              subtitle: null,
              verified: false,
            },
          ],
    isFetching: false,
  }),
}));

import { ClubMentionField } from "../atoms/ClubMentionField";

function Field() {
  const [value, setValue] = useState("");
  return (
    <ClubMentionField value={value} onChange={setValue} lang="pl" clubId="klub" label="Odpowiedź" />
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("ClubMentionField", () => {
  it.each([
    [640, "bottom-full"],
    [100, "mt-1"],
  ])("REGRESJA: przy polu na %i px okna 700 px lista dostaje `%s`", (top, side) => {
    vi.stubGlobal("innerHeight", 700);
    vi.stubGlobal("visualViewport", undefined);
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, top, 300, 40),
    );
    render(<Field />);
    fireEvent.change(screen.getByRole("combobox"), {
      target: { value: "@os", selectionStart: 3, selectionEnd: 3 },
    });
    expect(screen.getByRole("listbox")).toHaveClass(side);
  });
});
