import { act, fireEvent } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { hydrateRoot, type Root } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { HomeLoadingNotice } from "../HomeLoadingNotice";

const locale = vi.hoisted(() => ({ lang: "pl" as "pl" | "en" }));
vi.mock("@/lib/i18n/localeRuntime", () => ({ currentLang: () => locale.lang }));
vi.mock("../RebuildWaitlistForm", () => ({
  RebuildWaitlistForm: () => <div data-waitlist-form />,
}));

let root: Root | undefined;
let container: HTMLDivElement | undefined;
afterEach(async () => {
  if (root) await act(async () => root?.unmount());
  container?.remove();
  root = undefined;
});

it.each([
  ["pl", "Strona jest w przebudowie", "Spróbuj ponownie"],
  ["en", "Our website is being rebuilt", "Try again"],
] as const)(
  "hydrates the query-free %s fallback without replacing the SSR element",
  async (lang, title, retry) => {
    locale.lang = lang;
    const onRetry = vi.fn();
    const errors: unknown[] = [];
    // Deliberately no QueryClientProvider or router: the shell has no fetch path.
    const view = <HomeLoadingNotice onRetry={onRetry} />;
    container = document.createElement("div");
    container.innerHTML = renderToString(view);
    document.body.appendChild(container);
    const serverElement = container.firstElementChild;
    expect(container.textContent).toContain(title);
    expect(container.querySelector('[role="status"]')).not.toBeNull();
    // Komunikat nie jest nagłówkiem i nie trafia do fragmentu wyniku - jako
    // `<h2>` był jedynym widocznym nagłówkiem dokumentu i Google wziął go za
    // tytuł strony głównej (zgłoszenie 2026-10-09).
    expect(container.querySelector("h1, h2, h3, h4, h5, h6")).toBeNull();
    expect(container.querySelector("[data-home-loading]")?.hasAttribute("data-nosnippet")).toBe(
      true,
    );
    expect(container.querySelector("[data-waitlist-form]")).not.toBeNull();
    await act(async () => {
      if (!container) throw new Error("missing fixture container");
      root = hydrateRoot(container, view, { onRecoverableError: (error) => errors.push(error) });
    });
    expect(errors).toEqual([]);
    expect(container.firstElementChild).toBe(serverElement);
    const button = container.querySelector("button");
    if (!button) throw new Error("missing retry action");
    expect(button.textContent).toBe(retry);
    fireEvent.click(button);
    expect(onRetry).toHaveBeenCalledOnce();
  },
);
