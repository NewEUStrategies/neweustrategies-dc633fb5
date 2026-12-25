// Prośba o kod przy wejściu do panelu: treść widać dopiero po drugim składniku,
// a konto bez niego nie płaci za to ani migotaniem, ani dodatkowym oknem.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const h = vi.hoisted(() => ({ required: vi.fn(), token: "t1" }));

vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ session: { access_token: h.token } }) }));
vi.mock("@/lib/auth/mfa", () => ({ isMfaChallengeRequired: () => h.required() }));
vi.mock("@/components/auth/MfaChallenge", () => ({
  MfaChallenge: ({ onVerified, onCancel }: { onVerified: () => void; onCancel: () => void }) => (
    <div role="dialog">
      <button onClick={onVerified}>potwierdź</button>
      <button onClick={onCancel}>anuluj</button>
    </div>
  ),
}));

import { AdminStepUpGate } from "@/components/admin/shell/AdminStepUpGate";

const gate = () => (
  <AdminStepUpGate>
    <p>treść panelu</p>
  </AdminStepUpGate>
);

beforeEach(() => {
  h.required.mockReset().mockResolvedValue(false);
  h.token = "t1";
});

describe("AdminStepUpGate", () => {
  it("konto bez drugiego składnika widzi treść od pierwszego renderu i bez okna", async () => {
    render(gate());
    expect(screen.getByText("treść panelu")).toBeTruthy();
    await waitFor(() => expect(h.required).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("sesja z samym hasłem dostaje prośbę o kod ZAMIAST treści, a po kodzie treść wraca", async () => {
    h.required.mockResolvedValue(true);
    render(gate());
    fireEvent.click(await screen.findByRole("button", { name: "potwierdź" }));
    expect(screen.getByText("treść panelu")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("nowy token pyta od nowa: kod podany w innej karcie zdejmuje okno", async () => {
    h.required.mockResolvedValue(true);
    const view = render(gate());
    await screen.findByRole("dialog");
    expect(screen.queryByText("treść panelu")).toBeNull();

    h.required.mockResolvedValue(false);
    h.token = "t2";
    view.rerender(gate());
    expect(await screen.findByText("treść panelu")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("błąd odczytu poziomu sesji nie blokuje panelu - decyduje serwer", async () => {
    h.required.mockRejectedValue(new Error("offline"));
    render(gate());
    await waitFor(() => expect(h.required).toHaveBeenCalled());
    expect(screen.getByText("treść panelu")).toBeTruthy();
  });
});
