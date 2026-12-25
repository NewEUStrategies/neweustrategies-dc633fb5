import { describe, expect, it } from "vitest";
import { accountHref, readAccountHref } from "../accountLinks";

describe("readAccountHref", () => {
  it.each([
    ["", "signin", "/login"],
    [undefined, "signup", "/login?mode=signup"],
    ["/auth", "signin", "/login"],
    ["/register", "signup", "/login?mode=signup"],
    ["/lost-password", "reset", "/login?mode=reset"],
    ["?mode=signup", "signup", "/login?mode=signup"],
  ] as const)("brak adresu albo dawny domyślny: %s -> %s", (stored, mode, expected) => {
    expect(readAccountHref(stored, mode)).toBe(expected);
  });

  it("adres redaktora zostaje bez zmian", () => {
    expect(readAccountHref(" /dolacz ", "signup")).toBe("/dolacz");
    expect(readAccountHref("https://example.org/konto", "signin")).toBe(
      "https://example.org/konto",
    );
  });

  it("podpowiedź w panelu to dokładnie adres domyślny", () => {
    expect(readAccountHref("", "reset")).toBe(accountHref("reset"));
  });
});
