// Stan zgłoszenia i płatności w słowniku uczestnika.
//
// CO TEN PLIK DOWODZI:
//
//  1. `pending` + `unpaid` to „czeka na opłatę". „Czeka na decyzję" przy
//     zgłoszeniu, na które kasa przyjmuje wpłatę, każe czekać na organizatora,
//     który sam czeka na pieniądze.
//  2. BEZPŁATNE JEST WYŁĄCZNIE `not_required` BEZ PAKIETU FIRMY. Pusta kwota
//     zdarza się przy biletach opłaconych z puli planu, przez organizatora
//     i przez grupę, a za miejsce z pakietu płaci firma.
//  3. „ZAPŁAĆ" TYLKO WTEDY, GDY KASA PRZYJMIE WPŁATĘ - z granicami czasu, stanu
//     zgłoszenia i odwołania wydarzenia, tak jak odmawia baza.
//  4. ODWOŁANIE WYDARZENIA TO NIE REZYGNACJA. Baza zamyka opłacone zgłoszenia
//     tym samym `cancelled`, więc rozróżnia je osobne pole, także w powodzie.
//  5. PO STARCIE NIKT NIE „CZEKA NA OPŁATĘ", bo kasa już jej nie przyjmie.
//  6. KAŻDY KLUCZ MA NAPIS W OBU SŁOWNIKACH I OBU JĘZYKACH. Brak napisu
//     pokazałby uczestnikowi surowy klucz zamiast stanu zapisu.
import { describe, expect, it } from "vitest";

import {
  canPay,
  isActiveRegistration,
  paymentBadgeKey,
  paymentStateKey,
  registrationCardId,
  registrationLabelKey,
  registrationReasonKey,
  registrationStateKey,
  type PaymentStateKey,
  type RegistrationLabelKey,
  type RegistrationReasonKey,
  type RegistrationStateKey,
} from "@/lib/events/registrationState";
import type { ParticipantRegistration } from "@/lib/events/participantTicketsApi";
import { ensureI18n as ensureCartI18n } from "@/lib/i18n-cart";
import { ensureI18n as ensureTicketsI18n } from "@/lib/i18n-participant-tickets";
import { makeParticipantRegistration } from "@/test/events/participantFixtures";
import i18n from "@/lib/i18n";

ensureCartI18n();
ensureTicketsI18n();

type Over = Partial<ParticipantRegistration>;

const make = makeParticipantRegistration;
const CANCELLED_AT = "2030-05-20T10:00:00.000Z";

/** Świeże zgłoszenie, które da się opłacić - punkt wyjścia dla `canPay`. */
const UNPAID: Over = {
  status: "pending",
  paymentStatus: "unpaid",
  paidAt: null,
  orderStatus: null,
};

/** Miejsce z pakietu firmy: zapis bez opłaty, bo rozlicza go zamówienie firmy. */
const COMPANY: Over = {
  source: "package_invitation",
  paymentStatus: "not_required",
  amountCents: null,
  orderStatus: null,
  paidAt: null,
};

/** Opłacone zgłoszenie zamknięte przez bazę razem z całym wydarzeniem. */
const CLOSED_BY_EVENT: Over = {
  status: "cancelled",
  cancelledAt: CANCELLED_AT,
  eventStatus: "cancelled",
  closedByEvent: true,
};

/** Wydarzenie z fabryki: 10 czerwca 2030, 8:00-16:00 UTC. */
const BEFORE = new Date("2030-06-01T00:00:00.000Z");
const DURING = new Date("2030-06-10T12:00:00.000Z");
const AFTER = new Date("2030-06-12T00:00:00.000Z");

describe("registrationStateKey", () => {
  const cases: ReadonlyArray<readonly [string, Over, RegistrationStateKey]> = [
    ["szkic", { status: "draft" }, "draft"],
    ["szkic nieopłacony", { status: "draft", paymentStatus: "unpaid" }, "draft"],
    ["pending + unpaid", { status: "pending", paymentStatus: "unpaid" }, "awaitingPayment"],
    ["pending + paid", { status: "pending", paymentStatus: "paid" }, "pending"],
    ["pending + not_required", { status: "pending", paymentStatus: "not_required" }, "pending"],
    ["pending bez stanu płatności", { status: "pending", paymentStatus: null }, "pending"],
    ["pending z pakietu firmy", { ...COMPANY, status: "pending" }, "awaitingCompany"],
    [
      "pending z pakietu, który opłaca uczestnik",
      { ...UNPAID, source: COMPANY.source },
      "awaitingPayment",
    ],
    [
      "pending dopisany przez organizatora",
      { ...COMPANY, status: "pending", source: "organizer" },
      "pending",
    ],
    ["pending bez znanego źródła", { ...COMPANY, status: "pending", source: null }, "pending"],
    ["przyjęte z pakietu firmy", { ...COMPANY, status: "approved" }, "approved"],
    ["lista rezerwowa", { status: "waitlist" }, "waitlist"],
    ["lista rezerwowa, nieopłacona", { status: "waitlist", paymentStatus: "unpaid" }, "waitlist"],
    ["przyjęte", { status: "approved" }, "approved"],
    ["przyjęte, nieopłacone", { status: "approved", paymentStatus: "unpaid" }, "approved"],
    ["obecność", { status: "attended" }, "attended"],
    ["nieobecność", { status: "no_show" }, "noShow"],
    ["odrzucone", { status: "rejected" }, "rejected"],
    ["odrzucone, nieopłacone", { status: "rejected", paymentStatus: "unpaid" }, "rejected"],
    ["anulowane", { status: "cancelled", cancelledAt: CANCELLED_AT }, "cancelled"],
    ["anulowane bez daty", { status: "cancelled" }, "cancelled"],
    ["data anulowania przy innym stanie", { cancelledAt: CANCELLED_AT }, "cancelled"],
    ["odrzucone z datą anulowania", { status: "rejected", cancelledAt: CANCELLED_AT }, "rejected"],
    ["stan spoza słownika", { status: "archived" }, "unknown"],
  ];
  it.each(cases)("%s", (_name, over, expected) => {
    expect(registrationStateKey(make(over))).toBe(expected);
    // Starsza baza nie zna stanu wydarzenia - etykieta zapisu się nie zmienia.
    expect(registrationStateKey(make({ ...over, eventStatus: null }))).toBe(expected);
  });

  it.each(["draft", "pending", "waitlist", "approved", "attended", "no_show", "archived"])(
    "odwołane wydarzenie: żywe zgłoszenie „%s” mówi o odwołaniu, nie o swoim stanie",
    (status) => {
      expect(registrationStateKey(make({ status, eventStatus: "cancelled" }))).toBe(
        "eventCancelled",
      );
    },
  );

  it("opłacone zgłoszenie zamknięte razem z wydarzeniem mówi o wydarzeniu, nie o osobie", () => {
    expect(registrationStateKey(make(CLOSED_BY_EVENT))).toBe("eventCancelled");
    // Bez znacznika (starsza baza) wiersz wygląda jak rezygnacja i tak zostaje.
    expect(registrationStateKey(make({ ...CLOSED_BY_EVENT, closedByEvent: false }))).toBe(
      "cancelled",
    );
  });

  it("odwołane wydarzenie nie zasłania odmowy ani osobistej rezygnacji", () => {
    const eventStatus = "cancelled";
    expect(registrationStateKey(make({ status: "rejected", eventStatus }))).toBe("rejected");
    expect(registrationStateKey(make({ status: "cancelled", eventStatus }))).toBe("cancelled");
    expect(registrationStateKey(make({ cancelledAt: CANCELLED_AT, eventStatus }))).toBe(
      "cancelled",
    );
  });
});

describe("registrationLabelKey", () => {
  const MOMENTS = [
    ["przed startem", BEFORE],
    ["w trakcie", DURING],
    ["po wydarzeniu", AFTER],
  ] as const;

  it("„czeka na opłatę” kończy się ze startem wydarzenia, tak jak kasa", () => {
    const item = make(UNPAID);
    expect(MOMENTS.map(([, now]) => registrationLabelKey(item, now))).toEqual([
      "awaitingPayment",
      "paymentClosed",
      "paymentClosed",
    ]);
    // Napis i przycisk zmieniają się w tej samej chwili.
    for (const now of [
      BEFORE,
      new Date("2030-06-10T07:59:59.000Z"),
      new Date("2030-06-10T08:00:01.000Z"),
      DURING,
      AFTER,
    ]) {
      expect(registrationLabelKey(item, now) === "awaitingPayment").toBe(canPay(item, now));
    }
    // Sam stan zgłoszenia nie zna czasu - na nim stoją menu konta i portfel.
    expect(registrationStateKey(item)).toBe("awaitingPayment");
  });

  it("wydarzenie cofnięte do szkicu wstrzymuje opłatę, zamiast o nią prosić", () => {
    const item = make({ ...UNPAID, eventStatus: "draft" });
    // Po starcie wygrywa to, co ostateczne: organizator już tej wpłaty nie wznowi.
    expect(MOMENTS.map(([, now]) => registrationLabelKey(item, now))).toEqual([
      "paymentPaused",
      "paymentClosed",
      "paymentClosed",
    ]);
    // Starsza baza nie podaje stanu wydarzenia, więc nie wolno mówić o wstrzymaniu.
    expect(registrationLabelKey(make({ ...UNPAID, eventStatus: null }), BEFORE)).toBe(
      "awaitingPayment",
    );
  });

  it("wydarzenie bez terminu nadal czeka na opłatę", () => {
    expect(registrationLabelKey(make({ ...UNPAID, eventStartsAt: null }), AFTER)).toBe(
      "awaitingPayment",
    );
  });

  it.each(MOMENTS)("%s: pozostałe stany nazywają się tak samo", (_name, now) => {
    const others: Over[] = [
      { status: "pending" },
      { ...COMPANY, status: "pending" },
      { ...UNPAID, status: "approved" },
      { ...UNPAID, status: "waitlist" },
      { status: "attended" },
      { ...UNPAID, status: "rejected" },
      { ...UNPAID, eventStatus: "cancelled" },
      CLOSED_BY_EVENT,
    ];
    for (const over of others) {
      const item = make(over);
      expect(registrationLabelKey(item, now)).toBe(registrationStateKey(item));
    }
  });
});

describe("paymentStateKey", () => {
  const cases: ReadonlyArray<readonly [string, Over, PaymentStateKey | null]> = [
    ["bez opłaty", { paymentStatus: "not_required", amountCents: null }, "free"],
    ["bez opłaty, kwota zero", { paymentStatus: "not_required", amountCents: 0 }, "free"],
    ["miejsce z pakietu firmy", COMPANY, "companyPackage"],
    ["miejsce od organizatora", { ...COMPANY, source: "organizer" }, "free"],
    ["bez opłaty, źródło nieznane", { ...COMPANY, source: null }, "free"],
    ["z pakietu, ale opłacone przez uczestnika", { source: COMPANY.source }, "paid"],
    ["opłacone zamówieniem", { paymentStatus: "paid" }, "paid"],
    [
      "opłacone przez organizatora albo z puli planu (brak zamówienia)",
      { paymentStatus: "paid", amountCents: null, orderStatus: null },
      "paid",
    ],
    ["zamówienie za zero (kod 100%)", { paymentStatus: "paid", amountCents: 0 }, "paid"],
    [
      "gość opłacony przez prowadzącego grupę",
      { paymentStatus: "paid", amountCents: null, orderStatus: null, paymentShared: true },
      "paidByGroup",
    ],
    ["nieopłacone z ceną", { ...UNPAID }, "unpaid"],
    ["nieopłacone bez kwoty", { ...UNPAID, amountCents: null }, "unpaid"],
    ["nieopłacone z kwotą zero", { ...UNPAID, amountCents: 0 }, "unpaid"],
    ["zwrócone wg stanu", { paymentStatus: "refunded", amountCents: null }, "refunded"],
    [
      "gość grupy ze zwrotem",
      { paymentStatus: "refunded", amountCents: null, paymentShared: true },
      "refunded",
    ],
    [
      "zwrot całej kwoty, stan jeszcze „paid”",
      { paymentStatus: "paid", amountCents: 12000, refundedCents: 12000 },
      "refunded",
    ],
    [
      "zwrot całej kwoty, stan „partially_refunded”",
      { paymentStatus: "partially_refunded", amountCents: 12000, refundedCents: 12000 },
      "refunded",
    ],
    [
      "zwrot części wg stanu",
      { paymentStatus: "partially_refunded", amountCents: null },
      "partiallyRefunded",
    ],
    [
      "zwrot części wg kwot",
      { paymentStatus: "paid", amountCents: 12000, refundedCents: 3000 },
      "partiallyRefunded",
    ],
    [
      "zwrot przy zamówieniu za zero nie jest zwrotem całości",
      { paymentStatus: "paid", amountCents: 0, refundedCents: 100 },
      "partiallyRefunded",
    ],
    ["brak stanu płatności", { paymentStatus: null, amountCents: null }, null],
    ["stan spoza słownika", { paymentStatus: "disputed" }, null],
  ];
  it.each(cases)("%s", (_name, over, expected) => {
    expect(paymentStateKey(make(over))).toBe(expected);
  });
});

describe("paymentBadgeKey", () => {
  it("„czeka na opłatę” nie dostaje drugiej plakietki „nieopłacone”", () => {
    expect(paymentBadgeKey(make(UNPAID))).toBeNull();
  });

  it("przy innym stanie zgłoszenia brak opłaty zostaje nazwany", () => {
    expect(paymentBadgeKey(make({ ...UNPAID, status: "approved" }))).toBe("unpaid");
    expect(paymentBadgeKey(make({ ...UNPAID, status: "waitlist" }))).toBe("unpaid");
  });

  it.each([
    ["odrzucone", { status: "rejected" }],
    ["anulowane", { status: "cancelled" }],
    ["wydarzenie odwołane", { eventStatus: "cancelled" }],
  ] as const)("%s: płatność widać tylko wtedy, gdy pieniądze wpłynęły", (_name, closed) => {
    expect(paymentBadgeKey(make({ ...UNPAID, ...closed }))).toBeNull();
    expect(
      paymentBadgeKey(make({ paymentStatus: "not_required", amountCents: null, ...closed })),
    ).toBeNull();
    // Za miejsce z pakietu uczestnik nie płacił, więc nie ma o czym mówić.
    expect(paymentBadgeKey(make({ ...COMPANY, ...closed }))).toBeNull();
    expect(paymentBadgeKey(make({ paymentStatus: "paid", ...closed }))).toBe("paid");
    expect(paymentBadgeKey(make({ paymentStatus: "refunded", ...closed }))).toBe("refunded");
  });

  it("miejsce z pakietu firmy ma swoją plakietkę, dopóki zgłoszenie jest czynne", () => {
    for (const status of ["pending", "approved", "attended", "no_show"]) {
      expect(paymentBadgeKey(make({ ...COMPANY, status }))).toBe("companyPackage");
    }
  });

  it("zamknięte razem z wydarzeniem nadal mówi, że pieniądze wpłynęły", () => {
    expect(paymentBadgeKey(make(CLOSED_BY_EVENT))).toBe("paid");
  });

  it("inne płatności przechodzą bez zmian, także brak wiedzy", () => {
    expect(paymentBadgeKey(make({ status: "pending" }))).toBe("paid");
    expect(paymentBadgeKey(make({ ...UNPAID, refundedCents: 12000 }))).toBe("refunded");
    expect(paymentBadgeKey(make({ paymentStatus: null }))).toBeNull();
  });
});

describe("canPay", () => {
  const cases: ReadonlyArray<readonly [string, Over, boolean]> = [
    ["szkic", { status: "draft" }, true],
    ["czeka na opłatę", {}, true],
    ["przyjęte przez organizatora przed wpłatą", { status: "approved" }, true],
    ["lista rezerwowa (kasa sprawdzi wolne miejsce)", { status: "waitlist" }, true],
    ["starsza baza bez stanu wydarzenia", { eventStatus: null }, true],
    ["brak kwoty", { amountCents: null }, true],
    ["po nieudanej płatności", { orderStatus: "failed" }, true],
    ["odrzucone", { status: "rejected" }, false],
    ["anulowane", { status: "cancelled", cancelledAt: CANCELLED_AT }, false],
    ["data anulowania przy otwartym stanie", { cancelledAt: CANCELLED_AT }, false],
    ["obecność odnotowana przed startem", { status: "attended" }, true],
    ["nieobecność odnotowana przed startem", { status: "no_show" }, true],
    ["zamknięte razem z wydarzeniem", { ...CLOSED_BY_EVENT, paymentStatus: "unpaid" }, false],
    ["miejsce z pakietu firmy", { ...COMPANY }, false],
    ["stan spoza słownika", { status: "archived" }, false],
    ["opłacone", { paymentStatus: "paid" }, false],
    ["bez opłaty", { paymentStatus: "not_required" }, false],
    ["zwrócone", { paymentStatus: "refunded" }, false],
    ["zwrócone częściowo", { paymentStatus: "partially_refunded" }, false],
    ["brak stanu płatności", { paymentStatus: null }, false],
    ["wydarzenie odwołane", { eventStatus: "cancelled" }, false],
    ["wydarzenie cofnięte do szkicu", { eventStatus: "draft" }, false],
    ["starsza baza bez wydarzenia", { eventId: null }, false],
    ["brak wejściówki", { ticketTypeId: null }, false],
  ];
  it.each(cases)("%s -> %s", (_name, over, expected) => {
    expect(canPay(make({ ...UNPAID, ...over }), BEFORE)).toBe(expected);
  });

  it("granicą jest start wydarzenia: w trakcie i po nim kasa odmawia", () => {
    const item = make(UNPAID);
    expect(canPay(item, new Date("2030-06-10T07:59:59.000Z"))).toBe(true);
    expect(canPay(item, new Date("2030-06-10T08:00:01.000Z"))).toBe(false);
    expect(canPay(item, DURING)).toBe(false);
    expect(canPay(item, AFTER)).toBe(false);
  });
});

describe("isActiveRegistration", () => {
  it.each(["draft", "pending", "waitlist", "approved", "attended", "no_show"])(
    "„%s” prowadzi na wydarzenie, dopóki nie zostało odwołane",
    (status) => {
      expect(isActiveRegistration(make({ status }))).toBe(true);
      expect(isActiveRegistration(make({ status, eventStatus: null }))).toBe(true);
      expect(isActiveRegistration(make({ status, eventStatus: "cancelled" }))).toBe(false);
      expect(isActiveRegistration(make({ status, cancelledAt: CANCELLED_AT }))).toBe(false);
    },
  );

  it.each(["rejected", "cancelled"])("„%s” nie prowadzi już nigdzie", (status) => {
    expect(isActiveRegistration(make({ status }))).toBe(false);
  });
});

describe("registrationReasonKey", () => {
  const CLOSED: Over = { status: "cancelled", cancelledAt: CANCELLED_AT };
  const STATUSES = {
    pending: { status: "pending" },
    approved: { status: "approved" },
    attended: { status: "attended" },
    rejected: { status: "rejected" },
    rezygnacja: CLOSED,
    "rezygnacja przed odwołaniem wydarzenia": { ...CLOSED, eventStatus: "cancelled" },
    "zamknięte z wydarzeniem": CLOSED_BY_EVENT,
    "obecność na odwołanym": { status: "attended", eventStatus: "cancelled" },
  } satisfies Record<string, Over>;
  // Gość grupy: baza podaje stan zwrotu, ale nie kwoty cudzego zamówienia.
  const PAYMENTS = {
    unpaid: { paymentStatus: "unpaid" },
    not_required: { paymentStatus: "not_required", amountCents: null },
    paid: { paymentStatus: "paid" },
    partially_refunded: {
      paymentStatus: "partially_refunded",
      amountCents: null,
      paymentShared: true,
    },
    refunded: { paymentStatus: "refunded", amountCents: null, paymentShared: true },
  } satisfies Record<string, Over>;

  type PaymentName = keyof typeof PAYMENTS;
  const ORDER: readonly PaymentName[] = [
    "unpaid",
    "not_required",
    "paid",
    "partially_refunded",
    "refunded",
  ];
  const TABLE: Record<keyof typeof STATUSES, readonly RegistrationReasonKey[]> = {
    pending: ["none", "none", "none", "partial", "refunded"],
    approved: ["none", "none", "none", "partial", "refunded"],
    attended: ["none", "none", "none", "partial", "refunded"],
    rejected: ["none", "none", "none", "partialClosed", "refunded"],
    rezygnacja: ["cancelled", "cancelled", "cancelled", "cancelled", "cancelled"],
    "rezygnacja przed odwołaniem wydarzenia": [
      "cancelled",
      "cancelled",
      "cancelled",
      "cancelled",
      "cancelled",
    ],
    "zamknięte z wydarzeniem": [
      "eventCancelled",
      "eventCancelled",
      "eventCancelled",
      "eventCancelled",
      "refunded",
    ],
    "obecność na odwołanym": [
      "eventCancelled",
      "eventCancelled",
      "eventCancelled",
      "eventCancelled",
      "refunded",
    ],
  };
  const ROWS = (Object.keys(STATUSES) as (keyof typeof STATUSES)[]).flatMap((status) =>
    ORDER.map((payment, index) => [status, payment, TABLE[status][index]] as const),
  );

  it.each(ROWS)("%s x %s -> %s", (status, payment, expected) => {
    expect(registrationReasonKey(make({ ...PAYMENTS[payment], ...STATUSES[status] }))).toBe(
      expected,
    );
  });

  it("zwrot części rozpoznany po kwotach rządzi się tą samą regułą", () => {
    const partial: Over = { amountCents: 12000, refundedCents: 3000 };
    expect(registrationReasonKey(make(partial))).toBe("partial");
    expect(registrationReasonKey(make({ ...partial, status: "rejected" }))).toBe("partialClosed");
    expect(registrationReasonKey(make({ ...partial, ...CLOSED_BY_EVENT }))).toBe("eventCancelled");
    expect(
      registrationReasonKey(make({ ...CLOSED_BY_EVENT, amountCents: 12000, refundedCents: 12000 })),
    ).toBe("refunded");
  });
});

describe("registrationCardId", () => {
  it("każde zgłoszenie ma własną kotwicę, bezpieczną w adresie", () => {
    const id = registrationCardId("a2222222-2222-4222-8222-222222222222");
    expect(id).toBe("registration-a2222222-2222-4222-8222-222222222222");
    expect(encodeURIComponent(id)).toBe(id);
  });
});

describe("napisy stanów w słownikach", () => {
  // `Record` po unii: nowy klucz bez wpisu tutaj nie przejdzie kontroli typów.
  const STATES: Record<RegistrationLabelKey, true> = {
    eventCancelled: true,
    draft: true,
    awaitingPayment: true,
    paymentClosed: true,
    paymentPaused: true,
    awaitingCompany: true,
    pending: true,
    waitlist: true,
    approved: true,
    attended: true,
    noShow: true,
    rejected: true,
    cancelled: true,
    unknown: true,
  };
  const PAYMENTS: Record<PaymentStateKey, true> = {
    free: true,
    companyPackage: true,
    paid: true,
    paidByGroup: true,
    unpaid: true,
    refunded: true,
    partiallyRefunded: true,
  };
  // Powód mówi tylko karta zgłoszenia - wiersz listy go nie ma.
  const REASONS: Record<RegistrationReasonKey, true> = {
    cancelled: true,
    eventCancelled: true,
    refunded: true,
    partial: true,
    partialClosed: true,
    none: true,
  };
  const KEYS = [
    ...["myEvents", "participantTickets"].flatMap((root) => [
      ...Object.keys(STATES).map((key) => `${root}.status.${key}`),
      ...Object.keys(PAYMENTS).map((key) => `${root}.payment.${key}`),
    ]),
    ...Object.keys(REASONS).map((key) => `participantTickets.reason.${key}`),
  ];

  it.each(KEYS)("%s ma napis po polsku i po angielsku", (key) => {
    // `getResource` nie cofa się do drugiego języka, więc brak wpisu go nie udaje.
    const pl: unknown = i18n.getResource("pl", "translation", key);
    const en: unknown = i18n.getResource("en", "translation", key);
    expect(pl).toEqual(expect.stringMatching(/\S/));
    expect(en).toEqual(expect.stringMatching(/\S/));
    expect(en).not.toBe(pl);
  });

  it("o zarezerwowanym miejscu mówi tylko zdanie czynnego zgłoszenia", () => {
    const text = (lang: "pl" | "en", key: RegistrationReasonKey): unknown =>
      i18n.getResource(lang, "translation", `participantTickets.reason.${key}`);
    expect(text("pl", "partial")).toMatch(/miejsce pozostaje/);
    expect(text("en", "partial")).toMatch(/seat stays/);
    expect(text("pl", "partialClosed")).toBe("Zwrócono część kwoty.");
    expect(text("en", "partialClosed")).toBe("Part of the amount was refunded.");
  });

  it("oba ekrany nazywają ten sam stan tymi samymi słowami", () => {
    const text = (key: string): unknown => i18n.getResource("pl", "translation", key);
    for (const key of Object.keys(STATES)) {
      // Karta stoi pod nagłówkiem zgłoszenia, wiersz listy - nie, stąd inny zapis.
      if (key === "unknown") continue;
      expect(text(`myEvents.status.${key}`)).toBe(text(`participantTickets.status.${key}`));
    }
    for (const key of Object.keys(PAYMENTS)) {
      expect(text(`myEvents.payment.${key}`)).toBe(text(`participantTickets.payment.${key}`));
    }
  });
});
