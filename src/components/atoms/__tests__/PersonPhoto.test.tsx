import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PersonPhoto } from "../PersonPhoto";

const photo = (src: string | null) => (
  <PersonPhoto src={src} px={28} className="size-7" alt="Anna Nowak" fallback={<span>AN</span>} />
);

describe("PersonPhoto", () => {
  it("zostawia inicjały, gdy plik się nie wczyta, i próbuje od nowa po zmianie adresu", () => {
    const { rerender } = render(photo("https://example.com/usunięte.jpg"));
    fireEvent.error(screen.getByRole("img", { name: "Anna Nowak" }));
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getByText("AN")).toBeInTheDocument();

    rerender(photo("https://example.com/nowe.jpg"));
    expect(screen.getByRole("img")).toHaveAttribute("src", "https://example.com/nowe.jpg");
    expect(screen.queryByText("AN")).toBeNull();
  });

  it("bez adresu od razu pokazuje inicjały", () => {
    render(photo(null));
    expect(screen.getByText("AN")).toBeInTheDocument();
    expect(screen.queryByRole("img")).toBeNull();
  });
});
