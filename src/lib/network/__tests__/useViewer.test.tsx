// Serwer renderuje przyciski jak dla gościa; hydracja musi zacząć od tego samego.
import { act } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { useViewer } from "@/lib/network/useViewer";

vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));

function Probe() {
  const viewer = useViewer();
  return viewer ? <button type="button">{viewer.id}</button> : null;
}

describe("useViewer", () => {
  it("gotowa sesja pojawia się dopiero po hydracji, bez rozjazdu drzew", async () => {
    const host = document.createElement("div");
    host.innerHTML = renderToString(<Probe />);
    expect(host.innerHTML).toBe("");

    const onRecoverableError = vi.fn();
    await act(async () => {
      hydrateRoot(host, <Probe />, { onRecoverableError });
    });
    expect(onRecoverableError).not.toHaveBeenCalled();
    expect(host.textContent).toBe("u1");
  });
});
