// Filtr listy: nazwana grupa, dokładnie jeden wybrany przycisk, zmiana po kliknięciu.
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { AdminFilterChips } from "../AdminFilterChips";

const OPTIONS = [
  { id: "all", label: "Wszystkie", count: 3 },
  { id: "active", label: "Aktywne" },
] as const;

describe("AdminFilterChips", () => {
  it("nazywa grupę i zaznacza tylko wybrany filtr", () => {
    render(
      <AdminFilterChips label="Status linku" options={OPTIONS} value="all" onChange={() => {}} />,
    );
    expect(screen.getByRole("group", { name: "Status linku" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Wszystkie/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: "Aktywne" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  it("oddaje identyfikator filtra i pokazuje licznik tylko tam, gdzie jest znany", () => {
    const onChange = vi.fn();
    render(
      <AdminFilterChips label="Status linku" options={OPTIONS} value="all" onChange={onChange} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Aktywne" }));
    expect(onChange).toHaveBeenCalledWith("active");
    expect(screen.getByRole("button", { name: /Wszystkie/ })).toHaveTextContent("3");
  });
});
