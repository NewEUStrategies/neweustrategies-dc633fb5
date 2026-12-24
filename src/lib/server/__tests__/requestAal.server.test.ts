// `aal` z tokenu bieżącego żądania służy wyłącznie do ODMOWY, więc dowód jest
// jeden: cokolwiek nieczytelnego znaczy „sesja bez drugiego składnika".
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ getRequest: vi.fn<() => Request | undefined>() }));
vi.mock("@tanstack/react-start/server", () => ({ getRequest: h.getRequest }));

import { requestSessionAal } from "@/lib/server/requestAal.server";

function requestWith(authorization?: string): Request {
  return new Request("https://panel.example.test/_serverFn/x", {
    headers: authorization ? { authorization } : {},
  });
}
const token = (claims: unknown) =>
  `naglowek.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.podpis`;

beforeEach(() => {
  h.getRequest.mockReset();
});

describe("requestSessionAal", () => {
  it.each(["aal1", "aal2"])("czyta %s z ładunku tokenu", (aal) => {
    h.getRequest.mockReturnValue(requestWith(`Bearer ${token({ aal, sub: "u" })}`));
    expect(requestSessionAal()).toBe(aal);
  });

  it.each([
    ["brak nagłówka", undefined],
    ["token bez ładunku", "Bearer naglowek"],
    ["ładunek, który nie jest JSON-em", "Bearer a.b.c"],
    ["ładunek null", `Bearer ${token(null)}`],
    ["`aal` innego typu", `Bearer ${token({ aal: 2 })}`],
  ])("%s to `null`, nigdy aal2", (_label, header) => {
    h.getRequest.mockReturnValue(requestWith(header));
    expect(requestSessionAal()).toBeNull();
  });

  it("brak żądania (wywołanie poza kontekstem HTTP) to `null`", () => {
    h.getRequest.mockImplementation(() => {
      throw new Error("No StartEvent found in AsyncLocalStorage");
    });
    expect(requestSessionAal()).toBeNull();
  });
});
