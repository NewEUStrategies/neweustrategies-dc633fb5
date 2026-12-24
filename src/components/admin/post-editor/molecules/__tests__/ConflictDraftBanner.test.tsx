import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import "@/lib/i18n";
import type { EditConflictState } from "../../hooks/usePostEditorForm";
import { ConflictDraftBanner } from "../ConflictDraftBanner";

const NO_RELATIONS = { cats: undefined, tags: undefined, programs: undefined, regions: undefined };

const conflict = (over: Partial<EditConflictState> = {}): EditConflictState => ({
  phase: "blocked",
  stored: true,
  form: null,
  relations: NO_RELATIONS,
  draft: { fields: { title_pl: "Mój tytuł" }, taxonomy: {}, savedAt: 1_790_000_000_000 },
  ...over,
});

function setup(state: EditConflictState | null, canApplyDraft = true) {
  const handlers = { reloadLatest: vi.fn(), applyDraft: vi.fn(), discardDraft: vi.fn() };
  render(<ConflictDraftBanner conflict={state} canApplyDraft={canApplyDraft} {...handlers} />);
  return handlers;
}

const writeText = vi.fn();
beforeEach(() => {
  writeText.mockReset().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
});

describe("ConflictDraftBanner", () => {
  it("nie zajmuje miejsca bez konfliktu", () => {
    setup(null);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("po odrzuconym zapisie prowadzi do najnowszej wersji i kopiuje tekst", async () => {
    const { reloadLatest } = setup(conflict());
    expect(screen.getByRole("alert").textContent).toContain("czekają w tej przeglądarce");
    fireEvent.click(screen.getByRole("button", { name: /Wczytaj najnowszą wersję/ }));
    expect(reloadLatest).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: /Kopiuj tekst/ }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith("Tytuł (PL)\nMój tytuł"));
  });

  it("bez kopii w przeglądarce każe skopiować tekst przed wczytaniem", () => {
    setup(conflict({ stored: false }));
    expect(screen.getByRole("alert").textContent).toContain("skopiuj tekst");
  });

  it("zastany szkic mówi, czego dotyczy, i daje nałożyć albo odrzucić", () => {
    const { applyDraft, discardDraft } = setup(conflict({ phase: "found" }));
    expect(screen.getByRole("alert").textContent).toContain("tytuły i zajawki");
    fireEvent.click(screen.getByRole("button", { name: /Nałóż moje zmiany/ }));
    fireEvent.click(screen.getByRole("button", { name: /Odrzuć zmiany/ }));
    expect(applyDraft).toHaveBeenCalledTimes(1);
    expect(discardDraft).toHaveBeenCalledTimes(1);
  });

  it("nie pozwala nałożyć, dopóki relacje wpisu się nie wczytają", () => {
    setup(conflict({ phase: "found" }), false);
    expect(screen.getByRole("button", { name: /Nałóż moje zmiany/ })).toHaveProperty(
      "disabled",
      true,
    );
  });
});
