// Test komponentu bota demo: dowód, że podgląd renderuje się przez realny
// MessageList z pełnym UX - dymki obu stron, separatory dni, godziny wysłania, cykl potwierdzeń aż do
// "odczytano" oraz echo bota po wskaźniku "pisze...".
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import "@/lib/i18n-chat";
import { chatPl } from "@/lib/i18n-chat";
import { PEER_SURFACE } from "../bubbleSurface";
import { DemoBotChat } from "../DemoBotChat";

// MessageList używa hooków React Query (usePeerProfiles), więc podgląd musi
// być zamontowany pod providerem - jak w realnej aplikacji (__root.tsx).
function renderDemo() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <DemoBotChat lang="pl" />
    </QueryClientProvider>,
  );
}

/** Emulator nie kończy animacji, więc bez tej preferencji kopia w locie zostawałaby na zawsze. */
function preferReducedMotion(): void {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("prefers-reduced-motion"),
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

// happy-dom nie implementuje płynnego przewijania używanego przez MessageList.
beforeEach(() => {
  vi.useFakeTimers();
  preferReducedMotion();
  Element.prototype.scrollTo = Element.prototype.scrollTo ?? (() => undefined);
  Element.prototype.scrollIntoView = Element.prototype.scrollIntoView ?? (() => undefined);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("DemoBotChat", () => {
  it("nie uruchamia nad klawiaturą podpowiedzi kart, haseł ani danych adresowych", () => {
    renderDemo();
    const textarea = screen.getByLabelText(chatPl.chat.inputPlaceholder);

    expect(textarea).toHaveAttribute("data-chat-composer-input");
    expect(textarea).toHaveAttribute("autocomplete", "one-time-code");
    expect(textarea).toHaveAttribute("data-form-type", "other");
    expect(textarea).toHaveAttribute("data-1p-ignore", "true");
    expect(textarea).toHaveAttribute("data-lpignore", "true");
    expect(textarea).toHaveAttribute("data-bwignore", "true");
  });

  it("renders the welcome message inside a real inbound bubble with a day separator", () => {
    renderDemo();

    // Powitanie bota widoczne i opakowane w dymek rozmówcy (nie goły tekst).
    const welcome = screen.getByText(chatPl.chat.demoBot.welcome);
    expect(welcome.closest("[data-chat-bubble]")).toHaveClass(...PEER_SURFACE.split(" "));

    // Powitanie datowane na wczoraj -> separator dnia od pierwszego otwarcia.
    expect(screen.getByText(chatPl.chat.yesterday)).toBeTruthy();
  });

  it("runs the full send cycle: bubble, clock time, receipts up to read, bot echo", () => {
    renderDemo();

    const textarea = screen.getByLabelText(chatPl.chat.inputPlaceholder);
    fireEvent.change(textarea, { target: { value: "Test dymka" } });
    fireEvent.submit(textarea.closest("form") as HTMLFormElement);

    // Wiadomość pojawia się natychmiast (optymistycznie, status "wysyłanie").
    const sent = screen.getByText("Test dymka");
    expect(sent).toBeTruthy();
    expect(screen.getByTitle(chatPl.chat.receipt.pending)).toBeTruthy();

    // Bot zaczyna pisać, więc wiadomość jest już przeczytana - mówi o tym
    // wiersz pod wątkiem, dopóki moja wiadomość jest ostatnia.
    act(() => {
      vi.advanceTimersByTime(700);
    });
    expect(screen.getByText(chatPl.chat.seen)).toBeTruthy();

    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(screen.queryByText(chatPl.chat.seen)).toBeNull();
    expect(screen.getByText(/Echo: Test dymka/)).toBeTruthy();
    expect(screen.getByTitle(chatPl.chat.receipt.read)).toBeTruthy();

    // Godzina wysłania renderuje się przy dymku (HH:MM).
    const bubble = sent.closest("[data-chat-bubble]");
    expect(bubble?.textContent ?? "").toMatch(/\d{1,2}:\d{2}/);
  });

  it("wysłana wiadomość leci z pola do wątku, a przy ograniczonym ruchu stoi od razu", () => {
    const send = () => {
      const { container } = renderDemo();
      const textarea = screen.getByLabelText(chatPl.chat.inputPlaceholder);
      fireEvent.change(textarea, { target: { value: "Lecę do wątku" } });
      fireEvent.submit(textarea.closest("form") as HTMLFormElement);
      return container.querySelector("[inert]")?.textContent ?? null;
    };
    expect(send()).toBe("");
    cleanup();

    vi.unstubAllGlobals();
    expect(send()).toContain("Lecę do wątku");
  });

  it("lecąca wiadomość nie wychodzi nad nagłówek rozmowy", () => {
    const { container } = renderDemo();
    const stage = container.querySelector("[inert]")?.parentElement;
    expect(stage).toContainElement(screen.getByLabelText(chatPl.chat.inputPlaceholder));
    expect(stage).not.toContainElement(screen.getByText(chatPl.chat.demoBot.name));
  });

  it("separates today's messages from yesterday's welcome with a second day label", () => {
    renderDemo();
    const textarea = screen.getByLabelText(chatPl.chat.inputPlaceholder);
    fireEvent.change(textarea, { target: { value: "Dzisiejsza" } });
    fireEvent.submit(textarea.closest("form") as HTMLFormElement);
    expect(screen.getByText(chatPl.chat.today)).toBeTruthy();
    expect(screen.getByText(chatPl.chat.yesterday)).toBeTruthy();
  });

  // Regresja: chip reakcji renderuje Tooltip (Radix), który wymaga
  // TooltipProvider w drzewie. ChatWindow ma własny provider, więc podgląd
  // demo montował MessageList BEZ niego - pierwsza reakcja wywalała cały
  // ekran do error boundary ("Nie udało się załadować strony"). Provider
  // należy do MessageList, więc każdy konsument dostaje go za darmo.
  it("adds a reaction chip from the quick bar without crashing", () => {
    renderDemo();

    // Otwórz pasek szybkich reakcji przy powitaniu bota.
    fireEvent.click(screen.getAllByLabelText(chatPl.chat.react)[0]);
    const thumbsUp = screen.getByLabelText("👍");
    fireEvent.click(thumbsUp);

    // Plakietka na dymku - i żadnego wyjątku renderowania. Liczba stoi dopiero
    // przy dwóch osobach, a kto zareagował, mówi etykieta.
    const chip = screen.getByRole("button", { pressed: true });
    expect(chip.getAttribute("data-emoji")).toBe("👍");
    expect(chip.textContent).toBe("👍");
    expect(chip).toHaveAccessibleName(new RegExp(chatPl.chat.reactions.you));
  });

  it("renders the bot's automatic reaction on a longer message", () => {
    renderDemo();
    const textarea = screen.getByLabelText(chatPl.chat.inputPlaceholder);
    // > 20 znaków -> bot dokłada 👍 do własnej wiadomości użytkownika.
    fireEvent.change(textarea, { target: { value: "Wiadomość dłuższa niż dwadzieścia znaków" } });
    fireEvent.submit(textarea.closest("form") as HTMLFormElement);
    act(() => {
      vi.advanceTimersByTime(5000);
    });

    const chip = screen.getByRole("button", { pressed: false, name: /👍/ });
    expect(chip.getAttribute("data-emoji")).toBe("👍");
  });
});
