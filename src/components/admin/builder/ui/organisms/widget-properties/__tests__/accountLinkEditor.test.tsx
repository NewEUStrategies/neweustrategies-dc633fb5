// AccountLinkEditor: menu konta w trzech wersjach (niezalogowani / zalogowani /
// zespół). Pozycje wszystkich trzech leżą w jednej liście, a panel edytuje
// jedną - zmiana nie może ruszyć pozostałych. Do tego: nazwa nadana samoczynnie
// idzie za celem pozycji, a wpisana przez redakcję zostaje.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { useState } from "react";
import { act, fireEvent, screen } from "@testing-library/react";
import { itemAction, itemTitles } from "@/test/editorPanel";
import { enterNumber } from "@/test/numberField";
import { selectWithOption } from "@/test/builder/panels";
import { renderWithQueryClient } from "@/test/renderWithQueryClient";
import { fail, ok, supabaseFromStub, type SupabaseFromStub } from "@/test/supabaseChain";
import type { Json, WidgetNode } from "@/lib/builder/types";
import { AccountLinkEditor } from "../AccountLinkEditor";

const db: { current: SupabaseFromStub } = { current: supabaseFromStub() };

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: (table: string) => db.current.from(table) },
}));
vi.mock("@/components/admin/editor-panel/panelSections", async () =>
  (await import("@/test/editorPanel")).openPanelSectionsStub(),
);
vi.mock("@/components/ui/select", async () => {
  const { radixSelectStub } = await import("@/test/reactStubs");
  return radixSelectStub(await import("react"));
});
vi.mock("@/components/ui/switch", async () => {
  const { radixSwitchStub } = await import("@/test/reactStubs");
  return radixSwitchStub(await import("react"));
});
vi.mock("@/components/admin/media/MediaPickerDialog", () => ({ MediaPickerDialog: () => null }));
interface FieldStub {
  value?: string;
  placeholder?: string;
  onChange: (value: string) => void;
}
vi.mock("../../../molecules/LucideIconPicker", () => ({
  LucideIconPicker: ({ value, onChange }: FieldStub) => (
    <input value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}));
vi.mock("../../../molecules/PageUrlAutocomplete", () => ({
  PageUrlAutocomplete: ({ value, placeholder, onChange }: FieldStub) => (
    <input value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
  ),
}));

type Content = WidgetNode["content"];
type Row = Record<string, Json>;

async function renderEditor(initial: Content, lang: "pl" | "en" = "pl") {
  const doc: { current: Content } = { current: initial };
  function Host() {
    const [content, setContent] = useState<Content>(initial);
    doc.current = content;
    return (
      <AccountLinkEditor
        c={content}
        lang={lang}
        setContent={(k, v) => setContent((prev) => ({ ...prev, [k]: v }))}
      />
    );
  }
  renderWithQueryClient(<Host />);
  await act(async () => {}); // lista stron z bazy
  return { doc, items: () => doc.current.items as Row[] };
}

const label = (text: string) => screen.queryByText(text, { selector: "label" });
function field(text: string): HTMLInputElement {
  const input =
    label(text)?.parentElement?.querySelector<HTMLInputElement>("input, textarea, select");
  if (!input) throw new Error(`test: brak pola „${text}”`);
  return input;
}
const type = (text: string, value: string) => fireEvent.change(field(text), { target: { value } });

const item = (over: Row = {}): Row => ({
  id: "i1",
  section: "guest",
  kind: "preset",
  presetKey: "profile",
  label_pl: "Konto",
  label_en: "Account",
  ...over,
});

beforeEach(() => {
  db.current = supabaseFromStub();
  db.current.setResponse(
    "pages",
    ok([
      { slug: "kontakt", title_pl: "Kontakt", title_en: null },
      { slug: "regulamin", title_pl: null, title_en: null },
    ]),
  );
});

describe("AccountLinkEditor - trzy menu w jednej liście", () => {
  const items = [
    item({ id: "g1", label_pl: "Pierwsza" }),
    item({ id: "a1", section: "auth", label_pl: "Zalogowana" }),
    item({ id: "g2", label_pl: "Druga" }),
    item({ id: "s1", section: "staff", label_pl: "Zespołowa" }),
  ];
  const ids = (rows: Row[]) => rows.map((row) => row.id);

  it("przełącznik pokazuje pozycje wybranego menu", async () => {
    await renderEditor({ items });
    expect(itemTitles()).toEqual(["Pierwsza", "Druga"]);
    fireEvent.click(screen.getByRole("button", { name: "Zalogowani" }));
    expect(itemTitles()).toEqual(["Zalogowana"]);
    fireEvent.click(screen.getByRole("button", { name: "Zespół / Admin" }));
    expect(itemTitles()).toEqual(["Zespołowa"]);
  });

  it("przeniesienie i usunięcie nie ruszają pozostałych menu", async () => {
    const view = await renderEditor({ items });
    itemAction("Pierwsza", "moveDown");
    expect(ids(view.items())).toEqual(["g2", "a1", "g1", "s1"]);
    itemAction("Druga", "remove");
    expect(ids(view.items())).toEqual(["g1", "a1", "s1"]);
  });

  it("kopia ma własny identyfikator, a nowa pozycja trafia do otwartego menu", async () => {
    const view = await renderEditor({ items: [item(), item({ id: "a1", section: "auth" })] });
    itemAction("Konto", "duplicate");
    fireEvent.click(screen.getByRole("button", { name: "Zalogowani" }));
    fireEvent.click(screen.getByRole("button", { name: "Dodaj" }));
    const sections = view.items().map((row) => row.section);
    expect(sections.sort()).toEqual(["auth", "auth", "guest", "guest"]);
    expect(new Set(ids(view.items())).size).toBe(4);
    expect(view.items()).toContainEqual({
      id: expect.any(String),
      section: "auth",
      kind: "preset",
      presetKey: "profile",
      icon: "User",
      label_pl: "Mój profil",
      label_en: "My profile",
    });
  });

  it("zapis idzie przez `updateContent`, od bieżącej treści i tylko w swoim menu", async () => {
    const other = item({ id: "a1", section: "auth", desc_pl: "dopisane w tle" });
    const current: Content = { items: [other, item({ desc_pl: "też w tle" })] };
    const setContent = vi.fn();
    renderWithQueryClient(
      <AccountLinkEditor
        c={{ items: [item()] }}
        lang="pl"
        setContent={setContent}
        updateContent={(change) => change(current)}
      />,
    );
    await act(async () => {});
    type("Nazwa (PL)", "Moje");
    expect(current.items).toEqual([other, item({ desc_pl: "też w tle", label_pl: "Moje" })]);
    expect(setContent).not.toHaveBeenCalled();
  });
});

describe("AccountLinkEditor - typ pozycji", () => {
  it.each([
    ["preset", ["Ekran", "Nazwa (PL)", "Opis (PL)", "Ikona"]],
    ["page", ["Strona", "Nazwa (PL)", "Opis (PL)", "Ikona"]],
    ["custom", ["Adres", "Otwieraj w nowej karcie", "Nazwa (PL)", "Opis (PL)", "Ikona"]],
    ["logout", ["Nazwa (PL)", "Opis (PL)", "Ikona"]],
    ["separator", []],
  ])("%s ma swój zestaw pól", async (kind, expected) => {
    await renderEditor({ items: [item({ kind })] });
    const all = ["Ekran", "Strona", "Adres", "Otwieraj w nowej karcie"];
    const shown = [...all, "Nazwa (PL)", "Opis (PL)", "Ikona"].filter((text) => label(text));
    expect(shown).toEqual(expected);
  });

  it.each([
    ["Nazwa (EN)", "label_en"],
    ["Opis (EN)", "desc_en"],
    ["Ikona", "icon"],
    ["Adres", "customHref"],
  ])("„%s” zapisuje %s", async (text, key) => {
    const { items } = await renderEditor({ items: [item({ kind: "custom" })] }, "en");
    type(text, "nowe");
    expect(items()).toEqual([item({ kind: "custom", [key]: "nowe" })]);
  });

  it("nowa karta zapisuje wartość logiczną", async () => {
    const { items } = await renderEditor({ items: [item({ kind: "custom" })] });
    fireEvent.click(field("Otwieraj w nowej karcie"));
    expect(items()[0]?.external).toBe(true);
  });

  it.each([
    ["z obcym typem", { kind: "z-przyszlosci" }, "z-przyszlosci"],
    ["bez typu", { kind: null }, "Pozycja 1"],
  ])("pozycja %s nie udaje działającej i daje się naprawić", async (_name, over, title) => {
    const { items } = await renderEditor({
      items: [item({ label_pl: "", label_en: "", ...over })],
    });
    expect(itemTitles()).toEqual([title]);
    // Strona jej nie rysuje, więc żaden typ nie jest zaznaczony.
    expect(label("Ekran")).toBeNull();
    type("Typ pozycji", "preset");
    expect(items()[0]).toMatchObject({ kind: "preset", presetKey: "profile" });
    expect(field("Ekran").value).toBe("profile");
  });
});

describe("AccountLinkEditor - nazwa idzie za celem", () => {
  it.each([
    ["nadana z ekranu", "Mój profil", "Mój koszyk"],
    ["robocza", "Nowa pozycja", "Mój koszyk"],
    ["pusta", "", "Mój koszyk"],
    ["wpisana przez redakcję", "Moje sprawy", "Moje sprawy"],
  ])("nazwa %s po zmianie ekranu", async (_name, before, after) => {
    const { items } = await renderEditor({ items: [item({ label_pl: before })] });
    type("Ekran", "cart");
    expect(items()).toEqual([item({ presetKey: "cart", icon: "ShoppingCart", label_pl: after })]);
  });

  it("zmiana ekranu na stronę zdejmuje nazwę ekranu; pusta znaczy tytuł strony", async () => {
    const { items } = await renderEditor({
      items: [item({ label_pl: "Mój profil", label_en: "My profile" })],
    });
    type("Typ pozycji", "page");
    expect(items()[0]).toMatchObject({ kind: "page", label_pl: "", label_en: "" });
  });
});

describe("AccountLinkEditor - strony z bazy", () => {
  const page = (pageSlug: string) => ({ items: [item({ kind: "page", pageSlug })] });

  it("pyta o opublikowane strony, opisuje je tytułem albo adresem i zapisuje wybór", async () => {
    const { items } = await renderEditor(page(""), "en");
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toContain("Wybierz stronę");
    // Szkic w menu konta byłby linkiem do strony 404.
    expect(db.current.lastChain("pages")?.argsOf("eq")).toEqual(["status", "published"]);
    const select = selectWithOption("kontakt");
    expect(Array.from(select.options, (o) => o.textContent)).toEqual(["Kontakt", "regulamin"]);
    fireEvent.change(select, { target: { value: "kontakt" } });
    expect(items()).toEqual([item({ kind: "page", pageSlug: "kontakt" })]);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("strona, której już nie ma, daje ostrzeżenie z jej adresem", async () => {
    await renderEditor(page("stary"));
    expect(screen.getByRole("alert").textContent).toContain("stary");
  });

  it("nieudany odczyt listy nie udaje, że strony nie ma", async () => {
    db.current.setResponse("pages", fail("brak sieci"));
    await renderEditor(page("kontakt"));
    expect(db.current.lastChain("pages")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("brak opublikowanych stron: lista mówi o tym", async () => {
    db.current.setResponse("pages", ok([]));
    await renderEditor(page(""));
    expect(screen.getByText("Brak opublikowanych stron.")).toBeTruthy();
  });
});

describe("AccountLinkEditor - napisy i wygląd", () => {
  it.each([
    ["Przycisk logowania (EN)", "signin_en"],
    ["Przycisk rejestracji (EN)", "signup_en"],
    ["Adres logowania", "signinHref"],
    ["Adres rejestracji", "signupHref"],
    ["Nagłówek menu (EN)", "panel_en"],
    ["Pozycja wylogowania (EN)", "logout_en"],
  ])("„%s” zapisuje %s", async (text, key) => {
    const { doc } = await renderEditor({}, "en");
    type(text, "nowe");
    expect(doc.current).toEqual({ [key]: "nowe" });
  });

  it("adresy domyślne są podpowiedzią: wpisane na stałe wracały po wyczyszczeniu pola", async () => {
    await renderEditor({});
    expect(field("Adres logowania")).toMatchObject({ value: "", placeholder: "/login" });
    expect(field("Adres rejestracji").placeholder).toBe("/login?mode=signup");
  });

  it.each([
    ["Szerokość (px)", "panelWidth", 280, 160, 640],
    ["Zaokrąglenie (px)", "panelRadius", 12, 0, 48],
  ])("„%s”: domyślna i zakres jak na stronie", async (text, key, fallback, min, max) => {
    const { doc } = await renderEditor({});
    expect(field(text).value).toBe(String(fallback));
    for (const [typed, saved] of [
      ["1", Math.max(min, 1)],
      ["9999", max],
      ["", fallback],
    ] as const) {
      enterNumber(field(text), typed);
      expect(doc.current[key]).toBe(saved);
    }
  });
});
