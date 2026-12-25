// UCZESTNICY na froncie: to, co po zepsuciu ujawnia nazwisko albo zabiera
// człowiekowi kontrolę nad własną widocznością.
//
// SPRAWDZAMY KONTRAKT, NIE NAPISY. i18n jest zamockowane kluczami (parytetu
// PL/EN pilnuje osobna bramka słowników), więc asercje czytają klucze - a klucz
// jest tym, co realnie decyduje, KTÓRE zdanie zobaczy czytelnik.
//
// RZECZY, KTÓRE MUSZĄ TRZYMAĆ:
// 1. gość NIE PYTA BAZY i dostaje zaproszenie do zalogowania (RPC ma REVOKE
//    dla `anon`, więc zapytanie byłoby błędem uprawnień, nie pustą listą),
// 2. niezapisany dostaje zdanie „zapisz się”, a nie pustą listę,
// 3. przy Chatham House NIE MA siatki osób ANI wyszukiwarki, a JEST liczba
//    i skład grup - to jest cała treść tej reguły na froncie,
// 4. przełącznik wysyła DOKŁADNIE stan docelowy (`true`/`false`), bo RPC
//    przyjmuje `listed`, a nie „przełącz”,
// 5. ukryte konto ZABIERA przełącznik i stawia kartę, która włącza widoczność
//    konta - cichy przełącznik bez efektu byłby gorszy od jego braku. Wypisania
//    się z wydarzenia karta nie rusza, a przy Chatham House nie pojawia się wcale.
//    Konto z innego serwisu dostaje samo wyjaśnienie - przycisk nic by nie dał,
// 6. BRAK ODPOWIEDZI TO NIE ODPOWIEDŹ: bez sieci zostaje szkielet, a nie zdanie
//    o ukrytym koncie i pustej liście,
// 7. po włączeniu konta fokus i podpis prelegenta są od razu na miejscu,
// 8. karta otwiera OKNO profilu osoby, a nazwa firmy - okno instytucji z osobami
//    z tej firmy; nazwy przycisków niosą nazwisko i nazwę firmy.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { toast } from "sonner";

import type { AttendeeDirectory } from "@/lib/events/publicEventApi";
import type { SpeakerSessionEntry } from "@/lib/events/participantTicketsApi";
import { fail, ok, supabaseFromStub, type SupabaseResult } from "@/test/supabase/chain";

const db = supabaseFromStub();
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: (table: string) => db.from(table) },
}));

const fetchAttendees = vi.fn<() => Promise<AttendeeDirectory>>();
const setVisibility = vi.fn<(input: { slug: string; listed: boolean }) => Promise<boolean>>();
const fetchSpeakerSessions = vi.fn<() => Promise<Map<string, SpeakerSessionEntry[]>>>();

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) =>
      options === undefined ? key : `${key}:${JSON.stringify(options)}`,
    i18n: { language: "pl", exists: () => true, changeLanguage: () => Promise.resolve() },
  }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

const authState = { user: null as { id: string } | null };
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => authState }));

// Trasa profilu członka (`/people/$slug`) jest cudzą powierzchnią - w teście
// komponentu wystarczy, że odnośnik powstaje z właściwą trasą i slugiem.
// `useRouter` bez routera to `null`: `AppLink` w oknie profilu rysuje wtedy
// zwykłe `<a href>` bez przechwytywania nawigacji.
vi.mock("@tanstack/react-router", () => ({
  useRouter: () => null,
  useHydrated: () => true,
  Link: ({
    to,
    params,
    children,
    ...rest
  }: {
    to: string;
    params?: Record<string, string>;
    children?: unknown;
  }) => (
    <a href={`${to}:${JSON.stringify(params ?? {})}`} {...rest}>
      {children as never}
    </a>
  ),
}));

vi.mock("@/lib/events/publicEventApi", async () => {
  const actual = await vi.importActual<typeof import("@/lib/events/publicEventApi")>(
    "@/lib/events/publicEventApi",
  );
  return {
    ...actual,
    fetchEventAttendees: () => fetchAttendees(),
    setEventAttendeeVisibility: (input: { slug: string; listed: boolean }) => setVisibility(input),
    // Źródła wzbogacające okno (program, partnerzy) budzi pierwszy klik w kartę -
    // w teście są puste, bo okno uczestnika stoi na wierszu listy.
    fetchEventAgenda: () => Promise.resolve([]),
    fetchEventSponsors: () => Promise.resolve([]),
  };
});

vi.mock("@/lib/events/participantTicketsApi", async () => {
  const actual = await vi.importActual<typeof import("@/lib/events/participantTicketsApi")>(
    "@/lib/events/participantTicketsApi",
  );
  return { ...actual, fetchEventSpeakerSessions: () => fetchSpeakerSessions() };
});

// Identyfikator wydarzenia dla katalogu okien - bez sieci; `null` wyłącza też
// zapytanie o prelegentów (czeka na identyfikator).
vi.mock("@/lib/community/publicQueries", async () => {
  const actual = await vi.importActual<typeof import("@/lib/community/publicQueries")>(
    "@/lib/community/publicQueries",
  );
  return {
    ...actual,
    publicEventBySlugQueryOptions: (slug: string) => ({
      queryKey: ["public-event", slug],
      queryFn: () => Promise.resolve(null),
    }),
  };
});

const { EventAttendeesList } =
  await import("@/components/events/public/organisms/EventAttendeesList");

type Row = AttendeeDirectory["rows"][number];

function row(over: Partial<Row> & { registrationId: string; name: string }): Row {
  return {
    userId: null,
    jobTitle: null,
    company: null,
    avatarUrl: null,
    profileSlug: null,
    companyLogoUrl: null,
    companyWebsite: null,
    industry: null,
    specialization: null,
    seekingPl: null,
    seekingEn: null,
    offeringPl: null,
    offeringEn: null,
    bioPl: null,
    bioEn: null,
    socialLinks: {},
    groups: [],
    ...over,
  };
}

function directory(over: Partial<AttendeeDirectory> = {}): AttendeeDirectory {
  return {
    blocked: null,
    chathamHouse: false,
    myRegistrationId: "r1",
    myListed: true,
    myDiscoverable: true,
    myAccountElsewhere: false,
    myOptOut: false,
    totalCount: 1,
    rows: [
      {
        registrationId: "r1",
        userId: "u2",
        name: "Anna Adamska",
        jobTitle: "Dyrektorka",
        company: "Alfa",
        avatarUrl: null,
        profileSlug: "anna-adamska",
        companyLogoUrl: null,
        companyWebsite: null,
        industry: null,
        specialization: null,
        seekingPl: null,
        seekingEn: null,
        offeringPl: null,
        offeringEn: null,
        bioPl: null,
        bioEn: null,
        socialLinks: {},
        groups: [{ id: "g1", namePl: "Uczestnicy", nameEn: "Attendees", color: "#2563eb" }],
      },
    ],
    groups: [
      { id: "g1", namePl: "Uczestnicy", nameEn: "Attendees", color: "#2563eb", count: 1 },
      { id: "g2", namePl: "Prelegenci", nameEn: "Speakers", color: "#7c3aed", count: 0 },
    ],
    ...over,
  };
}

function renderList(enabled = true) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  return render(
    <QueryClientProvider client={client}>
      <EventAttendeesList slug="kongres" enabled={enabled} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  db.reset();
  authState.user = { id: "u1" };
  fetchAttendees.mockResolvedValue(directory());
  setVisibility.mockResolvedValue(true);
  fetchSpeakerSessions.mockResolvedValue(new Map());
});

describe("EventAttendeesList", () => {
  it("gość NIE PYTA BAZY i dostaje zaproszenie do zalogowania", async () => {
    authState.user = null;
    renderList();

    expect(await screen.findByText("eventFront.attendees.signInTitle")).toBeInTheDocument();
    expect(fetchAttendees).not.toHaveBeenCalled();
  });

  it("niezapisany dostaje zdanie o zapisie, a nie pustą listę", async () => {
    fetchAttendees.mockResolvedValue(
      directory({ blocked: "requester_not_participating", rows: [], totalCount: 0 }),
    );
    renderList();

    expect(await screen.findByText("eventFront.attendees.notRegisteredTitle")).toBeInTheDocument();
    expect(screen.queryByText("Anna Adamska")).not.toBeInTheDocument();
  });

  it("zapisany widzi osobę, jej grupę i odnośnik do profilu", async () => {
    renderList();

    expect(await screen.findByText("Anna Adamska")).toBeInTheDocument();
    expect(screen.getByText("Dyrektorka")).toBeInTheDocument();
    expect(screen.getByText("Uczestnicy")).toBeInTheDocument();
    // Karta jest WIZYTÓWKĄ: odnośnik do profilu stoi w oknie, a nie na karcie -
    // na karcie byłby drugim celem kliku obok przycisku, którym jest cała karta.
    expect(screen.queryByRole("link")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Anna Adamska/ }));
    const okno = await screen.findByRole("dialog");
    // Uczestnik to CZŁONEK, nie z definicji autor: profil każdej osoby stoi pod
    // `/people/<slug>`, a `/author` jest tylko dla roli/zaproszenia autora
    // (nie-autora odsyła 301 na `/people`, autora `/people` sam linkuje do huba).
    expect(within(okno).getByRole("link")).toHaveAttribute("href", "/people/anna-adamska");
  });

  it("Chatham House zabiera siatkę osób i wyszukiwarkę, a zostawia liczbę i grupy", async () => {
    fetchAttendees.mockResolvedValue(
      directory({ blocked: "chatham_house", chathamHouse: true, rows: [], totalCount: 120 }),
    );
    renderList();

    expect(await screen.findByText("eventFront.attendees.chathamTitle")).toBeInTheDocument();
    expect(screen.getByText("eventFront.attendees.groupsHeading")).toBeInTheDocument();
    // Liczba WYCHODZI - to jedyna rzecz, którą reguła pozwala powiedzieć. Bez słów „na
    // liście", bo tej listy tu nie ma.
    expect(screen.getByText('eventFront.attendees.groupCount:{"count":120}')).toBeInTheDocument();
    // Nazwiska, wyszukiwarki i listy nie ma.
    expect(screen.queryByText("Anna Adamska")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("eventFront.attendees.searchLabel")).not.toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "eventFront.attendees.listLabel" })).toBeNull();
  });

  it("przełącznik wysyła STAN DOCELOWY, nie prośbę o przełączenie", async () => {
    renderList();
    await screen.findByText("Anna Adamska");

    fireEvent.click(screen.getByRole("switch"));
    await waitFor(() => expect(setVisibility).toHaveBeenCalledTimes(1));
    expect(setVisibility).toHaveBeenCalledWith({ slug: "kongres", listed: false });
  });

  it("ukryte konto dostaje kartę z włączeniem widoczności zamiast przełącznika, a listę widzi nadal", async () => {
    fetchAttendees.mockResolvedValue(directory({ myDiscoverable: false, myListed: false }));
    renderList();

    expect(
      await screen.findByRole("region", { name: "accountVisibility.title" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
    // Własne ukrycie nie zabiera wglądu w listę osób, które się pokazały.
    expect(screen.getByText("Anna Adamska")).toBeInTheDocument();
  });

  it("po włączeniu konta wraca przełącznik wydarzenia - wypisany pozostaje wypisany", async () => {
    db.setResponse("profiles", ok(null));
    fetchAttendees
      .mockResolvedValueOnce(
        directory({ myDiscoverable: false, myListed: false, myOptOut: true, rows: [] }),
      )
      .mockResolvedValue(
        directory({ myDiscoverable: true, myListed: false, myOptOut: true, rows: [] }),
      );
    renderList();

    fireEvent.click(await screen.findByRole("button", { name: "accountVisibility.turnOn" }));

    expect(await screen.findByRole("switch")).not.toBeChecked();
    expect(screen.queryByRole("region", { name: "accountVisibility.title" })).toBeNull();
    expect(db.lastChain("profiles")?.argsOf("update")).toEqual([{ discoverable: true }]);
    expect(db.lastChain("profiles")?.argsOf("eq")).toEqual(["id", "u1"]);
    // Wypisanie się z tego wydarzenia to osobna decyzja i klik w kartę jej nie cofa.
    expect(setVisibility).not.toHaveBeenCalled();
  });

  it("przy Chatham House nie prosi o zgodę na cały serwis w zamian za listę, której nie ma", async () => {
    fetchAttendees.mockResolvedValue(
      directory({
        blocked: "chatham_house",
        chathamHouse: true,
        myDiscoverable: false,
        myListed: false,
        rows: [],
      }),
    );
    renderList();

    expect(await screen.findByText("eventFront.attendees.chathamTitle")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "accountVisibility.title" })).toBeNull();
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
  });

  it("przy Chatham House widoczne konto nadal ma swój przełącznik", async () => {
    fetchAttendees.mockResolvedValue(
      directory({ blocked: "chatham_house", chathamHouse: true, rows: [] }),
    );
    renderList();

    expect(await screen.findByRole("switch")).toBeChecked();
    // Nazwisk nikt nie zobaczy, więc zdanie o wizytówce przeczyłoby karcie obok.
    expect(screen.getByText("eventFront.attendees.listedHintChatham")).toBeInTheDocument();
    expect(screen.queryByText("eventFront.attendees.listedHint")).not.toBeInTheDocument();
  });

  it("bez Chatham House przełącznik mówi, co uczestnicy zobaczą", async () => {
    renderList();

    expect(await screen.findByText("eventFront.attendees.listedHint")).toBeInTheDocument();
    expect(screen.queryByText("eventFront.attendees.listedHintChatham")).not.toBeInTheDocument();
  });

  it("konto z innego serwisu dostaje wyjaśnienie bez przycisku i bez przełącznika", async () => {
    fetchAttendees.mockResolvedValue(
      directory({ myDiscoverable: false, myListed: false, myAccountElsewhere: true }),
    );
    renderList();

    const karta = await screen.findByRole("region", { name: "accountVisibility.elsewhere.title" });
    expect(karta).toHaveTextContent("accountVisibility.elsewhere.body");
    expect(screen.queryByRole("button", { name: "accountVisibility.turnOn" })).toBeNull();
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
    // Udział w wydarzeniu jest bez zmian, więc i wgląd w listę zostaje.
    expect(screen.getByText("Anna Adamska")).toBeInTheDocument();
  });

  it("przy Chatham House nie mówi o koncie z innego serwisu - listy i tak nie ma", async () => {
    fetchAttendees.mockResolvedValue(
      directory({
        blocked: "chatham_house",
        chathamHouse: true,
        myDiscoverable: false,
        myListed: false,
        myAccountElsewhere: true,
        rows: [],
      }),
    );
    renderList();

    expect(await screen.findByText("eventFront.attendees.chathamTitle")).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "accountVisibility.area" })).toBeNull();
    expect(screen.queryByText("accountVisibility.elsewhere.title")).not.toBeInTheDocument();
  });

  it("grupa z zerem osób nie jest filtrem - klikać w nią nie ma po co", async () => {
    renderList();
    await screen.findByText("Anna Adamska");

    // Dwie grupy w odpowiedzi, jedna z zerem - filtry nie pokazują ani jednej,
    // bo po odrzuceniu pustej zostaje jedna, a jedna grupa to nie wybór.
    expect(screen.queryByText("eventFront.attendees.allGroups")).not.toBeInTheDocument();
  });
});

describe("EventAttendeesList - zanim baza odpowie", () => {
  // Stan sieci jest globalny dla pliku - zostawiony wyłączony wstrzymałby
  // zapytania wszystkich następnych testów.
  afterEach(() => onlineManager.setOnline(true));

  const szkielet = (container: HTMLElement) => container.querySelector('[aria-busy="true"]');

  it("bez sieci zostaje szkielet, a nie wieść, że widoczne konto jest ukryte", async () => {
    onlineManager.setOnline(false);
    const { container } = renderList();

    expect(szkielet(container)).not.toBeNull();
    expect(fetchAttendees).not.toHaveBeenCalled();
    expect(screen.queryByRole("region", { name: "accountVisibility.title" })).toBeNull();
    expect(screen.queryByText("eventFront.attendees.empty")).not.toBeInTheDocument();

    // Sieć wróciła: zapytanie rusza samo i lista wchodzi w miejsce szkieletu.
    act(() => onlineManager.setOnline(true));
    expect(await screen.findByText("Anna Adamska")).toBeInTheDocument();
    expect(szkielet(container)).toBeNull();
  });

  it("lista, której nikt nie pobiera, nie kręci szkieletem bez końca i niczego nie twierdzi", () => {
    const { container } = renderList(false);

    expect(fetchAttendees).not.toHaveBeenCalled();
    expect(szkielet(container)).toBeNull();
    expect(screen.queryByRole("region", { name: "accountVisibility.title" })).toBeNull();
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
    expect(screen.queryByText("eventFront.attendees.empty")).not.toBeInTheDocument();
  });

  it("gość bez sieci dostaje zaproszenie do zalogowania, a nie szkielet", () => {
    authState.user = null;
    onlineManager.setOnline(false);
    const { container } = renderList();

    expect(screen.getByText("eventFront.attendees.signInTitle")).toBeInTheDocument();
    expect(szkielet(container)).toBeNull();
  });
});

describe("EventAttendeesList - po włączeniu widoczności konta", () => {
  const ukryte = () => directory({ myDiscoverable: false, myListed: false, rows: [] });

  /** Klik z klawiatury w przycisk karty: fokus stoi na nim, zanim zadziała. */
  async function wlaczKonto(): Promise<HTMLElement> {
    const button = await screen.findByRole("button", { name: "accountVisibility.turnOn" });
    button.focus();
    expect(document.activeElement).toBe(button);
    fireEvent.click(button);
    return button;
  }

  it("fokus przechodzi na obszar, w którym zamiast karty stoi przełącznik", async () => {
    db.setResponse("profiles", ok(null));
    fetchAttendees.mockResolvedValueOnce(ukryte()).mockResolvedValue(directory());
    renderList();
    await wlaczKonto();

    const przelacznik = await screen.findByRole("switch");
    const obszar = screen.getByRole("group", { name: "accountVisibility.area" });
    await waitFor(() => expect(document.activeElement).toBe(obszar));
    expect(obszar.contains(przelacznik)).toBe(true);
  });

  it("ODMOWA zapisu zostawia kartę, a fokus na przycisku do ponowienia", async () => {
    db.setResponse("profiles", fail("denied"));
    fetchAttendees.mockResolvedValue(ukryte());
    renderList();
    const button = await wlaczKonto();

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("accountVisibility.saveError"));
    expect(button).toBeInTheDocument();
    expect(document.activeElement).toBe(button);
  });

  it("kto w trakcie zapisu przeszedł do wyszukiwarki, zostaje w niej", async () => {
    const zapis = new Promise<(value: SupabaseResult) => void>((wyszlo) => {
      db.setResponse("profiles", () => new Promise<SupabaseResult>((resolve) => wyszlo(resolve)));
    });
    fetchAttendees.mockResolvedValueOnce(ukryte()).mockResolvedValue(directory());
    renderList();
    await wlaczKonto();
    const szukajka = screen.getByLabelText("eventFront.attendees.searchLabel");
    szukajka.focus();

    (await zapis)(ok(null));
    expect(await screen.findByRole("switch")).toBeInTheDocument();
    expect(await screen.findByText("Anna Adamska")).toBeInTheDocument();
    expect(document.activeElement).toBe(szukajka);
  });

  it("prelegent pojawia się na liście od razu z podpisem o swoich panelach", async () => {
    // Dopóki konto jest ukryte, baza nie oddaje jego zgłoszenia w mapie paneli.
    // Mapa trzymana w pamięci przez pięć minut zostawiłaby kartę bez podpisu.
    db.setResponse("profiles", ok(null));
    fetchAttendees.mockResolvedValueOnce(ukryte()).mockResolvedValue(directory());
    fetchSpeakerSessions.mockResolvedValueOnce(new Map()).mockResolvedValue(
      new Map([
        [
          "r1",
          [
            {
              sessionId: "ses-1",
              titlePl: "Panel otwarcia",
              titleEn: "Opening panel",
              startsAt: null,
              endsAt: null,
              role: "speaker",
            },
          ],
        ],
      ]),
    );
    renderList();
    await wlaczKonto();

    expect(await screen.findByText("Anna Adamska")).toBeInTheDocument();
    expect(await screen.findByText(/eventFront\.directory\.kind\.speaker/)).toBeInTheDocument();
  });
});

describe("EventAttendeesList - okna profilu osoby i instytucji", () => {
  it("klik w kartę otwiera okno z nazwiskiem, stanowiskiem, firmą i pełnym profilem", async () => {
    renderList();
    await screen.findByText("Anna Adamska");

    fireEvent.click(
      screen.getByRole("button", {
        name: 'eventFront.directory.openPerson:{"name":"Anna Adamska"}',
      }),
    );
    const okno = await screen.findByRole("dialog");

    expect(within(okno).getByRole("heading", { name: "Anna Adamska" })).toBeInTheDocument();
    expect(within(okno).getByText("Dyrektorka")).toBeInTheDocument();
    // Firma w oknie osoby jest przejściem do okna instytucji, nie martwym tekstem.
    expect(
      within(okno).getByRole("button", {
        name: 'eventFront.directory.openCompany:{"name":"Alfa"}',
      }),
    ).toBeInTheDocument();
    const profil = within(okno).getByRole("link", { name: /eventFront\.directory\.fullProfile/ });
    expect(profil).toHaveAttribute("href", "/people/anna-adamska");
  });

  it("nazwa firmy otwiera okno instytucji z osobami z tej firmy - i tylko z niej", async () => {
    fetchAttendees.mockResolvedValue(
      directory({
        totalCount: 3,
        rows: [
          row({ registrationId: "r1", name: "Anna Adamska", company: "Alfa" }),
          row({ registrationId: "r2", name: "Bartosz Bielecki", company: "ALFA" }),
          row({ registrationId: "r3", name: "Celina Czarnecka", company: "Beta" }),
        ],
      }),
    );
    renderList();
    await screen.findByText("Anna Adamska");

    // Dwie karty z tą samą firmą (wielkość liter nie odróżnia instytucji) -
    // klik w pierwszą z nich.
    const firmy = screen.getAllByRole("button", { name: /eventFront\.directory\.openCompany/ });
    expect(firmy).toHaveLength(3);
    fireEvent.click(firmy[0]);
    const okno = await screen.findByRole("dialog");

    expect(within(okno).getByRole("heading", { name: "Alfa" })).toBeInTheDocument();
    // Klik w firmę NIE otwiera okna osoby z tej samej karty - przycisk firmy
    // leży nad przyciskiem karty, a nie w nim.
    expect(within(okno).queryByRole("heading", { name: "Anna Adamska" })).not.toBeInTheDocument();
    expect(within(okno).getByRole("button", { name: /Anna Adamska/ })).toBeInTheDocument();
    expect(within(okno).getByRole("button", { name: /Bartosz Bielecki/ })).toBeInTheDocument();
    expect(within(okno).queryByText("Celina Czarnecka")).not.toBeInTheDocument();
  });

  it("nazwy przycisków karty niosą nazwisko i nazwę firmy", async () => {
    renderList();
    await screen.findByText("Anna Adamska");

    // Dwadzieścia cztery „Otwórz profil" na stronie to dla czytnika ekranu lista
    // nierozróżnialnych pozycji.
    const osoba = screen.getByRole("button", { name: /Anna Adamska/ });
    expect(osoba).toHaveAttribute("aria-haspopup", "dialog");
    const firma = screen.getByRole("button", { name: /Alfa/ });
    expect(firma).toHaveAttribute("aria-haspopup", "dialog");
    expect(firma).not.toBe(osoba);
    // Firma nie siedzi w przycisku osoby - zagnieżdżone przyciski to błąd HTML.
    expect(osoba.contains(firma)).toBe(false);
  });
});
