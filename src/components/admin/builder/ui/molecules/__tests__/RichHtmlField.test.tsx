// Lekki WYSIWYG pól `i18nHtml`. Pole operuje na `contentEditable` i na
// `document.execCommand`, więc test przypina to, co da się sprawdzić bez
// prawdziwego silnika edycji, a jednocześnie jest tu kontraktem:
//
//  1. KTÓRE polecenie wysyła każdy przycisk paska (pomyłka „bold” <-> „italic”
//     jest niewidoczna w kodzie i natychmiast widoczna dla redakcji);
//  2. że wartość wychodząca z pola jest ZNORMALIZOWANA
//     (`normalizeBuilderRichHtmlDom`), a nie surowym HTML-em z przeglądarki;
//  3. że wklejanie z Worda/Google Docs idzie przez `parseWordInlineHtml`,
//     a wklejanie tekstu - przez `insertText`, nigdy przez `insertHTML`;
//  4. że synchronizacja z zewnątrz NIE nadpisuje pola w trakcie pisania
//     (inaczej karetka skacze na początek przy każdym znaku).
//
// `document.execCommand` nie istnieje w happy-dom - podstawiamy atrapę
// i sprawdzamy WYWOŁANIA. To jedyne API, którym to pole rozmawia z DOM-em,
// więc atrapa nie ukrywa tu żadnej logiki produkcyjnej.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { useState } from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { editFieldLink } from "@/lib/builder/editFieldLink";
import { RichHtmlField } from "../RichHtmlField";

vi.mock("@/lib/builder/editFieldLink", () => ({ editFieldLink: vi.fn(async () => false) }));

vi.mock("react-i18next", async () => {
  const { reactI18nextStub } = await import("@/test/i18nStub");
  return reactI18nextStub();
});

const execCommand = vi.fn(() => true);

beforeEach(() => {
  execCommand.mockClear();
  Object.defineProperty(document, "execCommand", {
    configurable: true,
    writable: true,
    value: execCommand,
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

const rf = (key: string) => `builder.richHtmlField.${key}`;

function renderField(initial = "") {
  const onChange = vi.fn();
  function Host() {
    const [value, setValue] = useState(initial);
    return (
      <RichHtmlField
        value={value}
        ariaLabel="Treść (PL)"
        onChange={(html) => {
          onChange(html);
          setValue(html);
        }}
      />
    );
  }
  render(<Host />);
  return {
    onChange,
    editable: () => screen.getByRole("textbox") as HTMLDivElement,
  };
}

describe("RichHtmlField - pasek narzędzi", () => {
  it.each([
    ["pogrubienie", "bold", ["bold"]],
    ["kursywa", "italic", ["italic"]],
    ["podkreślenie", "underline", ["underline"]],
    ["nagłówek 2", "heading2", ["formatBlock", "H2"]],
    ["nagłówek 3", "heading3", ["formatBlock", "H3"]],
    ["cytat", "quote", ["formatBlock", "BLOCKQUOTE"]],
    ["lista punktowana", "bulletList", ["insertUnorderedList"]],
    ["lista numerowana", "orderedList", ["insertOrderedList"]],
    ["usunięcie linku", "unlink", ["unlink"]],
    ["czyszczenie formatu", "clearFormat", ["removeFormat"]],
    ["cofnięcie", "undo", ["undo"]],
    ["ponowienie", "redo", ["redo"]],
  ])("%s wysyła właściwe polecenie", async (_label, key, expected) => {
    renderField("<p>tekst</p>");
    fireEvent.click(screen.getByLabelText(rf(key)));
    const [cmd, , arg] = execCommand.mock.calls[0] as unknown as [string, boolean, string?];
    expect(cmd).toBe(expected[0]);
    if (expected[1] !== undefined) expect(arg).toBe(expected[1]);
  });

  it("pasek ma nazwę dla czytnika ekranu i separatory poza kolejnością czytania", () => {
    const { editable } = renderField();
    const bar = screen.getByRole("toolbar", { name: "builder.editable.toolbar" });
    expect(bar).toBeInTheDocument();
    expect(bar.querySelectorAll('[aria-hidden="true"]').length).toBeGreaterThan(0);
    expect(editable).toBeTruthy();
  });

  it("każdy klik paska domyka synchronizację wartości", async () => {
    const { onChange, editable } = renderField("<p>a</p>");
    editable().innerHTML = "<p>b</p>";
    fireEvent.click(screen.getByLabelText(rf("bold")));
    // `execCommand` nie zawsze wywołuje `input`, więc pole samo domyka zapis -
    // bez tego zmiana zrobiona przyciskiem ginie przy zmianie zakładki.
    await waitFor(() => expect(onChange).toHaveBeenCalledWith("<p>b</p>"));
  });
});

describe("RichHtmlField - link", () => {
  it("wspólne okno linku dostaje to pole, a zmiana trafia do zapisu", async () => {
    vi.mocked(editFieldLink).mockResolvedValue(true);
    const { onChange, editable } = renderField("<p>tekst</p>");
    fireEvent.click(screen.getByLabelText(rf("link")));
    expect(editFieldLink).toHaveBeenCalledWith(editable(), expect.any(Function));
    await waitFor(() => expect(onChange).toHaveBeenCalledWith("<p>tekst</p>"));
  });
});

describe("RichHtmlField - wklejanie", () => {
  function paste(editable: HTMLElement, html: string, text: string) {
    fireEvent.paste(editable, {
      clipboardData: { getData: (type: string) => (type === "text/html" ? html : text) },
    });
  }

  it("wklejenie z Worda zachowuje strukturę inline", () => {
    const { editable } = renderField();
    paste(
      editable(),
      '<html xmlns:o="urn:schemas-microsoft-com:office:office"><body><p class="MsoNormal">Ala <b>ma</b> kota</p></body></html>',
      "Ala ma kota",
    );
    const [cmd, , arg] = execCommand.mock.calls[0] as unknown as [string, boolean, string];
    expect(cmd).toBe("insertHTML");
    // Struktura zostaje, klasy edytora źródłowego nie.
    // Parser normalizuje znaczniki prezentacyjne na semantyczne
    // (`<b>` -> `<strong>`), a klasy edytora źródłowego wyrzuca.
    expect(arg).toContain("<strong>ma</strong>");
    expect(arg).not.toContain("MsoNormal");
  });

  it("wklejenie zwykłego tekstu idzie przez insertText", () => {
    const { editable } = renderField();
    paste(editable(), "", "zwykły tekst");
    expect(execCommand).toHaveBeenCalledWith("insertText", false, "zwykły tekst");
  });

  it("HTML, który nie wygląda na bogaty, też idzie tekstem", () => {
    const { editable } = renderField();
    paste(editable(), "<span>a</span>", "a");
    const commands = execCommand.mock.calls.map((c) => (c as unknown as [string])[0]);
    // Fragment bez struktury nie jest wart wstawiania jako HTML - inaczej do
    // treści trafiają puste `<span>`-y z każdego kopiuj-wklej.
    expect(commands).toEqual(["insertText"]);
  });
});

describe("RichHtmlField - synchronizacja wartości", () => {
  it("wstawia wartość przychodzącą z zewnątrz po normalizacji", () => {
    const { editable } = renderField("<p>akapit</p>");
    // Normalizacja jest wspólna z rendererem - pole nie może pokazywać innego
    // HTML-a niż ten, który zobaczy czytelnik.
    expect(editable().innerHTML).toBe("<p>akapit</p>");
  });

  it("zapisany skrypt i atrybut zdarzenia nie trafiają do pola", () => {
    const { editable } = renderField(
      '<p>ok</p><img src="x" onerror="alert(1)"><script>alert(2)</script>',
    );
    const html = editable().innerHTML;
    expect(html).toContain("<p>ok</p>");
    expect(html).not.toContain("onerror");
    expect(html).not.toContain("<script");
  });

  it("nowa wartość z zewnątrz podmienia treść pola", () => {
    function Host({ html }: { html: string }) {
      return <RichHtmlField value={html} onChange={vi.fn()} ariaLabel="Treść (PL)" />;
    }
    const { rerender } = render(<Host html="<p>pierwsza</p>" />);
    const el = screen.getByRole("textbox");
    expect(el.innerHTML).toBe("<p>pierwsza</p>");
    rerender(<Host html="<p>druga</p>" />);
    // Zmiana języka panelu albo cofnięcie zmiany MUSI przeładować pole -
    // pomijamy tylko pole aktywne (patrz test poniżej).
    expect(el.innerHTML).toBe("<p>druga</p>");
  });

  it("nie nadpisuje pola, gdy jest ono aktywne", () => {
    const { editable } = renderField("<p>a</p>");
    const el = editable();
    el.focus();
    el.innerHTML = "<p>redaktor pisze</p>";
    fireEvent.input(el);
    // Efekt synchronizujący pomija pole z fokusem - inaczej karetka wracałaby
    // na początek po każdym znaku.
    expect(el.innerHTML).toContain("redaktor pisze");
  });

  it("naprawia listę wpisaną w polu, nie tylko przychodzącą", () => {
    const { onChange, editable } = renderField("<p>a</p>");
    const el = editable();
    // Dwukrotne kliknięcie „lista punktowana” w przeglądarce robi skorupę
    // `<ul><li><ul><li>…`. Zapis dostaje listę naprawioną od razu, a pole po
    // wyjściu z niego, żeby kanwa i strona nie miały dwóch różnych wcięć.
    el.focus();
    el.innerHTML = "<ul><li><ul><li>Punkt</li></ul></li></ul>";
    fireEvent.input(el);
    expect(onChange).toHaveBeenLastCalledWith("<ul><li>Punkt</li></ul>");
    el.blur();
    expect(el.innerHTML).toBe("<ul><li>Punkt</li></ul>");
  });

  it("Enter w liście zostawia nowy, jeszcze pusty punkt", () => {
    const { onChange, editable } = renderField("<ul><li>Pierwszy</li></ul>");
    const el = editable();
    el.focus();
    el.innerHTML = "<ul><li>Pierwszy</li><li><br></li></ul>";
    const added = el.querySelectorAll("li")[1];
    fireEvent.input(el);
    // Ten sam węzeł, nie jego kopia: w nim stoi karetka.
    expect(el.querySelectorAll("li")[1]).toBe(added);
    expect(onChange).toHaveBeenLastCalledWith("<ul><li>Pierwszy</li></ul>");
    el.blur();
    expect(el.querySelectorAll("li")).toHaveLength(1);
  });

  it("treść niedozwolona znika z pola już w trakcie pisania", () => {
    const { onChange, editable } = renderField("<p>a</p>");
    const el = editable();
    el.focus();
    el.innerHTML = '<p>a</p><img src="x" onerror="alert(1)">';
    fireEvent.input(el);
    expect(el.innerHTML).not.toContain("onerror");
    expect(onChange.mock.lastCall?.[0]).not.toContain("onerror");
  });

  it("pole bez etykiety renderuje się bez nazwy", () => {
    const { container } = render(<RichHtmlField value="<p>a</p>" onChange={vi.fn()} />);
    const editable = container.querySelector('[role="textbox"]');
    expect(editable?.hasAttribute("aria-label")).toBe(false);
  });

  it("zapisuje przy utracie fokusu", () => {
    const { onChange, editable } = renderField("<p>a</p>");
    const el = editable();
    el.innerHTML = "<p>zmiana</p>";
    fireEvent.blur(el);
    expect(onChange).toHaveBeenCalledWith("<p>zmiana</p>");
  });

  it("pusta wartość początkowa nie wywala pola", () => {
    const { editable } = renderField("");
    expect(editable().innerHTML).toBe("");
  });

  it("minimalna wysokość rośnie z liczbą wierszy", () => {
    const { container } = render(
      <RichHtmlField value="" onChange={vi.fn()} rows={10} ariaLabel="x" />,
    );
    const editable = container.querySelector<HTMLElement>('[role="textbox"]');
    expect(editable?.style.minHeight).toBe("216px");
  });

  it("mniej niż trzy wiersze i tak daje wysokość trzech", () => {
    const { container } = render(
      <RichHtmlField value="" onChange={vi.fn()} rows={1} ariaLabel="x" />,
    );
    // Pole niższe niż trzy wiersze jest nieklikalne w praktyce - stąd podłoga.
    expect(container.querySelector<HTMLElement>('[role="textbox"]')?.style.minHeight).toBe("76px");
  });
});

describe("RichHtmlField - pasek", () => {
  it("naciśnięcie na pasku nie zabiera fokusu polu", () => {
    renderField("<p>tekst</p>");
    // `preventDefault` na `mousedown` to jedyny sposób, żeby klik w pasek nie
    // zgubił zaznaczenia w polu - bez tego pogrubienie nie miałoby na czym
    // zadziałać. `fireEvent` zwraca false, gdy zdarzenie zostało anulowane.
    expect(fireEvent.mouseDown(screen.getByLabelText(rf("bold")))).toBe(false);
  });

  it("nie oferuje rozmiaru czcionki, którego strona nie pokazuje", () => {
    renderField("<p>tekst</p>");
    expect(screen.queryByRole("combobox")).toBeNull();
  });
});
