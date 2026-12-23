// WIDGET „ODSŁUCHAJ" WE WPISIE DZIAŁA DLA CZYTELNIKA.
//
// Synteza na żywo (`/api/tts`) odpowiada tylko zespołowi redakcji, więc
// przycisk oparty na niej kończył się błędem u każdego czytelnika. We wpisie
// widget oddaje odtwarzanie wspólnemu odtwarzaczowi strony.
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  GlobalPlayerContext,
  INITIAL_TTS,
  type AudioStatus,
  type GlobalPlayerContextValue,
} from "@/lib/audio/global-player";
import { BuilderModeProvider } from "@/lib/content-model/editorCanvas";
import { CurrentPostProvider, type CurrentPostCtx } from "@/lib/content-model/postContext";
import { TtsPlayerHost } from "../TtsPlayerHost";

const audio = vi.hoisted(() => ({
  row: { audio_url_pl: null, audio_url_en: null } as Record<string, string | null>,
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: audio.row }) }) }),
    }),
  },
}));

const POST: CurrentPostCtx = {
  kind: "post",
  id: "wpis-1",
  title_pl: "Tytuł",
  title_en: "Title",
  author: { name: "Anna Nowak" },
};
const loadAndPlay = vi.fn(async () => {});
const toggle = vi.fn(async () => {});
const fetchSpy = vi.fn();

function player(status: AudioStatus): GlobalPlayerContextValue {
  return {
    status,
    track: null,
    currentTime: 0,
    duration: 0,
    progress: 0,
    error: null,
    tts: INITIAL_TTS,
    isActive: (id, lang) => status !== "idle" && id === "wpis-1" && lang === "pl",
    loadAndPlay,
    toggle,
    seek: () => {},
    seekPct: () => {},
    skip: () => {},
    playbackRate: 1,
    setPlaybackRate: () => {},
    close: () => {},
    download: async () => {},
  };
}

function widget(
  props: Partial<Parameters<typeof TtsPlayerHost>[0]> = {},
  ctx: CurrentPostCtx = POST,
  status: AudioStatus = "idle",
) {
  return (
    <GlobalPlayerContext.Provider value={player(status)}>
      <CurrentPostProvider value={ctx}>
        <TtsPlayerHost
          source="post"
          customText=""
          label="Posłuchaj"
          voiceId="glos"
          model="model"
          nodeId="tts-1"
          lang="pl"
          {...props}
        />
      </CurrentPostProvider>
    </GlobalPlayerContext.Provider>
  );
}

const button = () => screen.getByRole("button", { name: "Posłuchaj" });

beforeEach(() => {
  audio.row = { audio_url_pl: null, audio_url_en: null };
  vi.stubGlobal("fetch", fetchSpy);
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("przycisk we wpisie", () => {
  it("uruchamia nagranie wpisu bez prośby o syntezę dla redakcji", async () => {
    render(widget());
    fireEvent.click(button());
    await waitFor(() =>
      expect(loadAndPlay).toHaveBeenCalledWith(
        expect.objectContaining({
          postId: "wpis-1",
          lang: "pl",
          title: "Tytuł",
          author: "Anna Nowak",
          audioUrl: null,
        }),
      ),
    );
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("plik wgrany przez redakcję wygrywa z lektorem", async () => {
    audio.row = { audio_url_pl: "https://cdn.example.org/pl.mp3", audio_url_en: null };
    render(widget());
    fireEvent.click(button());
    await waitFor(() =>
      expect(loadAndPlay).toHaveBeenCalledWith(
        expect.objectContaining({ audioUrl: "https://cdn.example.org/pl.mp3" }),
      ),
    );
  });

  it("w trakcie odtwarzania pauzuje, zamiast zaczynać od nowa", () => {
    render(widget({}, POST, "playing"));
    expect(button().getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(button());
    expect(toggle).toHaveBeenCalledTimes(1);
    expect(loadAndPlay).not.toHaveBeenCalled();
  });

  it("po błędzie mówi, co się stało, i pozwala spróbować ponownie", async () => {
    render(widget({}, POST, "error"));
    expect(screen.getByText(/Nie udało się wczytać wersji audio/)).toBeTruthy();
    fireEvent.click(button());
    await waitFor(() => expect(loadAndPlay).toHaveBeenCalledTimes(1));
  });
});

describe("poza wpisem i przy własnym tekście", () => {
  const PAGE: CurrentPostCtx = { kind: "page", id: "strona-1" };

  it.each([
    ["strona", {}, PAGE],
    ["własny tekst", { source: "custom", customText: "Tekst" }, POST],
  ] as const)("%s: kanwa uprzedza redakcję, czytelnik notki nie widzi", (_name, props, ctx) => {
    render(<BuilderModeProvider mode="light">{widget(props, ctx)}</BuilderModeProvider>);
    expect(screen.getByRole("note").textContent).toMatch(/tylko treść wpisu/);
    cleanup();
    render(widget(props, ctx));
    expect(button()).toBeTruthy();
    expect(screen.queryByRole("note")).toBeNull();
  });
});
