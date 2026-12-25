// Pola wiążące treść widgetu z ŻYWYMI danymi serwisu: wpis, osoba, wydarzenie,
// taksonomia. Redaktor wybiera byt, a widget zapisuje jego identyfikator, więc
// tytuł, okładka i adres jadą potem z bazy, a nie z kopii wklejonej rok temu.
//
// Zachowanie samego pola (klawiatura, błędy, odpinanie) sprawdza
// `recordPicker.test.tsx`. Tu zostaje to, co w każdym źródle psuje się osobno:
//  1. CO IDZIE DO BAZY: kolumny filtra, tylko opublikowane i nieusunięte,
//     limity, oczyszczona fraza.
//  2. CO ZAPISUJE WYBÓR: identyfikator, cały profil albo lista slugów po
//     przecinku - pomyłka daje widget wiążący się z niczym.
//  3. JĘZYK: etykieta idzie za językiem TREŚCI, z zapasem na drugi język i slug.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { useState } from "react";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import { renderWithQueryClient } from "@/test/renderWithQueryClient";
import { ok, supabaseFromStub, type SupabaseFromStub } from "@/test/supabaseChain";
import { PostListPicker, PostPicker } from "../PostPicker";
import { ProfilePicker } from "../ProfilePicker";
import { EventPicker } from "../EventPicker";
import { TaxonomyPicker } from "../TaxonomyPicker";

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
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: (table: string) => db.current.from(table) },
}));

const POSTS = [
  { id: "s1", slug: "nowy-raport", title_pl: "Nowy raport", title_en: "New report" },
  { id: "s2", slug: "bez-tytulu", title_pl: null, title_en: null },
  { id: "s3", slug: "tylko-pl", title_pl: "Tylko po polsku", title_en: "" },
].map((post) => ({ ...post, status: "published", deleted_at: null }));
const PROFILES = [
  { id: "u1", display_name: "Jan Kowalski", avatar_url: "https://cdn.test/u1.png" },
  { id: "u2", display_name: null, avatar_url: null },
];
const EVENTS = [
  {
    id: "e1",
    slug: "szczyt",
    title_pl: "Szczyt klimatyczny",
    title_en: "Climate summit",
    starts_at: "2026-09-01T08:00:00Z",
    status: "published",
  },
  {
    id: "e2",
    slug: "draft",
    title_pl: null,
    title_en: "Draft event",
    starts_at: "nie-data",
    status: "draft",
  },
];

beforeEach(() => {
  db.current = supabaseFromStub();
  db.current.setResponse("posts", ok(POSTS));
  db.current.setResponse("profiles_public", ok(PROFILES));
  db.current.setResponse("events", ok(EVENTS));
  db.current.setResponse(
    "categories",
    ok([
      { id: "c1", slug: "gospodarka", name_pl: "Gospodarka" },
      { id: "c2", slug: "energia", name_pl: "Energia" },
    ]),
  );
  db.current.setResponse("tags", ok([{ id: "t1", slug: "brexit", name: "Brexit" }]));
  db.current.setResponse("post_categories", ok([{ category_id: "c1" }, { category_id: "c1" }]));
  db.current.setResponse("post_tags", ok([{ tag_id: "t1" }]));
});

/** Lista oddaje `hits`, a odczyt po identyfikatorze - `bound`. */
const respond = (table: string, hits: unknown[], bound: unknown = null) =>
  db.current.setResponse(table, (chain) => ok(chain.has("maybeSingle") ? bound : hits));

const openPicker = async (): Promise<HTMLElement[]> => {
  fireEvent.focus(screen.getByRole("combobox"));
  return screen.findAllByRole("option");
};
const type = (value: string) =>
  fireEvent.change(screen.getByRole("combobox"), { target: { value } });
const labels = (options: HTMLElement[]) => options.map((option) => option.textContent);

/** Fraza ze znakami, które rozbiłyby filtr `.or()` PostgREST-a. */
const NASTY = "ra,p)%*";
const byTitleOrSlug = "title_pl.ilike.%rap%,title_en.ilike.%rap%,slug.ilike.%rap%";

describe("PostPicker", () => {
  const renderPicker = (value = "", lang: "pl" | "en" = "pl") => {
    const onChange = vi.fn();
    renderWithQueryClient(<PostPicker value={value} lang={lang} onChange={onChange} />);
    return { onChange };
  };

  it("proponuje najnowsze opublikowane wpisy, a wpisana fraza zawęża je w bazie", async () => {
    renderPicker();
    await openPicker();
    const chain = db.current.lastChain("posts");
    expect(chain?.argsOf("eq")).toEqual(["status", "published"]);
    expect(chain?.argsOf("is")).toEqual(["deleted_at", null]);
    expect(chain?.argsOf("order")).toEqual(["published_at", { ascending: false }]);
    expect(chain?.argsOf("limit")).toEqual([20]);
    expect(chain?.has("or")).toBe(false);
    type(NASTY);
    await waitFor(() =>
      expect(db.current.lastChain("posts")?.argsOf("or")).toEqual([byTitleOrSlug]),
    );
  });

  it("wybór zapisuje IDENTYFIKATOR, a odpięcie pusty napis", async () => {
    respond("posts", POSTS, POSTS[1]);
    const { onChange } = renderPicker("s2");
    fireEvent.click((await openPicker())[0]);
    // Identyfikator, nie slug: zmiana slugu wpisu nie może zerwać wiązania.
    expect(onChange).toHaveBeenLastCalledWith("s1");
    fireEvent.click(screen.getByRole("button", { name: "builder.picker.unbindPost" }));
    expect(onChange).toHaveBeenLastCalledWith("");
  });

  it.each([
    ["pl", ["Nowy raport", "bez-tytulu", "Tylko po polsku"]],
    ["en", ["New report", "bez-tytulu", "Tylko po polsku"]],
  ] as const)("tytuły idą za językiem treści (%s), z zapasem na slug", async (lang, expected) => {
    renderPicker("", lang);
    expect(labels(await openPicker())).toEqual(expected);
  });

  it.each([
    ["szkic", { status: "draft" }],
    ["usunięty", { deleted_at: "2026-01-01T00:00:00Z" }],
  ])("wpis, którego strona nie pokaże (%s), ma uwagę pod polem", async (_label, patch) => {
    respond("posts", POSTS, { ...POSTS[0], ...patch });
    renderPicker("s1");
    expect(await screen.findByRole("alert")).toHaveTextContent("builder.picker.postHidden");
    expect(screen.getByRole<HTMLInputElement>("combobox").value).toBe("Nowy raport");
  });
});

describe("ProfilePicker", () => {
  const renderPicker = (value = "") => {
    const onPick = vi.fn();
    const onClear = vi.fn();
    renderWithQueryClient(<ProfilePicker value={value} onPick={onPick} onClear={onClear} />);
    return { onPick, onClear };
  };

  it("szuka po nazwie i oddaje cały profil", async () => {
    const { onPick } = renderPicker();
    const [first] = await openPicker();
    expect(db.current.lastChain("profiles_public")?.has("ilike")).toBe(false);
    expect(db.current.lastChain("profiles_public")?.argsOf("limit")).toEqual([20]);
    // Rodzic zapisuje imię i zdjęcie jako zapas, więc samo `id` nie wystarcza.
    fireEvent.click(first);
    expect(onPick).toHaveBeenCalledExactlyOnceWith(PROFILES[0]);
    type("ko%");
    await waitFor(() =>
      expect(db.current.lastChain("profiles_public")?.argsOf("ilike")).toEqual([
        "display_name",
        "%ko%",
      ]),
    );
  });

  it("profil bez nazwy ma identyfikator, bez zdjęcia zastępczy kwadrat, bez id wypada", async () => {
    respond("profiles_public", [...PROFILES, { id: "", display_name: "Puste" }]);
    renderPicker();
    expect(labels(await openPicker())).toEqual(["Jan Kowalski", "u2"]);
    expect(document.querySelectorAll("img")).toHaveLength(1);
  });

  it("pokazuje podpiętą osobę i pozwala ją odpiąć", async () => {
    respond("profiles_public", PROFILES, PROFILES[0]);
    const { onClear } = renderPicker("u1");
    await waitFor(() =>
      expect(screen.getByRole<HTMLInputElement>("combobox").value).toBe("Jan Kowalski"),
    );
    fireEvent.click(screen.getByRole("button", { name: "builder.picker.unbindProfile" }));
    expect(onClear).toHaveBeenCalledOnce();
  });
});

describe("EventPicker", () => {
  const renderPicker = (value = "") => {
    const onChange = vi.fn();
    renderWithQueryClient(<EventPicker value={value} onChange={onChange} lang="pl" />);
    return { onChange };
  };

  it("bierze najnowsze wydarzenia, a wpisana fraza szuka w całej bazie", async () => {
    renderPicker();
    await openPicker();
    const chain = db.current.lastChain("events");
    expect(chain?.argsOf("order")).toEqual(["starts_at", { ascending: false }]);
    expect(chain?.has("or")).toBe(false);
    type(NASTY);
    await waitFor(() =>
      expect(db.current.lastChain("events")?.argsOf("or")).toEqual([byTitleOrSlug]),
    );
  });

  it("etykieta niesie tytuł i datę, a szkic dodatkowo status", async () => {
    renderPicker();
    // Wydarzenie nieopublikowane MUSI być oznaczone - inaczej redaktor wiąże
    // widget z czymś, czego czytelnik nie zobaczy. Tytuł spada na drugi język,
    // a nieczytelna data nie wypisuje „Invalid Date".
    expect(labels(await openPicker())).toEqual([
      "Szczyt klimatyczny (01.09.2026)",
      "Draft event [builder.eventPicker.status.draft]",
    ]);
  });

  it("wydarzenie spoza listy stoi w polu; wybór zapisuje identyfikator, odpięcie pusty napis", async () => {
    respond("events", EVENTS, { ...EVENTS[0], id: "stare", title_pl: "Kongres 2019" });
    const { onChange } = renderPicker("stare");
    await waitFor(() =>
      expect(screen.getByRole<HTMLInputElement>("combobox").value).toContain("Kongres 2019"),
    );
    fireEvent.click((await openPicker())[1]);
    expect(onChange).toHaveBeenLastCalledWith("e2");
    fireEvent.click(screen.getByRole("button", { name: "builder.eventPicker.clear" }));
    expect(onChange).toHaveBeenLastCalledWith("");
  });
});

describe("TaxonomyPicker", () => {
  function renderPicker(mode: "categories" | "tags" = "categories", value = "") {
    const onChange = vi.fn();
    function Host() {
      const [csv, setCsv] = useState(value);
      return (
        <TaxonomyPicker
          mode={mode}
          value={csv}
          onChange={(next) => {
            onChange(next);
            setCsv(next);
          }}
        />
      );
    }
    const view = renderWithQueryClient(<Host />);
    return { ...view, onChange };
  }

  const open = () => fireEvent.click(screen.getAllByRole("button")[0]);

  it("kategorie pokazują liczbę wpisów", async () => {
    renderPicker();
    open();
    expect(await screen.findByText("Gospodarka")).toBeInTheDocument();
    // Licznik jest sumą wierszy `post_categories` - to on mówi redaktorowi,
    // czy wybrana kategoria w ogóle ma treść.
    expect(screen.getByText("2")).toBeInTheDocument();
  });

  it("tagi czytają własną tabelę i własne liczniki", async () => {
    renderPicker("tags");
    open();
    expect(await screen.findByText("Brexit")).toBeInTheDocument();
    expect(screen.getByText("1")).toBeInTheDocument();
    expect(db.current.chainsFor("post_tags")).toHaveLength(1);
  });

  it("zaznaczenie zapisuje slugi po przecinku", async () => {
    const { onChange } = renderPicker();
    open();
    const boxes = await screen.findAllByRole("checkbox");
    fireEvent.click(boxes[0]);
    expect(onChange).toHaveBeenLastCalledWith("gospodarka");
    fireEvent.click(boxes[1]);
    // Kolejne zaznaczenie DOKŁADA slug, nie zastępuje - inaczej filtr archiwum
    // umiałby tylko jedną kategorię.
    expect(onChange).toHaveBeenLastCalledWith("gospodarka,energia");
  });

  it("odznaczenie usuwa slug z listy", async () => {
    const { onChange } = renderPicker("categories", "gospodarka");
    open();
    const boxes = await screen.findAllByRole("checkbox");
    expect(boxes[0]).toBeChecked();
    fireEvent.click(boxes[0]);
    expect(onChange).toHaveBeenLastCalledWith("");
  });

  it("jeden wybór pokazuje jego nazwę, dwa - licznik", async () => {
    const single = renderPicker("categories", "gospodarka");
    // Nazwa pojawia się i na przycisku, i na skrócie pod nim.
    await waitFor(() => expect(screen.getAllByText("Gospodarka").length).toBeGreaterThan(0));
    single.unmount?.();
    document.body.innerHTML = "";

    renderPicker("categories", "gospodarka,energia");
    expect(
      await screen.findByText("builder.taxonomyPicker.countSelected(count=2)"),
    ).toBeInTheDocument();
  });

  it("bez wyboru pokazuje etykietę „wszystkie”", () => {
    renderPicker();
    expect(screen.getByText("builder.taxonomyPicker.all")).toBeInTheDocument();
  });

  it("własna podpowiedź nadpisuje etykietę pustego wyboru", () => {
    renderWithQueryClient(
      <TaxonomyPicker mode="tags" value="" onChange={vi.fn()} placeholder="wszystkie tagi" />,
    );
    expect(screen.getByText("wszystkie tagi")).toBeInTheDocument();
  });

  it("filtr zawęża listę po nazwie i po slugu", async () => {
    renderPicker();
    open();
    const filter = await screen.findByPlaceholderText("builder.taxonomyPicker.searchPh");
    fireEvent.change(filter, { target: { value: "gospo" } });
    expect(screen.getByText("Gospodarka")).toBeInTheDocument();
    fireEvent.change(filter, { target: { value: "zzz" } });
    expect(screen.getByText("builder.taxonomyPicker.noResults")).toBeInTheDocument();
  });

  it("czyszczenie zdejmuje wszystkie wybory", async () => {
    const { onChange } = renderPicker("categories", "gospodarka");
    open();
    const clear = await screen.findByText("builder.taxonomyPicker.clear");
    fireEvent.click(clear);
    expect(onChange).toHaveBeenLastCalledWith("");
  });

  it("wybrane pozycje mają skróty z krzyżykiem odejmującym", async () => {
    const { onChange } = renderPicker("categories", "gospodarka");
    const chips = await screen.findAllByText("×");
    fireEvent.click(chips[0]);
    expect(onChange).toHaveBeenLastCalledWith("");
  });

  it("wartości z pustymi wpisami po przecinku są odsiewane", async () => {
    renderPicker("categories", " gospodarka , , ");
    open();
    const boxes = await screen.findAllByRole("checkbox");
    expect(boxes[0]).toBeChecked();
    expect(boxes[1]).not.toBeChecked();
  });

  it.each([
    ["categories", "builder.taxonomyPicker.missingCategory(slug=brak-takiej)"],
    ["tags", "builder.taxonomyPicker.missingTag(slug=brak-takiej)"],
  ] as const)(
    "%s: zapisany termin, którego już nie ma, jest nazwany i da się go zdjąć",
    async (mode, key) => {
      const { onChange } = renderPicker(mode, "brak-takiej");
      // Przycisk i plakietka mówią to samo - filtr nadal działa na stronie.
      expect(await screen.findAllByText(key)).toHaveLength(2);
      expect(screen.queryByText("builder.taxonomyPicker.all")).toBeNull();
      fireEvent.click(
        screen.getByRole("button", { name: "builder.taxonomyPicker.removeTerm(name=brak-takiej)" }),
      );
      expect(onChange).toHaveBeenLastCalledWith("");
    },
  );
});

describe("PostListPicker", () => {
  const ROWS = [
    {
      id: "p2",
      slug: "drugi",
      title_pl: "Drugi",
      title_en: "Second",
      status: "published",
      deleted_at: null,
    },
    {
      id: "p1",
      slug: "pierwszy",
      title_pl: "Pierwszy",
      title_en: "First",
      status: "published",
      deleted_at: null,
    },
    {
      id: "p3",
      slug: "szkic",
      title_pl: "Szkic",
      title_en: null,
      status: "draft",
      deleted_at: null,
    },
  ];
  function renderList(value: string, ordered = true) {
    const onChange = vi.fn();
    function Host() {
      const [csv, setCsv] = useState(value);
      return (
        <PostListPicker
          ordered={ordered}
          value={csv}
          lang="pl"
          onChange={(next) => {
            onChange(next);
            setCsv(next);
          }}
        />
      );
    }
    renderWithQueryClient(<Host />);
    return { onChange };
  }
  const rows = () => screen.getAllByRole("listitem").map((el) => el.textContent ?? "");

  beforeEach(() => db.current.setResponse("posts", ok(ROWS)));

  it("pokazuje tytuły w kolejności redakcji i zapisuje zmianę kolejności", async () => {
    const { onChange } = renderList("p1, p2");
    await screen.findByText("Pierwszy");
    expect(rows()).toEqual(["Pierwszy", "Drugi"]);
    fireEvent.click(screen.getByRole("button", { name: "editorPanel.actions.moveDown: Pierwszy" }));
    expect(onChange).toHaveBeenLastCalledWith("p2,p1");
    fireEvent.click(screen.getByRole("button", { name: "editorPanel.actions.remove: Drugi" }));
    expect(onChange).toHaveBeenLastCalledWith("p1");
  });

  it("dodaje wpis znaleziony po tytule na koniec listy, bez powtórzeń", async () => {
    const { onChange } = renderList("p1");
    const add = async (title: string) => {
      await openPicker();
      fireEvent.click(screen.getByRole("option", { name: title }));
    };
    await add("Drugi");
    expect(onChange).toHaveBeenLastCalledWith("p1,p2");
    await add("Pierwszy");
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("oznacza wpis usunięty i nieopublikowany; wykluczenia nie mają kolejności", async () => {
    renderList("p1,p3,p9", false);
    expect(await screen.findAllByText("builder.picker.postHidden")).toHaveLength(2);
    expect(screen.queryByRole("button", { name: /moveDown/ })).toBeNull();
  });
});
