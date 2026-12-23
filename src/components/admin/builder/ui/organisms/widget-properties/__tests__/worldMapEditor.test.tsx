// Edytor mapy świata: lista połączeń, końce łuku i ustawienia mapy.
// Samą listę (kolejność, przeciąganie, usuwanie) sprawdza `ItemList.test.tsx`,
// a pole wyboru osoby `recordPicker.test.tsx`.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { fireEvent, screen, within } from "@testing-library/react";
import { itemAction, itemTitles, openItem } from "@/test/editorPanel";
import { enterNumber } from "@/test/numberField";
import { renderWithQueryClient } from "@/test/renderWithQueryClient";
import { ok, supabaseFromStub, type SupabaseFromStub } from "@/test/supabaseChain";
import type { Json, WidgetContent } from "@/lib/builder/types";
import { WIDGET_SCHEMAS } from "@/lib/builder/schemas";
import { worldMapArcs } from "@/lib/builder/worldMapContent";
import { COUNTRY_CENTROIDS } from "@/lib/maps/countryCentroids";
import { WORLD_MAP_EDITOR_HANDLED_KEYS, WorldMapEditor } from "../WorldMapEditor";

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
vi.mock("@/hooks/useAuth", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return { ...actual, useRequiredTenant: () => "tenant-test" };
});
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: (table: string) => db.current.from(table) },
}));

const T = "builder.worldMapEditor.";

function renderMap(initial: WidgetContent, lang: "pl" | "en" = "pl") {
  const written: Array<[string, Json]> = [];
  const current = { content: initial };
  function Host() {
    const [content, setContent] = useState(initial);
    current.content = content;
    return (
      <WorldMapEditor
        c={content}
        lang={lang}
        setContent={(key, value) => {
          written.push([key, value]);
          setContent((c) => ({ ...c, [key]: value }));
        }}
      />
    );
  }
  renderWithQueryClient(<Host />);
  const connections = () => current.content.connections as Array<Record<string, Json>>;
  return { written, connections, content: () => current.content };
}

const fieldIn = (root: HTMLElement, label: string, index = 0): HTMLInputElement => {
  const labels = within(root).getAllByText(T + label, { selector: "label" });
  const control = labels[index]?.parentElement?.querySelector<HTMLInputElement>("input, select");
  if (!control) throw new Error(`test: brak pola „${label}”`);
  return control;
};

const BRUSSELS_WARSAW: Record<string, Json> = {
  id: "wm-1",
  startLabel_pl: "Bruksela",
  startLabel_en: "Brussels",
  startLat: 50.85,
  startLng: 4.35,
  startUserId: "",
  endLabel_pl: "Warszawa",
  endLabel_en: "Warsaw",
  endLat: 52.23,
  endLng: 21.01,
  endUserId: "",
  href: "",
};

beforeEach(() => {
  db.current = supabaseFromStub();
  db.current.setResponse("profiles_public", ok([]));
});

describe("WorldMapEditor - lista połączeń", () => {
  const add = () =>
    fireEvent.click(screen.getByRole("button", { name: "common.add" }));

  it("nowe połączenie zaczyna się tam, gdzie ostatnie, a bez końca nie rysuje łuku", () => {
    const { connections, content } = renderMap({ connections: [BRUSSELS_WARSAW] });
    add();
    const added = connections()[1]!;
    expect(added).toEqual({
      id: expect.stringMatching(/^wm-/),
      startLabel_pl: "Bruksela",
      startLabel_en: "Brussels",
      startLat: 50.85,
      startLng: 4.35,
      startUserId: "",
      endLabel_pl: "",
      endLabel_en: "",
      endUserId: "",
      href: "",
    });
    // Dawniej koniec miał 0° / 0°, więc łuk od razu biegł do Zatoki Gwinejskiej.
    expect(worldMapArcs(content(), "pl")).toHaveLength(1);
  });

  it("pierwsze połączenie zaczyna się w Brukseli", () => {
    const { connections } = renderMap({});
    add();
    expect(connections()[0]).toMatchObject({ startLabel_pl: "", startLat: 50.85, startLng: 4.35 });
  });

  it("kopia ma własny identyfikator, a resztę treści tę samą", () => {
    const { connections } = renderMap({ connections: [BRUSSELS_WARSAW] });
    itemAction("Bruksela → Warszawa", "duplicate");
    const [original, copy] = connections();
    expect({ ...copy, id: "wm-1" }).toEqual(original);
    expect(copy!.id).not.toBe("wm-1");
  });

  it("tytuł mówi skąd i dokąd, z zapasem na drugi język i numer", () => {
    renderMap(
      {
        connections: [
          { id: "a", startLabel_pl: "Bruksela", endLabel_pl: "Wilno", endLabel_en: "Vilnius" },
          { id: "b", endLabel_pl: "Warszawa" },
          { id: "c" },
        ],
      },
      "en",
    );
    expect(itemTitles()).toEqual([
      "Bruksela → Vilnius",
      `${T}start → Warszawa`,
      expect.stringContaining("3"),
    ]);
  });
});

// Mapa: strona POMIJA łuk bez poprawnego położenia obu końców, więc panel musi
// je pokazać i dać wpisać. Kolejność listy sprawdza `ItemList.test.tsx`.
describe("WorldMapEditor - końce łuku", () => {
  const FIRST = { id: "wm-0", startLabel_pl: "Paryż", endLabel_pl: "Praga" };
  const ROW = { id: "wm-1", startLabel_pl: "Bruksela", endLabel_pl: "Warszawa" };
  const POLAND = COUNTRY_CENTROIDS.find((country) => country.id === "PL")!;

  /** Otwarte jest DRUGIE połączenie: zapis pod złym wierszem zmieni pierwsze. */
  const open = (over: Record<string, Json> = {}, content: WidgetContent = {}) => {
    const view = renderMap({ ...content, connections: [FIRST, { ...ROW, ...over }] });
    const row = openItem("Bruksela → Warszawa");
    /** Pole o etykiecie: 0 = początek łuku, 1 = koniec. */
    const field = (label: string, point: number) => fieldIn(row, label, point);
    return { ...view, row, field };
  };
  const saved = (over: Record<string, Json>) => [["connections", [FIRST, { ...ROW, ...over }]]];

  it.each([
    [0, "start"],
    [1, "end"],
  ])("kraj wpisuje obie współrzędne punktu %i jednym zapisem", (point, prefix) => {
    const { field, written } = open();
    fireEvent.change(field("country", point), { target: { value: "PL" } });
    expect(written).toEqual(saved({ [`${prefix}Lat`]: POLAND.lat, [`${prefix}Lng`]: POLAND.lng }));
  });

  it("wartość spoza katalogu krajów nie rusza współrzędnych", () => {
    const { field, written } = open({ startLat: 50.85, startLng: 4.35 });
    fireEvent.change(field("country", 0), { target: { value: "XX" } });
    expect(written).toEqual([]);
  });

  it("wyczyszczone położenie wraca do zapisanego: zero to prawdziwe miejsce na mapie", () => {
    const { field, written } = open({ startLat: 50.85, startLng: 4.35 });
    enterNumber(field("lat", 0), "");
    expect(written).toEqual([]);
    expect(field("lat", 0)).toHaveValue("50.85");
    enterNumber(field("lat", 0), "48.85");
    expect(written).toEqual(saved({ startLat: 48.85, startLng: 4.35 }));
  });

  it("wybrany kraj wynika z położenia, a brak położenia ma podpowiedź", () => {
    const { field, row } = open({ startLat: POLAND.lat, startLng: POLAND.lng });
    expect(field("country", 0)).toHaveValue("PL");
    expect(within(row).getAllByText(`${T}countryHint`)).toHaveLength(1);
    expect(within(row).getAllByText(`${T}missingHint`)).toHaveLength(1);
  });

  it("położenie spoza zakresu ma komunikat i znacznik, poprawne nie ma", () => {
    const { field, row } = open({ startLat: 200, startLng: 400, endLat: 52.12, endLng: 19.32 });
    for (const [key, range] of [
      ["lat", "latRange"],
      ["lng", "lngRange"],
    ] as const) {
      expect(within(row).getAllByText(T + range)).toHaveLength(1);
      expect(field(key, 0)).toHaveAttribute("aria-invalid", "true");
      expect(field(key, 1)).not.toHaveAttribute("aria-invalid", "true");
    }
  });

  describe("osoba z platformy", () => {
    const pickers = (row: HTMLElement) =>
      within(row).queryAllByPlaceholderText("builder.picker.searchProfiles");
    beforeEach(() => {
      const anna = { id: "u-1", display_name: "Anna Nowak", avatar_url: null };
      db.current.setResponse("profiles_public", (chain) =>
        chain.has("maybeSingle") ? ok(anna) : ok([anna]),
      );
    });

    it.each([
      [0, "startUserId"],
      [1, "endUserId"],
    ])("wybór przy punkcie %i zapisuje tylko %s", async (point, key) => {
      const { row, written } = open({}, { source: "experts" });
      expect(pickers(row)).toHaveLength(2);
      fireEvent.focus(pickers(row)[point]!);
      fireEvent.click(await within(row).findByText("Anna Nowak"));
      // Profil nie podaje położenia, więc współrzędne zostają nietknięte.
      expect(written).toEqual(saved({ [key]: "u-1" }));
    });

    it("odpięcie czyści identyfikator, a nie nazwę punktu", async () => {
      const { row, written } = open({ startUserId: "u-1" }, { source: "experts" });
      fireEvent.click(await within(row).findByLabelText("builder.picker.unbindProfile"));
      expect(written).toEqual(saved({ startUserId: "" }));
    });

    it("nazwy wpisane ręcznie nie mają wyboru osoby", () => {
      expect(pickers(open({}, { source: "manual" }).row)).toHaveLength(0);
    });
  });
});

describe("WorldMapEditor - ustawienia mapy", () => {
  it("nieznane źródło nazw to nazwy wpisane ręcznie, tak jak na stronie", () => {
    const { written } = renderMap({ source: "satelita", connections: [BRUSSELS_WARSAW] });
    const source = fieldIn(document.body, "source");
    expect(source).toHaveValue("manual");
    fireEvent.change(source, { target: { value: "experts" } });
    expect(written).toEqual([["source", "experts"]]);
    expect(source).toHaveValue("experts");
  });

  it("każde ustawienie mapy stoi w panelu raz", () => {
    renderMap({ loop: true, animate: true });
    const labels = screen
      .getAllByText(/./, { selector: "label" })
      .map((label) => label.textContent);
    expect(new Set(labels).size).toBe(labels.length);
    for (const { key } of WIDGET_SCHEMAS["world-map"] ?? []) {
      expect(WORLD_MAP_EDITOR_HANDLED_KEYS.has(key), key).toBe(true);
    }
    for (const key of ["lineColor", "pointColor", "dotColor", "bgColor"]) {
      expect(labels).toContain(T + key);
    }
  });
});
