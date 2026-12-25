import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("react-i18next", async () => (await import("@/test/i18nStub")).reactI18nextStub());

import { AdminLoadError } from "../AdminLoadError";

afterEach(cleanup);

describe("AdminLoadError", () => {
  it("ogłasza błąd i ponawia odczyt", () => {
    const onRetry = vi.fn();
    render(<AdminLoadError onRetry={onRetry} />);
    expect(screen.getByRole("alert")).toHaveTextContent("admin.loadFailed");
    fireEvent.click(screen.getByRole("button", { name: "common.retry" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("własny komunikat wygrywa, a w trakcie ponawiania przycisk jest nieczynny", () => {
    render(<AdminLoadError message="Nie wczytano ikon." onRetry={() => {}} retrying />);
    expect(screen.getByRole("alert")).toHaveTextContent("Nie wczytano ikon.");
    expect(screen.getByRole("button", { name: "common.retry" })).toBeDisabled();
  });
});
