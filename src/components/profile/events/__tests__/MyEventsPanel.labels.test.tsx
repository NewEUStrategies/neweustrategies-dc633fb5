// „Moje wydarzenia” - napisy i adres kasy na PRAWDZIWYM słowniku i routerze.
//
// Sąsiedni `MyEventsPanel.test.tsx` czyta klucze i18n i atrapę odnośnika, więc
// nie widzi dwóch rzeczy, na których uczestnik się potykał: zdania „czeka na
// decyzję” przy zgłoszeniu, które czeka na jego wpłatę, oraz przycisku zapłaty,
// który nie prowadził do kasy. Drugi koniec tej drogi (karta, na której ląduje
// uczestnik) sprawdza `ParticipantTicketsPanel.anchor.test.tsx`.
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen, within } from "@testing-library/react";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";

import type { ParticipantRegistration } from "@/lib/events/participantTicketsApi";
import i18n from "@/lib/i18n";
import "@/test/i18nReal";
import { makeParticipantRegistration } from "@/test/events/participantFixtures";
import { renderWithQueryClient } from "@/test/renderWithQueryClient";

const h = vi.hoisted(() => ({ pobierz: vi.fn<() => Promise<ParticipantRegistration[]>>() }));

vi.mock("@/lib/events/participantTicketsApi", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/events/participantTicketsApi")>()),
  fetchMyRegistrations: () => h.pobierz(),
}));

const { MyEventsPanel } = await import("@/components/profile/events/MyEventsPanel");

const DOBA = 24 * 60 * 60 * 1000;
const zaIle = (ms: number): string => new Date(Date.now() + ms).toISOString();

function zapis(over: Partial<ParticipantRegistration> = {}): ParticipantRegistration {
  return makeParticipantRegistration({
    eventSlug: "kongres-cee",
    eventStartsAt: zaIle(14 * DOBA),
    eventEndsAt: zaIle(15 * DOBA),
    ...over,
  });
}

const NIEOPLACONE: Partial<ParticipantRegistration> = {
  status: "pending",
  paymentStatus: "unpaid",
  orderStatus: null,
  paidAt: null,
};

/** Miejsce z pakietu firmy - uczestnik za nie nie płaci. */
const Z_PAKIETU: Partial<ParticipantRegistration> = {
  source: "package_invitation",
  paymentStatus: "not_required",
  amountCents: null,
  orderStatus: null,
  paidAt: null,
};

/** Lista na prawdziwym routerze - zwraca jedyny wiersz. */
async function pokaz(lang: "pl" | "en", item: ParticipantRegistration): Promise<HTMLElement> {
  await i18n.changeLanguage(lang);
  h.pobierz.mockResolvedValue([item]);
  const root = createRootRoute({ component: () => <Outlet /> });
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({ getParentRoute: () => root, path: "/", component: MyEventsPanel }),
      createRoute({
        getParentRoute: () => root,
        path: "/profile/tickets",
      }),
    ]),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  renderWithQueryClient(<RouterProvider router={router} />);
  return screen.findByRole("listitem");
}

/** Wszystkie napisy stanu i płatności, które wiersz mógłby pokazać. */
function wszystkieEtykiety(lang: "pl" | "en"): string[] {
  return ["status", "payment"].flatMap((branch) =>
    Object.values<string>(i18n.getResource(lang, "translation", `myEvents.${branch}`)),
  );
}

beforeEach(() => {
  cleanup();
  vi.clearAllMocks();
});
afterAll(async () => {
  await i18n.changeLanguage("pl");
});

describe("MyEventsPanel - napisy, które widzi uczestnik", () => {
  const WIERSZE: ReadonlyArray<
    readonly [Partial<ParticipantRegistration>, readonly string[], readonly string[]]
  > = [
    [NIEOPLACONE, ["Czeka na opłatę"], ["Awaiting payment"]],
    [{ status: "pending" }, ["Czeka na decyzję", "Opłacone"], ["Awaiting decision", "Paid"]],
    [
      { ...NIEOPLACONE, status: "approved" },
      ["Potwierdzone", "Nieopłacone"],
      ["Confirmed", "Unpaid"],
    ],
    [
      { ...NIEOPLACONE, status: "waitlist" },
      ["Lista rezerwowa", "Nieopłacone"],
      ["Waiting list", "Unpaid"],
    ],
    [
      { ...NIEOPLACONE, status: "draft" },
      ["Zgłoszenie nieukończone", "Nieopłacone"],
      ["Registration not finished", "Unpaid"],
    ],
    [
      { status: "attended", paymentStatus: "not_required", amountCents: null },
      ["Obecność odnotowana", "Bezpłatne"],
      ["Attendance recorded", "Free"],
    ],
    [
      { status: "no_show", amountCents: null, paymentShared: true },
      ["Nieobecność odnotowana", "Opłacone przez osobę zapisującą grupę"],
      ["Absence recorded", "Paid by the person who registered the group"],
    ],
    [{ ...NIEOPLACONE, status: "rejected" }, ["Odrzucone"], ["Rejected"]],
    [
      { status: "cancelled", paymentStatus: "refunded" },
      ["Anulowane", "Zwrócone"],
      ["Cancelled", "Refunded"],
    ],
    [{ ...NIEOPLACONE, eventStatus: "cancelled" }, ["Wydarzenie odwołane"], ["Event cancelled"]],
    [
      {
        status: "cancelled",
        cancelledAt: zaIle(-DOBA),
        eventStatus: "cancelled",
        closedByEvent: true,
      },
      ["Wydarzenie odwołane", "Opłacone"],
      ["Event cancelled", "Paid"],
    ],
    [
      { ...NIEOPLACONE, eventStartsAt: zaIle(-DOBA / 24), eventEndsAt: zaIle(DOBA) },
      ["Nieopłacone przed rozpoczęciem"],
      ["Not paid before the event started"],
    ],
    [
      { ...Z_PAKIETU, status: "pending" },
      ["Czeka na opłacenie pakietu przez firmę", "W pakiecie firmy"],
      ["Waiting for the company to pay for the package", "Included in a company package"],
    ],
    [
      Z_PAKIETU,
      ["Potwierdzone", "W pakiecie firmy"],
      ["Confirmed", "Included in a company package"],
    ],
    [
      { paymentStatus: "partially_refunded" },
      ["Potwierdzone", "Zwrot częściowy"],
      ["Confirmed", "Partially refunded"],
    ],
    [
      { status: "archived", paymentStatus: null, amountCents: null },
      ["Status nieznany"],
      ["Status unknown"],
    ],
  ];

  it.each(WIERSZE)("%o", async (over, pl, en) => {
    for (const [lang, napisy] of [
      ["pl", pl],
      ["en", en],
    ] as const) {
      const wiersz = await pokaz(lang, zapis(over));
      // Komplet plakietek wiersza: wymagane stoją, a żadna inna z obu słowników nie.
      expect(wszystkieEtykiety(lang).filter((napis) => within(wiersz).queryByText(napis))).toEqual(
        napisy,
      );
      cleanup();
    }
  });
});

describe("MyEventsPanel - dokąd prowadzi „Opłać bilet”", () => {
  it.each([
    ["pl", "Opłać bilet"],
    ["en", "Pay for ticket"],
  ] as const)("%s: karta TEGO zgłoszenia na „Moich zgłoszeniach”", async (lang, napis) => {
    // Panel wydarzenia (`/events/<slug>/me`) stoi za progiem członkostwa: osoba
    // z wygasłym członkostwem dostawała cennik zamiast kasy.
    const wiersz = await pokaz(lang, zapis({ ...NIEOPLACONE, registrationId: "r-7" }));
    expect(within(wiersz).getByRole("link", { name: napis }).getAttribute("href")).toBe(
      "/profile/tickets#registration-r-7",
    );
  });
});
