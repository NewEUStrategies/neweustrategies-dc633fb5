// Edytory widgetów wydarzeniowych: odliczanie, karta odliczania, umawianie
// spotkań 1-1 i sponsorzy.
//
// Wspólna reguła: PANEL POKAZUJE TO, CO RYSUJE STRONA. Widoki czytają treść
// przez `getBool` / `getNum` / `asOneOf` i klamry (np. horyzont 1-90 dni), a
// panele czytały ją po swojemu (`!== false`, surowa liczba). Na treści
// z importu („false" jako napis, 500 dni, rozmiar „xl") panel pokazywał więc
// stan, którego strona nie rysuje (NAPRAWIONE 2026-10-18). Do tego:
//  - odliczanie: data celu to czas polski, jak w bloku odliczania; tryb
//    wydarzenia podmienia ją na wybór wydarzenia;
//  - karta: liczba uczestników bez ułamków i wartości ujemnych, pola znikają
//    razem z wyłączonym przełącznikiem;
//  - spotkania: terminy jednej osoby i terminy z wydarzenia mają własny wybór;
//  - sponsorzy: pusty wiersz zostaje w panelu, choć strona go nie rysuje.
//
// Granice: Supabase (łańcuch z `@/test/supabaseChain`), atrapy Radix
// Select/Switch, i18n jako echo klucza, sesja/tenant i server fny jak
// w sąsiednich testach, biblioteka mediów (osobny test) jako pusta atrapa.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { useState, type ReactNode } from "react";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { renderWithQueryClient } from "@/test/renderWithQueryClient";
import { ok, supabaseFromStub, type SupabaseFromStub } from "@/test/supabaseChain";
import type { Json, WidgetNode } from "@/lib/builder/types";
import { EventCountdownEditor } from "../EventCountdownEditor";
import { MeetingBookingEditor } from "../MeetingBookingEditor";
import { SponsorsEditor } from "../SponsorsEditor";
import { selectWithOption } from "@/test/builder/panels";
import { enterNumber } from "@/test/numberField";
import { itemAction, openItem } from "@/test/editorPanel";
import { parseSponsorTiers } from "@/lib/events/sponsors";

const db: { current: SupabaseFromStub } = { current: supabaseFromStub() };

vi.mock("react-i18next", async () => {
  const { reactI18nextStub } = await import("@/test/i18nStub");
  return reactI18nextStub();
});
vi.mock("@/components/ui/select", async () => {
  const React = await import("react");
  const { radixSelectStub } = await import("@/test/reactStubs");
  return radixSelectStub(React);
});
vi.mock("@/components/ui/switch", async () => {
  const React = await import("react");
  const { radixSwitchStub } = await import("@/test/reactStubs");
  return radixSwitchStub(React);
});
vi.mock("@/components/admin/editor-panel/panelSections", async () => {
  const { openPanelSectionsStub } = await import("@/test/editorPanel");
  return openPanelSectionsStub();
});
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: (table: string) => db.current.from(table) },
}));
vi.mock("@/components/admin/media/MediaPickerDialog", () => ({ MediaPickerDialog: () => null }));
vi.mock("@tanstack/react-start", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  const { serverFnStubModule } = await import("@/test/serverFnHarness");
  return { ...actual, ...serverFnStubModule(), useServerFn: () => async () => ({}) };
});
vi.mock("@/hooks/useAuth", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...actual,
    useRequiredTenant: () => "tenant-test",
    useCurrentTenantId: () => "tenant-test",
  };
});

type Editor = (props: {
  c: WidgetNode["content"];
  lang: "pl" | "en";
  setContent: (k: string, v: Json) => void;
}) => ReactNode;

function renderStateful(Editor: Editor, initial: WidgetNode["content"], lang: "pl" | "en" = "pl") {
  const written: Array<[string, Json]> = [];
  function Host() {
    const [content, setContent] = useState<WidgetNode["content"]>(initial);
    return (
      <Editor
        c={content}
        lang={lang}
        setContent={(k, v) => {
          written.push([k, v]);
          setContent((prev) => ({ ...prev, [k]: v }));
        }}
      />
    );
  }
  const view = renderWithQueryClient(<Host />);
  const last = (key: string) => written.filter(([k]) => k === key).at(-1)?.[1];
  return { ...view, written, last };
}

/** `PropField` nie wiąże etykiety z kontrolką - szukamy w jej opakowaniu. */
function fieldOf(label: string, index = 0): HTMLInputElement {
  const wrapper = screen.getAllByText(label, { selector: "label" })[index]?.parentElement;
  const field = wrapper?.querySelector<HTMLInputElement>("input, textarea, select");
  if (!field) throw new Error(`test: brak kontrolki „${label}"`);
  return field;
}
const hasLabel = (label: string): boolean =>
  screen.queryAllByText(label, { selector: "label" }).length > 0;

const EVENT_SEARCH = "builder.eventPicker.search";
/** Pole wyboru rekordu (`RecordPicker`): otwarcie listy i wybór pozycji. */
async function pickRecord(placeholder: string, name: RegExp): Promise<void> {
  fireEvent.focus(screen.getByPlaceholderText(placeholder));
  fireEvent.click(await screen.findByRole("option", { name }));
}

beforeEach(() => {
  db.current = supabaseFromStub();
  const szczyt = {
    id: "ev-1",
    slug: "szczyt",
    title_pl: "Szczyt",
    title_en: "Summit",
    starts_at: "2026-11-05T08:00:00Z",
    timezone: null,
    status: "published",
  };
  db.current.setResponse("events", (chain) => ok(chain.has("maybeSingle") ? szczyt : [szczyt]));
  for (const table of ["pages", "posts"]) db.current.setResponse(table, ok([]));
  db.current.setResponse("profiles_public", (chain) =>
    chain.has("maybeSingle")
      ? ok({ id: "u-1", display_name: "Anna Nowak", avatar_url: null })
      : ok([{ id: "u-1", display_name: "Anna Nowak", avatar_url: null }]),
  );
  vi.spyOn(console, "error").mockImplementation(() => {});
});

const COUNTDOWN = "builder.eventCountdown.";
const MEETING = "builder.meetingEditor.";
const CountdownCard: Editor = (props) => <EventCountdownEditor {...props} card />;
/** Opcja przełącznika `SegmentedControl`. */
const option = (name: string): HTMLElement => screen.getByRole("button", { name });

describe("EventCountdownEditor - data celu", () => {
  const dateField = () => fieldOf(`${COUNTDOWN}date`);

  it("pracuje w czasie polskim, niezależnie od strefy komputera redaktora", () => {
    const { written } = renderStateful(EventCountdownEditor, {
      targetAt: "2026-11-05T17:30:00.000Z",
    });
    expect(dateField().value).toBe("2026-11-05T18:30");
    // Lipiec: czas letni, więc przesunięcie wynosi dwie godziny.
    fireEvent.change(dateField(), { target: { value: "2026-07-05T18:30" } });
    expect(written).toEqual([["targetAt", "2026-07-05T16:30:00.000Z"]]);
    expect(dateField().value).toBe("2026-07-05T18:30");
  });

  it("wyczyszczona data zapisuje pusty napis, a uszkodzona daje puste pole", () => {
    const { written } = renderStateful(EventCountdownEditor, {
      targetAt: "2026-01-01T08:00:00.000Z",
    });
    fireEvent.change(dateField(), { target: { value: "" } });
    expect(written).toEqual([["targetAt", ""]]);
    cleanup();
    renderStateful(EventCountdownEditor, { targetAt: "jutro rano" });
    expect(dateField().value).toBe("");
  });

  it("tryb wydarzenia podmienia pole daty na wybór wydarzenia", async () => {
    const { written } = renderStateful(EventCountdownEditor, {});
    fireEvent.click(option(`${COUNTDOWN}sourceEvent`));
    expect(hasLabel(`${COUNTDOWN}date`)).toBe(false);
    await pickRecord(EVENT_SEARCH, /^Szczyt/);
    expect(written).toEqual([
      ["mode", "event"],
      ["eventId", "ev-1"],
    ]);
  });
});

describe("EventCountdownEditor - teksty i wygląd", () => {
  it("teksty i link zapisują klucze edytowanego języka", () => {
    const { written } = renderStateful(EventCountdownEditor, {}, "en");
    const typed: ReadonlyArray<readonly [string, string, string]> = [
      ["title (EN)", "Starts in", "title_en"],
      ["liveText (EN)", "Live!", "doneText_en"],
      ["endedText (EN)", "Over", "endedText_en"],
      ["link", "/events/x", "href"],
      ["cta (EN)", "Join", "ctaLabel_en"],
    ];
    for (const [label, value] of typed) {
      fireEvent.change(fieldOf(COUNTDOWN + label), { target: { value } });
    }
    expect(written).toEqual(typed.map(([, value, key]) => [key, value]));
  });

  it("rozmiar spoza listy pokazuje ten, który rysuje widok", () => {
    const { written } = renderStateful(EventCountdownEditor, { size: "xl" });
    expect(option(`${COUNTDOWN}size_md`)).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(option(`${COUNTDOWN}size_lg`));
    expect(written).toEqual([["size", "lg"]]);
  });

  it.each([
    ["napis „false”", "false", false],
    ["zero", 0, false],
    ["brak wartości", undefined, true],
  ] as const)("sekundy: %s czyta się jak w widoku", (_l, raw, checked) => {
    const { written } = renderStateful(
      EventCountdownEditor,
      raw === undefined ? {} : { showSeconds: raw },
    );
    const toggle = fieldOf(`${COUNTDOWN}showSeconds`);
    expect(toggle.checked).toBe(checked);
    fireEvent.click(toggle);
    expect(written).toEqual([["showSeconds", !checked]]);
  });

  it("ukrycie po zakończeniu zabiera pole tekstu, którego nikt by nie zobaczył", () => {
    const { written } = renderStateful(EventCountdownEditor, {});
    expect(hasLabel(`${COUNTDOWN}endedText (PL)`)).toBe(true);
    fireEvent.click(fieldOf(`${COUNTDOWN}hideAfterEnd`));
    expect(written).toEqual([["hideAfterEnd", true]]);
    expect(hasLabel(`${COUNTDOWN}endedText (PL)`)).toBe(false);
  });
});

describe("EventCountdownEditor - karta", () => {
  const attendees = () => fieldOf(`${COUNTDOWN}attendees`);

  it("pola karty nie stoją przy zwykłym odliczaniu, które ich nie rysuje", () => {
    renderStateful(EventCountdownEditor, {});
    for (const key of ["image", "showAttendees", "showLocation", "animations"]) {
      expect(hasLabel(COUNTDOWN + key), key).toBe(false);
    }
  });

  it.each([
    ["ułamek", 12.6, "13"],
    ["ujemna", -4, ""],
    ["napis (widok go nie liczy)", "12", ""],
    ["brak", undefined, ""],
  ] as const)("liczba uczestników: %s pokazuje to, co karta", (_l, raw, shown) => {
    renderStateful(CountdownCard, raw === undefined ? {} : { attendees: raw });
    expect(attendees().value).toBe(shown);
  });

  it.each([
    ["-5", 0],
    ["7", 7],
    ["", 0],
  ] as const)("wpisanie „%s” zapisuje %d", (typed, saved) => {
    const { written } = renderStateful(CountdownCard, { attendees: 3 });
    enterNumber(attendees(), typed);
    expect(written).toEqual([["attendees", saved]]);
  });

  it("wyłączony przełącznik chowa pole, które od niego zależy", () => {
    const { written } = renderStateful(CountdownCard, { showAttendees: "0" }, "en");
    expect(hasLabel(`${COUNTDOWN}attendees`)).toBe(false);
    fireEvent.click(fieldOf(`${COUNTDOWN}showAttendees`));
    expect(hasLabel(`${COUNTDOWN}attendees`)).toBe(true);
    fireEvent.change(fieldOf(`${COUNTDOWN}location (EN)`), { target: { value: "Brussels" } });
    fireEvent.click(fieldOf(`${COUNTDOWN}showLocation`));
    expect(hasLabel(`${COUNTDOWN}location (EN)`)).toBe(false);
    expect(written).toEqual([
      ["showAttendees", true],
      ["location_en", "Brussels"],
      ["showLocation", false],
    ]);
  });

  it("okładka, odliczanie, animacje i dopisek zapisują swoje klucze", () => {
    const { written } = renderStateful(CountdownCard, { enableAnimations: "false" });
    fireEvent.change(screen.getByPlaceholderText("builder.imageSlot.urlPlaceholder"), {
      target: { value: "https://cdn.test/okladka.jpg" },
    });
    fireEvent.click(fieldOf(`${COUNTDOWN}showCountdown`));
    expect(fieldOf(`${COUNTDOWN}animations`).checked).toBe(false);
    fireEvent.click(fieldOf(`${COUNTDOWN}animations`));
    fireEvent.change(fieldOf(`${COUNTDOWN}liveHint (PL)`), { target: { value: "Dołącz" } });
    expect(written).toEqual([
      ["image", "https://cdn.test/okladka.jpg"],
      ["showCountdown", false],
      ["enableAnimations", true],
      ["doneHint_pl", "Dołącz"],
    ]);
  });

  it("w trybie wydarzenia puste pola mówią, co pokaże strona", () => {
    renderStateful(CountdownCard, { mode: "event" });
    for (const key of ["imageHint", "linkHint", "attendeesHint", "locationHint"]) {
      expect(screen.getByText(COUNTDOWN + key)).toBeInTheDocument();
    }
  });
});

describe("MeetingBookingEditor", () => {
  const days = () => fieldOf(`${MEETING}daysAhead`);

  it.each([
    ["za duży", 500, "90"],
    ["zero", 0, "1"],
    ["ułamek", 7.6, "8"],
    ["nie-liczba", "abc", "14"],
    ["brak", undefined, "14"],
  ] as const)("horyzont %s pokazuje tyle dni, o ile widok zapyta bazę", (_l, raw, shown) => {
    renderStateful(MeetingBookingEditor, raw === undefined ? {} : { daysAhead: raw });
    expect(days().value).toBe(shown);
  });

  it("horyzont w zakresie zapisuje się od razu, wyczyszczenie - wcale", () => {
    const { written } = renderStateful(MeetingBookingEditor, { daysAhead: 14 });
    enterNumber(days(), "");
    expect(written).toEqual([]);
    expect(days().value).toBe("14");
    enterNumber(days(), "30");
    expect(written).toEqual([["daysAhead", 30]]);
  });

  it("nagłówek i wstęp zapisują klucze edytowanego języka", () => {
    const { written } = renderStateful(MeetingBookingEditor, {}, "en");
    fireEvent.change(fieldOf(`${MEETING}heading (EN)`), { target: { value: "Book" } });
    fireEvent.change(fieldOf(`${MEETING}intro (EN)`), { target: { value: "Pick a slot" } });
    expect(written).toEqual([
      ["heading_en", "Book"],
      ["intro_en", "Pick a slot"],
    ]);
  });

  it("terminy jednej osoby: wybór zapisuje identyfikator, odpięcie pusty napis", async () => {
    const { last } = renderStateful(MeetingBookingEditor, {});
    expect(hasLabel(`${MEETING}showHost`)).toBe(false);
    await pickRecord("builder.picker.searchProfiles", /Anna Nowak/);
    expect(last("hostUserId")).toBe("u-1");
    fireEvent.click(option("builder.picker.unbindProfile"));
    expect(last("hostUserId")).toBe("");
  });

  it("terminy z wydarzenia: wybór wydarzenia zamiast osoby i osoba przy terminie", async () => {
    const { written } = renderStateful(MeetingBookingEditor, { showHost: "false" });
    fireEvent.click(option(`${MEETING}sourceEvent`));
    expect(hasLabel(`${MEETING}host`)).toBe(false);
    await pickRecord(EVENT_SEARCH, /^Szczyt/);
    const showHost = fieldOf(`${MEETING}showHost`);
    expect(showHost.checked).toBe(false);
    fireEvent.click(showHost);
    expect(written).toEqual([
      ["mode", "event"],
      ["eventId", "ev-1"],
      ["showHost", true],
    ]);
  });

  it("dodawanie terminów: „false” z importu jest wyłączone", () => {
    const { written } = renderStateful(MeetingBookingEditor, { allowHostManage: "false" });
    const toggle = fieldOf(`${MEETING}allowHostManage`);
    expect(toggle.checked).toBe(false);
    fireEvent.click(toggle);
    expect(written).toEqual([["allowHostManage", true]]);
  });
});

describe("SponsorsEditor", () => {
  const T = "builder.sponsorsEditor.";
  type Row = Record<string, Json>;
  const sponsor = (over: Row = {}): Row => ({
    id: "s-1",
    name: "Alfa",
    logo: "",
    url: "",
    description_pl: "",
    description_en: "",
    ...over,
  });
  const tier = (over: Row = {}): Row => ({
    id: "tier-1",
    name_pl: "Główni",
    name_en: "Main",
    size: "lg",
    sponsors: [],
    ...over,
  });
  /** Pozycja edytowana jest wszędzie druga: zapis pod złym rodzicem zmieni pierwszą. */
  const nested = (over: { tier?: Row; sponsor?: Row } = {}): Row[] => [
    tier(),
    tier({
      id: "tier-2",
      name_pl: "Medialni",
      name_en: "Media",
      sponsors: [sponsor(), sponsor({ id: "s-2", name: "Beta", ...over.sponsor })],
      ...over.tier,
    }),
  ];
  const addTo = (key: string) => {
    const list = within(screen.getByRole("group", { name: T + key }));
    fireEvent.click(list.getAllByRole("button", { name: "common.add" })[0]!);
  };

  it.each([
    ["pl", "tier", "tierName (PL)", "name_pl", "Partnerzy"],
    ["en", "tier", "tierName (EN)", "name_en", "Partners"],
    ["pl", "sponsor", "name", "name", "Gamma"],
    ["pl", "sponsor", "link", "url", "https://beta.test"],
    ["pl", "sponsor", "description (PL)", "description_pl", "Partner"],
    ["en", "sponsor", "description (EN)", "description_en", "Partner"],
  ] as const)("%s, %s: pole %s zapisuje tylko %s", (lang, level, label, key, value) => {
    const { last } = renderStateful(SponsorsEditor, { tiers: nested() }, lang);
    openItem(lang === "pl" ? "Medialni" : "Media");
    if (level === "sponsor") openItem("Beta");
    fireEvent.change(fieldOf(T + label), { target: { value } });
    expect(last("tiers")).toEqual(nested({ [level]: { [key]: value } }));
  });

  it("logo zapisuje się u swojego sponsora, a wyczyszczona nazwa nie kasuje wiersza", () => {
    const { last } = renderStateful(SponsorsEditor, { tiers: nested() });
    openItem("Medialni");
    openItem("Beta");
    fireEvent.change(fieldOf(`${T}name`), { target: { value: "" } });
    fireEvent.change(screen.getByPlaceholderText("builder.imageSlot.urlPlaceholder"), {
      target: { value: "https://cdn.test/b.png" },
    });
    expect(last("tiers")).toEqual(
      nested({ sponsor: { name: "", logo: "https://cdn.test/b.png" } }),
    );
  });

  it("nowy poziom i sponsor mają komplet pól, a pusty sponsor zostaje w panelu", () => {
    const { last } = renderStateful(SponsorsEditor, { tiers: [tier()] });
    addTo("sponsors");
    expect(fieldOf(`${T}name`).value).toBe("");
    addTo("tiers");
    expect(last("tiers")).toEqual([
      tier({ sponsors: [sponsor({ id: expect.stringMatching(/^spo-./), name: "" })] }),
      tier({
        id: expect.stringMatching(/^tier-./),
        name_pl: "Poziom 2",
        name_en: "Tier 2",
        size: "md",
      }),
    ]);
  });

  it("kopia poziomu i sponsora ma własny identyfikator - to klucz na stronie", () => {
    const { last } = renderStateful(SponsorsEditor, { tiers: nested() });
    openItem("Medialni");
    itemAction("Beta", "duplicate");
    itemAction("Medialni", "duplicate");
    const tiers = parseSponsorTiers({ tiers: last("tiers") ?? [] });
    for (const rows of [tiers, tiers[1]!.sponsors]) {
      expect(rows).toHaveLength(3);
      expect(new Set(rows.map((row) => row.id)).size).toBe(3);
    }
  });

  it("nieznany rozmiar pokazuje średni, a opis przy nim uprzedza, że strona go nie rysuje", () => {
    const { last } = renderStateful(SponsorsEditor, {
      tiers: [tier({ size: "xl", sponsors: [sponsor()] })],
    });
    expect(selectWithOption("lg").value).toBe("md");
    expect(screen.getByText(`${T}descriptionHint`)).toBeInTheDocument();
    fireEvent.change(selectWithOption("lg"), { target: { value: "lg" } });
    expect(last("tiers")).toEqual([tier({ sponsors: [sponsor()] })]);
    expect(screen.queryByText(`${T}descriptionHint`)).toBeNull();
  });

  it("nagłówek, wstęp i wygląd zapisują swoje klucze", () => {
    const { written } = renderStateful(SponsorsEditor, { accentColor: "#123456" }, "en");
    const grayscale = screen.getByRole("switch", { name: `${T}grayscale` });
    expect(grayscale).toBeChecked();
    fireEvent.change(fieldOf(`${T}heading (EN)`), { target: { value: "Sponsors" } });
    fireEvent.change(fieldOf(`${T}intro (EN)`), { target: { value: "Thanks" } });
    fireEvent.click(grayscale);
    fireEvent.change(fieldOf(`${T}accent`), { target: { value: "" } });
    expect(written).toEqual([
      ["heading_en", "Sponsors"],
      ["intro_en", "Thanks"],
      ["grayscale", false],
      ["accentColor", ""],
    ]);
  });

  it("treść z importu: „false” wyłącza szare logo, a śmieci nie dają wierszy", () => {
    renderStateful(SponsorsEditor, {
      grayscale: "false",
      tiers: ["x", tier({ sponsors: ["x", null, sponsor()] })],
    });
    expect(screen.getByRole("switch", { name: `${T}grayscale` })).not.toBeChecked();
    // Poziom i jego jedyny sponsor.
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
  });

  it("zapis przez `updateContent` liczy zmianę z bieżącej treści", () => {
    const setContent = vi.fn();
    const current: WidgetNode["content"] = { tiers: nested({ sponsor: { logo: "/nowe.png" } }) };
    renderWithQueryClient(
      <SponsorsEditor
        c={{ tiers: nested() }}
        lang="pl"
        setContent={setContent}
        updateContent={(mut) => mut(current)}
      />,
    );
    openItem("Medialni");
    openItem("Beta");
    fireEvent.change(fieldOf(`${T}name`), { target: { value: "Gamma" } });
    expect(current.tiers).toEqual(nested({ sponsor: { logo: "/nowe.png", name: "Gamma" } }));
    expect(setContent).not.toHaveBeenCalled();
  });
});
