// MOJE WYDARZENIA w globalnym profilu - „gdzie ja właściwie byłem i gdzie będę”.
//
// CO TEN PLIK DOWODZI I DLACZEGO TO WAŻNE:
//
//  1. TRZY ODPOWIEDZI, NIE JEDNA. „Jeszcze nie wiem” (wczytywanie), „nie udało
//     się” (odmowa/awaria RPC) i „nie masz nic” (pusta lista) to trzy różne
//     zdania. Zlanie ich w jedno pokazuje uczestnikowi „nie masz żadnych
//     zapisów” w chwili, w której baza właśnie odmówiła odpowiedzi - i człowiek
//     zapisuje się DRUGI RAZ na wydarzenie, na którym już jest.
//
//  2. DOMYŚLNA ZAKŁADKA TO DECYZJA, NIE KOSMETYKA. Gdy coś TRWA, ekran otwiera
//     się na „bieżących”, bo to jedyny moment z pilną sprawą (wejście, agenda,
//     kod QR). Gdy nic nie trwa - na „nadchodzących”.
//
//  3. NIEOPŁACONE ZGŁOSZENIE MA DROGĘ DO KASY, ALE TYLKO DZIAŁAJĄCĄ. Przycisk
//     prowadzi do karty na „Moich zgłoszeniach" i znika tam, gdzie kasa
//     odmówi: po starcie, przy odmowie, rezygnacji i odwołanym wydarzeniu.
//
//  4. STAN ZAPISU I PŁATNOŚĆ TO DWIE PLAKIETKI, KTÓRE SIĘ NIE POWTARZAJĄ.
//     „Czeka na opłatę” stoi samo; przy zamkniętym zgłoszeniu płatność widać
//     tylko wtedy, gdy pieniądze wpłynęły. Kolor ostrzegawczy znaczy „zrób coś”
//     albo „nie idziesz”, więc zaległość po starcie jest neutralna. Napis na
//     czerwieni zostaje w kolorze tekstu - biały był na niej nieczytelny.
//
//  5. KAŻDY WIERSZ PROWADZI DO SWOJEGO WYDARZENIA. Odnośniki mają podstawiony
//     slug TEGO wiersza; wspólny adres wysyłałby uczestnika na cudzy panel.
//
//  6. PUSTY KOSZYK KALENDARZA MA SWOJE ZDANIE. „Brak nadchodzących” i „brak
//     minionych” to dwa różne komunikaty, bo znaczą co innego.
//
// CZEGO ŚWIADOMIE NIE DUBLUJE. (1) Reguł podziału na koszyki (`groupMyEvents`)
// i stanów zgłoszenia (`registrationState`) - mają własne pliki testowe
// w `src/lib/events/__tests__/`. Napisy PL/EN i pełny adres przycisku zapłaty
// sprawdza `MyEventsPanel.labels.test.tsx` na prawdziwym słowniku i routerze.
// (2) Osi płatności i kanałów powiadomień - to „Moje zgłoszenia”
// (`ParticipantTicketsPanel`) i jego własny plik.
//
// Asercje idą po KLUCZACH i18n oraz po `href` odnośników.
import { createContext, useContext, useState, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";

import type { ParticipantRegistration } from "@/lib/events/participantTicketsApi";
import { makeParticipantRegistration } from "@/test/events/participantFixtures";
import { renderWithQueryClient } from "@/test/renderWithQueryClient";
import { axeViolations, summarize } from "@/test/axe";

const h = vi.hoisted(() => ({
  jezyk: { current: "pl" },
  pobierz: vi.fn<() => Promise<ParticipantRegistration[]>>(),
}));

vi.mock("react-i18next", async () =>
  (await import("@/test/i18nStub")).reactI18nextStub(() => h.jezyk.current),
);

vi.mock("@/lib/i18n-cart", () => ({ ensureI18n: () => {} }));

// `Link` bez pełnego drzewa tras - wspólna atrapa repo podstawia parametry,
// więc asercja czyta PRAWDZIWY cel odnośnika, a nie szablon `/events/$slug`.
vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  Link: (await import("@/test/routerLinkStub")).RouterLinkStub,
}));

// ZAKŁADKI JAKO ATRAPA, BO DOWODEM JEST `defaultValue`. Radix montuje wyłącznie
// aktywną zawartość i nie wystawia „która zakładka jest domyślna” inaczej niż
// przez to, co narysował. Atrapa zachowuje TĘ SAMĄ semantykę (jedna widoczna
// zawartość, przełączanie klikiem), a dodatkowo odsłania wybraną wartość - to
// pozwala odróżnić „ekran otworzył się na bieżących” od „ekran otworzył się na
// nadchodzących, a bieżące akurat są puste”.
const Ctx = createContext<{ value: string; set: (next: string) => void }>({
  value: "",
  set: () => {},
});

vi.mock("@/components/ui/tabs", () => ({
  Tabs: ({ defaultValue, children }: { defaultValue: string; children?: ReactNode }) => {
    const [value, setValue] = useState(defaultValue);
    return (
      <Ctx.Provider value={{ value, set: setValue }}>
        <div data-testid="zakladki" data-domyslna={defaultValue} data-wybrana={value}>
          {children}
        </div>
      </Ctx.Provider>
    );
  },
  TabsList: ({ children }: { children?: ReactNode }) => <div role="tablist">{children}</div>,
  TabsTrigger: ({ value, children }: { value: string; children?: ReactNode }) => {
    const ctx = useContext(Ctx);
    return (
      <button
        type="button"
        role="tab"
        aria-selected={ctx.value === value}
        onClick={() => ctx.set(value)}
      >
        {children}
      </button>
    );
  },
  TabsContent: ({ value, children }: { value: string; children?: ReactNode }) => {
    const ctx = useContext(Ctx);
    return ctx.value === value ? <div data-zakladka={value}>{children}</div> : null;
  },
}));

vi.mock("@/lib/events/participantTicketsApi", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/events/participantTicketsApi")>()),
  fetchMyRegistrations: () => h.pobierz(),
}));

const { MyEventsPanel } = await import("@/components/profile/events/MyEventsPanel");

const GODZINA = 60 * 60 * 1000;
const DOBA = 24 * GODZINA;

/**
 * Czas liczymy WZGLĘDEM TERAZ, bo panel woła `new Date()` sam. Sztywna data
 * w atrapie zestarzałaby się i test zaczynałby padać w przyszłości - a to
 * dokładnie ten rodzaj czerwieni, który uczy ignorować czerwień.
 */
function zaIle(ms: number): string {
  return new Date(Date.now() + ms).toISOString();
}

function zapis(over: Partial<ParticipantRegistration> = {}): ParticipantRegistration {
  return makeParticipantRegistration({
    createdAt: zaIle(-30 * DOBA),
    paidAt: zaIle(-30 * DOBA),
    eventSlug: "kongres-cee",
    eventTitlePl: "Kongres CEE 2026",
    eventTitleEn: "CEE Congress 2026",
    eventStartsAt: zaIle(14 * DOBA),
    eventEndsAt: zaIle(15 * DOBA),
    ...over,
  });
}

/** Zwykła kolejność „najpierw zapłata”: zapis przyjęty warunkowo, bez wpłaty. */
function nieoplacony(over: Partial<ParticipantRegistration> = {}): ParticipantRegistration {
  return zapis({
    status: "pending",
    paymentStatus: "unpaid",
    orderStatus: null,
    paidAt: null,
    ...over,
  });
}

/**
 * Czerwona plakietka: ramka i tło, napis w kolorze tekstu. Biały napis wariantu
 * `destructive` ma na tej czerwieni kontrast poniżej 4,5:1.
 */
function oczekujCzerwieni(plakietka: HTMLElement): void {
  expect(plakietka).toHaveClass("border-destructive/40", "bg-destructive/10", "text-foreground");
  expect(plakietka).not.toHaveClass("bg-destructive");
  expect(plakietka).not.toHaveClass("text-destructive-foreground");
}

beforeEach(() => {
  vi.clearAllMocks();
  h.jezyk.current = "pl";
  h.pobierz.mockResolvedValue([zapis()]);
});

describe("MyEventsPanel - „nie wiem” kontra „nie udało się” kontra „pusto”", () => {
  it("dopóki RPC nie odpowie, stoją szkielety - ANI zdania o pustce, ANI o błędzie", () => {
    // Obietnica, która nigdy się nie rozstrzyga: zapytanie zostaje w `isPending`.
    h.pobierz.mockReturnValue(new Promise<ParticipantRegistration[]>(() => {}));
    const { container } = renderWithQueryClient(<MyEventsPanel />);

    expect(container.querySelectorAll(".animate-pulse").length).toBeGreaterThan(0);
    expect(screen.queryByText("myEvents.loadError")).toBeNull();
    expect(screen.queryByText("myEvents.emptyUpcoming")).toBeNull();
    expect(screen.queryByTestId("zakladki")).toBeNull();
  });

  it("odmowa bazy ma WŁASNE zdanie i NIE udaje pustego kalendarza", async () => {
    h.pobierz.mockRejectedValue(new Error("auth_required: sign in"));
    renderWithQueryClient(<MyEventsPanel />);

    expect(await screen.findByText("myEvents.loadError")).toBeTruthy();
    // To jest cała stawka tego testu: awaria nie może mówić „nie masz nic”.
    expect(screen.queryByText("myEvents.emptyUpcoming")).toBeNull();
    expect(screen.queryByText("myEvents.emptyPast")).toBeNull();
    expect(screen.queryByTestId("zakladki")).toBeNull();
  });

  it("pusta lista to zdanie o braku zapisów, a nie błąd", async () => {
    h.pobierz.mockResolvedValue([]);
    renderWithQueryClient(<MyEventsPanel />);

    expect(await screen.findByText("myEvents.emptyUpcoming")).toBeTruthy();
    expect(screen.queryByText("myEvents.loadError")).toBeNull();
  });

  it("odnośnik do „Moich zgłoszeń” stoi na ekranie ZAWSZE - także przy błędzie", async () => {
    h.pobierz.mockRejectedValue(new Error("unknown"));
    renderWithQueryClient(<MyEventsPanel />);

    await screen.findByText("myEvents.loadError");
    const link = screen.getByRole("link", { name: "myEvents.manageTickets" });
    expect(link.getAttribute("href")).toBe("/profile/tickets");
  });
});

describe("MyEventsPanel - domyślna zakładka", () => {
  it("gdy wydarzenie TRWA, ekran otwiera się na „bieżących”", async () => {
    h.pobierz.mockResolvedValue([
      zapis({ eventStartsAt: zaIle(-2 * GODZINA), eventEndsAt: zaIle(2 * GODZINA) }),
    ]);
    renderWithQueryClient(<MyEventsPanel />);

    const zakladki = await screen.findByTestId("zakladki");
    expect(zakladki.getAttribute("data-domyslna")).toBe("current");
    expect(within(zakladki).getByText("Kongres CEE 2026")).toBeTruthy();
  });

  it("gdy nic nie trwa, ekran otwiera się na „nadchodzących”", async () => {
    renderWithQueryClient(<MyEventsPanel />);

    const zakladki = await screen.findByTestId("zakladki");
    expect(zakladki.getAttribute("data-domyslna")).toBe("upcoming");
  });

  it("przełączenie na „minione” pokazuje ZDANIE tej zakładki, a nie zdanie sąsiedniej", async () => {
    renderWithQueryClient(<MyEventsPanel />);

    await screen.findByTestId("zakladki");
    fireEvent.click(screen.getByRole("tab", { name: "myEvents.tabs.past" }));

    await waitFor(() => expect(screen.getByText("myEvents.emptyPast")).toBeTruthy());
    expect(screen.queryByText("myEvents.emptyUpcoming")).toBeNull();
  });

  it("wydarzenie sprzed roku ląduje w „minionych”, a nie w „nadchodzących”", async () => {
    h.pobierz.mockResolvedValue([
      zapis({ eventStartsAt: zaIle(-365 * DOBA), eventEndsAt: zaIle(-364 * DOBA) }),
    ]);
    renderWithQueryClient(<MyEventsPanel />);

    await screen.findByText("myEvents.emptyUpcoming");
    fireEvent.click(screen.getByRole("tab", { name: "myEvents.tabs.past" }));

    await waitFor(() => expect(screen.getByText("Kongres CEE 2026")).toBeTruthy());
  });
});

describe("MyEventsPanel - wiersz zgłoszenia", () => {
  it("nieopłacone zgłoszenie dostaje DROGĘ DO KASY, a nie samą plakietkę", async () => {
    h.pobierz.mockResolvedValue([nieoplacony()]);
    renderWithQueryClient(<MyEventsPanel />);

    oczekujCzerwieni(await screen.findByText("myEvents.status.awaitingPayment"));
    // Jedna plakietka: „czeka na opłatę” i „nieopłacone” to to samo zdanie.
    expect(screen.queryByText("myEvents.payment.unpaid")).toBeNull();
    // Panel wydarzenia stoi za progiem członkostwa, więc kasa jest w profilu.
    // Kotwicę karty sprawdza plik `labels` na prawdziwym routerze.
    const kasa = screen.getByRole("link", { name: /myEvents\.payNow/ });
    expect(kasa.getAttribute("href")).toBe("/profile/tickets");
  });

  it("przyjęte, ale nieopłacone: stan zapisu, zaległość i droga do kasy", async () => {
    h.pobierz.mockResolvedValue([nieoplacony({ status: "approved" })]);
    renderWithQueryClient(<MyEventsPanel />);

    const stan = await screen.findByText("myEvents.status.approved");
    expect(stan.className).not.toContain("bg-destructive");
    oczekujCzerwieni(screen.getByText("myEvents.payment.unpaid"));
    expect(screen.getByRole("link", { name: /myEvents\.payNow/ })).toBeTruthy();
  });

  // Organizator może wpuścić osobę bez wpłaty, a plakietki bywają wydawane dzień
  // wcześniej. Kasa nadal przyjmuje wtedy pieniądze, więc droga do niej zostaje.
  it("obecność odnotowana przed startem nie odbiera drogi do kasy", async () => {
    h.pobierz.mockResolvedValue([nieoplacony({ status: "attended" })]);
    renderWithQueryClient(<MyEventsPanel />);

    expect(await screen.findByText("myEvents.status.attended")).toBeTruthy();
    oczekujCzerwieni(screen.getByText("myEvents.payment.unpaid"));
    expect(screen.getByRole("link", { name: /myEvents\.payNow/ })).toBeTruthy();
  });

  it("starsza baza bez stanu wydarzenia nadal prowadzi do kasy", async () => {
    h.pobierz.mockResolvedValue([nieoplacony({ eventStatus: null })]);
    renderWithQueryClient(<MyEventsPanel />);

    expect(await screen.findByRole("link", { name: /myEvents\.payNow/ })).toBeTruthy();
  });

  it("opłacone zgłoszenie NIE pokazuje przycisku zapłaty", async () => {
    renderWithQueryClient(<MyEventsPanel />);

    expect(await screen.findByText("myEvents.status.approved")).toBeTruthy();
    const platnosc = screen.getByText("myEvents.payment.paid");
    expect(platnosc.className).not.toContain("bg-destructive");
    expect(screen.queryByRole("link", { name: /myEvents\.payNow/ })).toBeNull();
  });

  it("opłacone zgłoszenie u organizatora to „czeka na decyzję” i „opłacone”", async () => {
    h.pobierz.mockResolvedValue([zapis({ status: "pending" })]);
    renderWithQueryClient(<MyEventsPanel />);

    expect(await screen.findByText("myEvents.status.pending")).toBeTruthy();
    expect(screen.getByText("myEvents.payment.paid")).toBeTruthy();
  });

  it("zapis bezpłatny ma WŁASNĄ plakietkę - zero nie jest długiem", async () => {
    h.pobierz.mockResolvedValue([
      zapis({ amountCents: null, paymentStatus: "not_required", orderStatus: null, paidAt: null }),
    ]);
    renderWithQueryClient(<MyEventsPanel />);

    expect(await screen.findByText("myEvents.payment.free")).toBeTruthy();
    expect(screen.queryByText("myEvents.payment.unpaid")).toBeNull();
    expect(screen.queryByRole("link", { name: /myEvents\.payNow/ })).toBeNull();
  });

  // Bilet z puli planu i wpłata odnotowana przez organizatora nie mają
  // zamówienia, więc nie mają kwoty - „bezpłatne” byłoby nieprawdą.
  it("opłacone bez kwoty to „opłacone”, a nie „bezpłatne”", async () => {
    h.pobierz.mockResolvedValue([zapis({ amountCents: null, orderStatus: null })]);
    renderWithQueryClient(<MyEventsPanel />);

    expect(await screen.findByText("myEvents.payment.paid")).toBeTruthy();
    expect(screen.queryByText("myEvents.payment.free")).toBeNull();
  });

  it("bez stanu płatności stoi sam stan zapisu - ekran nie zgaduje", async () => {
    h.pobierz.mockResolvedValue([zapis({ amountCents: null, paymentStatus: null })]);
    renderWithQueryClient(<MyEventsPanel />);

    expect(await screen.findByText("myEvents.status.approved")).toBeTruthy();
    expect(screen.queryByText(/myEvents\.payment\./)).toBeNull();
  });

  const BEZ_KASY: ReadonlyArray<readonly [string, Partial<ParticipantRegistration>, string]> = [
    ["odrzucone", { status: "rejected" }, "rejected"],
    ["anulowane", { status: "cancelled", cancelledAt: zaIle(-DOBA) }, "cancelled"],
    ["wydarzenie odwołane", { eventStatus: "cancelled" }, "eventCancelled"],
    [
      "zamknięte razem z wydarzeniem",
      { status: "cancelled", cancelledAt: zaIle(-DOBA), closedByEvent: true },
      "eventCancelled",
    ],
  ];
  it.each(BEZ_KASY)(
    "%s i nieopłacone: ostrzega stan, a płatność milczy i nie ma „zapłać”",
    async (_nazwa, over, stan) => {
      h.pobierz.mockResolvedValue([nieoplacony(over)]);
      renderWithQueryClient(<MyEventsPanel />);

      oczekujCzerwieni(await screen.findByText(`myEvents.status.${stan}`));
      expect(screen.queryByText(/myEvents\.payment\./)).toBeNull();
      expect(screen.queryByRole("link", { name: /myEvents\.payNow/ })).toBeNull();
    },
  );

  it("zamknięte zgłoszenie bez opłaty nie dopisuje „bezpłatne”", async () => {
    h.pobierz.mockResolvedValue([
      zapis({ status: "rejected", paymentStatus: "not_required", amountCents: null }),
    ]);
    renderWithQueryClient(<MyEventsPanel />);

    expect(await screen.findByText("myEvents.status.rejected")).toBeTruthy();
    expect(screen.queryByText(/myEvents\.payment\./)).toBeNull();
  });

  const PIENIADZE: ReadonlyArray<readonly [string, Partial<ParticipantRegistration>, string]> = [
    ["opłacone", { paymentStatus: "paid" }, "paid"],
    ["opłacone przez grupę", { paymentShared: true, amountCents: null }, "paidByGroup"],
    ["zwrócone", { paymentStatus: "refunded" }, "refunded"],
    ["zwrócone częściowo", { refundedCents: 3000 }, "partiallyRefunded"],
  ];
  it.each(PIENIADZE)(
    "anulowane, ale %s: widać, co stało się z pieniędzmi",
    async (_nazwa, over, platnosc) => {
      h.pobierz.mockResolvedValue([
        zapis({ status: "cancelled", cancelledAt: zaIle(-DOBA), ...over }),
      ]);
      renderWithQueryClient(<MyEventsPanel />);

      expect(await screen.findByText("myEvents.status.cancelled")).toBeTruthy();
      expect(screen.getByText(`myEvents.payment.${platnosc}`)).toBeTruthy();
    },
  );

  it("lista rezerwowa mówi o zaległości neutralnie i nie proponuje zapłaty", async () => {
    h.pobierz.mockResolvedValue([nieoplacony({ status: "waitlist", waitlistPosition: 4 })]);
    renderWithQueryClient(<MyEventsPanel />);

    expect(await screen.findByText("myEvents.status.waitlist")).toBeTruthy();
    const platnosc = screen.getByText("myEvents.payment.unpaid");
    expect(platnosc.className).not.toContain("bg-destructive");
    expect(screen.queryByRole("link", { name: /myEvents\.payNow/ })).toBeNull();
  });

  it("wydarzenie, które TRWA, nie proponuje zapłaty, której kasa już nie przyjmie", async () => {
    h.pobierz.mockResolvedValue([
      nieoplacony({ eventStartsAt: zaIle(-GODZINA), eventEndsAt: zaIle(GODZINA) }),
    ]);
    renderWithQueryClient(<MyEventsPanel />);

    // „Czeka na opłatę" zostałoby na ekranie jak dług, którego nie da się spłacić.
    const stan = await screen.findByText("myEvents.status.paymentClosed");
    expect(stan.className).not.toContain("destructive");
    expect(screen.queryByText("myEvents.status.awaitingPayment")).toBeNull();
    expect(screen.queryByRole("link", { name: /myEvents\.payNow/ })).toBeNull();
  });

  it("minione i nigdy nieopłacone mówi, że opłaty nie było przed startem", async () => {
    h.pobierz.mockResolvedValue([
      nieoplacony({ eventStartsAt: zaIle(-30 * DOBA), eventEndsAt: zaIle(-29 * DOBA) }),
    ]);
    renderWithQueryClient(<MyEventsPanel />);

    await screen.findByTestId("zakladki");
    fireEvent.click(screen.getByRole("tab", { name: "myEvents.tabs.past" }));

    const stan = await screen.findByText("myEvents.status.paymentClosed");
    expect(stan.className).not.toContain("destructive");
    expect(screen.queryByText(/myEvents\.payment\./)).toBeNull();
    expect(screen.queryByRole("link", { name: /myEvents\.payNow/ })).toBeNull();
  });

  // Za miejsce z pakietu płaci firma: uczestnik nic tu nie zrobi, więc plakietki
  // są neutralne, a „bezpłatne" i „czeka na decyzję" byłyby nieprawdą.
  it("miejsce z nieopłaconego pakietu czeka na firmę, nie na decyzję ani na uczestnika", async () => {
    h.pobierz.mockResolvedValue([
      nieoplacony({
        source: "package_invitation",
        paymentStatus: "not_required",
        amountCents: null,
      }),
    ]);
    renderWithQueryClient(<MyEventsPanel />);

    const stan = await screen.findByText("myEvents.status.awaitingCompany");
    expect(stan.className).not.toContain("destructive");
    expect(screen.getByText("myEvents.payment.companyPackage").className).not.toContain(
      "destructive",
    );
    expect(screen.queryByRole("link", { name: /myEvents\.payNow/ })).toBeNull();
  });

  it("minione i nieopłacone: neutralna plakietka, bez przycisku zapłaty", async () => {
    h.pobierz.mockResolvedValue([
      nieoplacony({
        status: "attended",
        eventStartsAt: zaIle(-30 * DOBA),
        eventEndsAt: zaIle(-29 * DOBA),
      }),
    ]);
    renderWithQueryClient(<MyEventsPanel />);

    await screen.findByTestId("zakladki");
    fireEvent.click(screen.getByRole("tab", { name: "myEvents.tabs.past" }));

    expect(await screen.findByText("myEvents.status.attended")).toBeTruthy();
    expect(screen.getByText("myEvents.payment.unpaid").className).not.toContain("bg-destructive");
    expect(screen.queryByRole("link", { name: /myEvents\.payNow/ })).toBeNull();
  });

  it("oba odnośniki wiersza prowadzą do SLUGU TEGO wydarzenia", async () => {
    h.pobierz.mockResolvedValue([zapis({ eventSlug: "forum-baltyckie" })]);
    renderWithQueryClient(<MyEventsPanel />);

    const wiersz = await screen.findByRole("listitem");
    expect(
      within(wiersz).getByRole("link", { name: "myEvents.openEvent" }).getAttribute("href"),
    ).toBe("/events/forum-baltyckie");
    expect(
      within(wiersz).getByRole("link", { name: "myEvents.myPanel" }).getAttribute("href"),
    ).toBe("/events/forum-baltyckie/me");
  });

  // Układ zależy od miejsca na liście, nie od szerokości okna: obok rozwiniętego
  // menu profilu przyciski schodzą pod tekst, zamiast ściskać tytuł do zera.
  // happy-dom nie liczy układu, więc dowodem są klasy, które go ustalają.
  it("tytuł ma zagwarantowaną szerokość, a przyciski mogą zejść pod niego", async () => {
    h.pobierz.mockResolvedValue([nieoplacony()]);
    renderWithQueryClient(<MyEventsPanel />);

    const wiersz = await screen.findByRole("listitem");
    expect(wiersz).toHaveClass("sm:flex-row", "sm:flex-wrap");
    const tekst = screen.getByText("Kongres CEE 2026").parentElement;
    expect(tekst).toHaveClass("sm:min-w-[12rem]", "sm:flex-1");
    // `shrink-0` wypychałoby przyciski poza kartę na wąskiej liście.
    const przyciski = screen.getByRole("link", { name: "myEvents.openEvent" }).parentElement;
    expect(przyciski).toHaveClass("flex-wrap");
    expect(przyciski).not.toHaveClass("shrink-0");
  });

  it("brak tytułu w obu językach cofa się do SLUGU, a nie do pustego wiersza", async () => {
    h.pobierz.mockResolvedValue([zapis({ eventTitlePl: null, eventTitleEn: null })]);
    renderWithQueryClient(<MyEventsPanel />);

    expect(await screen.findByText("kongres-cee")).toBeTruthy();
  });

  it("angielski interfejs bierze angielski tytuł wydarzenia", async () => {
    h.jezyk.current = "en";
    renderWithQueryClient(<MyEventsPanel />);

    expect(await screen.findByText("CEE Congress 2026")).toBeTruthy();
    expect(screen.queryByText("Kongres CEE 2026")).toBeNull();
  });

  it("wydarzenie bez ustalonego terminu mówi to WPROST i zostaje w nadchodzących", async () => {
    h.pobierz.mockResolvedValue([zapis({ eventStartsAt: null, eventEndsAt: null })]);
    renderWithQueryClient(<MyEventsPanel />);

    expect(await screen.findByText("myEvents.noDate")).toBeTruthy();
    const zakladki = screen.getByTestId("zakladki");
    expect(zakladki.getAttribute("data-domyslna")).toBe("upcoming");
  });

  it("wydarzenie z terminem pokazuje datę, a nie zdanie o jej braku", async () => {
    renderWithQueryClient(<MyEventsPanel />);

    const wiersz = await screen.findByRole("listitem");
    expect(within(wiersz).queryByText("myEvents.noDate")).toBeNull();
    expect(wiersz.textContent).toMatch(/\d{4}/);
  });
});

describe("MyEventsPanel - dostępność", () => {
  it("lista wydarzeń nie ma naruszeń axe", async () => {
    h.pobierz.mockResolvedValue([
      zapis(),
      nieoplacony({
        registrationId: "44444444-4444-4444-8444-444444444444",
        eventSlug: "forum-baltyckie",
        eventTitlePl: "Forum Bałtyckie",
      }),
    ]);
    const { container } = renderWithQueryClient(<MyEventsPanel />);

    await screen.findByText("Forum Bałtyckie");
    const violations = await axeViolations(container);
    expect(violations, summarize(violations)).toEqual([]);
  });

  it("ekran błędu nie ma naruszeń axe", async () => {
    h.pobierz.mockRejectedValue(new Error("unknown"));
    const { container } = renderWithQueryClient(<MyEventsPanel />);

    await screen.findByText("myEvents.loadError");
    const violations = await axeViolations(container);
    expect(violations, summarize(violations)).toEqual([]);
  });
});
