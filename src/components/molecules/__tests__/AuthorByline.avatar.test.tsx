// Zdjęcie autora, które się nie wczytuje: do tej pory w wizytówce zostawało puste miejsce.
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { AuthorByline } from "../AuthorByline";

afterEach(cleanup);

const photo = () => document.querySelector("img");

describe("AuthorByline - zdjęcie nie do wczytania", () => {
  it("ustępuje inicjałowi, a następne zdjęcie pokazuje się normalnie", () => {
    const { rerender } = render(
      <AuthorByline name="Anna Nowak" avatarUrl="https://x.example/usuniete.jpg" />,
    );
    fireEvent.error(photo() as HTMLImageElement);
    expect(photo()).toBeNull();
    expect(screen.getByText("A")).toHaveAttribute("data-author-byline-avatar");

    rerender(<AuthorByline name="Anna Nowak" avatarUrl="https://x.example/nowe.jpg" />);
    expect(photo()).not.toBeNull();
  });
});
