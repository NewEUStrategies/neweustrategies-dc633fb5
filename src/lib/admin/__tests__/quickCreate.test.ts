// Menu „Utwórz" powtarza bramki ekranów, do których prowadzi. Pozycja, która
// otwiera formularz odrzucany potem przez bazę, jest gorsza niż jej brak.
import { describe, expect, it } from "vitest";
import { quickCreateActions } from "@/lib/admin/quickCreate";

const ids = (isAdmin: boolean, roles: string[]) =>
  quickCreateActions({ isAdmin, roles }).map((action) => action.id);

describe("quickCreateActions", () => {
  it("autor zakłada tylko wpis", () => {
    expect(ids(false, ["author"])).toEqual(["post"]);
  });

  it("redaktor nie dostaje wydarzenia - `admin_event_create` wymaga administratora", () => {
    const actions = ids(false, ["editor"]);
    expect(actions).toContain("page");
    expect(actions).not.toContain("event");
  });

  it("administrator zakłada wpis, stronę i wydarzenie", () => {
    expect(ids(true, ["admin"])).toEqual(expect.arrayContaining(["post", "page", "event"]));
  });
});
