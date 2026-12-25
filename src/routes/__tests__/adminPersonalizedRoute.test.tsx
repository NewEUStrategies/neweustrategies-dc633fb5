// Trasa `/admin/personalized` zamontowana nad tabelą `site_settings` w pamięci.
//
// Ten ekran decyduje, KTO widzi personalizację i co się z nią dzieje, a zapis
// nadpisuje ustawienia całego serwisu. Przedmiotem dowodu jest więc: skąd
// formularz bierze wartości, co robi po nieudanym odczycie i co dokładnie
// trafia do wiersza po „Zapisz".
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import type { SupabaseFromStub } from "@/test/supabaseChain";
import { siteSettingsTable, type SiteSettingsTable } from "@/test/siteSettingsTable";

const h = vi.hoisted(() => ({
  db: null as unknown,
  lang: "pl",
  roles: ["admin"] as string[],
  success: vi.fn(),
  error: vi.fn(),
}));

vi.mock("@/integrations/supabase/client", async () => {
  const { supabaseFromStub } = await import("@/test/supabaseChain");
  const stub = supabaseFromStub();
  h.db = stub;
  return { supabase: { from: stub.from } };
});
vi.mock("react-i18next", async () => {
  const { reactI18nextStub } = await import("@/test/i18nStub");
  const stub = reactI18nextStub();
  return {
    ...stub,
    useTranslation: () => ({ ...stub.useTranslation(), i18n: { language: h.lang } }),
  };
});
vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({
    loading: false,
    roles: h.roles,
    isAdmin: h.roles.includes("admin"),
    isSuperAdmin: false,
  }),
}));
vi.mock("sonner", () => ({ toast: { success: h.success, error: h.error } }));

import {
  DEFAULT_PERSONALIZED_SETTINGS,
  PERSONALIZED_SETTINGS_KEY,
  type PersonalizedSettings,
} from "@/hooks/usePersonalizedSettings";
import { renderRoute } from "@/test/routeHarness";
import { Route } from "@/routes/admin.personalized";

let table: SiteSettingsTable;

beforeEach(() => {
  vi.clearAllMocks();
  h.lang = "pl";
  h.roles = ["admin"];
  table = siteSettingsTable();
  const db = h.db as SupabaseFromStub;
  db.reset();
  db.setResponse("site_settings", table.respond);
});

const mount = () =>
  renderRoute({ route: Route, path: "/admin/personalized", initialEntry: "/admin/personalized" });

const saveButton = () => screen.getByRole("button", { name: /^admin\.sav(e|ing)$/ });
const switches = () => screen.getAllByRole("switch");
const numbers = () => screen.getAllByRole("spinbutton");
const textboxes = () => screen.getAllByRole("textbox");

async function ready(value?: unknown) {
  if (value !== undefined) table.put(PERSONALIZED_SETTINGS_KEY, value);
  const view = await mount();
  await waitFor(() => expect(saveButton()).toBeInTheDocument());
  return view;
}

const stored = () => table.value(PERSONALIZED_SETTINGS_KEY) as PersonalizedSettings;

async function save() {
  const before = table.writes.length;
  fireEvent.click(saveButton());
  await waitFor(() => expect(table.writes).toHaveLength(before + 1));
  await waitFor(() => expect(saveButton()).toBeEnabled());
}

describe("admin.personalized - odczyt", () => {
  it("brak wiersza otwiera formularz na wartościach domyślnych", async () => {
    await ready();
    expect(numbers()[0]).toHaveValue(DEFAULT_PERSONALIZED_SETTINGS.guestExpirationDays);
    expect(switches()[0]).toHaveAttribute("aria-checked", "true");
  });

  it("wartości FAŁSZYWE, ale prawidłowe (0, pusty tekst, false) zostają takie, jakie są", async () => {
    await ready({ enabled: false, guestExpirationDays: 0, restrictedTitle: "" });
    expect(switches()[0]).toHaveAttribute("aria-checked", "false");
    // `0` znaczy „bez wygasania"; `||` zamieniłoby je na 14 dni.
    expect(numbers()[0]).toHaveValue(0);
    expect(textboxes()[0]).toHaveValue("");
  });

  it("nieudany odczyt pokazuje błąd z ponowieniem i NIE daje zapisu", async () => {
    // Formularz otwarty na domyślnych po nieudanym odczycie zamieniał „Zapisz”
    // w wyłączenie personalizacji gościom w całym serwisie.
    table.put(PERSONALIZED_SETTINGS_KEY, { allowGuests: true });
    table.readError = "statement timeout";
    await mount();
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("adminSettingsGuard.loadError");
    expect(screen.queryByRole("button", { name: "admin.save" })).toBeNull();
    expect(screen.queryByRole("switch")).toBeNull();

    table.readError = null;
    fireEvent.click(screen.getByRole("button", { name: "common.retry" }));
    await waitFor(() => expect(switches()[1]).toHaveAttribute("aria-checked", "true"));
  });

  it("CZĘŚCIOWY obiekt `sections` w bazie nie wywraca ekranu", async () => {
    // Strona publiczna scala głęboko i przeżywa taki wiersz; panel jest jedynym
    // miejscem do jego naprawy, więc nie może na nim padać.
    await ready({
      sections: { saved: { enabled: true, heading: "Zapisane", description: "", columns: 3 } },
    });
    fireEvent.mouseDown(screen.getByRole("tab", { name: "admin.personalized.tabs.followed" }));
    expect(await screen.findByDisplayValue("Obserwowane")).toBeInTheDocument();
  });
});

describe("admin.personalized - zapis", () => {
  it("do wiersza idzie zmienione pole, a cudze zmiany z międzyczasu zostają", async () => {
    await ready({ ...DEFAULT_PERSONALIZED_SETTINGS, allowGuests: false });
    fireEvent.change(numbers()[0]!, { target: { value: "30" } });
    // Druga karta w tym czasie wpuszcza gości.
    table.put(PERSONALIZED_SETTINGS_KEY, { ...DEFAULT_PERSONALIZED_SETTINGS, allowGuests: true });
    await save();
    expect(stored()).toMatchObject({ guestExpirationDays: 30, allowGuests: true });
    expect(h.success).toHaveBeenCalledWith("admin.saved");
  });

  it("odmowa bazy to komunikat, nie „zapisano”, a wpisane wartości zostają", async () => {
    await ready();
    fireEvent.change(numbers()[0]!, { target: { value: "30" } });
    table.writeError = "statement timeout";
    fireEvent.click(saveButton());
    await waitFor(() => expect(h.error).toHaveBeenCalledWith("statement timeout"));
    expect(h.success).not.toHaveBeenCalled();
    expect(numbers()[0]).toHaveValue(30);
  });

  it("rola bez prawa zapisu widzi wartości i powód, a przycisk jest nieczynny", async () => {
    h.roles = ["editor"];
    await ready();
    expect(saveButton()).toBeDisabled();
  });

  it("żadna kontrolka karty ogólnej nie jest martwa", async () => {
    // Ustawienie, które nie dojeżdża do bazy, nie daje komunikatu - jest tylko
    // opcją, która „nie działa”.
    await ready();
    const controls = () => [...switches(), ...numbers(), ...textboxes()];
    const total = controls().length;
    for (let index = 0; index < total; index += 1) {
      const before = JSON.stringify(stored() ?? DEFAULT_PERSONALIZED_SETTINGS);
      const control = controls()[index]!;
      if (control.getAttribute("role") === "switch") fireEvent.click(control);
      else {
        const { value, type } = control as HTMLInputElement;
        const next = type === "number" ? String(Number(value) + 1) : `${value}-zmiana`;
        fireEvent.change(control, { target: { value: next } });
      }
      await save();
      expect(JSON.stringify(stored()), `kontrolka nr ${index}`).not.toBe(before);
    }
  });
});

describe("admin.personalized - przycisk obserwowania w archiwach", () => {
  it("nie ma tu przełączników kategorii i tagu - rządzi nimi układ archiwum", async () => {
    // Dwa przełączniki zapisywały pola, których nagłówek archiwum nie czyta.
    await ready({ followInCategoryHeader: true, followInTagHeader: false });
    expect(screen.queryByText("admin.personalized.followCategory")).toBeNull();
    expect(screen.queryByText("admin.personalized.followTag")).toBeNull();
    expect(screen.getByText("admin.personalized.followAuthor")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "adminPersonalized.archiveCategory" })).toHaveAttribute(
      "href",
      "/admin/appearance/category-archive",
    );
    expect(screen.getByRole("link", { name: "adminPersonalized.archiveTag" })).toHaveAttribute(
      "href",
      "/admin/appearance/tag-archive",
    );
  });
});

describe("admin.personalized - sekcje", () => {
  const openTab = (key: string) =>
    fireEvent.mouseDown(screen.getByRole("tab", { name: `admin.personalized.tabs.${key}` }));

  it.each(["saved", "followed", "recommended"] as const)(
    "sekcja %s zapisuje WŁASNE pola i nie rusza pozostałych",
    async (key) => {
      await ready(DEFAULT_PERSONALIZED_SETTINGS);
      openTab(key);
      await waitFor(() => expect(switches()).toHaveLength(1));
      fireEvent.change(textboxes()[0]!, { target: { value: `Nagłówek ${key}` } });
      fireEvent.change(textboxes()[1]!, { target: { value: `Opis ${key}` } });
      fireEvent.change(numbers()[0]!, { target: { value: "4" } });
      fireEvent.click(switches()[0]!);
      await save();

      const { sections } = stored();
      expect(sections[key]).toMatchObject({
        heading: `Nagłówek ${key}`,
        description: `Opis ${key}`,
        columns: 4,
        enabled: false,
      });
      for (const other of (["saved", "followed", "recommended"] as const).filter((k) => k !== key))
        expect(sections[other]).toEqual(DEFAULT_PERSONALIZED_SETTINGS.sections[other]);
      expect(numbers()).toHaveLength(key === "recommended" ? 2 : 1);
    },
  );

  it.each([
    [undefined, 9],
    [0, 0],
  ])(
    "liczba rekomendacji %s z bazy pokazuje %s i zapisuje się jako LICZBA",
    async (saved, shown) => {
      const { postsPerPage: _drop, ...rest } = DEFAULT_PERSONALIZED_SETTINGS.sections.recommended;
      await ready({
        sections: {
          ...DEFAULT_PERSONALIZED_SETTINGS.sections,
          recommended: saved === undefined ? rest : { ...rest, postsPerPage: saved },
        },
      });
      openTab("recommended");
      await waitFor(() => expect(numbers()).toHaveLength(2));
      expect(numbers()[1]).toHaveValue(shown);
      fireEvent.change(numbers()[1]!, { target: { value: "12" } });
      await save();
      expect(stored().sections.recommended.postsPerPage).toBe(12);
    },
  );
});

describe("admin.personalized - język podpowiedzi", () => {
  it.each([
    ["pl", "0 = bez wygasania"],
    ["en", "0 = never expire"],
  ])("język %s: podpowiedź wygasania po właściwej stronie", async (lang, fragment) => {
    h.lang = lang;
    await ready();
    expect(screen.getByText(new RegExp(fragment))).toBeInTheDocument();
  });
});
