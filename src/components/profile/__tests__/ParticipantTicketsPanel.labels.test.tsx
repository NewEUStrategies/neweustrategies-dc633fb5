// „Moje zgłoszenia” - napisy stanu i płatności na PRAWDZIWYM słowniku.
//
// Sąsiedni `ParticipantTicketsPanel.test.tsx` czyta klucze i18n. Tu dowodem jest
// zdanie, które widzi uczestnik w obu językach: zgłoszenie czekające na wpłatę
// nie mówi „czeka na decyzję”, bilet opłacony bez zamówienia nie jest
// „bezpłatny”, a stany po wydarzeniu nie są „nieznane”.
//
// Atrapą są sieć, kasa i gniazda karty - mają własne testy.
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen, within } from "@testing-library/react";

import type { ParticipantRegistration } from "@/lib/events/participantTicketsApi";
import i18n from "@/lib/i18n";
import "@/test/i18nReal";
import { makeParticipantRegistration } from "@/test/events/participantFixtures";
import { renderWithQueryClient } from "@/test/renderWithQueryClient";

const h = vi.hoisted(() => ({ fetch: vi.fn<() => Promise<ParticipantRegistration[]>>() }));

vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  Link: (await import("@/test/routerLinkStub")).RouterLinkStub,
}));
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

const { ParticipantTicketsPanel } = await import("@/components/profile/ParticipantTicketsPanel");

const DAY_MS = 24 * 60 * 60 * 1000;
const fromNow = (ms: number): string => new Date(Date.now() + ms).toISOString();

const UNPAID: Partial<ParticipantRegistration> = {
  status: "pending",
  paymentStatus: "unpaid",
  orderStatus: null,
  paidAt: null,
};

/** Opłacone zgłoszenie zamknięte razem z odwołanym wydarzeniem. */
const EVENT_CLOSED: Partial<ParticipantRegistration> = {
  eventStatus: "cancelled",
  closedByEvent: true,
};

/** Miejsce z pakietu firmy - uczestnik za nie nie płaci. */
const COMPANY: Partial<ParticipantRegistration> = {
  source: "package_invitation",
  paymentStatus: "not_required",
  amountCents: null,
  orderStatus: null,
  paidAt: null,
};

/** Napisy stanu i płatności, które mogą stanąć w nagłówku karty. */
function allLabels(lang: "pl" | "en"): string[] {
  return ["status", "payment"].flatMap((branch) =>
    Object.values<string>(i18n.getResource(lang, "translation", `participantTickets.${branch}`)),
  );
}

/** Karta jednego zgłoszenia - zwraca jej nagłówek (tytuł i plakietki). */
async function header(
  lang: "pl" | "en",
  over: Partial<ParticipantRegistration>,
): Promise<HTMLElement> {
  await i18n.changeLanguage(lang);
  h.fetch.mockResolvedValue([
    makeParticipantRegistration({
      eventStartsAt: fromNow(30 * DAY_MS),
      eventEndsAt: null,
      ...over,
    }),
  ]);
  renderWithQueryClient(<ParticipantTicketsPanel hideHeader />);
  const found = (await screen.findByRole("article")).querySelector("header");
  if (found === null) throw new Error("test: karta bez nagłówka");
  return found;
}

beforeEach(() => {
  cleanup();
  vi.clearAllMocks();
});
afterAll(async () => {
  await i18n.changeLanguage("pl");
});

describe("ParticipantTicketsPanel - napisy, które widzi uczestnik", () => {
  const CARDS: ReadonlyArray<
    readonly [
      Partial<ParticipantRegistration>,
      readonly string[],
      readonly string[],
      "kasa" | "bez kasy",
    ]
  > = [
    [UNPAID, ["Czeka na opłatę"], ["Awaiting payment"], "kasa"],
    [
      { ...UNPAID, status: "draft" },
      ["Zgłoszenie nieukończone", "Nieopłacone"],
      ["Registration not finished", "Unpaid"],
      "kasa",
    ],
    [
      { ...UNPAID, status: "waitlist" },
      ["Lista rezerwowa", "Nieopłacone"],
      ["Waiting list", "Unpaid"],
      "kasa",
    ],
    [
      { ...UNPAID, status: "approved" },
      ["Potwierdzone", "Nieopłacone"],
      ["Confirmed", "Unpaid"],
      "kasa",
    ],
    [
      { status: "pending" },
      ["Czeka na decyzję", "Opłacone"],
      ["Awaiting decision", "Paid"],
      "bez kasy",
    ],
    [
      { amountCents: null, orderStatus: null },
      ["Potwierdzone", "Opłacone"],
      ["Confirmed", "Paid"],
      "bez kasy",
    ],
    [
      { amountCents: null, paymentShared: true },
      ["Potwierdzone", "Opłacone przez osobę zapisującą grupę"],
      ["Confirmed", "Paid by the person who registered the group"],
      "bez kasy",
    ],
    [
      { status: "attended", paymentStatus: "not_required", amountCents: null },
      ["Obecność odnotowana", "Bezpłatne"],
      ["Attendance recorded", "Free"],
      "bez kasy",
    ],
    [
      { status: "no_show", refundedCents: 3000 },
      ["Nieobecność odnotowana", "Zwrot częściowy"],
      ["Absence recorded", "Partially refunded"],
      "bez kasy",
    ],
    [
      { ...UNPAID, eventStatus: "draft" },
      ["Płatność wstrzymana przez organizatora"],
      ["Payment paused by the organiser"],
      "bez kasy",
    ],
    [{ ...UNPAID, status: "rejected" }, ["Odrzucone"], ["Rejected"], "bez kasy"],
    [
      { status: "cancelled", paymentStatus: "refunded" },
      ["Anulowane", "Zwrócone"],
      ["Cancelled", "Refunded"],
      "bez kasy",
    ],
    [
      { ...UNPAID, eventStatus: "cancelled" },
      ["Wydarzenie odwołane"],
      ["Event cancelled"],
      "bez kasy",
    ],
    [
      { status: "cancelled", cancelledAt: fromNow(-DAY_MS), ...EVENT_CLOSED },
      ["Wydarzenie odwołane", "Opłacone"],
      ["Event cancelled", "Paid"],
      "bez kasy",
    ],
    [
      { ...UNPAID, eventStartsAt: fromNow(-DAY_MS / 24), eventEndsAt: fromNow(DAY_MS) },
      ["Nieopłacone przed rozpoczęciem"],
      ["Not paid before the event started"],
      "bez kasy",
    ],
    [
      { ...UNPAID, eventStartsAt: fromNow(-30 * DAY_MS) },
      ["Nieopłacone przed rozpoczęciem"],
      ["Not paid before the event started"],
      "bez kasy",
    ],
    [
      { ...UNPAID, status: "attended" },
      ["Obecność odnotowana", "Nieopłacone"],
      ["Attendance recorded", "Unpaid"],
      "kasa",
    ],
    [
      { ...COMPANY, status: "pending" },
      ["Czeka na opłacenie pakietu przez firmę", "W pakiecie firmy"],
      ["Waiting for the company to pay for the package", "Included in a company package"],
      "bez kasy",
    ],
    [
      COMPANY,
      ["Potwierdzone", "W pakiecie firmy"],
      ["Confirmed", "Included in a company package"],
      "bez kasy",
    ],
    [{ status: "archived", paymentStatus: null }, ["Nieznany"], ["Unknown"], "bez kasy"],
  ];

  it.each(CARDS)("%o", async (over, pl, en, checkout) => {
    for (const [lang, expected] of [
      ["pl", pl],
      ["en", en],
    ] as const) {
      const card = await header(lang, over);
      // Komplet: te napisy stoją w nagłówku karty, a żaden inny ze słownika nie.
      const shown = allLabels(lang).filter((text) => within(card).queryByText(text) !== null);
      expect(shown).toEqual(expected);
      // Plakietka bez napisu pokazałaby nazwę klucza, której w słowniku nie ma.
      expect(card.textContent).not.toContain("participantTickets.");
      expect(screen.queryAllByTestId("kasa")).toHaveLength(checkout === "kasa" ? 1 : 0);
      cleanup();
    }
  });

  it.each([
    ["pl", "Organizator odwołał to wydarzenie."],
    ["en", "The organiser cancelled this event."],
  ] as const)("%s: powód przy odwołanym wydarzeniu", async (lang, sentence) => {
    await header(lang, { ...UNPAID, eventStatus: "cancelled" });
    expect(screen.getByText(sentence)).toBeInTheDocument();
    cleanup();
    // To samo zdanie czyta osoba, która zapłaciła i której zgłoszenie baza
    // zamknęła razem z wydarzeniem.
    await header(lang, { status: "cancelled", cancelledAt: fromNow(-DAY_MS), ...EVENT_CLOSED });
    expect(screen.getByText(sentence)).toBeInTheDocument();
  });

  it.each([
    ["pl", "Płatność zwrócona w całości.", "Potwierdzone"],
    ["en", "Payment fully refunded.", "Confirmed"],
  ] as const)(
    "%s: osoba przyjęta ponownie po zwrocie nie czyta, że straciła miejsce",
    async (lang, sentence, status) => {
      const card = await header(lang, { paymentStatus: "refunded", refundedCents: 10_000 });
      expect(within(card).getByText(status)).toBeInTheDocument();
      expect(screen.getByText(sentence)).toBeInTheDocument();
    },
  );

  it.each([
    ["pl", "Zwrócono część kwoty."],
    ["en", "Part of the amount was refunded."],
  ] as const)("%s: częściowy zwrot przy odrzuconym zgłoszeniu", async (lang, sentence) => {
    await header(lang, { status: "rejected", paymentStatus: "partially_refunded" });
    expect(screen.getByText(sentence)).toBeInTheDocument();
  });
});
