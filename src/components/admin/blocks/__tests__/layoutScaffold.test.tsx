// Szkic układu wpisu wokół kanwy: redaktor ma widzieć ten sam porządek stref,
// tę samą szerokość tekstu i ten sam kadr okładki, które dostanie czytelnik.
import { cleanup, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LayoutScaffold } from "@/components/admin/blocks/LayoutScaffold";
import i18n from "@/lib/i18n";
import { layoutNameKey } from "@/lib/post/layoutPanelRules";
import {
  AUDIO_LAYOUTS,
  BOXED_COVER_MAX_WIDTH,
  GALLERY_LAYOUTS,
  STANDARD_LAYOUTS,
  VIDEO_LAYOUTS,
  coverAspectRatio,
  defaultPostLayoutSettings,
  effectiveHasSidebar,
  findLayout,
  layoutContentMaxWidth,
  rendersCover,
  type PostFormat,
  type PostLayoutSettings,
} from "@/lib/postLayouts";
import { axeViolations, summarize } from "@/test/axe";
import { realT } from "@/test/i18nReal";

const t = realT("pl");
const text = (key: string, values?: Record<string, unknown>) =>
  t(`admin.layoutScaffold.${key}`, values);
const COVER = "https://cdn.example.com/okladka.jpg";

interface Mount {
  format?: PostFormat;
  settings?: Partial<PostLayoutSettings>;
  title?: string;
  excerpt?: string | null;
  cover?: string | null;
}

function mount(
  layoutId: string,
  {
    format = "standard",
    settings,
    title = "Traktat",
    excerpt = "Zajawka",
    cover = COVER,
  }: Mount = {},
) {
  return render(
    <LayoutScaffold
      format={format}
      layoutId={layoutId}
      settings={{ ...defaultPostLayoutSettings(), ...settings }}
      title={title}
      excerpt={excerpt}
      coverImageUrl={cover}
    >
      <div data-testid="kanwa" />
    </LayoutScaffold>,
  ).container;
}
/** Strefa o podanej etykiecie. */
const zone = (label: string) => screen.getByText(label).parentElement as HTMLElement;
const coverZone = (kind: string) =>
  zone(text("cover.label", { variant: text(`cover.kinds.${kind}`) }));
const isBefore = (a: Element, b: Element) =>
  !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

const SETS = [
  ["standard", STANDARD_LAYOUTS],
  ["video", VIDEO_LAYOUTS],
  ["audio", AUDIO_LAYOUTS],
  ["gallery", GALLERY_LAYOUTS],
] as const;
const ALL = SETS.flatMap(([format, layouts]) => layouts.map((preset) => ({ format, preset })));

describe("każdy układ wpisu", () => {
  it.each(ALL.map((item) => [`${item.format}/${item.preset.id}`, item] as const))(
    "%s: kanwa stoi w strefie treści o szerokości z publicznej strony",
    (_name, { format, preset }) => {
      const container = mount(preset.id, { format });
      const settings = defaultPostLayoutSettings();
      const sidebar = effectiveHasSidebar(preset, settings);
      const max = layoutContentMaxWidth(preset, settings, sidebar);
      expect(within(zone(text("content.label", { max }))).getByTestId("kanwa")).toBeInTheDocument();
      expect(screen.getByText(t(layoutNameKey(preset.id)))).toBeInTheDocument();
      expect(!!container.querySelector(`img[src="${COVER}"]`)).toBe(rendersCover(preset));
      expect(!!screen.queryByText(text("sidebar.label"))).toBe(sidebar);
    },
  );

  it("nieznany układ rysuje się jak pierwszy z zestawu", () => {
    mount("nie-ma-takiego");
    expect(
      screen.getByText(t(layoutNameKey(findLayout("standard", "nie-ma-takiego").id))),
    ).toBeInTheDocument();
  });

  it("szkic nie wnosi błędów dostępności", async () => {
    const violations = await axeViolations(mount("layout-1"));
    expect(violations, summarize(violations)).toEqual([]);
  });
});

describe("ustawienia z panelu układów", () => {
  it("szerokość tekstu i pasek boczny idą z ustawień, nie z presetu", () => {
    mount("layout-1", {
      settings: { layout_sidebar_overrides: { "layout-1": true }, has_sidebar_max_width: 555 },
    });
    expect(screen.getByText(text("content.label", { max: 555 }))).toBeInTheDocument();
    expect(screen.getByText(text("sidebar.label"))).toBeInTheDocument();
  });

  it.each([
    ["layout-1", true, "header.centered"],
    ["layout-2", false, "header.label"],
    // Ustawienia zapisane, zanim pole powstało: decyduje układ.
    ["layout-2", undefined, "header.centered"],
    ["layout-1", undefined, "header.label"],
  ])("%s z wyśrodkowaniem %j ma strefę „%s”", (id, center, label) => {
    mount(id, { settings: { center_header: center } as Partial<PostLayoutSettings> });
    expect(screen.getByText(text(label))).toBeInTheDocument();
  });

  it("stopka wymienia tylko włączone sekcje, a bez nich znika", () => {
    const off = {
      show_post_tags_bar: false,
      show_author_card: false,
      show_prev_next: false,
      show_bottom_newsletter: false,
      show_floating_share_bar: false,
      auto_load_next_post: false,
    };
    mount("layout-1", { settings: { ...off, show_author_card: true, auto_load_next_post: true } });
    expect(zone(text("footer.label"))).toHaveTextContent(
      [text("footer.label"), text("footer.authorCard"), text("footer.autoLoad")].join(""),
    );
    cleanup();
    mount("layout-1", { settings: off });
    expect(screen.queryByText(text("footer.label"))).toBeNull();
  });
});

describe("okładka", () => {
  it("ma kadr i szerokość z publicznej strony", () => {
    mount("layout-6", { settings: { featured_ratio_l6: 120 } });
    expect(coverZone("ratio").querySelector("div")?.style.aspectRatio).toBe(
      coverAspectRatio(findLayout("standard", "layout-6"), 120),
    );
    cleanup();
    mount("layout-2");
    expect(coverZone("boxed").style.maxWidth).toBe(`${BOXED_COVER_MAX_WIDTH}px`);
  });

  it("bez obrazu jest niską podpowiedzią i nie spycha pola pisania", () => {
    mount("layout-6", { cover: null });
    const frame = coverZone("ratio").querySelector("div");
    expect(frame).toHaveTextContent(text("cover.empty"));
    expect(frame?.style.aspectRatio).toBe("");
  });

  it.each([
    ["layout-8", true],
    ["layout-1", false],
  ])("%s: okładka nad nagłówkiem = %s", (id, above) => {
    mount(id);
    expect(isBefore(coverZone("wide"), screen.getByRole("heading"))).toBe(above);
  });
});

describe("teksty zastępcze", () => {
  it.each(["layout-1", "layout-4", "layout-7"])("%s: pusty tytuł ma podpowiedź", (id) => {
    mount(id, { title: "" });
    expect(screen.getByText(text("titlePlaceholder"))).toBeInTheDocument();
  });

  it("brak zajawki i zajawka ukryta przez układ to dwa różne komunikaty", () => {
    mount("layout-1", { excerpt: null });
    expect(screen.getByText(text("excerptPlaceholder"))).toBeInTheDocument();
    cleanup();
    mount("layout-1a");
    expect(screen.getByText(text("excerptHidden"))).toBeInTheDocument();
    expect(screen.queryByText("Zajawka")).toBeNull();
  });

  it("dane wpisu są w języku panelu", async () => {
    mount("layout-1");
    expect(screen.getByText("Autor")).toBeInTheDocument();
    cleanup();
    await i18n.changeLanguage("en");
    try {
      mount("layout-1");
      expect(screen.getByText("Published:")).toBeInTheDocument();
      expect(screen.queryByText("Autor")).toBeNull();
    } finally {
      cleanup();
      await i18n.changeLanguage("pl");
    }
  });
});
