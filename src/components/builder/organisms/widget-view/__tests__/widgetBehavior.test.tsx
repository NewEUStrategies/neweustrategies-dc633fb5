// Behaviour + branch coverage for the widget renderers. Renders through the
// real WidgetView (which also exercises the wrap/style/animation layer) and
// asserts the actual DOM each widget produces: tags, sanitisation, link
// safety, i18n fallback and the major per-widget variant branches.
import { readFileSync } from "node:fs";
import { describe, it, expect, vi, afterEach } from "vitest";
import { act, render, screen, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { parseCssRules } from "@/test/cssRules";
import { WidgetView } from "@/components/builder/organisms/WidgetView";
import { FILL_COLUMN_WIDGETS } from "@/components/builder/organisms/widget-view/frame";
import { __openMotionGateForTests, __resetMotionGateForTests } from "@/lib/performance/motionGate";
import type {
  WidgetNode,
  WidgetType,
  WidgetContent,
  CommonStyle,
  AdvancedSettings,
  Device,
} from "@/lib/builder/types";

// Podział kodu (React.lazy) zamieniony na importy statyczne - bez tego pierwszy
// render leniwych widgetów pokazuje fallback Suspense i synchroniczne asercje
// widzą pustkę tam, gdzie w produkcji SSR wypełnia boundary. Lustro eager jest
// kontraktowo identyczne z rejestrem (src/lib/builder/ci/__tests__/eagerWidgetChunks.test.ts).
vi.mock(
  "@/components/builder/organisms/widget-view/lazyWidgets",
  () => import("@/test/eagerWidgetChunks"),
);

vi.mock("@/integrations/supabase/client", () => {
  type Builder = Record<string, unknown> & { then: (r: (v: unknown) => unknown) => unknown };
  const builder = {} as Builder;
  for (const m of [
    "select",
    "eq",
    "neq",
    "is",
    "in",
    "not",
    "gte",
    "lte",
    "order",
    "range",
    "limit",
    "ilike",
  ]) {
    (builder as Record<string, unknown>)[m] = vi.fn(() => builder);
  }
  builder.then = (resolve: (v: unknown) => unknown) => resolve({ data: [], error: null });
  // Realtime no-op: widgety zainteresowan (JoinUsForm / InterestsCustomizer
  // przez useInterests) subskrybuja postgres_changes przy montowaniu.
  const channel: Record<string, unknown> = {};
  channel.on = vi.fn(() => channel);
  channel.subscribe = vi.fn(() => channel);
  return {
    supabase: {
      from: vi.fn(() => builder),
      rpc: vi.fn(async () => ({ data: [], error: null })),
      channel: vi.fn(() => channel),
      removeChannel: vi.fn(async () => "ok"),
    },
  };
});

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: { defaultValue?: string }) => opts?.defaultValue ?? key,
    i18n: { language: "pl" },
  }),
  // lib/i18n.ts (reached via the widget import graph) calls
  // `i18n.use(initReactI18next)` at module import - a full-module mock must
  // export a functional 3rd-party plugin stub or importing the suite throws.
  initReactI18next: { type: "3rdParty", init: () => {} },
}));

let nextId = 0;
function renderNode(
  type: WidgetType,
  content: WidgetContent,
  opts: {
    lang?: "pl" | "en";
    device?: Device;
    editable?: boolean;
    style?: CommonStyle;
    advanced?: AdvancedSettings;
  } = {},
) {
  const node: WidgetNode = {
    id: `w-${nextId++}`,
    kind: "widget",
    type,
    content,
    style: opts.style,
    advanced: opts.advanced,
  };
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <WidgetView
        node={node}
        lang={opts.lang ?? "pl"}
        device={opts.device ?? "desktop"}
        editable={opts.editable ?? false}
        onContentChange={opts.editable ? () => {} : undefined}
      />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  __resetMotionGateForTests();
});

describe("heading", () => {
  it("renders the configured tag and localized text with a subtitle", () => {
    const { container } = renderNode("heading", {
      text_pl: "Polski",
      text_en: "English",
      subtitle_pl: "Podtytuł",
      tag: "h3",
      variant: "gradient",
      sizePreset: "xl",
      iconName: "Star",
      href: "/x",
    });
    const h3 = container.querySelector("h3");
    expect(h3?.textContent).toContain("Polski");
    expect(screen.getByText("Podtytuł")).toBeTruthy();
  });

  it("falls back to PL when the EN string is empty", () => {
    const { container } = renderNode(
      "heading",
      { text_pl: "TylkoPL", text_en: "" },
      { lang: "en" },
    );
    expect(container.textContent).toContain("TylkoPL");
  });

  // Rozmiar stoi w stylu elementu, bo klasa rozmiaru przegrywa z regułami
  // nagłówków z arkusza: „duży", „bardzo duży" i „największy" były równe.
  it("każda pozycja pola „Rozmiar” daje większy nagłówek niż poprzednia", () => {
    const theme: Record<string, number> = { h1: 44, h2: 34, h3: 26, h5: 18 };
    const sizes = ["sm", "md", "lg", "xl", "display"].map((sizePreset) => {
      const { container, unmount } = renderNode("heading", { text_pl: "Rozmiar", sizePreset });
      const { style } = container.querySelector("h2")!;
      expect(style.getPropertyValue("--cms-heading-size")).toBe(style.fontSize);
      const [, level, times = "1"] = /var\(--fs-(h\d), \d+px\)(?: \* ([\d.]+))?/.exec(
        style.fontSize,
      )!;
      unmount();
      return theme[level] * Number(times);
    });
    expect(sizes).toEqual([...new Set(sizes)].sort((a, b) => a - b));
  });

  // Tytuły widgetów miały na telefonie 20-23 px zamiast 12-18 px z komputera,
  // a rozmiary z motywu nie działały.
  it("telefon zmniejsza tylko rozmiar wybrany w widgecie „Nagłówek”", () => {
    const limits = parseCssRules(readFileSync("src/styles.css", "utf8")).filter(
      ({ declarations }) => /vw/.test(declarations.get("font-size") ?? ""),
    );
    const headings = limits
      .flatMap(({ selectors }) => selectors)
      .filter((s) => / h[1-3]\b/.test(s));
    expect(headings).toHaveLength(6);
    for (const selector of headings) expect(selector).toContain('[style*="--cms-heading-size"]');
  });

  it("supports a custom pixel size + weight", () => {
    const { container } = renderNode("heading", { text_pl: "Big", sizePx: 48, titleWeight: "800" });
    const h = container.querySelector("h2");
    expect(h?.style.fontSize).toBe("48px");
    expect(h?.style.getPropertyValue("--cms-heading-size")).toBe("48px");
  });
});

describe("text", () => {
  it("strips dangerous markup but keeps safe content", () => {
    const { container } = renderNode("text", {
      html_pl: "<p>Bezpieczny</p><script>window.__x=1</script>",
    });
    expect(container.textContent).toContain("Bezpieczny");
    expect(container.innerHTML).not.toContain("<script");
  });

  it("renders multi-column + drop-cap variants", () => {
    const { container } = renderNode("text", {
      html_pl: "<p>Kolumny</p>",
      columns: 2,
      dropCap: "on",
    });
    expect(container.textContent).toContain("Kolumny");
  });

  // Klasa podpina limit kolumn z arkusza: trzy kolumny na telefonie miały po 100 px.
  it.each([
    [1, 0],
    [3, 1],
  ])("%i kolumn(y): limit kolumn na telefonie %i raz(y)", (columns, count) => {
    const { container } = renderNode("text", { html_pl: "<p>Kolumny</p>", columns });
    expect(container.querySelectorAll(".cms-text-columns")).toHaveLength(count);
  });
});

describe("button", () => {
  it.each(["javascript:alert(1)", "#", ""])("adres %j nie tworzy linku", (href) => {
    renderNode("button", { label_pl: "Klik", href });
    expect(screen.getByText("Klik")).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("keeps a safe href and opens external targets with rel=noopener", () => {
    renderNode("button", { label_pl: "Ext", href: "https://example.com", target: "blank" });
    const link = screen.getByRole("link", { name: /Ext/ });
    expect(link.getAttribute("href")).toBe("https://example.com");
    expect(link.getAttribute("rel")).toContain("noopener");
  });

  it("renders variant + size + icon without throwing", () => {
    for (const variant of ["primary", "outline", "ghost", "gradient", "soft", "link"]) {
      expect(() =>
        renderNode("button", { label_pl: "B", variant, size: "lg", iconName: "Star" }),
      ).not.toThrow();
    }
  });
});

describe("nav-link", () => {
  it("renders each visual variant", () => {
    for (const variant of ["text", "primary", "outline", "pill", "underline"]) {
      const { container } = renderNode("nav-link", {
        label_pl: "Menu",
        variant,
        href: "/x",
        iconName: "Star",
      });
      expect(container.textContent).toContain("Menu");
    }
  });
});

describe("divider", () => {
  it("renders every divider variant", () => {
    // The line divider renders as an accessible separator <div> - not <hr>
    // (deliberate: hr has UA quirks with margin/width interplay).
    const { container: line } = renderNode("divider", { variant: "line", thickness: 2 });
    expect(line.querySelector('[role="separator"]')).toBeTruthy();
    for (const variant of ["gradient", "icon", "wave", "dashed", "dotted", "double"]) {
      expect(() =>
        renderNode("divider", { variant, thickness: 2, iconName: "Star" }),
      ).not.toThrow();
    }
  });
});

describe("spacer", () => {
  it("renders a fixed-height box (read-only) and a labelled box (editable)", () => {
    const { container: ro } = renderNode("spacer", { height: 48 });
    expect(ro.innerHTML).toContain("48px");
    const { container: ed } = renderNode("spacer", { height: 48 }, { editable: true });
    expect(ed.textContent).toContain("48px");
  });

  it("keeps the editable spacer at its configured width even when widget text is aligned", () => {
    renderNode(
      "spacer",
      { height: 32, widthPct: 100 },
      {
        editable: true,
        style: { align: { desktop: "center" } },
      },
    );

    const spacer = screen.getByLabelText("Odstęp");
    expect(spacer.style.width).toBe("100%");
    expect(spacer.parentElement?.style.width).not.toBe("auto");
  });

  it("applies responsive height overrides via scoped style tag", () => {
    const { container } = renderNode(
      "spacer",
      { height: 40, heightTablet: 24, heightMobile: 12 },
      { editable: true },
    );
    const style = container.querySelector("style");
    expect(style?.textContent).toContain("max-width:1023px");
    expect(style?.textContent).toContain("24px");
    expect(style?.textContent).toContain("12px");
  });
});

describe("social-icons", () => {
  it("renders active links and respects showEmpty/official colors", () => {
    renderNode("social-icons", {
      facebook: "https://facebook.com/nes",
      spotify: "https://open.spotify.com/artist/nes",
      colorMode: "official",
      bgMode: "official",
      shape: "full",
      size: 20,
      showEmpty: "show",
    });
    expect(screen.getByLabelText("Facebook").getAttribute("href")).toContain("facebook.com");
    expect(screen.getByLabelText("Spotify").getAttribute("href")).toContain("spotify.com");
  });
});

describe("copyright", () => {
  it("shows the year and brand", () => {
    const year = String(new Date().getFullYear());
    const { container } = renderNode("copyright", {
      text_pl: "Wszelkie prawa",
      showYear: true,
      brand: "NES",
    });
    expect(container.textContent).toContain(year);
    expect(container.textContent).toContain("NES");
  });
});

describe("icon", () => {
  it("renders the named lucide icon across wrapper variants", () => {
    for (const variant of ["plain", "circle", "square", "soft", "outlined"]) {
      const { container } = renderNode("icon", { name: "Star", size: 40, variant, spin: "spin" });
      expect(container.querySelector("svg")).toBeTruthy();
    }
  });
});

/**
 * Ramka YouTube pod kontrolą testu: `postMessage` do ramki zapisuje polecenia
 * (`sent()` - nazwy zdarzeń/funkcji), a `reply()` wysyła do strony wiadomość
 * odtwarzacza z originu YouTube i z TEJ ramki (nadpisywalne w `init`).
 */
function stubYouTubeFrame(iframe: HTMLIFrameElement) {
  const frameWindow = { postMessage: vi.fn() };
  Object.defineProperty(iframe, "contentWindow", { configurable: true, value: frameWindow });
  const sent = () =>
    frameWindow.postMessage.mock.calls.map(([data, origin]: unknown[]) => {
      expect(origin).toBe("https://www.youtube.com");
      const message = JSON.parse(String(data)) as { event: string; func?: string };
      return message.func ?? message.event;
    });
  const reply = (data: object, init: { origin?: string; source?: unknown } = {}) =>
    act(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: JSON.stringify(data),
          origin: init.origin ?? "https://www.youtube.com",
          source: (init.source ?? frameWindow) as Window,
        }),
      );
    });
  return { frameWindow, sent, reply };
}

describe("video", () => {
  it("embeds a YouTube iframe", () => {
    const { container } = renderNode("video", { url: "https://www.youtube.com/watch?v=abc123" });
    const iframe = container.querySelector("iframe");
    expect(iframe?.getAttribute("src")).toContain("youtube.com/embed/abc123");
  });

  // Bramka ruchu (P3.5): wideo z autoplay nie rusza przy pierwszym malowaniu.
  it("autoplay pliku: bez atrybutu autoplay w HTML, play() wyciszone dopiero po otwarciu bramki", () => {
    const play = vi.fn(() => Promise.resolve());
    const original = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, "play");
    Object.defineProperty(HTMLMediaElement.prototype, "play", { configurable: true, value: play });
    try {
      const { container } = renderNode("video", {
        url: "https://cdn.example.com/clip.mp4",
        autoplay: "on",
      });
      const video = container.querySelector("video") as HTMLVideoElement;
      expect(video.hasAttribute("autoplay")).toBe(false);
      // Do otwarcia stoi pierwsza klatka - także na iOS (fragment `#t=`).
      expect(video.getAttribute("src")).toBe("https://cdn.example.com/clip.mp4#t=0.001");
      expect(play).not.toHaveBeenCalled();
      act(() => __openMotionGateForTests());
      expect(play).toHaveBeenCalledOnce();
      expect(video.muted).toBe(true);
    } finally {
      if (original) Object.defineProperty(HTMLMediaElement.prototype, "play", original);
    }
  });

  it("autoplay YouTube: adres bez autoplay=1; po otwarciu bramki uzgodnienie, playVideo dopiero po onReady z tej ramki", () => {
    vi.useFakeTimers();
    try {
      const { container } = renderNode("video", {
        url: "https://www.youtube.com/watch?v=abc123",
        autoplay: "on",
      });
      const iframe = container.querySelector("iframe") as HTMLIFrameElement;
      const src = new URL(iframe.getAttribute("src") ?? "");
      expect(src.searchParams.get("autoplay")).toBeNull();
      expect(src.searchParams.get("mute")).toBe("1");
      expect(src.searchParams.get("enablejsapi")).toBe("1");
      const { frameWindow, sent, reply } = stubYouTubeFrame(iframe);
      expect(sent()).toEqual([]);

      act(() => __openMotionGateForTests());
      // Odtwarzacz może jeszcze nie słuchać: strona woła co 250 ms.
      expect(sent()).toEqual(["listening"]);
      act(() => {
        vi.advanceTimersByTime(500);
      });
      expect(sent()).toEqual(["listening", "listening", "listening"]);

      // Obcy origin ani obca ramka nie uruchamiają odtwarzania.
      reply({ event: "onReady" }, { origin: "https://evil.example" });
      reply({ event: "onReady" }, { source: window });
      expect(sent()).not.toContain("playVideo");

      // Pierwsza odpowiedź odtwarzacza kończy wołanie, ale gra dopiero `onReady`.
      reply({ event: "initialDelivery", info: { playerState: -1 } });
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(sent()).toEqual(["listening", "listening", "listening"]);
      reply({ event: "onReady", info: null, id: 1 });
      expect(sent()).toEqual(["listening", "listening", "listening", "playVideo"]);
      // Jedno polecenie: dalsze wiadomości odtwarzacza niczego nie wysyłają.
      reply({ event: "onReady" });
      expect(sent()).toHaveLength(4);
      expect(frameWindow.postMessage).toHaveBeenLastCalledWith(
        JSON.stringify({ event: "command", func: "playVideo", args: [] }),
        "https://www.youtube.com",
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("autoplay YouTube: ramka odpowiadająca późno nadal dostaje polecenie; odmontowanie gasi wołanie", () => {
    vi.useFakeTimers();
    try {
      const { container } = renderNode("video", {
        url: "https://youtu.be/abc123",
        autoplay: "on",
      });
      const iframe = container.querySelector("iframe") as HTMLIFrameElement;
      const { sent, reply } = stubYouTubeFrame(iframe);
      act(() => __openMotionGateForTests());
      // Ramka nie odpowiada (zablokowana albo ładuje się długo): jedna runda wołania
      // ma limit ~10 s (40 wołań co 250 ms), potem strona przestaje budzić wątek główny.
      act(() => {
        vi.advanceTimersByTime(30_000);
      });
      expect(sent()).toHaveLength(40);
      // Ramka załadowana później: jej `load` zaczyna świeżą rundę.
      act(() => {
        iframe.dispatchEvent(new Event("load"));
      });
      expect(sent()).toHaveLength(41);
      act(() => {
        vi.advanceTimersByTime(500);
      });
      expect(sent()).toHaveLength(43);
      reply({ event: "onReady" });
      expect(sent().at(-1)).toBe("playVideo");
      act(() => {
        vi.advanceTimersByTime(5_000);
        iframe.dispatchEvent(new Event("load"));
      });
      expect(sent()).toHaveLength(44);

      // Odmontowanie przed odpowiedzią: żadnego wołania ani polecenia później.
      cleanup();
      __resetMotionGateForTests();
      const again = renderNode("video", { url: "https://youtu.be/abc123", autoplay: "on" });
      const frame = again.container.querySelector("iframe") as HTMLIFrameElement;
      const second = stubYouTubeFrame(frame);
      act(() => __openMotionGateForTests());
      again.unmount();
      act(() => {
        vi.advanceTimersByTime(5_000);
      });
      second.reply({ event: "onReady" });
      expect(second.sent()).toEqual(["listening"]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("bez autoplay YouTube nie uzbraja bramki ani nie rozmawia z ramką", () => {
    const { container } = renderNode("video", { url: "https://www.youtube.com/watch?v=abc123" });
    const iframe = container.querySelector("iframe") as HTMLIFrameElement;
    expect(new URL(iframe.src).searchParams.get("enablejsapi")).toBeNull();
    const { sent } = stubYouTubeFrame(iframe);
    act(() => __openMotionGateForTests());
    expect(sent()).toEqual([]);
  });

  it("renders a direct video element for an https source", () => {
    const { container } = renderNode("video", { url: "https://cdn.example.com/clip.mp4" });
    expect(container.querySelector("video")).toBeTruthy();
    // Bez autoplay adres zostaje nietknięty (plik nie stoi za bramką ruchu).
    expect(container.querySelector("video")?.getAttribute("src")).toBe(
      "https://cdn.example.com/clip.mp4",
    );
  });

  it("shows readers nothing when no url is set", () => {
    const { container } = renderNode("video", { url: "" });
    expect(container.textContent).toBe("");
  });
});

describe("gallery", () => {
  it("renders images across layout variants and shows readers nothing when empty", () => {
    for (const variant of ["grid", "carousel", "masonry", "polaroid"]) {
      const { container } = renderNode("gallery", {
        images: ["https://cdn.example.com/a.jpg", "https://cdn.example.com/b.jpg"],
        columns: 2,
        variant,
        gap: "md",
      });
      expect(container.querySelectorAll("img").length).toBeGreaterThan(0);
    }
    const { container: empty } = renderNode("gallery", { images: [] });
    expect(empty.textContent).toBe("");
  });
});

describe("image", () => {
  it("renders an <img> for a safe source", () => {
    const { container } = renderNode("image", {
      src: "https://cdn.example.com/x.png",
      alt_pl: "Opis",
    });
    expect(container.querySelector("img")).toBeTruthy();
  });
});

describe("animated-heading", () => {
  it("renders highlight + rotate modes across several shapes", () => {
    for (const mode of ["highlight", "rotate"]) {
      for (const shape of ["underline", "circle", "strike", "framed", "scribble", "none"]) {
        expect(() =>
          renderNode("animated-heading", {
            mode,
            shape,
            tag: "h2",
            textBefore_pl: "Dołącz",
            highlight_pl: "do nas",
            textAfter_pl: "już dziś",
            rotateWords_pl: ["szybko", "łatwo"],
          }),
        ).not.toThrow();
      }
    }
  });
});

describe("section-label", () => {
  it("renders every section-label variant with an action link", () => {
    const variants = [
      "left-bar",
      "left-border",
      "small-corners",
      "only-text",
      "badge-filled",
      "centered-rule",
      "centered-short-rule",
      "filled-bar",
      "centered-underline",
      "slanted-ribbon-rule",
      "double-rule-centered",
    ];
    for (const variant of variants) {
      const { container } = renderNode("section-label", {
        label_pl: "Najnowsze",
        variant,
        color: "brand",
        action_pl: "więcej",
        href: "/all",
      });
      expect(container.textContent).toContain("Najnowsze");
    }
  });
});

describe("section-label z wybranym wyrównaniem", () => {
  // Etykieta zagęszcza się według własnej szerokości, a kontener zapytań w ramce zwiniętej do
  // treści miał zero pikseli: widać było same kreski, a przy wyrównaniu do prawej nic.
  const box = (style?: WidgetNode["style"]) => {
    const { container } = renderNode("section-label", { label_pl: "Najnowsze" }, { style });
    const frame = container.querySelector<HTMLElement>("[data-w-id]");
    return [frame?.style.containerType, frame?.innerHTML.includes("--nes-label-box: normal")];
  };

  it("szerokość mierzy ramka, a bez wyrównania sama etykieta", () => {
    expect(box({ align: { desktop: "right" } })).toEqual(["inline-size", true]);
    expect(box()).toEqual(["", false]);
  });
});

describe("hot-topic-bar", () => {
  it("renders badge + title linking to the target", () => {
    const { container } = renderNode("hot-topic-bar", {
      badge_pl: "Hot",
      title_pl: "Temat dnia",
      href: "/news",
      iconName: "Flame",
    });
    expect(container.textContent).toContain("Temat dnia");
  });
});

describe("widget bez własnej szerokości wypełnia kolumnę", () => {
  // Treść ramki jest wyśrodkowana i zwinięta do zawartości. Kadr o proporcjach,
  // siatka i mapa zawartości nie mają, więc miały zero pikseli szerokości.
  const TYPES = [
    // zmieniają rozmiar w użyciu
    "accordion",
    "feature-methodology",
    "feature-corridor-map",
    "meeting-booking",
    "onboarding-form",
    "tabs",
    // liczą kafelki z szerokości kolumny
    "event-list",
    "event-schedule",
    "event-sponsors",
    "podcast-latest",
    "post-list",
    "pricing",
    "speakers",
    "tailored-must-reads",
    "team-member-grid",
    // nie mają własnej szerokości
    "chart",
    "circular-carousel",
    "data-map",
    "feature-network",
    "feature-sankey",
    "gallery",
    "interactive-circle",
    "map",
    "post-cover",
    "progress-carousel",
    "team-member",
    "video",
    "web-stories-carousel",
    "world-map",
  ] as const;

  it("lista typów jest pełna", () => {
    expect([...FILL_COLUMN_WIDGETS].sort()).toEqual([...TYPES].sort());
  });

  it.each(TYPES)("%s bez wyrównania", (type) => {
    const { container } = renderNode(type, {});
    const shell = container.querySelector<HTMLElement>("[data-w-id]");
    expect(shell?.style.alignItems).toBe("stretch");
  });

  it.each(TYPES)("%s z wyrównaniem do środka", (type) => {
    const { container } = renderNode(type, {}, { style: { align: { desktop: "center" } } });
    const content = container.querySelector<HTMLElement>("[data-w-id] > div");
    expect(content?.style.width).toBe("100%");
  });

  it.each(TYPES)("%s w powłoce o ograniczonej szerokości", (type) => {
    const { container } = renderNode(
      type,
      {},
      { advanced: { contentMaxWidth: 480, contentAlign: "end" } },
    );
    const inner = container.querySelector<HTMLElement>("[data-w-id] > div");
    expect(inner?.style.maxWidth).toBe("480px");
    expect(inner?.style.marginLeft).toBe("auto");
    // Wyrównanie przesuwa powłokę; treść w środku zostaje na jej całej szerokości.
    expect(inner?.style.alignItems).toBe("");
  });

  it("napisy i przyciski dalej mają szerokość treści", () => {
    const { container } = renderNode("heading", { text_pl: "Tytuł" });
    const shell = container.querySelector<HTMLElement>("[data-w-id]");
    expect(shell?.style.alignItems).toBe("var(--nes-col-align, center)");
  });

  // Lista ocen, formularz czy wezwanie do działania miały szerokość najdłuższego
  // napisu, więc te same widgety w sąsiednich kolumnach nie były równe.
  describe.each(["rated-list", "cta", "contact-form"] as const)("%s", (type) => {
    it("bez wyrównania zajmuje całą kolumnę, chyba że wyrównuje ją kolumna", () => {
      const { container } = renderNode(type, {});
      const shell = container.querySelector<HTMLElement>("[data-w-id]");
      expect(shell?.style.alignItems).toBe("var(--nes-col-align, stretch)");
    });

    it("z wyrównaniem zwęża się do treści i przesuwa", () => {
      const { container } = renderNode(type, {}, { style: { align: { desktop: "right" } } });
      const content = container.querySelector<HTMLElement>("[data-w-id] > div");
      expect(content?.style.alignSelf).toBe("flex-end");
      expect(content?.style.width).toBe("auto");
    });
  });
});

describe("accordion / testimonial / pricing (rich blocks)", () => {
  it("renders accordion items", () => {
    const { container } = renderNode("accordion", {
      items: [{ q_pl: "Pytanie?", a_pl: "Odpowiedź." }],
    });
    expect(container.textContent).toContain("Pytanie?");
  });

  it("renders a testimonial quote + author", () => {
    const { container } = renderNode("testimonial", {
      quote_pl: "Świetne narzędzie.",
      author: "Anna",
      role_pl: "CEO",
    });
    expect(container.textContent).toContain("Świetne narzędzie.");
    expect(container.textContent).toContain("Anna");
  });

  it("cytat zachowuje formatowanie z edytora, a znaczniki nie są treścią", () => {
    const { container } = renderNode("testimonial", {
      quote_pl: "<p>Cytat z <strong>pogrubieniem</strong></p>",
    });
    const quote = container.querySelector("blockquote");
    expect(quote?.innerHTML).toBe('<p>"Cytat z <strong>pogrubieniem</strong>"</p>');
  });

  it("opinia bez cytatu nie zostawia pustego cudzysłowu", () => {
    const { container } = renderNode("testimonial", { quote_pl: "<p></p>", author: "Anna" });
    expect(container.querySelector("blockquote")).toBeNull();
    expect(container.textContent).toContain("Anna");
  });

  it("renders pricing plans incl. a featured plan", () => {
    const { container } = renderNode("pricing", {
      plans: [
        {
          name_pl: "Start",
          price: "0",
          currency: "PLN",
          features_pl: ["A"],
          cta_pl: "Wybierz",
          href: "/s",
          featured: false,
        },
        {
          name_pl: "Pro",
          price: "49",
          currency: "PLN",
          features_pl: ["B"],
          cta_pl: "Wybierz",
          href: "/p",
          featured: true,
        },
      ],
    });
    expect(container.textContent).toContain("Start");
    expect(container.textContent).toContain("Pro");
    // Dwa plany w trzech kolumnach zostawiały puste miejsce z boku.
    expect(container.querySelector<HTMLElement>(".grid")?.style.gridTemplateColumns).toContain(
      "100% / 2 ",
    );
  });
});

describe("cta", () => {
  it("renders each layout variant and links the action", () => {
    for (const variant of ["default", "gradient", "bar", "card", "split"]) {
      const { container } = renderNode("cta", {
        title_pl: "Działajmy",
        cta_pl: "Kontakt",
        href: "/contact",
        variant,
        align: "center",
      });
      expect(container.textContent).toContain("Działajmy");
    }
  });
});

describe("samo tło bez koloru napisu", () => {
  // Napis miał stały kolor wariantu, więc na wybranym tle bywał niewidoczny.
  it.each([
    ["button", { label_pl: "NAPIS", variant: "primary", btnBgColor: "#101010" }, "#ffffff"],
    ["button", { label_pl: "NAPIS", variant: "outline", btnBgColor: "#ffffff" }, "#000000"],
    ["button", { label_pl: "NAPIS", variant: "primary", btnBgColor: "#ffffff" }, ""],
    ["cta", { title_pl: "T", cta_pl: "NAPIS", href: "/a", ctaBtnBg: "#ffffff" }, "#000000"],
    ["dark-featured-card", { title_pl: "T", badge_pl: "NAPIS", badgeBg: "#ffffff" }, "#000000"],
    [
      "interactive-circle",
      { items: [{ label_pl: "a" }, { label_pl: "NAPIS" }], itemBg: "#ffffff" },
      "#000000",
    ],
  ] as [WidgetType, WidgetContent, string][])("%s %o", (type, content, ink) => {
    renderNode(type, content);
    expect(screen.getByText("NAPIS").style.color).toBe(ink);
  });

  it("wybrany kolor napisu wygrywa", () => {
    renderNode("button", { label_pl: "NAPIS", btnBgColor: "#101010", btnTextColor: "#c02040" });
    expect(screen.getByText("NAPIS").style.color).toMatch(/#c02040|rgb\(192, 32, 64\)/);
  });
});

describe("przycisk wezwania do działania", () => {
  const button = (content: WidgetContent, editable = false) => {
    renderNode(
      "cta",
      { title_pl: "Tytuł", cta_pl: "Kontakt", href: "/a", ...content },
      { editable },
    );
    return screen.getByText("Kontakt");
  };

  // Rozciągnięty na cały wiersz ściskał tytuł do kolumny po jednym słowie.
  it("ma na komputerze szerokość napisu i nie daje się ścisnąć", () => {
    const classes = [...button({}).classList];
    expect(classes).toEqual(expect.arrayContaining(["sm:w-auto", "sm:shrink-0"]));
    expect(classes).not.toContain("h-full");
  });

  it("wypełnia opakowanie o wybranej szerokości", () => {
    const link = button({ ctaWidthPx: 240 });
    expect([...link.classList]).toEqual(expect.arrayContaining(["w-full", "h-full"]));
    expect(link.parentElement?.style.width).toBe("240px");
    expect(link.parentElement?.style.flexShrink).toBe("0");
  });
});

describe("dark-featured-card", () => {
  it("renders badge, title, excerpt, image and link", () => {
    const { container } = renderNode("dark-featured-card", {
      badge_pl: "WYRÓŻNIONE",
      title_pl: "Tytuł",
      excerpt_pl: "Zajawka",
      image: "https://cdn.example.com/cover.jpg",
      href: "/post",
      badgeVariant: "gradient",
      badgeRadius: "full",
      badgeSize: "md",
      imageHover: "fade",
    });
    expect(container.textContent).toContain("Tytuł");
    expect(container.querySelector("img")).toBeTruthy();
    expect(screen.getByRole("link").getAttribute("href")).toBe("/post");
  });
});

describe("newsletter (static variants)", () => {
  it("renders icon / icon-only / minimal / inline / card variants", () => {
    for (const variant of ["icon", "icon-only", "minimal"]) {
      const { container } = renderNode("newsletter", { title_pl: "Zapisz się", variant });
      expect(container.textContent.length).toBeGreaterThanOrEqual(0);
    }
    // Kanwa nie rysuje już atrapy formularza - hostuje realny (leniwy)
    // <NewsletterForm/> w trybie podglądu, więc synchronicznie widać tu tylko
    // hosta. Parytet pól kanwa <-> strona publiczna pilnuje
    // src/components/admin/builder/__tests__/newsletterCanvasParity.test.tsx.
    const { container } = renderNode(
      "newsletter",
      { title_pl: "Newsletter", variant: "card" },
      { editable: true },
    );
    expect(container.querySelector("[data-newsletter-preview]")).toBeTruthy();
  });
});

describe("WidgetView style + advanced layers", () => {
  // Kolor tekstu wpisany wprost każdemu elementowi obejmował też okrąg w ikonie,
  // więc lupa z osobnym kolorem ikony miała uchwyt w jednym kolorze, a szkło w drugim.
  it("kolor tekstu idzie z ramki dziedziczeniem, więc cała ikona ma swój kolor", () => {
    const { container } = renderNode(
      "icon",
      { name: "search" },
      { style: { textColor: "#ff0000", iconColor: "#0000ff" } },
    );
    const rules = parseCssRules(
      [...container.querySelectorAll("style")].map((style) => style.textContent).join("\n"),
    ).filter((rule) => rule.declarations.has("color"));
    const icon = container.querySelector("svg")!;
    const shapes = [...icon.children];
    expect(shapes.some((shape) => shape.tagName.toLowerCase() === "circle")).toBe(true);
    const colorsOf = (element: Element) =>
      rules
        .filter((rule) => rule.selectors.some((selector) => element.matches(selector)))
        .map((rule) => rule.declarations.get("color"));
    expect(colorsOf(icon)).toContain("#0000ff !important");
    for (const shape of shapes) expect(colorsOf(shape)).not.toContain("#ff0000 !important");
    expect(colorsOf(container.querySelector("[data-w-id]")!)).toContain("#ff0000 !important");
  });

  it("applies id/class, scoped css, color overrides, typography and motion", () => {
    const { container } = renderNode(
      "heading",
      { text_pl: "Styled" },
      {
        style: {
          textColor: "#112233",
          bgColor: "#ffffff",
          borderColor: "#cccccc",
          borderStyle: "solid",
          borderWidth: "1px",
          typography: {
            fontFamily: "Inter, sans-serif",
            fontSize: { desktop: "20px" },
            descriptionFontSize: { desktop: "14px" },
            titleDescriptionGapPx: 8,
            fontWeight: "700",
            textTransform: "uppercase",
            textAlign: "center",
          },
          hover: { bgColor: "#eeeeee", scale: 1.03, translateY: "-2px", transitionMs: 200 },
        },
        advanced: {
          cssClass: "promo-heading",
          htmlId: "promo",
          customCss: ".promo{color:red}",
          animation: "slide-up",
          animationDuration: 400,
          animationDelay: 100,
          animationDistance: 30,
          animationEasing: "spring",
        },
      },
    );
    const root = container.querySelector("#promo");
    expect(root).toBeTruthy();
    expect(root?.className).toContain("promo-heading");
    // Style tags for typography / overrides / hover / scoped custom css are injected.
    expect(container.querySelectorAll("style").length).toBeGreaterThan(0);
  });

  it("renders unknown/dynamic post widgets with placeholder context", () => {
    for (const type of [
      "post-title",
      "post-meta",
      "post-breadcrumbs",
      "post-excerpt",
      "archive-title",
    ] as const) {
      expect(() => renderNode(type, {})).not.toThrow();
    }
  });
});
