// EventCountdownCardView: karta wydarzenia z odliczaniem. Testujemy tryb
// custom (ręczna data/obraz/uczestnicy), tryb event (dane + RSVP z modułu
// events, link /events/$slug), stany odliczania (przyszłość, "Już wkrótce!",
// zakończone), przełączniki sekcji (sekundy, uczestnicy, lokalizacja,
// countdown), CTA (własne vs domyślne per stan) oraz podpowiedź w builderze
// przy braku daty. Bramka ruchu (P3.5): do pierwszej interakcji albo punktu
// ciszy takt minutowy (sekundy stoją), potem co sekundę.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, render, screen, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactElement } from "react";

const db = vi.hoisted(() => ({
  event: null as unknown,
  rsvp: [] as unknown[],
}));

vi.mock("react-i18next", async () => (await import("@/test/i18nReal")).reactI18nextMock("pl"));
vi.mock("@/integrations/supabase/client", () => {
  const makeBuilder = () => {
    const b: Record<string, unknown> = {};
    for (const m of ["select", "eq", "in", "is", "order", "limit", "range"]) b[m] = () => b;
    b.maybeSingle = async () => ({ data: db.event, error: null });
    b.then = (resolve: (v: unknown) => unknown) => resolve({ data: [], error: null });
    return b;
  };
  return {
    supabase: {
      from: () => makeBuilder(),
      rpc: async (fn: string) => ({
        data: fn === "get_event_rsvp_counts" ? db.rsvp : [],
        error: null,
      }),
    },
  };
});

import { EventCountdownCardView } from "../EventCountdownCardView";
import { BuilderModeProvider } from "@/lib/content-model/editorCanvas";
import { __openMotionGateForTests, __resetMotionGateForTests } from "@/lib/performance/motionGate";
import type { WidgetContent } from "@/lib/builder/types";
// Za widokami: słownik panelu nie może wczytać się przed atrapą react-i18next.
import "@/lib/i18n-builder";

function wrap(ui: ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

function renderCard(c: WidgetContent, lang: "pl" | "en" = "pl") {
  return wrap(<EventCountdownCardView c={c} lang={lang} />);
}

const isoIn = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();

beforeEach(() => {
  db.event = null;
  db.rsvp = [];
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  __resetMotionGateForTests();
});

describe("EventCountdownCardView - bramka ruchu (P3.5)", () => {
  it("do otwarcia sekundy stoją (takt minutowy), po otwarciu takt co sekundę", () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    vi.setSystemTime(new Date("2026-10-08T10:00:00.000Z"));
    const target = new Date(Date.now() + 3 * 86_400_000 + 5 * 60_000 + 30_000).toISOString();
    renderCard({ targetAt: target });
    const tile = (label: string) => screen.getByText(label).previousElementSibling?.textContent;
    expect(tile("sek.")).toBe("30");
    act(() => {
      vi.advanceTimersByTime(59_999);
    });
    expect(tile("sek.")).toBe("30");
    expect(tile("min")).toBe("05");
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(tile("min")).toBe("04");
    expect(tile("sek.")).toBe("30");

    act(() => __openMotionGateForTests());
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(tile("sek.")).toBe("29");
  });
});

describe("EventCountdownCardView - tryb custom", () => {
  it("renders the countdown grid with seconds, meta and image for a future date", () => {
    const { container } = renderCard({
      targetAt: isoIn(50.02), // > 24h -> bez badge "Już wkrótce!" (bufor ~1 min na czas testu)
      title_pl: "Forum Bezpieczeństwa",
      image: "https://cdn.example.com/cover.jpg",
      attendees: 128,
      location_pl: "Warszawa",
      accentColor: "#ff5500",
      href: "https://example.com/rsvp",
      ctaLabel_pl: "Zapisz się",
    });

    expect(screen.getByText("Forum Bezpieczeństwa")).toBeInTheDocument();
    expect(screen.getByText("128 uczestników")).toBeInTheDocument();
    expect(screen.getByText("Warszawa")).toBeInTheDocument();
    expect(screen.getByText("Start za:")).toBeInTheDocument();

    // Pełna siatka: dni / godziny / minuty / sekundy.
    const timer = screen.getByRole("timer");
    expect(timer.style.gridTemplateColumns).toBe("repeat(4, minmax(0, 1fr))");
    expect(screen.getByText("dni")).toBeInTheDocument();
    expect(screen.getByText("sek.")).toBeInTheDocument();
    // 50h -> 2 dni i 2 godziny.
    expect(screen.getByText("2")).toBeInTheDocument();
    expect(screen.getByText("02")).toBeInTheDocument();

    expect(container.querySelector("img")).toHaveAttribute(
      "src",
      "https://cdn.example.com/cover.jpg",
    );
    expect(screen.queryByText("Już wkrótce!")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Zapisz się/ })).toHaveAttribute(
      "href",
      "https://example.com/rsvp",
    );
    // Akcent wpięty przez zmienną CSS.
    const section = container.querySelector("section") as HTMLElement;
    expect(section.getAttribute("style")).toContain("--speakers-accent: #ff5500");
  });

  it("shows the 'starts soon' badge under 24h and the default reserve CTA", () => {
    renderCard({
      targetAt: isoIn(2),
      image: "https://cdn.example.com/c.jpg",
      href: "/wydarzenie",
    });
    expect(screen.getByText("Już wkrótce!")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Zarezerwuj miejsce/ })).toBeInTheDocument();
  });

  it("renders the done state with custom texts and the EN join CTA", () => {
    // Bez daty końca wydarzenie trwa do północy, więc „godzinę temu” tuż po
    // północy to już wydarzenie zakończone.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-08T10:00:00.000Z"));
    const first = renderCard(
      {
        targetAt: new Date(Date.now() - 3_600_000).toISOString(),
        doneText_pl: "Trwamy!",
        doneHint_pl: "Wbijaj na salę",
        href: "/join",
      },
      "pl",
    );
    expect(screen.getByRole("status")).toHaveTextContent("Trwamy!");
    expect(screen.getByText("Wbijaj na salę")).toBeInTheDocument();
    first.unmount();

    renderCard({ targetAt: new Date(Date.now() - 1000).toISOString(), href: "/join" }, "en");
    expect(screen.getByText("Event started!")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Join event/ })).toBeInTheDocument();
  });

  it("honors the section switches (seconds, countdown, attendees, location)", () => {
    const noSeconds = renderCard({ targetAt: isoIn(50), showSeconds: "0", attendees: 5 });
    // Bez sekund siatka ma 3 kolumny.
    expect(screen.getByRole("timer").style.gridTemplateColumns).toBe("repeat(3, minmax(0, 1fr))");
    expect(screen.queryByText("sek.")).not.toBeInTheDocument();
    noSeconds.unmount();

    renderCard({
      targetAt: isoIn(50),
      showCountdown: "0",
      showAttendees: "0",
      showLocation: "0",
      attendees: 5,
      location_pl: "Kraków",
      enableAnimations: "0",
    });
    expect(screen.queryByRole("timer")).not.toBeInTheDocument();
    expect(screen.queryByText("Start za:")).not.toBeInTheDocument();
    expect(screen.queryByText("5 uczestników")).not.toBeInTheDocument();
    expect(screen.queryByText("Kraków")).not.toBeInTheDocument();
  });
});

describe("EventCountdownCardView - tryb event", () => {
  it("pulls title, cover, location, RSVP count and links to /events/$slug", async () => {
    db.event = {
      id: "ev-1",
      slug: "forum-2026",
      title_pl: "Forum PL",
      title_en: "Forum EN",
      starts_at: isoIn(72),
      cover_url: "https://cdn.example.com/ev.jpg",
      location: "Bruksela",
    };
    db.rsvp = [{ event_id: "ev-1", going: 42, interested: 7 }];
    renderCard({ mode: "event", eventId: "ev-1" }, "en");

    expect(await screen.findByText("Forum EN")).toBeInTheDocument();
    expect(await screen.findByText("42 attending")).toBeInTheDocument();
    expect(screen.getByText("Bruksela")).toBeInTheDocument();
    expect(screen.getByText("Event starts in:")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Reserve your spot/ })).toHaveAttribute(
      "href",
      "/events/forum-2026",
    );
  });

  it("falls back to the PL title when EN is empty", async () => {
    db.event = {
      id: "ev-2",
      slug: "tylko-pl",
      title_pl: "Tylko polski tytuł",
      title_en: "",
      starts_at: isoIn(72),
      cover_url: null,
      location: null,
    };
    renderCard({ mode: "event", eventId: "ev-2" }, "en");
    expect(await screen.findByText("Tylko polski tytuł")).toBeInTheDocument();
  });
});

describe("EventCountdownCardView - brak celu odliczania", () => {
  it("renders nothing publicly and a hint on the builder canvas", () => {
    const pub = renderCard({ targetAt: "nie-data" });
    expect(pub.container).toBeEmptyDOMElement();
    pub.unmount();

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <BuilderModeProvider mode="light">
          <EventCountdownCardView c={{}} lang="en" />
        </BuilderModeProvider>
      </QueryClientProvider>,
    );
    // Panel mowi jezykiem redaktora (PL), choc tresc strony jest po angielsku.
    expect(screen.getByText("Ustaw datę odliczania w panelu widgetu.")).toBeInTheDocument();
  });
});

// ---------------------------------------------------------------------------
// STREFA CZASOWA WYDARZENIA (EB-912, sekcja 4.4 projektu frontu)
//
// Projekt wskazywał ten widget wprost: "EventCountdownCardView IGNORUJE timezone
// całkowicie". Samo odliczanie jest od strefy niezależne - liczy się na
// milisekundach absolutnych - ale ETYKIETA DATY już nie. 1 lipca 22:30 UTC to
// 1 lipca w Londynie i 2 lipca w Auckland, a karta deklaruje datę WYDARZENIA,
// nie datę u widza.
//
// Test dobiera strefę o dużym przesunięciu właśnie po to, żeby stara i nowa
// ścieżka dawały RÓŻNY DZIEŃ - inaczej przechodziłby przy obu i nie mierzyłby
// niczego.
// ---------------------------------------------------------------------------
describe("EventCountdownCardView - strefa czasowa wydarzenia", () => {
  it("renders the date in the event zone, not in the machine zone", async () => {
    db.event = {
      id: "ev-tz",
      slug: "auckland-2030",
      title_pl: "Szczyt w Auckland",
      title_en: "Auckland summit",
      // 22:30 UTC = 10:30 następnego dnia w Auckland (NZST, UTC+12, lipiec bez DST).
      starts_at: "2030-07-01T22:30:00.000Z",
      timezone: "Pacific/Auckland",
      cover_url: null,
      location: null,
    };
    renderCard({ mode: "event", eventId: "ev-tz" }, "en");

    await screen.findByText("Auckland summit");

    // Dzień DRUGI, nie pierwszy. Format pozostaje niezmieniony (dzień dwucyfrowy,
    // miesiąc skrócony, rok liczbowy) - poprawka dotyczyła strefy, nie wyglądu.
    expect(screen.getByText("02 Jul 2030")).toBeInTheDocument();
    expect(screen.queryByText("01 Jul 2030")).not.toBeInTheDocument();
  });

  it("falls back to the service zone when the event carries no zone", async () => {
    db.event = {
      id: "ev-nozone",
      slug: "bez-strefy",
      title_pl: "Bez strefy",
      title_en: "No zone",
      // 23:30 UTC = 01:30 następnego dnia w Warszawie (CEST, UTC+2, lipiec).
      starts_at: "2030-07-01T23:30:00.000Z",
      timezone: null,
      cover_url: null,
      location: null,
    };
    renderCard({ mode: "event", eventId: "ev-nozone" }, "en");

    await screen.findByText("No zone");
    // Kontrakt modułu: brak strefy znaczy strefa domyślna serwisu (Europe/Warsaw),
    // a NIE strefa maszyny. Dlatego dzień drugi, choć w UTC jest jeszcze pierwszy.
    expect(screen.getByText("02 Jul 2030")).toBeInTheDocument();
  });
});
