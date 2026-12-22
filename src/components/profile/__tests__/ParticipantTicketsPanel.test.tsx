// Panel uczestnika „Moje zgłoszenia": stan zapisu, oś pieniędzy, powód
// anulowania, kanały powiadomień - i DROGA POWROTNA DO KASY.
//
// CO TEN PLIK DOWODZI:
//
// 1. NIEOPŁACONE ZGŁOSZENIE MA CO ZROBIĆ Z TĄ INFORMACJĄ. Karta pokazywała
//    plakietkę „Nieopłacone" i nie dawała z tym NIC zrobić: jedyną drogą do
//    zapłaty był ekran potwierdzenia zapisu, zamknięty razem z zakładką.
//    Uczestnik płacił więc, zapisując się DRUGI RAZ - czyli produkując
//    zduplikowane wiersze, o które rozbijało się dopasowanie wpłaty
//    w `payments_apply_event_ticket_outcome`.
// 2. KASA DOSTAJE KOMPLET IDENTYFIKATORÓW z wiersza karty
//    (`registration_id`, `event_id`, `ticket_type_id`), a nie zgaduje ich.
// 3. STAN, W KTÓRYM KASA ODMÓWI, NIE POKAZUJE KASY: opłacone, odwołane,
//    odrzucone, bezpłatne, wydarzenie odwołane, trwające albo minione. Lista
//    rezerwowa kasę MA - baza przyjmie wpłatę, gdy zwolni się miejsce.
// 4. GROSZE SĄ GROSZAMI. `amount_cents` dzieli się przez 100 i dostaje walutę
//    ze SWOJEGO wiersza - pomyłka o dwa rzędy wielkości wygląda na ekranie
//    jak zwykła kwota.
// 5. POWÓD JEST TREŚCIĄ, NIE ETYKIETĄ. Zwrot pełny, częściowy i anulowanie to
//    trzy różne zdania, a nie jedno słowo „anulowane".
// 6. KANAŁY SĄ PER ZGŁOSZENIE i zapisują się do RPC z identyfikatorem TEGO
//    wiersza - przełącznik piszący do cudzego zgłoszenia wyciszyłby komuś
//    innemu potwierdzenie wejścia. SMS włącza się WYŁĄCZNIE przez okno zgody
//    (REG-10): przełącznik sam nie zapisuje niczego, „Anuluj" nie wysyła nic,
//    a bez SMS-ów na platformie przełącznika nie da się włączyć.
// 7. KARTA NIESIE OBA DOPISKI OBOK SIEBIE: stan faktury za bilet (f2,
//    `EventInvoiceTicketStatus`, własny test) i podpowiedź portfela (f7b).
//    Każdy dotyczy SWOJEGO zgłoszenia - faktura cudzego biletu na karcie
//    to dokument księgowy pokazany nie temu człowiekowi.
//
// 7. GNIAZDA TORÓW F1-F5 (spec B.11, BLK-5). Karta montuje trzy gniazda:
//    B (akcje biletu) pod płatnością, A (przypomnienia) pod kanałami, C (po
//    wydarzeniu) nad dziennikiem płatności. KAŻDY moduł gniazda stoi tu na
//    atrapie z `data-testid`, która zapisuje właściwości - ten plik sprawdza
//    WYŁĄCZNIE miejsce montażu i właściwości, a zachowanie gniazd mieszka
//    w ich własnych testach. Tor B, przepisując ten panel, zostawia te atrapy.
//
// ATRAPA OBEJMUJE WYŁĄCZNIE SIEĆ, granice kasy i gniazda torów. Haki
// `useQuery`/`useMutation` jadą prawdziwe, bo to one decydują o stanach
// „wczytywanie", „błąd" i „pusto".
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";

import type { RegistrationCardSlotProps } from "@/components/events/participant/slots/slotTypes";
import type { ParticipantRegistration } from "@/lib/events/participantTicketsApi";
import { makeParticipantRegistration } from "@/test/events/participantFixtures";
import { renderWithQueryClient } from "@/test/renderWithQueryClient";
import { axeViolations, summarize } from "@/test/axe";

const fetchRegistrations = vi.fn<() => Promise<ParticipantRegistration[]>>();
/** Właściwości przekazane gniazdom torów - kontrakt BLK-5 (montaż + właściwości). */
const gniazda = vi.hoisted(() => ({
  akcje: [] as RegistrationCardSlotProps[],
  przypomnienia: [] as RegistrationCardSlotProps[],
  poWydarzeniu: [] as RegistrationCardSlotProps[],
}));

vi.mock("@/components/events/participant/slots/RegistrationCardActionsSlot", () => ({
  RegistrationCardActionsSlot: (props: RegistrationCardSlotProps) => {
    gniazda.akcje.push(props);
    return <div data-testid="gniazdo-akcje-biletu" data-id={props.item.registrationId} />;
  },
}));
vi.mock("@/components/events/participant/slots/RegistrationCardRemindersSlot", () => ({
  RegistrationCardRemindersSlot: (props: RegistrationCardSlotProps) => {
    gniazda.przypomnienia.push(props);
    return <div data-testid="gniazdo-przypomnienia" data-id={props.item.registrationId} />;
  },
}));
vi.mock("@/components/events/participant/slots/RegistrationCardFollowUpSlot", () => ({
  RegistrationCardFollowUpSlot: (props: RegistrationCardSlotProps) => {
    gniazda.poWydarzeniu.push(props);
    return <div data-testid="gniazdo-po-wydarzeniu" data-id={props.item.registrationId} />;
  },
}));
const setChannels = vi.fn();
const checkout = vi.fn();
// Dostępność SMS-ów na platformie (`getParticipantSmsAvailability`).
const smsAvailability = vi.fn();
// Podgląd kasy (`quoteEventTicketCheckout`) - molekuła kasy pyta go o kwotę.
const quote = vi.fn();

vi.mock("react-i18next", async () => (await import("@/test/i18nStub")).reactI18nextStub());

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

vi.mock("@tanstack/react-router", async () => ({
  Link: (await import("@/test/routerLinkStub")).RouterLinkStub,
  useNavigate: () => vi.fn(),
}));

vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: (fn: { name?: string }) =>
    fn.name === "quoteEventTicketCheckout"
      ? quote
      : fn.name === "getParticipantSmsAvailability"
        ? smsAvailability
        : checkout,
}));

vi.mock("@/lib/events/smsAvailability.functions", () => ({
  getParticipantSmsAvailability: { name: "getParticipantSmsAvailability" },
}));

vi.mock("@/lib/billing/checkout.functions", () => ({
  createCheckoutOrder: { name: "createCheckoutOrder" },
}));

vi.mock("@/lib/billing/eventTicketQuote.functions", () => ({
  quoteEventTicketCheckout: { name: "quoteEventTicketCheckout" },
}));

vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ session: { user: { id: "u-1" } } }) }));

vi.mock("@/lib/stripe", () => ({ getStripeEnvironment: () => "sandbox" }));

vi.mock("@/components/checkout/LazyEmbeddedCheckoutDialog", () => ({
  LazyEmbeddedCheckoutDialog: ({ clientSecret }: { clientSecret: string | null }) =>
    clientSecret === null ? null : <div data-testid="checkout-modal">{clientSecret}</div>,
}));

// Jedyne RPC wołane wprost z tego panelu: preferencje zgłoszenia, które okno
// zgody na SMS czyta przy otwarciu (podpowiedź numeru, przegląd R67).
const prefsRpc = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc: (name: string, args?: unknown) => prefsRpc(name, args) },
}));

// Stan faktury ma własny test; tu liczy się, że atom dostaje identyfikator
// TEGO zgłoszenia i stoi w nagłówku jego karty.
vi.mock("@/components/events/invoices/atoms/EventInvoiceTicketStatus", () => ({
  EventInvoiceTicketStatus: ({ registrationId }: { registrationId: string }) => (
    <span data-testid="invoice-status" data-registration={registrationId} />
  ),
}));

// Prawdziwy moduł (mapa odmów `channelErrorKey`), atrapa wyłącznie sieci.
vi.mock("@/lib/events/participantTicketsApi", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/events/participantTicketsApi")>()),
  fetchMyRegistrations: () => fetchRegistrations(),
  setRegistrationChannels: (input: unknown) => setChannels(input),
}));

const { toast } = await import("sonner");
const { ParticipantTicketsPanel } = await import("@/components/profile/ParticipantTicketsPanel");

const REGISTRATION_ID = "11111111-1111-1111-1111-111111111111";
const EVENT_ID = "22222222-2222-2222-2222-222222222222";
const TICKET_ID = "33333333-3333-3333-3333-333333333333";

/**
 * Przycisk „Zgadzam się", gdy już przyjmuje kliknięcie: okno zgody czeka na
 * podpowiedź numeru z preferencji (R67) i do tego czasu jest nieaktywne.
 */
async function confirmEnabled(): Promise<HTMLElement> {
  const button = (
    await screen.findByText("participantTickets.channels.smsConsent.confirm")
  ).closest("button");
  if (button === null) throw new Error("test: brak przycisku zgody");
  await waitFor(() => expect(button).toBeEnabled());
  return button;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Czas WZGLĘDEM TERAZ - karta sama pyta o „teraz", a po starcie kasa znika. */
function fromNow(ms: number): string {
  return new Date(Date.now() + ms).toISOString();
}

function registration(over: Partial<ParticipantRegistration> = {}): ParticipantRegistration {
  return makeParticipantRegistration({
    registrationId: REGISTRATION_ID,
    eventId: EVENT_ID,
    ticketTypeId: TICKET_ID,
    status: "pending",
    paymentStatus: "unpaid",
    paidAt: null,
    eventSlug: "kongres-cee",
    eventTitlePl: "Kongres CEE 2026",
    eventTitleEn: "CEE Congress 2026",
    eventStartsAt: fromNow(30 * DAY_MS),
    eventEndsAt: null,
    orderStatus: "pending",
    amountCents: 15000,
    ...over,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  gniazda.akcje.length = 0;
  gniazda.przypomnienia.length = 0;
  gniazda.poWydarzeniu.length = 0;
  quote.mockResolvedValue({
    seats: 1,
    unitCents: 15000,
    subtotalCents: 15000,
    currency: "PLN",
    coupon: null,
    discountCents: 0,
    totalCents: 15000,
    couponError: null,
  });
  fetchRegistrations.mockResolvedValue([registration()]);
  smsAvailability.mockResolvedValue({ smsEnabled: true });
  setChannels.mockResolvedValue({
    registrationId: REGISTRATION_ID,
    notifyEmail: true,
    notifySms: true,
  });
  prefsRpc.mockResolvedValue({
    data: {
      ok: true,
      registration_id: REGISTRATION_ID,
      status: "pending",
      notify_email: true,
      notify_sms: false,
      has_account: true,
      has_phone: true,
      phone_hint: "200",
    },
    error: null,
  });
});

describe("ParticipantTicketsPanel - powrót do kasy", () => {
  it("nieopłacone zgłoszenie dostaje przycisk „dokończ płatność” i kwotę", async () => {
    renderWithQueryClient(<ParticipantTicketsPanel />);

    expect(
      await screen.findByRole("button", { name: "eventRegistration.payment.resume" }),
    ).toBeInTheDocument();
    expect(
      await screen.findByText("eventRegistration.payment.amountDue(amount=150,00 zł)"),
    ).toBeInTheDocument();
  });

  it("zamówienie grupowe pokazuje to samo rozbicie co kasa, a nie cenę jednego miejsca", async () => {
    quote.mockResolvedValue({
      seats: 3,
      unitCents: 15000,
      subtotalCents: 45000,
      currency: "PLN",
      coupon: { code: "MINUS20", kind: "fixed", percent: null, perSeatCents: 2000 },
      discountCents: 6000,
      totalCents: 39000,
      couponError: null,
    });
    renderWithQueryClient(<ParticipantTicketsPanel />);

    expect(
      await screen.findByText("eventRegistration.payment.amountDue(amount=390,00 zł)"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("eventRegistration.payment.quoteSeats(count=3,unit=150,00 zł)"),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("eventRegistration.payment.amountDue(amount=150,00 zł)"),
    ).not.toBeInTheDocument();
  });

  it("klik niesie KOMPLET identyfikatorów z wiersza karty", async () => {
    checkout.mockResolvedValue({ ok: true, mode: "stripe", clientSecret: "cs_5" });
    renderWithQueryClient(<ParticipantTicketsPanel />);

    fireEvent.click(
      await screen.findByRole("button", { name: "eventRegistration.payment.resume" }),
    );

    await waitFor(() => expect(checkout).toHaveBeenCalledTimes(1));
    const payload = checkout.mock.calls[0]?.[0] as { data: Record<string, unknown> };
    expect(payload.data).toMatchObject({
      registration_id: REGISTRATION_ID,
      event_id: EVENT_ID,
      ticket_type_id: TICKET_ID,
      success_path: "/profile/tickets",
    });
  });

  // Baza sprzed `event_id` nie da kasie kompletu identyfikatorów, więc karta nie
  // pokazuje martwego przycisku - stan „czeka na opłatę" nadal stoi w nagłówku.
  it.each([
    ["wydarzenia", { eventId: null }],
    ["wejściówki", { ticketTypeId: null }],
  ])("bez identyfikatora %s nie ma czym zapłacić, więc nie ma kasy", async (_name, over) => {
    fetchRegistrations.mockResolvedValue([registration(over)]);
    renderWithQueryClient(<ParticipantTicketsPanel />);

    expect(await screen.findByText("participantTickets.status.awaitingPayment")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "eventRegistration.payment.resume" })).toBeNull();
    expect(checkout).not.toHaveBeenCalled();
  });

  const zKasa: ReadonlyArray<readonly [string, Partial<ParticipantRegistration>]> = [
    ["przyjęte przed wpłatą", { status: "approved" }],
    ["szkic", { status: "draft" }],
    ["lista rezerwowa", { status: "waitlist", waitlistPosition: 2 }],
    ["wiersz ze starszej bazy bez stanu wydarzenia", { eventStatus: null }],
    ["obecność odnotowana jeszcze przed startem", { status: "attended" }],
  ];

  for (const [label, over] of zKasa) {
    it(`zgłoszenie nieopłacone (${label}) ma drogę do kasy`, async () => {
      fetchRegistrations.mockResolvedValue([registration(over)]);
      renderWithQueryClient(<ParticipantTicketsPanel />);

      expect(
        await screen.findByRole("button", { name: "eventRegistration.payment.resume" }),
      ).toBeEnabled();
    });
  }

  const bezKasy: ReadonlyArray<readonly [string, Partial<ParticipantRegistration>]> = [
    ["opłacone", { paymentStatus: "paid", status: "approved" }],
    ["odwołane", { status: "cancelled", cancelledAt: "2026-08-10T10:00:00.000Z" }],
    ["odrzucone", { status: "rejected" }],
    ["bezpłatne", { paymentStatus: "not_required", amountCents: 0 }],
    ["na odwołane wydarzenie", { eventStatus: "cancelled" }],
    ["na wydarzenie, które trwa", { eventStartsAt: fromNow(-60 * 60 * 1000) }],
    ["na wydarzenie minione", { eventStartsAt: fromNow(-30 * DAY_MS) }],
  ];

  for (const [label, over] of bezKasy) {
    it(`zgłoszenie ${label} NIE pokazuje kasy`, async () => {
      fetchRegistrations.mockResolvedValue([registration(over)]);
      renderWithQueryClient(<ParticipantTicketsPanel />);

      expect(await screen.findByText("Kongres CEE 2026")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "eventRegistration.payment.resume" })).toBeNull();
    });
  }
});

describe("ParticipantTicketsPanel - stan i pieniądze", () => {
  it("kwota dzieli się przez 100 i bierze walutę ze SWOJEGO wiersza", async () => {
    fetchRegistrations.mockResolvedValue([
      registration({ amountCents: 1290, currency: "EUR", paymentStatus: "paid" }),
    ]);
    renderWithQueryClient(<ParticipantTicketsPanel />);

    expect(await screen.findByText(/12,90/)).toBeInTheDocument();
    expect(screen.getByText(/€/)).toBeInTheDocument();
  });

  it("zwrot pełny, częściowy i anulowanie to TRZY różne zdania", async () => {
    fetchRegistrations.mockResolvedValue([
      registration({ registrationId: "r-full", amountCents: 10000, refundedCents: 10000 }),
      registration({ registrationId: "r-part", amountCents: 10000, refundedCents: 3000 }),
      registration({ registrationId: "r-canc", cancelledAt: "2026-08-10T10:00:00.000Z" }),
    ]);
    renderWithQueryClient(<ParticipantTicketsPanel />);

    expect(await screen.findByText("participantTickets.reason.refunded")).toBeInTheDocument();
    expect(screen.getByText("participantTickets.reason.partial")).toBeInTheDocument();
    expect(screen.getAllByText(/participantTickets\.reason\.cancelled/)).toHaveLength(1);
  });

  // Przegląd R45: gość grupy nie dostaje z bazy kwoty zamówienia prowadzącego.
  // Pusta kwota przy `payment_shared` to „opłacone przez zapisującego grupę",
  // a nie „bezpłatne".
  it("gość opłacony zamówieniem prowadzącego: „opłacone przez grupę”, nie „bezpłatne”", async () => {
    fetchRegistrations.mockResolvedValue([
      registration({
        registrationId: "r-guest",
        amountCents: null,
        paymentStatus: "paid",
        paymentShared: true,
      }),
    ]);
    renderWithQueryClient(<ParticipantTicketsPanel />);

    expect(await screen.findByText("participantTickets.payment.paidByGroup")).toBeInTheDocument();
    expect(screen.queryByText("participantTickets.payment.free")).toBeNull();
  });

  // Kwoty zamówienia nie ma też bez udziału grupy: bilet z puli planu i wpłata
  // odnotowana przez organizatora rozliczają zgłoszenie bez zamówienia.
  it("opłacone bez zamówienia to „opłacone”, a kwota zostaje kreską", async () => {
    fetchRegistrations.mockResolvedValue([
      registration({
        status: "approved",
        paymentStatus: "paid",
        amountCents: null,
        orderStatus: null,
      }),
    ]);
    renderWithQueryClient(<ParticipantTicketsPanel />);

    expect(await screen.findByText("participantTickets.payment.paid")).toBeInTheDocument();
    expect(screen.queryByText("participantTickets.payment.free")).toBeNull();
    const amount = screen.getByText("participantTickets.payment.amount").nextElementSibling;
    expect(amount?.textContent).toBe("-");
  });

  it("bez stanu płatności karta nie zgaduje i nie pisze „nieopłacone”", async () => {
    fetchRegistrations.mockResolvedValue([
      registration({ status: "approved", paymentStatus: null, amountCents: null }),
    ]);
    renderWithQueryClient(<ParticipantTicketsPanel />);

    expect(await screen.findByText("participantTickets.status.approved")).toBeInTheDocument();
    for (const key of ["free", "paid", "unpaid"]) {
      expect(screen.queryByText(`participantTickets.payment.${key}`)).toBeNull();
    }
  });

  // Zwrot znany tylko ze stanu zgłoszenia (gość grupy nie widzi kwot) mówi to
  // samo w plakietce i w sekcji powodu.
  it.each([
    ["refunded", "refunded", "refunded"],
    ["partially_refunded", "partiallyRefunded", "partial"],
  ])("gość grupy ze stanem %s: plakietka i powód są zgodne", async (paymentStatus, badge, why) => {
    fetchRegistrations.mockResolvedValue([
      registration({ status: "approved", paymentStatus, amountCents: null, paymentShared: true }),
    ]);
    renderWithQueryClient(<ParticipantTicketsPanel />);

    expect(await screen.findByText(`participantTickets.payment.${badge}`)).toBeInTheDocument();
    expect(screen.getByText(`participantTickets.reason.${why}`)).toBeInTheDocument();
  });

  // Cena biletu stoi w wierszu także po odmowie i po odwołaniu wydarzenia. Bez
  // plakietki „nieopłacone" czytałoby się ją jak pobraną wpłatę bez zwrotu.
  it.each([
    ["odrzucone", { status: "rejected" }],
    ["wydarzenie odwołane", { eventStatus: "cancelled" }],
    ["anulowane", { status: "cancelled", cancelledAt: "2026-08-10T10:00:00.000Z" }],
  ] satisfies [string, Partial<ParticipantRegistration>][])(
    "%s: kwoty nie widać, gdy nikt nie zapłacił, a widać, gdy pieniądze wpłynęły",
    async (_name, closed) => {
      fetchRegistrations.mockResolvedValue([
        registration({ registrationId: "r-bez-wplaty", ...closed }),
        registration({ registrationId: "r-z-wplata", paymentStatus: "paid", ...closed }),
      ]);
      renderWithQueryClient(<ParticipantTicketsPanel />);

      const amounts = (await screen.findAllByText("participantTickets.payment.amount")).map(
        (label) => label.nextElementSibling?.textContent,
      );
      expect(amounts).toEqual(["-", expect.stringMatching(/^150,00\szł$/)]);
    },
  );

  it("czynne i nieopłacone zgłoszenie nadal pokazuje, ile kosztuje bilet", async () => {
    renderWithQueryClient(<ParticipantTicketsPanel />);

    const label = await screen.findByText("participantTickets.payment.amount");
    expect(label.nextElementSibling?.textContent).toMatch(/^150,00\szł$/);
  });

  // Częściowy zwrot przy wydarzeniu, którego nie będzie, obiecywał „miejsce
  // pozostaje zarezerwowane". Odrzucony gość grupy czytał to samo zdanie.
  it("częściowy zwrot nie obiecuje miejsca, którego już nie ma", async () => {
    const partial = { paymentStatus: "partially_refunded", amountCents: null, paymentShared: true };
    fetchRegistrations.mockResolvedValue([
      registration({ registrationId: "r-czynne", ...partial, status: "approved" }),
      registration({ registrationId: "r-odrzucone", ...partial, status: "rejected" }),
      registration({
        registrationId: "r-odwolane",
        ...partial,
        status: "attended",
        eventStatus: "cancelled",
      }),
    ]);
    renderWithQueryClient(<ParticipantTicketsPanel />);

    const reasons = (await screen.findAllByText("participantTickets.reason.title")).map(
      (title) => title.nextElementSibling?.textContent,
    );
    expect(reasons).toEqual([
      "participantTickets.reason.partial",
      "participantTickets.reason.partialClosed",
      "participantTickets.reason.eventCancelled",
    ]);
  });

  // Opłacone zgłoszenie baza zamyka razem z wydarzeniem i stawia mu datę
  // anulowania. Zdanie „zgłoszenie anulowane <data>" mówiłoby o tej osobie.
  it("zamknięte z wydarzeniem: powodem jest odwołanie, chyba że pieniądze już wróciły", async () => {
    const closed = {
      status: "cancelled",
      cancelledAt: "2026-08-10T10:00:00.000Z",
      eventStatus: "cancelled",
      closedByEvent: true,
    };
    fetchRegistrations.mockResolvedValue([
      registration({ registrationId: "r-oplacone", ...closed, paymentStatus: "paid" }),
      registration({ registrationId: "r-zwrocone", ...closed, paymentStatus: "refunded" }),
      registration({
        registrationId: "r-rezygnacja",
        ...closed,
        closedByEvent: false,
        paymentStatus: "paid",
      }),
    ]);
    renderWithQueryClient(<ParticipantTicketsPanel />);

    const reasons = (await screen.findAllByText("participantTickets.reason.title")).map(
      (title) => title.nextElementSibling?.textContent,
    );
    expect(reasons).toEqual([
      "participantTickets.reason.eventCancelled",
      "participantTickets.reason.refunded",
      expect.stringMatching(/^participantTickets\.reason\.cancelled\(date=.+\)$/),
    ]);
    expect(screen.getAllByText("participantTickets.status.eventCancelled")).toHaveLength(2);
    expect(screen.getAllByText("participantTickets.status.cancelled")).toHaveLength(1);
  });

  // Odwołanie wydarzenia zostawia nieopłacone zgłoszenie otwarte. „Brak
  // anulowania" pod plakietką „wydarzenie odwołane" przeczyłoby samo sobie.
  it("odwołane wydarzenie: stan i powód mówią o odwołaniu", async () => {
    fetchRegistrations.mockResolvedValue([registration({ eventStatus: "cancelled" })]);
    renderWithQueryClient(<ParticipantTicketsPanel />);

    expect(await screen.findByText("participantTickets.status.eventCancelled")).toBeInTheDocument();
    expect(screen.getByText("participantTickets.reason.eventCancelled")).toBeInTheDocument();
    expect(screen.queryByText("participantTickets.reason.none")).toBeNull();
  });

  // Przegląd R45: zgłoszenie zamknięte odwołaniem wydarzenia (albo rezygnacją)
  // pokazuje stan zwrotu ze zlecenia - uczestnik wie, że pieniądze wracają.
  it("zamknięte zgłoszenie pokazuje stan zwrotu; bez stanu - żadnego zdania", async () => {
    fetchRegistrations.mockResolvedValue([
      registration({
        registrationId: "r-queued",
        status: "cancelled",
        cancelledAt: "2026-08-10T10:00:00.000Z",
        paymentStatus: "paid",
        refundState: "queued",
      }),
      registration({ registrationId: "r-none", status: "approved", refundState: null }),
    ]);
    renderWithQueryClient(<ParticipantTicketsPanel />);

    expect(await screen.findByText("participantTickets.refundState.queued")).toBeInTheDocument();
    expect(screen.getAllByText(/participantTickets\.refundState\./)).toHaveLength(1);
  });

  // REG-06: jedyny tekst decyzji na karcie to powód napisany DLA uczestnika,
  // i tylko przy zgłoszeniu zamkniętym - nieaktualny powód na ponownie
  // otwartym wierszu nie wraca (podwójny zamek z bazą).
  it("powód organizatora stoi tylko przy zgłoszeniu odrzuconym albo anulowanym", async () => {
    fetchRegistrations.mockResolvedValue([
      registration({
        registrationId: "r-rej",
        status: "rejected",
        participantReason: "Brak miejsc",
      }),
      registration({
        registrationId: "r-stale",
        status: "approved",
        participantReason: "STALE-powod",
      }),
    ]);
    renderWithQueryClient(<ParticipantTicketsPanel />);

    expect(
      await screen.findByText("participantTickets.reason.participantReason(reason=Brak miejsc)"),
    ).toBeInTheDocument();
    expect(screen.queryByText(/STALE-powod/)).toBeNull();
    expect(screen.getAllByText(/participantTickets\.reason\.participantReason/)).toHaveLength(1);
  });

  it("źródło decyzji stoi tylko wtedy, gdy baza je podała", async () => {
    fetchRegistrations.mockResolvedValue([
      registration({ registrationId: "r-org", status: "approved", decisionSource: "organizer" }),
      registration({ registrationId: "r-brak", status: "approved" }),
    ]);
    renderWithQueryClient(<ParticipantTicketsPanel />);

    expect(
      await screen.findByText("participantTickets.reason.source(source=organizer)"),
    ).toBeInTheDocument();
    expect(screen.getAllByText(/participantTickets\.reason\.source/)).toHaveLength(1);
  });

  it("brak tytułu cofa się do sluga, a kwota bez waluty jest w złotych", async () => {
    fetchRegistrations.mockResolvedValue([
      registration({
        eventTitlePl: null,
        paymentStatus: "paid",
        amountCents: 9900,
        currency: null,
      }),
    ]);
    renderWithQueryClient(<ParticipantTicketsPanel />);

    expect(await screen.findByRole("heading", { name: "kongres-cee" })).toBeInTheDocument();
    expect(screen.getByText(/99,00\szł/)).toBeInTheDocument();
  });

  // Dziennik operatora jest dowodem w sporze o pieniądze: wpis bez daty ma
  // kreskę, a ponowienia widać tylko tam, gdzie naprawdę były.
  it("dziennik płatności: data albo kreska, ponowienia tylko gdy były", async () => {
    fetchRegistrations.mockResolvedValue([
      registration({
        webhooks: [
          {
            id: "wh-1",
            eventType: "checkout.session.completed",
            status: "processed",
            occurredAt: "2026-08-01T09:11:00.000Z",
            processedAt: null,
            retryCount: 0,
          },
          {
            id: "wh-2",
            eventType: "charge.refunded",
            status: "failed",
            occurredAt: null,
            processedAt: null,
            retryCount: 2,
          },
        ],
      }),
    ]);
    renderWithQueryClient(<ParticipantTicketsPanel />);

    const paid = (await screen.findByText("checkout.session.completed")).closest("li");
    expect(paid?.textContent).toContain("2026");
    expect(paid?.textContent).not.toContain("participantTickets.webhooks.retries");
    const refunded = screen.getByText("charge.refunded").closest("li");
    expect(refunded?.textContent).toBe(
      "charge.refunded-failed · participantTickets.webhooks.retries: 2",
    );
    expect(screen.queryByText("participantTickets.webhooks.empty")).toBeNull();
  });

  it("ważny bilet mówi, skąd dodać przepustkę do portfela; nieważny - nie", async () => {
    fetchRegistrations.mockResolvedValue([
      registration({ registrationId: "r-paid", status: "approved", paymentStatus: "paid" }),
      registration({ registrationId: "r-free", status: "attended", paymentStatus: "not_required" }),
      registration({ registrationId: "r-unpaid", status: "approved", paymentStatus: "unpaid" }),
      registration({ registrationId: "r-null", status: "approved", paymentStatus: null }),
      registration({ registrationId: "r-cancel", status: "cancelled", paymentStatus: "paid" }),
      registration({
        registrationId: "r-odwolane",
        // Bez „przyjęte" wiersz odpadałby już na stanie zgłoszenia i nie mówiłby
        // nic o odwołanym wydarzeniu.
        status: "approved",
        paymentStatus: "paid",
        eventStatus: "cancelled",
      }),
    ]);
    renderWithQueryClient(<ParticipantTicketsPanel />);

    await screen.findAllByText("participantTickets.openEvent");
    // Dwa ważne bilety (opłacony przyjęty, bezpłatny obecny) - dwie podpowiedzi.
    expect(screen.getAllByText("eventWallet.profileHint")).toHaveLength(2);
  });

  it("karta ma stan faktury SWOJEGO zgłoszenia obok podpowiedzi portfela", async () => {
    fetchRegistrations.mockResolvedValue([
      registration({ registrationId: "r-paid", status: "approved", paymentStatus: "paid" }),
      registration({ registrationId: "r-unpaid", status: "approved", paymentStatus: "unpaid" }),
    ]);
    renderWithQueryClient(<ParticipantTicketsPanel />);

    const atomy = await screen.findAllByTestId("invoice-status");
    expect(atomy.map((atom) => atom.getAttribute("data-registration"))).toEqual([
      "r-paid",
      "r-unpaid",
    ]);
    const [oplacona, nieoplacona] = atomy.map((atom) => atom.closest("article"));
    // Opłacony przyjęty bilet: faktura I portfel na tej samej karcie.
    expect(oplacona?.textContent).toContain("eventWallet.profileHint");
    // Nieopłacony: atom faktury jest (sam rozstrzyga, czy coś powiedzieć),
    // podpowiedzi portfela - nie.
    expect(nieoplacona?.textContent).not.toContain("eventWallet.profileHint");
  });

  it("pusta lista nazywa pustkę, a nie pokazuje pustej ramki", async () => {
    fetchRegistrations.mockResolvedValue([]);
    renderWithQueryClient(<ParticipantTicketsPanel />);

    expect(await screen.findByText("participantTickets.empty")).toBeInTheDocument();
  });

  it("awaria odczytu mówi o awarii, a nie udaje pustej listy", async () => {
    fetchRegistrations.mockRejectedValue(new Error("network"));
    renderWithQueryClient(<ParticipantTicketsPanel />);

    expect(await screen.findByText("participantTickets.loadError")).toBeInTheDocument();
    expect(screen.queryByText("participantTickets.empty")).toBeNull();
  });

  it("filtr po wydarzeniu zawęża listę, a nie chowa cudzych zgłoszeń przed bazą", async () => {
    fetchRegistrations.mockResolvedValue([
      registration({ registrationId: "r-1", eventSlug: "kongres-cee" }),
      registration({ registrationId: "r-2", eventSlug: "inne", eventTitlePl: "Inne" }),
    ]);
    renderWithQueryClient(<ParticipantTicketsPanel slugFilter="kongres-cee" hideHeader />);

    expect(await screen.findByText("Kongres CEE 2026")).toBeInTheDocument();
    expect(screen.queryByText("Inne")).toBeNull();
    // `hideHeader` chowa własny `h1`, bo panel bywa osadzony pod cudzym nagłówkiem.
    expect(screen.queryByText("participantTickets.title")).toBeNull();
  });
});

describe("ParticipantTicketsPanel - kanały powiadomień", () => {
  it("przełącznik zapisuje się do RPC z identyfikatorem TEGO zgłoszenia", async () => {
    renderWithQueryClient(<ParticipantTicketsPanel />);

    const switches = await screen.findAllByRole("switch");
    fireEvent.click(switches[0] as HTMLElement);

    await waitFor(() =>
      expect(setChannels).toHaveBeenCalledWith({
        registrationId: REGISTRATION_ID,
        notifyEmail: false,
      }),
    );
  });

  it("REG-10: włączenie SMS-a otwiera okno zgody i dopiero zgoda zapisuje `smsConsent`", async () => {
    renderWithQueryClient(<ParticipantTicketsPanel />);

    const switches = await screen.findAllByRole("switch");
    await waitFor(() => expect(switches[1]).not.toBeDisabled());
    fireEvent.click(switches[1] as HTMLElement);

    // Sam przełącznik niczego nie zapisuje - pyta o zgodę, z końcówką numeru
    // z preferencji TEGO zgłoszenia (przegląd R67).
    expect(
      await screen.findByText("participantTickets.channels.smsConsent.body(hint=200)"),
    ).toBeTruthy();
    expect(setChannels).not.toHaveBeenCalled();
    expect(prefsRpc).toHaveBeenCalledWith("event_registration_preferences", {
      p_payload: { registration_id: REGISTRATION_ID },
    });

    fireEvent.click(await confirmEnabled());
    await waitFor(() =>
      expect(setChannels).toHaveBeenCalledWith({
        registrationId: REGISTRATION_ID,
        notifySms: true,
        smsConsent: true,
        // Zgoda dotyczy numeru z okna - baza porówna podpowiedź (`phone_changed`).
        phoneHint: "200",
      }),
    );
  });

  it("R67: preferencje niedostępne - zdanie bez cyfr i zgoda BEZ podpowiedzi", async () => {
    prefsRpc.mockResolvedValue({ data: null, error: { code: "PGRST202", message: "missing" } });
    renderWithQueryClient(<ParticipantTicketsPanel />);

    const switches = await screen.findAllByRole("switch");
    await waitFor(() => expect(switches[1]).not.toBeDisabled());
    fireEvent.click(switches[1] as HTMLElement);
    expect(
      await screen.findByText("participantTickets.channels.smsConsent.bodyNoHint"),
    ).toBeTruthy();

    fireEvent.click(await confirmEnabled());
    await waitFor(() =>
      expect(setChannels).toHaveBeenCalledWith({
        registrationId: REGISTRATION_ID,
        notifySms: true,
        smsConsent: true,
      }),
    );
  });

  it("R67: numer zmieniony w tle (`phone_changed`) ma własne zdanie", async () => {
    setChannels.mockRejectedValue(
      new Error("phone_changed: the phone number changed since the consent was shown"),
    );
    renderWithQueryClient(<ParticipantTicketsPanel />);

    const switches = await screen.findAllByRole("switch");
    await waitFor(() => expect(switches[1]).not.toBeDisabled());
    fireEvent.click(switches[1] as HTMLElement);
    fireEvent.click(await confirmEnabled());

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("participantTickets.channels.errors.phoneChanged"),
    );
  });

  it("„Anuluj” w oknie zgody nie wysyła nic", async () => {
    renderWithQueryClient(<ParticipantTicketsPanel />);

    const switches = await screen.findAllByRole("switch");
    await waitFor(() => expect(switches[1]).not.toBeDisabled());
    fireEvent.click(switches[1] as HTMLElement);
    // Oba przyciski okna czekają na podpowiedź numeru - wcześniejszy klik
    // trafiłby w nieaktywny przycisk i niczego by nie dowiódł.
    await confirmEnabled();
    fireEvent.click(screen.getByText("participantTickets.channels.smsConsent.cancel"));

    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(setChannels).not.toHaveBeenCalled();
  });

  it("wyłączenie SMS-a idzie od razu, bez okna zgody", async () => {
    fetchRegistrations.mockResolvedValue([registration({ notifySms: true })]);
    renderWithQueryClient(<ParticipantTicketsPanel />);

    const switches = await screen.findAllByRole("switch");
    fireEvent.click(switches[1] as HTMLElement);

    await waitFor(() =>
      expect(setChannels).toHaveBeenCalledWith({
        registrationId: REGISTRATION_ID,
        notifySms: false,
      }),
    );
    expect(screen.queryByText("participantTickets.channels.smsConsent.bodyNoHint")).toBeNull();
  });

  it("bez SMS-ów na platformie przełącznika nie da się włączyć - i karta mówi dlaczego", async () => {
    smsAvailability.mockResolvedValue({ smsEnabled: false });
    renderWithQueryClient(<ParticipantTicketsPanel />);

    const switches = await screen.findAllByRole("switch");
    expect(switches[1]).toBeDisabled();
    expect(screen.getByText("participantTickets.channels.smsUnavailable")).toBeTruthy();
  });

  it("odmowa bazy ma własne zdanie: brak numeru -> phoneRequired", async () => {
    setChannels.mockRejectedValue(new Error("phone_required: registration has no phone number"));
    renderWithQueryClient(<ParticipantTicketsPanel />);

    const switches = await screen.findAllByRole("switch");
    await waitFor(() => expect(switches[1]).not.toBeDisabled());
    fireEvent.click(switches[1] as HTMLElement);
    fireEvent.click(await confirmEnabled());

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("participantTickets.channels.errors.phoneRequired"),
    );
  });

  it("awaria zapisu mówi o awarii, a nie udaje sukcesu", async () => {
    setChannels.mockRejectedValue(new Error("denied"));
    renderWithQueryClient(<ParticipantTicketsPanel />);

    const switches = await screen.findAllByRole("switch");
    fireEvent.click(switches[0] as HTMLElement);

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("participantTickets.channels.errors.unknown"),
    );
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("nie ma naruszeń dostępności", async () => {
    const { container } = renderWithQueryClient(<ParticipantTicketsPanel />);
    await screen.findByText("Kongres CEE 2026");
    // Rozbicie kwoty z podglądu kasy też jest częścią karty.
    await screen.findByText(/eventRegistration\.payment\.amountDue/);
    const violations = await axeViolations(container);
    expect(violations, summarize(violations)).toEqual([]);
  });
});

describe("ParticipantTicketsPanel - gniazda torów F1-F5 (kontrakt BLK-5)", () => {
  it("każda karta montuje trzy gniazda z WŁASNYM zgłoszeniem", async () => {
    const first = registration({ registrationId: "r-1" });
    const second = registration({ registrationId: "r-2", eventTitlePl: "Drugie" });
    fetchRegistrations.mockResolvedValue([first, second]);
    renderWithQueryClient(<ParticipantTicketsPanel />);

    await screen.findByText("Drugie");
    for (const testId of [
      "gniazdo-akcje-biletu",
      "gniazdo-przypomnienia",
      "gniazdo-po-wydarzeniu",
    ]) {
      expect(screen.getAllByTestId(testId).map((node) => node.getAttribute("data-id"))).toEqual([
        "r-1",
        "r-2",
      ]);
    }
    expect(gniazda.akcje.at(-1)?.item).toEqual(second);
    expect(gniazda.przypomnienia.at(-1)?.item).toEqual(second);
    expect(gniazda.poWydarzeniu.at(-1)?.item).toEqual(second);
  });

  it("gniazda stoją we właściwych miejscach karty: płatność -> B -> powód -> kanały -> A -> C -> dziennik", async () => {
    renderWithQueryClient(<ParticipantTicketsPanel />);

    const card = (await screen.findByText("Kongres CEE 2026")).closest("article") as HTMLElement;
    const order = Array.from(card.querySelectorAll("[data-testid], h3")).map(
      (node) => node.getAttribute("data-testid") ?? node.textContent,
    );
    // Stan faktury (f2) stoi w nagłówku karty, przed blokiem płatności.
    expect(order).toEqual([
      "invoice-status",
      "participantTickets.payment.unpaid",
      "gniazdo-akcje-biletu",
      "participantTickets.reason.title",
      "participantTickets.channels.title",
      "gniazdo-przypomnienia",
      "gniazdo-po-wydarzeniu",
      "participantTickets.webhooks.title",
    ]);
  });

  it("gniazdo toru B stoi także wtedy, gdy kasy NIE ma (zgłoszenie opłacone)", async () => {
    fetchRegistrations.mockResolvedValue([
      registration({ paymentStatus: "paid", status: "approved" }),
    ]);
    renderWithQueryClient(<ParticipantTicketsPanel />);

    expect(await screen.findByTestId("gniazdo-akcje-biletu")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "eventRegistration.payment.resume" })).toBeNull();
  });
});
