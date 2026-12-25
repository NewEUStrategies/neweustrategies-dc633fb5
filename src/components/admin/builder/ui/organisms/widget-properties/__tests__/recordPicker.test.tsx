// Wspólne pole wyboru rekordu (wpis, osoba, wydarzenie). Tu zachowanie samego
// pola na zmyślonym źródle; co które źródło czyta z bazy, sprawdza
// `pickers.test.tsx`.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { axeViolations } from "@/test/axe";
import { renderWithQueryClient } from "@/test/renderWithQueryClient";
import { RecordPicker } from "../RecordPicker";

vi.mock("react-i18next", async () => {
  const { reactI18nextStub } = await import("@/test/i18nStub");
  return reactI18nextStub();
});

interface Row {
  id: string;
  name: string;
}
const ROWS: Row[] = [
  { id: "a", name: "Pierwszy" },
  { id: "b", name: "Drugi" },
];

const search = vi.fn<(phrase: string) => Promise<Row[]>>();
const fetchOne = vi.fn<(id: string) => Promise<Row | null>>();

beforeEach(() => {
  search.mockReset().mockResolvedValue(ROWS);
  fetchOne.mockReset().mockResolvedValue(ROWS[0]);
});

function renderPicker(value = "", props: { adding?: boolean; warning?: string } = {}) {
  const onPick = vi.fn();
  const onClear = vi.fn();
  const { container } = renderWithQueryClient(
    <RecordPicker
      source={{ key: "test-record", search, fetchOne }}
      value={value}
      onPick={onPick}
      onClear={props.adding ? undefined : onClear}
      labelOf={(row) => row.name}
      warning={props.warning ? () => props.warning ?? null : undefined}
      placeholder="Szukaj"
      clearLabel="Odepnij"
    />,
  );
  const input = screen.getByRole<HTMLInputElement>("combobox");
  const key = (name: string) => fireEvent.keyDown(input, { key: name });
  const open = async () => {
    fireEvent.focus(input);
    return screen.findAllByRole("option");
  };
  return { container, onPick, onClear, input, key, open };
}

describe("RecordPicker - lista", () => {
  it("nie pyta bazy przed otwarciem, a otwarta pokazuje pierwsze pozycje", async () => {
    const { input, open } = renderPicker();
    expect(search).not.toHaveBeenCalled();
    expect(input).toHaveAttribute("aria-expanded", "false");
    expect(await open()).toHaveLength(2);
    expect(search).toHaveBeenCalledExactlyOnceWith("");
    expect(input).toHaveAttribute("aria-expanded", "true");
  });

  it("pyta raz, po pauzie w pisaniu, bez spacji na brzegach", async () => {
    const { input, open } = renderPicker();
    await open();
    for (const value of ["r", "ra", " rap "]) fireEvent.change(input, { target: { value } });
    await waitFor(() => expect(search).toHaveBeenLastCalledWith("rap"));
    expect(search).toHaveBeenCalledTimes(2);
  });

  it("brak trafień i błąd wczytania to dwa różne komunikaty", async () => {
    search.mockResolvedValue([]);
    const { input } = renderPicker();
    fireEvent.focus(input);
    expect(await screen.findByText("builder.picker.noResults")).toBeInTheDocument();

    search.mockRejectedValueOnce(new Error("padło"));
    fireEvent.change(input, { target: { value: "raport" } });
    expect(await screen.findByRole("alert")).toHaveTextContent("builder.picker.loadFailed");
    expect(screen.queryByText("builder.picker.noResults")).toBeNull();

    search.mockResolvedValue(ROWS);
    fireEvent.click(screen.getByRole("button", { name: "builder.picker.retry" }));
    expect(await screen.findAllByRole("option")).toHaveLength(2);
  });

  it.each(["Escape", "Tab", "klik obok"])("zamyka się: %s", async (how) => {
    const { input, key, open } = renderPicker();
    await open();
    fireEvent.change(input, { target: { value: "raport" } });
    if (how === "klik obok") fireEvent.mouseDown(document.body);
    else key(how);
    expect(screen.queryByRole("listbox")).toBeNull();
    // Niedokończona fraza nie zostaje w polu jako rzekomy wybór.
    expect(input.value).toBe("");
  });
});

describe("RecordPicker - wybór", () => {
  it("myszą", async () => {
    const { onPick, open } = renderPicker();
    fireEvent.click((await open())[1]);
    expect(onPick).toHaveBeenCalledExactlyOnceWith(ROWS[1]);
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("z klawiatury: strzałka otwiera listę, wskazuje pozycję i nie wychodzi za krańce", async () => {
    const { onPick, input, key } = renderPicker();
    key("ArrowDown");
    const options = await screen.findAllByRole("option");
    expect(input).not.toHaveAttribute("aria-activedescendant");
    for (let i = 0; i < 5; i++) key("ArrowDown");
    expect(input).toHaveAttribute("aria-activedescendant", options[1].id);
    for (let i = 0; i < 5; i++) key("ArrowUp");
    expect(input).toHaveAttribute("aria-activedescendant", options[0].id);
    key("Enter");
    expect(onPick).toHaveBeenCalledExactlyOnceWith(ROWS[0]);
  });

  it("Enter bez wskazanej pozycji niczego nie wybiera", async () => {
    const { onPick, key, open } = renderPicker();
    await open();
    key("Enter");
    expect(onPick).not.toHaveBeenCalled();
    expect(screen.getByRole("listbox")).toBeInTheDocument();
  });
});

describe("RecordPicker - wybrany rekord", () => {
  it("stoi w polu z nazwą, jest zaznaczony na liście i daje się odpiąć", async () => {
    const { container, onClear, input, open } = renderPicker("a");
    await waitFor(() => expect(input.value).toBe("Pierwszy"));
    expect(fetchOne).toHaveBeenCalledExactlyOnceWith("a");
    const [first, second] = await open();
    expect(first).toHaveAttribute("aria-selected", "true");
    expect(second).toHaveAttribute("aria-selected", "false");
    expect(await axeViolations(container)).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Odepnij" }));
    expect(onClear).toHaveBeenCalledOnce();
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("usunięty rekord i nieudany odczyt nie wyglądają jak brak wyboru", async () => {
    fetchOne.mockResolvedValueOnce(null);
    const { input } = renderPicker("usuniety");
    await waitFor(() => expect(input.value).toBe("builder.picker.missing"));
    expect(screen.getByRole("button", { name: "Odepnij" })).toBeInTheDocument();
  });

  it("nieudany odczyt mówi, że wybór jest zapisany", async () => {
    fetchOne.mockRejectedValue(new Error("padło"));
    renderPicker("a");
    expect(await screen.findByRole("alert")).toHaveTextContent("builder.picker.boundFailed");
  });

  it("uwaga o rekordzie stoi pod polem", async () => {
    renderPicker("a", { warning: "Nie pokaże się na stronie." });
    expect(await screen.findByRole("alert")).toHaveTextContent("Nie pokaże się na stronie.");
  });

  it("bez wyboru i w trybie dodawania nie ma przycisku odpięcia", () => {
    renderPicker();
    expect(screen.queryByRole("button", { name: "Odepnij" })).toBeNull();
  });

  it("w trybie dodawania pole po wyborze jest puste i gotowe na następny", async () => {
    const { onPick, input, open } = renderPicker("", { adding: true });
    await open();
    fireEvent.change(input, { target: { value: "dru" } });
    fireEvent.click((await screen.findAllByRole("option"))[1]);
    expect(onPick).toHaveBeenCalledExactlyOnceWith(ROWS[1]);
    expect(input.value).toBe("");
    expect(fetchOne).not.toHaveBeenCalled();
  });
});
