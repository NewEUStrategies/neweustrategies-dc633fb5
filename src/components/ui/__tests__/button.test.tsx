// Motyw koloruje wszystkie ikony treści (`main svg`), więc ikona na przycisku
// z własnym tłem musi jawnie dziedziczyć kolor napisu - inaczej znika na tle.
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { Button } from "../button";

describe("Button", () => {
  it("na wypełnionym przycisku ikona ma kolor napisu, także po podmianie tła", () => {
    render(
      <>
        <Button className="bg-[var(--akcent)]">Dalej</Button>
        <Button variant="destructive">Usuń</Button>
        <Button variant="outline">Anuluj</Button>
        <Button variant="ghost">Więcej</Button>
        <Button asChild>
          <a href="/kontakt">Kontakt</a>
        </Button>
      </>,
    );
    const inherits = (name: string, role = "button") =>
      screen.getByRole(role, { name }).hasAttribute("data-icon-inherit");
    expect(["Dalej", "Usuń", "Anuluj", "Więcej"].map((name) => inherits(name))).toEqual([
      true,
      true,
      false,
      false,
    ]);
    expect(inherits("Kontakt", "link")).toBe(true);
  });
});
