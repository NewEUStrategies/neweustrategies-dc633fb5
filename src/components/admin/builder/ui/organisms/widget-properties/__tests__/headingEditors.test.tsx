// Nagłówek animowany, tekst rotujący i etykieta sekcji: to, czego nie sprawdzą
// bramki schematów - wybór po wyglądzie, zależność kształtu od efektu, linki
// fragmentów i dawne zapisy list.
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import "@/test/i18nReal";
import { renderWidgetEditor } from "@/test/builder/editorHost";
import { enterNumber } from "@/test/numberField";
import { TEXT_ROTATE_SCHEMA } from "@/lib/builder/headingSchemas";
import { SECTION_LABEL_VARIANTS } from "@/lib/builder/sectionLabelVariants";
import type { WidgetContent } from "@/lib/builder/types";
import { SchemaEditor } from "../../SchemaFields";
import { AnimatedHeadingEditor } from "../AnimatedHeadingEditor";
import { SectionLabelEditor } from "../SectionLabelEditor";

vi.mock("@/components/admin/editor-panel/panelSections", async () =>
  (await import("@/test/editorPanel")).openPanelSectionsStub(),
);
vi.mock("@/components/ui/select", async () =>
  (await import("@/test/reactStubs")).radixSelectStub(await import("react")),
);
vi.mock("@/hooks/useAuth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/useAuth")>()),
  useRequiredTenant: () => "tenant-test",
}));
vi.mock("../../../molecules/DynamicTagInserter", () => ({
  DynamicTagInserter: ({ onInsert }: { onInsert: (token: string) => void }) => (
    <button type="button" onClick={() => onInsert("{post.title}")}>
      wstaw znacznik
    </button>
  ),
}));
vi.mock("../../../molecules/LinkPicker", () => ({
  LinkPicker: ({
    value,
    onChange,
  }: {
    value?: { url: string };
    onChange: (v: unknown) => void;
  }) => (
    <span data-testid="link" data-url={value?.url ?? ""}>
      <button type="button" onClick={() => onChange({ url: "/o-nas", kind: "page" })}>
        ustaw
      </button>
      <button type="button" onClick={() => onChange(undefined)}>
        usuń
      </button>
    </span>
  ),
}));

const heading = (start: WidgetContent, lang: "pl" | "en" = "pl") =>
  renderWidgetEditor((props) => <AnimatedHeadingEditor {...props} />, start, lang);

const tiles = (group: string) =>
  within(screen.getByRole("group", { name: group })).getAllByRole("button");
const chosen = (group: string) =>
  tiles(group)
    .filter((tile) => tile.getAttribute("aria-pressed") === "true")
    .map((tile) => tile.textContent);
const pick = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

afterEach(cleanup);

describe("nagłówek animowany", () => {
  it("efekt decyduje o dostępnych kształtach i podmienia ten, którego nie umie narysować", () => {
    const { last } = heading({ mode: "highlight", shape: "circle" });
    expect(tiles("Kształt")).toHaveLength(13);
    expect(chosen("Kształt")).toEqual(["Okrąg"]);

    pick("Efekt", "hover-underline");
    expect(last("shape")).toBe("hover-line-1");
    expect(tiles("Kształt")).toHaveLength(8);
    expect(chosen("Kształt")).toEqual(["Ze środka"]);

    pick("Efekt", "hover-allsides");
    expect(last("shape")).toBe("hover-allsides-1");
    pick("Efekt", "highlight");
    expect(last("shape")).toBe("underline");
  });

  it("zmiana efektu z tą samą rodziną kształtów zostawia wybrany kształt", () => {
    const { last } = heading({ mode: "highlight", shape: "zigzag" });
    pick("Efekt", "rotate");
    expect(last("shape")).toBe("zigzag");
    expect(chosen("Kształt")).toEqual(["Zygzak"]);
  });

  it.each([
    [{ mode: "highlight", shape: "nieznany" }, "Podkreślenie"],
    [{ shape: { x: 1 } }, "Podkreślenie"],
    [{ mode: "hover-allsides", shape: "" }, "Rogi po przekątnej"],
  ] as const)("kształt spoza katalogu: panel zaznacza ten, który rysuje strona", (c, label) => {
    const { written } = heading(c);
    expect(chosen("Kształt")).toEqual([label]);
    expect(written).toEqual([]);
  });

  it("klik kafelka zapisuje kształt", () => {
    const { last } = heading({ mode: "highlight" });
    fireEvent.click(screen.getByRole("button", { name: "Ramka" }));
    expect(last("shape")).toBe("framed");
  });

  it("teksty trafiają pod klucze edytowanego języka, a znacznik dokleja się ze spacją", () => {
    const { last } = heading({ mode: "highlight", textBefore_en: "Read" }, "en");
    fireEvent.change(screen.getByLabelText("Tekst z efektem (EN)"), { target: { value: "us" } });
    expect(last("highlight_en")).toBe("us");
    fireEvent.click(screen.getAllByRole("button", { name: "wstaw znacznik" })[0]);
    expect(last("textBefore_en")).toBe("Read {post.title}");
    expect(last("textBefore_pl")).toBeUndefined();
  });

  it("lista zmieniających się tekstów czyta dawny zapis jednym napisem", () => {
    const { last } = heading({ mode: "rotate", rotateWords_pl: "szybko\n łatwo \n" });
    const words = screen.getByLabelText("Zmieniające się teksty (PL)");
    expect(words).toHaveValue("szybko\nłatwo");
    fireEvent.change(words, { target: { value: "szybko\nbez " } });
    expect(words).toHaveValue("szybko\nbez ");
    fireEvent.change(words, { target: { value: "szybko\nbez barier" } });
    expect(last("rotateWords_pl")).toEqual(["szybko", "bez barier"]);
  });

  it("wartość innego typu niż tekst nie trafia do pola ani na ekran", () => {
    heading({ mode: "highlight", textBefore_pl: { x: 1 }, highlight_pl: { y: 2 } });
    expect(screen.getByLabelText("Tekst przed (PL)")).toHaveValue("");
    expect(document.body.textContent).not.toContain("[object Object]");
  });

  it("każdy fragment ma własny link, a jego usunięcie zapisuje null", () => {
    const { last } = heading({ linkHighlight: { url: "/stare", kind: "url" } });
    const pickers = screen.getAllByTestId("link");
    expect(pickers.map((p) => p.dataset.url)).toEqual(["", "", "/stare", ""]);
    ["linkWhole", "linkBefore", "linkHighlight", "linkAfter"].forEach((key, i) => {
      fireEvent.click(within(pickers[i]).getByRole("button", { name: "ustaw" }));
      expect(last(key)).toEqual({ url: "/o-nas", kind: "page" });
    });
    fireEvent.click(within(pickers[2]).getByRole("button", { name: "usuń" }));
    // Brak klucza w zapisie zostawiłby stary link.
    expect(last("linkHighlight")).toBeNull();
  });
});

describe("tekst rotujący", () => {
  const rotating = (start: WidgetContent, lang: "pl" | "en" = "pl") =>
    renderWidgetEditor(
      ({ c, ...props }) => <SchemaEditor fields={TEXT_ROTATE_SCHEMA} content={c} {...props} />,
      start,
      lang,
    );

  it("lista czyta dawny zapis, a wersja angielska pokazuje polską, dopóki nie ma własnej", () => {
    rotating({ texts_pl: "raport\nanaliza" });
    expect(screen.getByLabelText("Zmieniające się teksty (PL)")).toHaveValue("raport\nanaliza");
    cleanup();
    const { last } = rotating({ texts_pl: ["raport"] }, "en");
    fireEvent.change(screen.getByLabelText("Zmieniające się teksty (EN)"), {
      target: { value: "report\nbrief" },
    });
    expect(last("texts_en")).toEqual(["report", "brief"]);
  });

  it("odstęp zero to poprawne ustawienie: wszystkie części naraz", () => {
    const { last } = rotating({});
    enterNumber(screen.getByLabelText("Odstęp między częściami (ms)"), "0");
    expect(last("staggerDurationMs")).toBe(0);
  });
});

describe("etykieta sekcji", () => {
  const label = (start: WidgetContent, lang: "pl" | "en" = "pl") =>
    renderWidgetEditor((props) => <SectionLabelEditor {...props} />, start, lang);

  it("każdy wariant ma kafelek z własnym podglądem, a klik zapisuje wariant", () => {
    const { last } = label({ label_pl: "Analizy" });
    const all = tiles("Wariant");
    expect(all.map((tile) => tile.textContent)).toEqual(SECTION_LABEL_VARIANTS.map((v) => v.label));
    expect(chosen("Wariant")).toEqual(["Kinetic Signal Notch"]);
    const previews = all.map((tile) => tile.previousElementSibling?.innerHTML);
    expect(new Set(previews).size).toBe(all.length);
    // Podgląd to rysunek: linki widgetu nie mogą łapać fokusu.
    for (const tile of all) expect(tile.previousElementSibling).toHaveAttribute("inert");
    fireEvent.click(all[1]);
    expect(last("variant")).toBe(SECTION_LABEL_VARIANTS[1].value);
  });

  it("kafelki pokazują tekst, kolor i link widgetu, ale nie jego rozmiary", () => {
    label({ label_pl: "Raporty", accentColor: "#123456", labelSize: "90px", showAction: false });
    const [preview] = tiles("Wariant").map((tile) => tile.previousElementSibling as HTMLElement);
    expect(preview.textContent).toContain("Raporty");
    expect(preview.textContent).not.toContain("więcej");
    expect(preview.innerHTML).not.toContain("90px");
  });

  it("rozmiar zapisuje się z jednostką, a puste pole oddaje rozmiar wariantowi", () => {
    const { last } = label({ labelSize: "13px" });
    const size = within(
      document.querySelector('[data-panel-section="style.Tekst etykiety"]') as HTMLElement,
    ).getByLabelText("Rozmiar (px)");
    expect(size).toHaveValue("13");
    enterNumber(size, "18");
    expect(last("labelSize")).toBe("18px");
    enterNumber(size, "");
    expect(last("labelSize")).toBe("");
  });
});
