import { describe, it, expect } from "vitest";
import { parseSlashQuery } from "@/lib/blocks/search";

describe("parseSlashQuery", () => {
  it("extracts the query after a leading slash", () => {
    expect(parseSlashQuery("/")).toBe("");
    expect(parseSlashQuery("/nag")).toBe("nag");
    expect(parseSlashQuery("/obraz")).toBe("obraz");
  });

  it("returns null when the user is writing normal content", () => {
    expect(parseSlashQuery("zwykły tekst")).toBeNull();
    expect(parseSlashQuery("/nag ówek ze spacją")).toBeNull();
    expect(parseSlashQuery("//")).toBeNull();
    expect(parseSlashQuery("")).toBeNull();
  });

  it("normalizes non-breaking spaces before matching", () => {
    expect(parseSlashQuery("/nag x")).toBeNull();
  });
});
