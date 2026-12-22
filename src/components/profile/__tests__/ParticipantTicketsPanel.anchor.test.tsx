// „Opłać bilet" -> KONKRETNA karta na „Moich zgłoszeniach".
//
// CO TEN PLIK DOWODZI:
//
//  1. ODNOŚNIK I KARTA MÓWIĄ O TYM SAMYM ZGŁOSZENIU. Oba ekrany stoją tu na
//     prawdziwym routerze i prawdziwym adresie: rozjazd kotwicy po którejkolwiek
//     stronie zostawia osobę z wieloma zapisami na początku długiej listy.
//  2. LĄDOWANIE CZEKA NA DANE. Karta powstaje dopiero po odpowiedzi bazy, więc
//     przeglądarka nie ma do czego przewinąć w chwili wejścia.
//  3. DZIEJE SIĘ RAZ. Lista odświeża się po każdym zapisie kanałów - drugie
//     lądowanie porwałoby ekran i fokus komuś, kto jest już gdzie indziej.
//  4. OBCA KOTWICA NICZEGO NIE RUSZA. Panel stoi też na stronie wydarzenia,
//     a tam w adresie bywają kotwice innych sekcji.
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import {
  createBrowserHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";

import type { ParticipantRegistration } from "@/lib/events/participantTicketsApi";
import { registrationCardId } from "@/lib/events/registrationState";
import i18n from "@/lib/i18n";
import "@/test/i18nReal";
import { makeParticipantRegistration } from "@/test/events/participantFixtures";
import { renderWithQueryClient } from "@/test/renderWithQueryClient";

const h = vi.hoisted(() => ({ fetch: vi.fn<() => Promise<ParticipantRegistration[]>>() }));

vi.mock("@/lib/events/participantTicketsApi", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/events/participantTicketsApi")>()),
  fetchMyRegistrations: () => h.fetch(),
}));
vi.mock("@/lib/events/useRegistrationPreferences", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/events/useRegistrationPreferences")>()),
  useParticipantSmsAvailable: () => true,
  useRegistrationPreferences: () => ({ data: undefined, isFetching: false }),
}));
vi.mock("@/components/events/registration/molecules/RegistrationPayAction", () => ({
  RegistrationPayAction: () => <div data-testid="kasa" />,
}));
vi.mock("@/components/events/invoices/atoms/EventInvoiceTicketStatus", () => ({
  EventInvoiceTicketStatus: () => null,
}));
vi.mock("@/components/events/participant/slots/RegistrationCardActionsSlot", () => ({
  RegistrationCardActionsSlot: () => null,
}));
vi.mock("@/components/events/participant/slots/RegistrationCardRemindersSlot", () => ({
  RegistrationCardRemindersSlot: () => null,
}));
vi.mock("@/components/events/participant/slots/RegistrationCardFollowUpSlot", () => ({
  RegistrationCardFollowUpSlot: () => null,
}));

const { MyEventsPanel } = await import("@/components/profile/events/MyEventsPanel");
const { ParticipantTicketsPanel } = await import("@/components/profile/ParticipantTicketsPanel");

const DAY_MS = 24 * 60 * 60 * 1000;

function registration(name: string, day: number): ParticipantRegistration {
  return makeParticipantRegistration({
    registrationId: `id-${name}`,
    eventSlug: name,
    eventTitlePl: `Wydarzenie ${name}`,
    eventStartsAt: new Date(Date.now() + day * DAY_MS).toISOString(),
    eventEndsAt: null,
    status: "pending",
    paymentStatus: "unpaid",
    orderStatus: null,
    paidAt: null,
  });
}

const LIST = [registration("pierwsze", 5), registration("drugie", 10), registration("trzecie", 15)];

/**
 * Skoki PANELU w kolejności. Przy wejściu z adresu router sam przewija do
 * elementu, który już stoi na stronie (`scrollIntoView(true)`) - to jego sprawa.
 */
const scrolled: { id: string; options: unknown }[] = [];
const nativeScroll = Object.getOwnPropertyDescriptor(Element.prototype, "scrollIntoView");

/** Oba ekrany profilu pod ich prawdziwymi adresami, w pasku adresu przeglądarki. */
function open(address: string) {
  window.history.replaceState({}, "", address);
  const root = createRootRoute({ component: () => <Outlet /> });
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({
        getParentRoute: () => root,
        path: "/profile/events",
        component: MyEventsPanel,
      }),
      createRoute({
        getParentRoute: () => root,
        path: "/profile/tickets",
        component: () => <ParticipantTicketsPanel />,
      }),
    ]),
    history: createBrowserHistory(),
    defaultHashScrollIntoView: false,
  });
  return renderWithQueryClient(<RouterProvider router={router} />);
}

const cards = () => screen.findAllByRole("article");

beforeEach(async () => {
  await i18n.changeLanguage("pl");
  scrolled.length = 0;
  Object.defineProperty(Element.prototype, "scrollIntoView", {
    configurable: true,
    value(this: Element, options: unknown) {
      if (options !== true) scrolled.push({ id: this.id, options });
    },
  });
  h.fetch.mockReset();
  h.fetch.mockResolvedValue(LIST);
});
afterEach(() => {
  cleanup();
  window.history.replaceState({}, "", "/");
});
afterAll(() => {
  if (nativeScroll === undefined) Reflect.deleteProperty(Element.prototype, "scrollIntoView");
  else Object.defineProperty(Element.prototype, "scrollIntoView", nativeScroll);
});

describe("droga od „Opłać bilet” do karty zgłoszenia", () => {
  it("klik przy drugim wydarzeniu stawia fokus na JEGO karcie, z kasą", async () => {
    open("/profile/events");
    const row = (await screen.findByText("Wydarzenie drugie")).closest("li");
    if (row === null) throw new Error("test: tytuł poza wierszem listy");
    fireEvent.click(within(row).getByRole("link", { name: "Opłać bilet" }));

    // Nazwą karty jest tytuł wydarzenia - to usłyszy osoba z czytnikiem ekranu.
    const card = await screen.findByRole("article", { name: "Wydarzenie drugie" });
    await waitFor(() => expect(card).toHaveFocus());
    // happy-dom ustawia fokus na czymkolwiek; w przeglądarce karta bez `tabindex`
    // zignorowałaby go po cichu.
    expect(card).toHaveAttribute("tabindex", "-1");
    expect(within(card).getByTestId("kasa")).toBeInTheDocument();
    expect(window.location.pathname).toBe("/profile/tickets");
    // Skok, nie animacja - także bez pytania o ograniczenie ruchu.
    expect(scrolled).toEqual([
      { id: registrationCardId("id-drugie"), options: { block: "start", behavior: "instant" } },
    ]);
  });

  it("wejście z adresu czeka na odpowiedź bazy i dopiero wtedy ląduje", async () => {
    let answer: (rows: ParticipantRegistration[]) => void = () => {};
    h.fetch.mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    open(`/profile/tickets#${registrationCardId("id-trzecie")}`);
    await screen.findByRole("heading", { name: "Moje zgłoszenia" });
    expect(scrolled).toEqual([]);

    await act(async () => answer(LIST));
    expect((await cards())[2]).toHaveFocus();
    expect(scrolled.map(({ id }) => id)).toEqual([registrationCardId("id-trzecie")]);
  });

  it("odświeżenie listy nie zabiera fokusu drugi raz", async () => {
    const { queryClient } = open(`/profile/tickets#${registrationCardId("id-drugie")}`);
    await waitFor(() => expect(scrolled).toHaveLength(1));
    const [emailSwitch] = screen.getAllByRole("switch");
    emailSwitch.focus();

    // Nowy zapis na liście: dane i układ kart naprawdę się zmieniły.
    h.fetch.mockResolvedValue([registration("nowe", 1), ...LIST]);
    await act(() => queryClient.invalidateQueries());

    await waitFor(() => expect(screen.getAllByRole("article")).toHaveLength(4));
    expect(emailSwitch).toHaveFocus();
    expect(scrolled).toHaveLength(1);
  });

  it.each([
    ["bez kotwicy", ""],
    ["zgłoszenie spoza listy", `#${registrationCardId("id-cudze")}`],
    ["kotwica innej sekcji strony", "#sekcja-obok"],
  ])("%s: ekran zostaje tam, gdzie jest", async (_name, hash) => {
    const neighbour = document.createElement("div");
    neighbour.id = "sekcja-obok";
    document.body.append(neighbour);
    open(`/profile/tickets${hash}`);

    expect(await cards()).toHaveLength(3);
    expect(scrolled).toEqual([]);
    expect(document.body).toHaveFocus();
    neighbour.remove();
  });

  it("wskazana karta, która dojedzie z odświeżeniem, też zostaje znaleziona", async () => {
    h.fetch.mockResolvedValue(LIST.slice(0, 1));
    const { queryClient } = open(`/profile/tickets#${registrationCardId("id-drugie")}`);
    expect(await cards()).toHaveLength(1);
    expect(scrolled).toEqual([]);

    h.fetch.mockResolvedValue(LIST);
    await act(() => queryClient.invalidateQueries());
    await waitFor(() => expect(scrolled).toHaveLength(1));
    expect((await cards())[1]).toHaveFocus();
  });
});
