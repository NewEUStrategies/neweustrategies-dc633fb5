import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import i18n from "@/lib/i18n";
import type { AiTextRequest, AiTextResult } from "@/lib/seo/aiText.functions";
import { AiSuggest } from "../AiSuggest";
import { AltSuggest } from "../AltSuggest";

const suggest = vi.hoisted(() =>
  vi.fn<(input: { data: AiTextRequest }) => Promise<AiTextResult>>(),
);
vi.mock("@tanstack/react-start", async (original) => ({
  ...(await original<typeof import("@tanstack/react-start")>()),
  useServerFn: () => suggest,
}));

const show = (ui: React.ReactElement) =>
  render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);
const request = (): AiTextRequest => ({ kind: "description", lang: "pl", title: "T", text: "X" });
const button = (name: string | RegExp) => screen.getByRole("button", { name });

beforeEach(async () => {
  suggest.mockReset();
  await i18n.changeLanguage("pl");
});
afterEach(cleanup);

describe("AiSuggest", () => {
  it("nic nie wstawia, dopóki redaktor nie wybierze wersji", async () => {
    const onUse = vi.fn();
    suggest.mockResolvedValue({ ok: true, options: ["Pierwszy opis.", "Drugi opis."] });
    show(<AiSuggest kind="description" request={request} onUse={onUse} />);
    fireEvent.click(button("Zaproponuj opis"));
    await screen.findByText("Drugi opis.");
    expect(onUse).not.toHaveBeenCalled();
    fireEvent.click(button("Użyj: Drugi opis."));
    expect(onUse).toHaveBeenCalledExactlyOnceWith("Drugi opis.");
    await waitFor(() => expect(screen.queryByText("Drugi opis.")).toBeNull());
    expect(document.activeElement).toBe(button("Zaproponuj opis"));
  });

  it("gdy wersji nie dało się wstawić, lista zostaje do skopiowania", async () => {
    suggest.mockResolvedValue({ ok: true, options: ["Nowe zdanie."] });
    show(<AiSuggest kind="rewrite" request={request} onUse={() => false} />);
    fireEvent.click(button("Zaproponuj poprawkę"));
    fireEvent.click(await screen.findByRole("button", { name: "Użyj: Nowe zdanie." }));
    expect(screen.getByText("Nowe zdanie.")).toBeTruthy();
  });

  it("mówi, dlaczego nie ma propozycji", async () => {
    suggest.mockResolvedValueOnce({ ok: false, reason: "unavailable" });
    show(<AiSuggest kind="description" request={request} onUse={vi.fn()} />);
    fireEvent.click(button("Zaproponuj opis"));
    expect(await screen.findByText(/nie są włączone/)).toBeTruthy();
    suggest.mockRejectedValueOnce(new Error("sieć"));
    fireEvent.click(button("Zaproponuj opis"));
    expect(await screen.findByText(/Spróbuj ponownie/)).toBeTruthy();
  });
});

describe("AltSuggest", () => {
  it("pyta o wskazany obraz, a bez obrazu znika", async () => {
    suggest.mockResolvedValue({ ok: true, options: ["Mapa Europy."] });
    const onUse = vi.fn();
    const { container, unmount } = show(<AltSuggest src="" lang="pl" onUse={onUse} />);
    expect(container.textContent).toBe("");
    unmount();
    show(<AltSuggest src="/media/t/mapa.jpg" lang="en" onUse={onUse} />);
    fireEvent.click(button("Zaproponuj opis obrazu"));
    fireEvent.click(await screen.findByRole("button", { name: "Użyj: Mapa Europy." }));
    expect(suggest).toHaveBeenCalledWith({
      data: { kind: "alt", lang: "en", src: "/media/t/mapa.jpg" },
    });
    expect(onUse).toHaveBeenCalledExactlyOnceWith("Mapa Europy.");
  });
});
