// Harmonogram wydarzenia: dni -> sesje -> prelegenci i sponsorzy przerwy.
//
// Wspólna lista ma własne testy, więc tu stoi tylko to, co jest harmonogramu:
// klucz każdego pola, zapis we właściwym dniu i sesji, dane z profilu oraz
// zgodność panelu z widokiem.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { fireEvent, screen, within } from "@testing-library/react";
import { renderWithQueryClient } from "@/test/renderWithQueryClient";
import { itemAction, itemTitles, openItem } from "@/test/editorPanel";
import type { Json, WidgetContent } from "@/lib/builder/types";
import { parseScheduleDays } from "@/lib/events/schedule";
import { EventScheduleView } from "@/components/builder/organisms/widget-view/EventScheduleView";
import { EventScheduleEditor } from "../EventScheduleEditor";
import type { UpdateContent } from "../shared";

vi.mock("react-i18next", async () => {
  const { reactI18nextStub } = await import("@/test/i18nStub");
  return reactI18nextStub();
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
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: vi.fn(), rpc: vi.fn() } }));
vi.mock("@/components/admin/media/MediaPickerDialog", () => ({ MediaPickerDialog: () => null }));
interface FieldStub {
  label?: string;
  value: string;
  onChange: (value: string) => void;
}
vi.mock("../ImageSlot", () => ({
  ImageSlot: ({ label, value, onChange }: FieldStub) => (
    <input aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}));
vi.mock("../../../molecules/PageUrlAutocomplete", async () => {
  const { Input } = await import("@/components/ui/input");
  return {
    PageUrlAutocomplete: ({ value, onChange }: FieldStub) => (
      <Input value={value} onChange={(e) => onChange(e.target.value)} />
    ),
  };
});
const PROFILE = { id: "u-1", display_name: "Anna Nowak", avatar_url: "/an.png" };
vi.mock("../ProfilePicker", () => ({
  ProfilePicker: (props: { onPick: (hit: { id: string }) => void; onClear: () => void }) => (
    <>
      <button onClick={() => props.onPick(PROFILE)}>pełny profil</button>
      <button onClick={() => props.onPick({ id: "u-2" })}>pusty profil</button>
      <button onClick={props.onClear}>odepnij</button>
    </>
  ),
}));

type Row = Record<string, Json>;
const T = "builder.scheduleEditor.";

const speaker = (over: Row = {}): Row => ({
  id: "sp-1",
  userId: "",
  name: "Ewa",
  role_pl: "",
  role_en: "",
  photo: "",
  ...over,
});
const sponsor = (over: Row = {}): Row => ({
  id: "spn-1",
  name: "Alfa",
  logo: "",
  url: "",
  ...over,
});
const session = (over: Row = {}): Row => ({
  id: "s-1",
  timeStart: "",
  timeEnd: "",
  kind: "session",
  title_pl: "Otwarcie",
  title_en: "Opening",
  description_pl: "",
  description_en: "",
  room: "",
  href: "",
  speakers: [],
  sponsors: [],
  ...over,
});
const day = (over: Row = {}): Row => ({
  id: "day-1",
  label_pl: "Dzień 1",
  label_en: "Day 1",
  date: "",
  sessions: [],
  ...over,
});

/** Pozycja edytowana jest wszędzie druga: zapis pod złym rodzicem zmieni pierwszą. */
const nested = (over: { day?: Row; session?: Row; speaker?: Row; sponsor?: Row } = {}): Row[] => [
  day(),
  day({
    id: "day-2",
    label_pl: "Dzień 2",
    label_en: "Day 2",
    sessions: [
      session(),
      session({
        id: "s-2",
        kind: "break",
        title_pl: "Kawa",
        title_en: "Coffee",
        speakers: [speaker(), speaker({ id: "sp-2", name: "Jan", ...over.speaker })],
        sponsors: [sponsor(), sponsor({ id: "spn-2", name: "Beta", ...over.sponsor })],
        ...over.session,
      }),
    ],
    ...over.day,
  }),
];

function renderEditor(initial: WidgetContent, lang: "pl" | "en" = "pl") {
  const written: Array<[string, Json]> = [];
  function Host() {
    const [content, setContent] = useState(initial);
    return (
      <EventScheduleEditor
        c={content}
        lang={lang}
        setContent={(key, value) => {
          written.push([key, value]);
          setContent((prev) => ({ ...prev, [key]: value }));
        }}
      />
    );
  }
  const view = renderWithQueryClient(<Host />);
  const last = (key: string) => written.filter(([k]) => k === key).at(-1)?.[1];
  return { ...view, written, last };
}

const change = (label: string, value: string) =>
  fireEvent.change(screen.getByRole("textbox", { name: label }), { target: { value } });
const list = (key: string) => within(screen.getByRole("group", { name: T + key }));
const addTo = (key: string) =>
  fireEvent.click(list(key).getAllByRole("button", { name: "common.add" })[0]!);

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("EventScheduleEditor - ustawienia widgetu", () => {
  it.each([
    [`${T}heading (EN)`, "heading_en", "Schedule"],
    [`${T}intro (EN)`, "intro_en", "Two days"],
  ])("%s zapisuje klucz edytowanego języka", (label, key, value) => {
    const { written } = renderEditor({ heading_pl: "Agenda" }, "en");
    change(label, value);
    expect(written).toEqual([[key, value]]);
  });

  it("wyczyszczony kolor akcentu daje pusty napis", () => {
    const { last } = renderEditor({ accentColor: "#111111" });
    change(`${T}accent`, "");
    expect(last("accentColor")).toBe("");
  });

  it.each([undefined, 0, 1, 2, 3, "1", "2"])(
    "kolumny %j: panel pokazuje układ strony",
    (stored) => {
      const content: WidgetContent = {
        days: [day({ sessions: [session()] })],
        ...(stored === undefined ? {} : { columns: stored }),
      };
      const page = renderWithQueryClient(<EventScheduleView c={content} lang="pl" />);
      const two = page.container.querySelector('[class*="md:grid-cols-2"]') !== null;
      page.unmount();

      const { last } = renderEditor(content);
      const option = (key: string) => list("columns").getByRole("button", { name: T + key });
      expect(option("columnsTwo")).toHaveAttribute("aria-pressed", String(two));
      expect(option("columnsOne")).toHaveAttribute("aria-pressed", String(!two));
      fireEvent.click(option(two ? "columnsOne" : "columnsTwo"));
      expect(last("columns")).toBe(two ? 1 : 2);
    },
  );

  it.each([
    ["dayTabs", "showDayTabs"],
    ["openProfile", "openProfile"],
  ])("przełącznik %s jest domyślnie włączony, a „false” z importu go wyłącza", (label, key) => {
    const { last, unmount } = renderEditor({});
    const toggle = () => screen.getByRole("switch", { name: T + label });
    expect(toggle()).toBeChecked();
    fireEvent.click(toggle());
    expect(last(key)).toBe(false);
    unmount();
    renderEditor({ [key]: "false" });
    expect(toggle()).not.toBeChecked();
  });
});

describe("EventScheduleEditor - pola dnia i sesji", () => {
  type Level = "day" | "session" | "speaker" | "sponsor";
  const PATH = ["Dzień 2", "Kawa"];
  const OPEN: Record<Level, string[]> = {
    day: PATH.slice(0, 1),
    session: PATH,
    speaker: [...PATH, "Jan"],
    sponsor: [...PATH, "Beta"],
  };

  it.each<[Level, string, string, string]>([
    ["day", "dayLabel (PL)", "label_pl", "Warsztaty"],
    ["session", "title (PL)", "title_pl", "Lunch"],
    ["session", "description (PL)", "description_pl", "W foyer"],
    ["session", "room", "room", "Sala A"],
    ["session", "sessionLink", "href", "/lunch"],
    ["speaker", "speakerName", "name", "Jan Kowalski"],
    ["speaker", "role (PL)", "role_pl", "Moderator"],
    ["speaker", "photo", "photo", "/jan.png"],
    ["sponsor", "name", "name", "Gamma"],
    ["sponsor", "logo", "logo", "/beta.png"],
    ["sponsor", "link", "url", "https://beta.test"],
  ])("%s: pole %s zapisuje tylko %s swojej pozycji", (level, label, key, value) => {
    const { last } = renderEditor({ days: nested() });
    OPEN[level].forEach(openItem);
    change(T + label, value);
    expect(last("days")).toEqual(nested({ [level]: { [key]: value } }));
  });

  it("data i godziny zapisują się, a wyczyszczona godzina daje pusty napis", () => {
    const { last } = renderEditor({ days: nested({ session: { timeStart: "09:00" } }) });
    openItem("Dzień 2");
    openItem("09:00 Kawa");
    const set = (key: string, value: string) =>
      fireEvent.change(screen.getByLabelText(T + key), { target: { value } });
    set("date", "2026-09-02");
    set("to", "10:45");
    set("from", "");
    expect(last("days")).toEqual(
      nested({ day: { date: "2026-09-02" }, session: { timeStart: "", timeEnd: "10:45" } }),
    );
  });

  it("w wersji EN pola piszą klucze _en, a lista pokazuje tekst polski, gdy brak tłumaczenia", () => {
    const { last } = renderEditor({ days: nested({ session: { title_en: "" } }) }, "en");
    openItem("Day 2");
    openItem("Kawa");
    change(`${T}title (EN)`, "Break");
    expect(last("days")).toEqual(nested({ session: { title_en: "Break" } }));
  });

  it("sponsorów ma tylko przerwa, a zmiana rodzaju ich nie kasuje", () => {
    const { last } = renderEditor({ days: nested() });
    openItem("Dzień 2");
    openItem("Kawa");
    fireEvent.click(list("kind").getByRole("button", { name: `${T}session` }));
    expect(last("days")).toEqual(nested({ session: { kind: "session" } }));
    expect(screen.queryByRole("group", { name: `${T}breakSponsors` })).toBeNull();
    fireEvent.click(list("kind").getByRole("button", { name: `${T}break` }));
    expect(list("breakSponsors").getByText("Beta")).toBeInTheDocument();
  });
});

describe("EventScheduleEditor - nowe pozycje, kopie i uszkodzona treść", () => {
  it("nowy dzień, sesja, prelegent i sponsor mają komplet pól i zostają w panelu puste", () => {
    const { last } = renderEditor({ days: [day({ sessions: [session({ kind: "break" })] })] });
    addTo("speakers");
    addTo("breakSponsors");
    addTo("sessions");
    addTo("days");
    const id = (prefix: string) => expect.stringMatching(new RegExp(`^${prefix}-.`));
    expect(last("days")).toEqual([
      day({
        sessions: [
          session({
            kind: "break",
            speakers: [speaker({ id: id("sp"), name: "" })],
            sponsors: [sponsor({ id: id("spn"), name: "" })],
          }),
          session({ id: id("ses"), title_pl: "", title_en: "" }),
        ],
      }),
      day({ id: id("day"), label_pl: "Dzień 2", label_en: "Day 2" }),
    ]);
    openItem("Dzień 1");
    openItem("Otwarcie");
    expect(list("speakers").getAllByRole("listitem")).toHaveLength(1);
    expect(list("breakSponsors").getAllByRole("listitem")).toHaveLength(1);
  });

  it("kopia dnia, sesji i sponsora ma własny identyfikator - to klucz na stronie", () => {
    const { last } = renderEditor({ days: nested() });
    openItem("Dzień 2");
    openItem("Kawa");
    itemAction("Beta", "duplicate");
    itemAction("Kawa", "duplicate");
    itemAction("Dzień 2", "duplicate");
    const days = parseScheduleDays({ days: last("days") ?? [] });
    const sessions = days[1]!.sessions;
    for (const rows of [days, sessions, sessions[1]!.sponsors]) {
      expect(rows).toHaveLength(3);
      expect(new Set(rows.map((row) => row.id)).size).toBe(3);
    }
  });

  it("śmieci w listach nie dają wierszy i nie przesuwają podlist sąsiadów", () => {
    const junk = [null, "x", 7] as Json[];
    renderEditor({
      days: [
        ...junk,
        day({
          sessions: [...junk, session({ speakers: "x" }), session({ title_pl: "Kawa" })],
        }),
      ],
    });
    expect(itemTitles()).toEqual(["Dzień 1", "Otwarcie", "Kawa"]);
    openItem("Otwarcie");
    expect(list("speakers").queryAllByRole("listitem")).toHaveLength(0);
  });

  it("zapis przez `updateContent` liczy zmianę z bieżącej treści", () => {
    const setContent = vi.fn();
    const current: WidgetContent = { days: nested({ speaker: { photo: "/nowe.png" } }) };
    const updateContent: UpdateContent = (mut) => mut(current);
    renderWithQueryClient(
      <EventScheduleEditor
        c={{ days: nested() }}
        lang="pl"
        setContent={setContent}
        updateContent={updateContent}
      />,
    );
    ["Dzień 2", "Kawa", "Jan"].forEach(openItem);
    change(`${T}speakerName`, "Jan Kowalski");
    expect(current.days).toEqual(nested({ speaker: { photo: "/nowe.png", name: "Jan Kowalski" } }));
    expect(setContent).not.toHaveBeenCalled();
  });
});

describe("EventScheduleEditor - profil prelegenta", () => {
  const own = { name: "Wpisana ręcznie", photo: "/moje.png" };
  it.each([
    ["pełny profil", {}, { userId: "u-1", name: "Anna Nowak", photo: "/an.png" }],
    ["pełny profil", own, { userId: "u-1", ...own }],
    ["pusty profil", {}, { userId: "u-2", name: "", photo: "" }],
    ["odepnij", { userId: "u-9", ...own }, { userId: "", ...own }],
  ])("%s przy wpisie %j uzupełnia tylko puste pola", (action, stored, saved) => {
    const { last } = renderEditor({
      days: [day({ sessions: [session({ speakers: [speaker({ name: "", ...stored })] })] })],
    });
    fireEvent.click(screen.getByText(action));
    expect(last("days")).toEqual([day({ sessions: [session({ speakers: [speaker(saved)] })] })]);
  });
});
