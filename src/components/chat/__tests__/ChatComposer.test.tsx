// Kompozytor czatu sklejony z DOM-em. Arytmetyka reguł (Enter i Shift+Enter, limity
// długości, plan wysyłki, wklejanie) ma `composerRules.test.ts`, a kolejka plików
// `stagedFiles.test.ts`. Tu sprawdzamy to, czego czysta funkcja nie dowiedzie: że
// wpisany znak podmienia przycisk, Enter czyści pole i szkic, pliki wychodzą
// w jednej wiadomości, a zbyt długi tekst nie wychodzi wcale.
//
// RODO: żadnych prawdziwych osób ani treści - nadawcy to identyfikatory
// z `CHAT_IDS`, adresy w domenie `example.com`, treści zmyślone.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { advanceClock } from "@/test/time";
import {
  act,
  cleanup,
  createEvent,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { stubTouchScreen } from "@/test/lowTouchScreen";
import { smallTouchTargets } from "@/test/touchTargets";
import "@/lib/i18n-chat";
import { chatPl } from "@/lib/i18n-chat";
import { axeViolations, summarize } from "@/test/axe";
import { CHAT_IDS, chatMessage } from "@/test/chat/fixtures";
import { MAX_ATTACHMENT_BYTES } from "@/lib/chat/attachments";
import { clearStagedFiles, stagedFilesFor } from "@/lib/chat/stagedFiles";
import { useStagedFiles } from "@/lib/chat/useStagedFiles";
import {
  __resetDraftsForTests,
  appendDraft,
  getDraft,
  removeFromDraft,
  setDraft,
} from "@/lib/chat/drafts";
import type { MentionCandidate } from "@/lib/mentions/memberCandidates";
import type { UploadedAttachment } from "@/lib/chat/attachments";
import type { ImageQuality, PreparedImage } from "@/lib/chat/imageProcessing";
import type { RecordedVoice } from "@/lib/chat/voice";

interface UploadCall {
  readonly file: File;
  readonly tenantId: string;
  readonly conversationId: string;
  readonly userId: string;
  readonly onProgress?: (percent: number) => void;
}

const h = vi.hoisted(() => ({
  auth: { user: null as { id: string } | null, tenantId: null as string | null },
  toast: { error: vi.fn(), success: vi.fn() },
  uploads: [] as UploadCall[],
  prepare: null as ((file: File, quality: ImageQuality) => Promise<PreparedImage>) | null,
  retentionDays: 90,
  uploadOutcome: { kind: "resolve" } as { kind: "resolve" } | { kind: "reject"; error: unknown },
  recorder: {
    state: "idle" as "idle" | "requesting" | "recording",
    elapsed: 0,
    supported: true,
    start: vi.fn(),
    finish: vi.fn(),
    cancel: vi.fn(),
  },
  recorderOptions: null as {
    onLimitReached?: (voice: RecordedVoice | null) => void;
    onError?: (kind: "denied" | "unsupported") => void;
  } | null,
}));

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: h.auth.user, tenantId: h.auth.tenantId }),
}));

vi.mock("sonner", () => ({ toast: h.toast }));

vi.mock("@/lib/community/useCommunityModules", () => ({
  useCommunityModules: () => ({ attachment_retention_days: h.retentionDays }),
}));

// happy-dom nie ma płótna; zmniejszanie zdjęć ma `imageProcessing.test.ts`.
vi.mock("@/lib/chat/imageProcessing", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/chat/imageProcessing")>()),
  prepareImage: (file: File, quality: ImageQuality) =>
    h.prepare?.(file, quality) ?? Promise.resolve({ file, width: 800, height: 600 }),
}));

// Częściowa atrapa: dozwolone typy i limity są PRAWDZIWE. Podmieniamy wyłącznie
// transfer głosówki, bo pliki wysyła skrzynka nadawcza, a nie kompozytor.
vi.mock("@/lib/chat/attachments", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/chat/attachments")>();
  return {
    ...real,
    uploadChatAttachment: async (params: UploadCall): Promise<UploadedAttachment> => {
      h.uploads.push(params);
      params.onProgress?.(42);
      if (h.uploadOutcome.kind === "reject") throw h.uploadOutcome.error;
      return {
        path: `${params.tenantId}/${params.conversationId}/${params.userId}/plik`,
        name: params.file.name,
        mime: params.file.type,
        size: params.file.size,
      };
    },
  };
});

// Nagrywanie ma własny plik testowy (`src/lib/chat/__tests__/voice.test.ts`).
// Tutaj liczy się wyłącznie to, czy kompozytor ODCZYTUJE `supported` i `state`
// oraz co robi z CALLBACKAMI, które sam nagrywarce podaje - dlatego atrapa
// zapamiętuje opcje wręczone przez kompozytor.
vi.mock("@/lib/chat/voice", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/chat/voice")>();
  return {
    ...real,
    useVoiceRecorder: (options?: {
      onLimitReached?: (voice: RecordedVoice | null) => void;
      onError?: (kind: "denied" | "unsupported") => void;
    }) => {
      h.recorderOptions = options ?? null;
      return h.recorder;
    },
  };
});

import { ChatComposer, type ChatComposerProps } from "../ChatComposer";

const t = chatPl.chat;

type HarnessProps = Omit<ChatComposerProps, "staged">;

/** Pliki trzyma okno rozmowy - tak jak w `ChatWindow`. */
function ComposerInWindow(props: HarnessProps) {
  const staged = useStagedFiles({
    lang: props.lang,
    store: stagedFilesFor(CHAT_IDS.me, props.conversationId),
  });
  return <ChatComposer {...props} staged={staged} />;
}

function composerProps(overrides: Partial<HarnessProps> = {}): HarnessProps {
  return {
    conversationId: CHAT_IDS.conversation,
    lang: "pl",
    replyTo: null,
    replyToAuthor: null,
    editing: null,
    onClearReply: vi.fn(),
    onSend: vi.fn(),
    onSaveEdit: vi.fn(),
    onCancelEdit: vi.fn(),
    onTyping: vi.fn(),
    ...overrides,
  };
}

function renderComposer(overrides: Partial<HarnessProps> = {}) {
  const props = composerProps(overrides);
  const utils = render(<ComposerInWindow {...props} />);
  return { ...utils, props };
}

/**
 * Pole treści. Etykieta ZMIENIA SIĘ z „Napisz wiadomość" na „Dodaj podpis",
 * gdy czeka załącznik - dlatego szukamy po roli elementu, a nie po etykiecie.
 * Sam kontrakt etykiety ma osobny dowód niżej.
 */
function textarea(): HTMLTextAreaElement {
  const el = document.querySelector("textarea");
  if (!el) throw new Error("test: kompozytor nie renderuje pola treści");
  return el;
}

function type(value: string): void {
  fireEvent.change(textarea(), { target: { value } });
}

it("podkreśla literówki, a menedżerom haseł i kart nie pozwala wejść w pole", () => {
  renderComposer();
  expect(textarea()).toHaveAttribute("data-chat-composer-input");
  expect(textarea()).toHaveAttribute("spellcheck", "true");
  expect(textarea()).toHaveAttribute("autocapitalize", "sentences");
  expect(textarea()).not.toHaveAttribute("autocorrect");
  expect(textarea()).toHaveAttribute("autocomplete", "one-time-code");
  expect(textarea()).toHaveAttribute("data-form-type", "other");
  expect(textarea()).toHaveAttribute("data-1p-ignore", "true");
  expect(textarea()).toHaveAttribute("data-lpignore", "true");
  expect(textarea()).toHaveAttribute("data-bwignore", "true");
});

it("na stronie skrzynki zgłasza swoją wysokość, żeby powiadomienia stawały nad polem", () => {
  const space = () => document.documentElement.style.getPropertyValue("--chat-composer-space");
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(58);
  renderComposer();
  expect(space()).toBe("");
  cleanup();
  const { unmount } = renderComposer({ liftToasts: true });
  expect(space()).toBe("58px");
  unmount();
  expect(space()).toBe("");
});

/** Plik o zadanym typie i rozmiarze bez alokowania megabajtów w teście. */
function fileOfSize(name: string, mime: string, size: number): File {
  const file = new File(["x"], name, { type: mime });
  Object.defineProperty(file, "size", { value: size, configurable: true });
  return file;
}

/** Wybór z okna systemu; zdjęcia są gotowe chwilę później. */
async function pickFiles(container: HTMLElement, ...files: File[]): Promise<void> {
  const input = container.querySelector('input[data-attachment-source="all"]');
  if (!input) throw new Error("test: kompozytor nie ma ukrytego pola pliku");
  await act(async () => {
    fireEvent.change(input, { target: { files } });
  });
}

const photo = (name: string) => fileOfSize(name, "image/png", 2048);
const pdf = (name: string, size = 2048) => fileOfSize(name, "application/pdf", size);

/** Świadome naciśnięcie, a nie drugie stuknięcie z tego samego odruchu. */
function aMomentLater(): void {
  const now = performance.now();
  vi.spyOn(performance, "now").mockReturnValue(now + 600);
}

let createdObjectUrls: string[] = [];
let revokedObjectUrls: string[] = [];

beforeEach(() => {
  h.auth.user = { id: CHAT_IDS.me };
  h.auth.tenantId = CHAT_IDS.tenant;
  h.toast.error.mockClear();
  h.toast.success.mockClear();
  h.uploads = [];
  h.uploadOutcome = { kind: "resolve" };
  h.prepare = null;
  h.retentionDays = 90;
  h.recorder.state = "idle";
  h.recorder.elapsed = 0;
  h.recorder.supported = true;
  h.recorder.start = vi.fn();
  h.recorder.finish = vi.fn(async (): Promise<RecordedVoice | null> => null);
  h.recorder.cancel = vi.fn();
  h.recorderOptions = null;
  clearStagedFiles();
  createdObjectUrls = [];
  revokedObjectUrls = [];
  let seq = 0;
  vi.spyOn(URL, "createObjectURL").mockImplementation(() => {
    const url = `blob:test/${(seq += 1)}`;
    createdObjectUrls.push(url);
    return url;
  });
  vi.spyOn(URL, "revokeObjectURL").mockImplementation((url: string) => {
    revokedObjectUrls.push(url);
  });
  __resetDraftsForTests();
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("morfowanie przycisku i szybka emotka", () => {
  it("puste pole pokazuje mikrofon, pierwszy znak zamienia go w wysyłkę", () => {
    renderComposer();
    expect(screen.getByRole("button", { name: t.voice.record })).toBeTruthy();
    expect(screen.queryByRole("button", { name: t.send })).toBeNull();

    type("Dzień dobry");

    expect(screen.queryByRole("button", { name: t.voice.record })).toBeNull();
    expect(screen.getByRole("button", { name: t.send })).toBeTruthy();
  });

  it("same białe znaki NIE morfują przycisku - spacja to nie wiadomość", () => {
    renderComposer();
    type("   ");
    expect(screen.getByRole("button", { name: t.voice.record })).toBeTruthy();
  });

  it("przeglądarka bez nagrywania dostaje przycisk wysyłki, nie martwy mikrofon", () => {
    h.recorder.supported = false;
    renderComposer();
    expect(screen.queryByRole("button", { name: t.voice.record })).toBeNull();
    expect(screen.getByRole("button", { name: t.send })).toBeDisabled();
  });

  it("szybka emotka jest widoczna tylko przy pustym polu i wysyła się jednym dotknięciem", () => {
    const { props } = renderComposer({ quickEmoji: "🔥" });
    const quick = screen.getByRole("button", { name: "Wyślij 🔥" });
    fireEvent.click(quick);
    expect(props.onSend).toHaveBeenCalledWith({
      conversationId: CHAT_IDS.conversation,
      kind: "text",
      body: "🔥",
      replyToId: null,
    });

    type("cokolwiek");
    expect(screen.queryByRole("button", { name: "Wyślij 🔥" })).toBeNull();
  });

  it("nagrywanie zamienia całe pole na HUD z anulowaniem i wysyłką", () => {
    h.recorder.state = "recording";
    h.recorder.elapsed = 65;
    renderComposer();
    expect(screen.getByRole("status", { name: t.voice.recording })).toBeTruthy();
    expect(screen.getByText("1:05")).toBeTruthy();
    expect(screen.queryByLabelText(t.inputPlaceholder)).toBeNull();
    expect(smallTouchTargets(document.body)).toEqual([]);

    fireEvent.click(screen.getByRole("button", { name: t.voice.cancel }));
    expect(h.recorder.cancel).toHaveBeenCalledTimes(1);
  });

  it("mikrofon startuje nagrywanie", () => {
    renderComposer();
    fireEvent.click(screen.getByRole("button", { name: t.voice.record }));
    expect(h.recorder.start).toHaveBeenCalledTimes(1);
  });

  it("drugie stuknięcie w „Zapisz” nie wysyła szkicu, który wrócił do pola", async () => {
    setDraft(CHAT_IDS.me, CHAT_IDS.conversation, "Niedokończony szkic");
    const editing = chatMessage({ id: "msg-edit", body: "Stara treść", sender_id: CHAT_IDS.me });
    const { props, rerender } = renderComposer({ editing });
    fireEvent.click(screen.getByRole("button", { name: t.saveEdit }));
    rerender(<ComposerInWindow {...props} editing={null} />);
    expect(textarea().value).toBe("Niedokończony szkic");

    fireEvent.click(screen.getByRole("button", { name: t.send }));
    expect(props.onSend).not.toHaveBeenCalled();
  });

  it("drugie stuknięcie w „Wyślij” nie włącza mikrofonu, który stanął w tym miejscu", () => {
    const now = vi.spyOn(performance, "now").mockReturnValue(10_000);
    renderComposer();
    type("Dzień dobry");
    fireEvent.click(screen.getByRole("button", { name: t.send }));

    now.mockReturnValue(10_150);
    fireEvent.click(screen.getByRole("button", { name: t.voice.record }));
    expect(h.recorder.start).not.toHaveBeenCalled();

    // Świadome naciśnięcie chwilę później działa od razu.
    now.mockReturnValue(10_600);
    fireEvent.click(screen.getByRole("button", { name: t.voice.record }));
    expect(h.recorder.start).toHaveBeenCalledTimes(1);
  });
});

describe("wysyłka tekstu", () => {
  it("Enter wysyła, czyści pole i kasuje wersję roboczą", async () => {
    const { props } = renderComposer();
    type("Dzień dobry");
    await waitFor(() => expect(getDraft(CHAT_IDS.me, CHAT_IDS.conversation)).toBe("Dzień dobry"));

    fireEvent.keyDown(textarea(), { key: "Enter" });

    expect(props.onSend).toHaveBeenCalledWith({
      conversationId: CHAT_IDS.conversation,
      kind: "text",
      body: "Dzień dobry",
      replyToId: null,
    });
    expect(props.onClearReply).toHaveBeenCalled();
    await waitFor(() => expect(textarea().value).toBe(""));
    expect(getDraft(CHAT_IDS.me, CHAT_IDS.conversation)).toBe("");
  });

  it("Shift+Enter NIE wysyła (łamie linię)", () => {
    const { props } = renderComposer();
    type("pierwsza linia");
    fireEvent.keyDown(textarea(), { key: "Enter", shiftKey: true });
    expect(props.onSend).not.toHaveBeenCalled();
    expect(textarea().value).toBe("pierwsza linia");
  });

  it("Enter na pustym polu nie wysyła pustej wiadomości", () => {
    const { props } = renderComposer();
    fireEvent.keyDown(textarea(), { key: "Enter" });
    expect(props.onSend).not.toHaveBeenCalled();
  });

  it("przycisk wysyłki niesie identyfikator cytowanej wiadomości", () => {
    const replyTo = chatMessage({ id: "msg-quoted", body: "Pytanie" });
    const { props } = renderComposer({ replyTo, replyToAuthor: "Zofia Testowa" });
    type("Odpowiedź");
    fireEvent.click(screen.getByRole("button", { name: t.send }));
    expect(props.onSend).toHaveBeenCalledWith(
      expect.objectContaining({ replyToId: "msg-quoted", body: "Odpowiedź" }),
    );
  });

  it("wersja robocza wraca po ponownym zamontowaniu tej samej rozmowy", () => {
    setDraft(CHAT_IDS.me, CHAT_IDS.conversation, "niedokończone zdanie");
    renderComposer();
    expect(textarea().value).toBe("niedokończone zdanie");
  });

  it("tekst dopisany do szkicu spoza pola widać w otwartej rozmowie i kolejny znak go nie kasuje", async () => {
    renderComposer();
    type("Zaczęta myśl");
    act(() => appendDraft(CHAT_IDS.me, "inna-rozmowa", "cudzy dopisek"));
    expect(textarea().value).toBe("Zaczęta myśl");
    act(() => appendDraft(CHAT_IDS.me, CHAT_IDS.conversation, "https://example.com/club/a/t/b"));
    expect(textarea().value).toBe("Zaczęta myśl\nhttps://example.com/club/a/t/b");
    type(`${textarea().value}!`);
    expect(getDraft(CHAT_IDS.me, CHAT_IDS.conversation)).toBe(
      "Zaczęta myśl\nhttps://example.com/club/a/t/b!",
    );
  });

  it("dopisek wysłany z innego okna znika z otwartego pola - Enter nie wyśle go drugi raz", () => {
    const { props } = renderComposer();
    act(() => appendDraft(CHAT_IDS.me, CHAT_IDS.conversation, "https://example.com/club/a/t/b"));
    act(() =>
      removeFromDraft(CHAT_IDS.me, CHAT_IDS.conversation, "https://example.com/club/a/t/b"),
    );
    expect(textarea().value).toBe("");
    fireEvent.keyDown(textarea(), { key: "Enter" });
    expect(props.onSend).not.toHaveBeenCalled();
  });
});

describe("throttling broadcastu „pisze…”", () => {
  it("seria klawiszy nadaje JEDEN broadcast, a po progu kolejny", () => {
    vi.useFakeTimers();
    try {
      const { props } = renderComposer();
      type("a");
      type("ab");
      type("abc");
      expect(props.onTyping).toHaveBeenCalledTimes(1);

      advanceClock(2600);
      type("abcd");
      expect(props.onTyping).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("pasek odpowiedzi i tryb edycji", () => {
  it("cytat pokazuje autora, treść i wyjście bez wysyłania", () => {
    const { props } = renderComposer({
      replyTo: chatMessage({ body: "Cytowana treść" }),
      replyToAuthor: "Zofia Testowa",
    });
    expect(screen.getByText(/Zofia Testowa/)).toBeTruthy();
    expect(screen.getByText("Cytowana treść")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: t.close }));
    expect(props.onClearReply).toHaveBeenCalledTimes(1);
    expect(props.onSend).not.toHaveBeenCalled();
  });

  it("cytat wiadomości cofniętej pokazuje nagrobek, nie treść", () => {
    renderComposer({
      replyTo: chatMessage({ body: "Treść do ukrycia", deleted_at: "2026-08-18T10:05:00.000Z" }),
      replyToAuthor: "Zofia Testowa",
    });
    expect(screen.getByText(t.deletedMessage)).toBeTruthy();
    expect(screen.queryByText("Treść do ukrycia")).toBeNull();
  });

  it("tryb edycji WYPIERA pasek cytatu i podmienia etykietę przycisku", async () => {
    renderComposer({
      editing: chatMessage({ id: "msg-edit", body: "Stara treść", sender_id: CHAT_IDS.me }),
      replyTo: chatMessage({ id: "msg-quoted", body: "Cytat" }),
      replyToAuthor: "Zofia Testowa",
    });
    expect(screen.getByText(t.editingMessage)).toBeTruthy();
    expect(screen.queryByText("Cytat")).toBeNull();
    await waitFor(() => expect(textarea().value).toBe("Stara treść"));
    expect(screen.getByRole("button", { name: t.saveEdit })).toBeTruthy();
    // W edycji nie wolno dokładać kolejnego załącznika do istniejącej wiadomości.
    expect(screen.queryByRole("button", { name: t.attach })).toBeNull();
  });

  it("zapis edycji leci tylko przy zmienionej treści i zawsze wychodzi z trybu", async () => {
    const editing = chatMessage({ id: "msg-edit", body: "Stara treść", sender_id: CHAT_IDS.me });
    const { props } = renderComposer({ editing });
    await waitFor(() => expect(textarea().value).toBe("Stara treść"));

    fireEvent.click(screen.getByRole("button", { name: t.saveEdit }));
    expect(props.onSaveEdit).not.toHaveBeenCalled();
    expect(props.onCancelEdit).toHaveBeenCalledTimes(1);

    aMomentLater();
    type("Nowa treść");
    fireEvent.click(screen.getByRole("button", { name: t.saveEdit }));
    expect(props.onSaveEdit).toHaveBeenCalledWith("msg-edit", "Nowa treść");
  });

  it("Escape w edycji anuluje edycję i NIE dociera do okna rozmowy", async () => {
    const outerEscape = vi.fn();
    const editing = chatMessage({ id: "msg-edit", body: "Stara treść", sender_id: CHAT_IDS.me });
    const props = composerProps({ editing });
    render(
      <div onKeyDown={outerEscape}>
        <ComposerInWindow {...props} />
      </div>,
    );
    await waitFor(() => expect(textarea().value).toBe("Stara treść"));

    fireEvent.keyDown(textarea(), { key: "Escape" });

    expect(props.onCancelEdit).toHaveBeenCalledTimes(1);
    // Bez `stopPropagation` Escape zamykałby całe okno w doku.
    expect(outerEscape).not.toHaveBeenCalled();
  });

  it("bufor edycji NIE zostaje wersją roboczą rozmowy", async () => {
    const editing = chatMessage({ id: "msg-edit", body: "Stara treść", sender_id: CHAT_IDS.me });
    renderComposer({ editing });
    await waitFor(() => expect(textarea().value).toBe("Stara treść"));
    type("Poprawiona treść");
    expect(getDraft(CHAT_IDS.me, CHAT_IDS.conversation)).toBe("");
  });
});

it("mówi oknu, czy pole zajmuje nowa wiadomość - edycja się nie liczy", async () => {
  const busyRef = { current: false };
  const { container, rerender, props } = renderComposer({ busyRef });
  expect(busyRef.current).toBe(false);
  type("Nowa");
  expect(busyRef.current).toBe(true);
  type("  ");
  expect(busyRef.current).toBe(false);
  await pickFiles(container, pdf("raport.pdf"));
  expect(busyRef.current).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Usuń: raport.pdf" }));
  expect(busyRef.current).toBe(false);

  const editing = chatMessage({ id: "msg-edit", body: "Stara treść", sender_id: CHAT_IDS.me });
  rerender(<ComposerInWindow {...props} editing={editing} />);
  await waitFor(() => expect(textarea().value).toBe("Stara treść"));
  expect(busyRef.current).toBe(false);
});

it("odpowiedź od razu daje pisać, ale pod palcem nie wysuwa klawiatury", async () => {
  const { rerender, props } = renderComposer();
  rerender(<ComposerInWindow {...props} replyTo={chatMessage({ id: "pierwsza" })} />);
  await waitFor(() => expect(textarea()).toHaveFocus());

  textarea().blur();
  stubTouchScreen(390, 844);
  rerender(<ComposerInWindow {...props} replyTo={chatMessage({ id: "druga" })} />);
  await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
  expect(textarea()).not.toHaveFocus();
  vi.unstubAllGlobals();
});

describe("pliki", () => {
  const trayNames = () =>
    [...document.querySelectorAll("li[data-staged]")].map((tile) => tile.getAttribute("title"));

  it("kilka plików wychodzi jedną wiadomością z podpisem, a pole jest od razu puste", async () => {
    const replyTo = chatMessage({ id: "cytowana" });
    const { container, props } = renderComposer({ replyTo });
    await pickFiles(container, photo("wykres.png"), pdf("raport.pdf"));
    expect(trayNames()).toEqual(["wykres.png", "raport.pdf"]);
    expect(screen.getByText("2 z 30")).toBeInTheDocument();
    expect(screen.getByLabelText(t.caption.placeholder)).toBe(textarea());
    // Sam wybór niczego nie wysyła - podpis dopisuje się przed wysłaniem.
    expect(props.onSend).not.toHaveBeenCalled();

    type("Podpis pod wykresem");
    fireEvent.click(screen.getByRole("button", { name: t.send }));

    expect(props.onSend).toHaveBeenCalledTimes(1);
    expect(props.onSend).toHaveBeenCalledWith({
      conversationId: CHAT_IDS.conversation,
      kind: "file",
      body: "Podpis pod wykresem",
      replyToId: "cytowana",
      files: [
        expect.objectContaining({ name: "wykres.png", width: 800, height: 600 }),
        expect.objectContaining({ name: "raport.pdf", previewUrl: null }),
      ],
    });
    expect(trayNames()).toEqual([]);
    expect(textarea().value).toBe("");
    expect(getDraft(CHAT_IDS.me, CHAT_IDS.conversation)).toBe("");
    expect(props.onClearReply).toHaveBeenCalledTimes(1);
    // Podgląd przejął dymek, więc jego adres musi dalej działać.
    expect(revokedObjectUrls).toEqual([]);
  });

  it("same zdjęcia, bez podpisu", async () => {
    const { container, props } = renderComposer();
    await pickFiles(container, photo("a.png"), photo("b.png"));
    fireEvent.keyDown(textarea(), { key: "Enter" });
    expect(props.onSend).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "image", body: undefined }),
    );
  });

  it("odrzucone pliki wymienia z nazwy i powodu, a reszta zostaje", async () => {
    const { container } = renderComposer();
    await pickFiles(
      container,
      pdf("raport.pdf"),
      pdf("pusty.pdf", 0),
      pdf("wielki.pdf", MAX_ATTACHMENT_BYTES + 1),
      fileOfSize("ikona.svg", "image/svg+xml", 1024),
    );
    expect(trayNames()).toEqual(["raport.pdf"]);
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Plik jest pusty, więc nie ma czego wysłać: pusty.pdf.");
    expect(alert).toHaveTextContent("Plik jest większy niż 50 MB: wielki.pdf.");
    expect(alert).toHaveTextContent("Tych plików nie da się tu wysłać: ikona.svg.");
    fireEvent.click(screen.getByRole("button", { name: t.staging.dismiss }));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("tacka z plikami, odmową i cytatem nie ma naruszeń axe", async () => {
    const { container } = renderComposer({
      replyTo: chatMessage({ id: "m-1", body: "Cytat" }),
      replyToAuthor: "Anna Testowa",
    });
    await pickFiles(container, photo("a.jpg"), pdf("raport.pdf"), pdf("pusty.pdf", 0));
    expect(trayNames()).toEqual(["a.jpg", "raport.pdf"]);
    // Reguła przeglądarki, której happy-dom nie ma: `[hidden]` wypada z drzewa dostępności.
    const uaStyle = document.createElement("style");
    uaStyle.textContent = "[hidden] { display: none; }";
    container.append(uaStyle);
    expect(summarize(await axeViolations(container))).toBe("");
  });

  it("wklejony zrzut ekranu trafia do tacki, a wklejony tekst do pola", async () => {
    renderComposer();
    const paste = async (files: File[], types: string[]) => {
      const event = createEvent.paste(textarea(), {
        clipboardData: { files, types, getData: () => "" },
      });
      await act(async () => void fireEvent(textarea(), event));
      return event.defaultPrevented;
    };
    expect(await paste([photo("image.png")], ["Files"])).toBe(true);
    expect(trayNames()).toEqual(["image.png"]);
    expect(await paste([], ["text/plain"])).toBe(false);
  });

  it("„Wyślij” w trakcie przygotowania dokańcza się samo", async () => {
    let finish = () => undefined as void;
    h.prepare = (file) =>
      new Promise((resolve) => {
        finish = () => resolve({ file, width: 8, height: 6 });
      });
    const { container, props } = renderComposer();
    await pickFiles(container, photo("wykres.png"));
    fireEvent.click(screen.getByRole("button", { name: t.send }));
    expect(props.onSend).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: t.staging.sendWhenReady })).toBeInTheDocument();

    await act(async () => finish());
    expect(props.onSend).toHaveBeenCalledTimes(1);
    expect(trayNames()).toEqual([]);
  });

  it("dopisanie tekstu w czasie czekania cofa wysłanie", async () => {
    let finish = () => undefined as void;
    h.prepare = (file) =>
      new Promise((resolve) => {
        finish = () => resolve({ file, width: 8, height: 6 });
      });
    const { container, props } = renderComposer();
    await pickFiles(container, photo("wykres.png"));
    fireEvent.click(screen.getByRole("button", { name: t.send }));
    type("Jednak dopiszę");
    await act(async () => finish());
    expect(props.onSend).not.toHaveBeenCalled();
    expect(trayNames()).toEqual(["wykres.png"]);
  });

  it("zdjęcie, którego nie da się odczytać, cofa wysłanie reszty", async () => {
    const failing: Array<() => void> = [];
    h.prepare = (file) =>
      new Promise((resolve, reject) => {
        failing.push(() =>
          file.name === "zle.png"
            ? reject(new Error("decode"))
            : resolve({ file, width: 8, height: 6 }),
        );
      });
    const { container, props } = renderComposer();
    await pickFiles(container, photo("dobre.png"), photo("zle.png"));
    fireEvent.click(screen.getByRole("button", { name: t.send }));
    await act(async () => failing.forEach((finish) => finish()));
    expect(props.onSend).not.toHaveBeenCalled();
    expect(trayNames()).toEqual(["dobre.png"]);
    expect(screen.getByRole("alert")).toHaveTextContent("Nie udało się odczytać zdjęcia: zle.png.");
  });

  it("zapowiada, kiedy pliki znikną, a bez terminu nie mówi nic", async () => {
    const { container, unmount } = renderComposer();
    await pickFiles(container, pdf("raport.pdf"));
    expect(screen.getByText("Pliki znikną po 90 dniach.")).toBeInTheDocument();
    unmount();

    h.retentionDays = 0;
    const next = renderComposer();
    await pickFiles(next.container, pdf("raport.pdf"));
    expect(screen.queryByText(/znikną/)).toBeNull();
  });

  it("Escape przy odpowiedzi zdejmuje odpowiedź, a pliki zostawia", async () => {
    const { container, props } = renderComposer({ replyTo: chatMessage({ id: "cytowana" }) });
    await pickFiles(container, photo("a.png"));
    // Okno w doku zamyka się Escape, którego nikt wcześniej nie obsłużył.
    expect(fireEvent.keyDown(textarea(), { key: "Escape" })).toBe(false);
    expect(props.onClearReply).toHaveBeenCalledWith();
    expect(trayNames()).toEqual(["a.png"]);
  });

  it("Escape zdejmuje wybrane pliki i zwalnia podglądy", async () => {
    const { container } = renderComposer();
    await pickFiles(container, photo("a.png"), photo("b.png"));
    fireEvent.keyDown(textarea(), { key: "Escape" });
    expect(trayNames()).toEqual([]);
    expect(revokedObjectUrls).toEqual(createdObjectUrls);
  });

  it("wybrane pliki czekają w swojej rozmowie, gdy okno pokaże inną albo zniknie", async () => {
    const { container, rerender, props } = renderComposer();
    const inWindow = (conversationId: string) => (
      <ComposerInWindow {...props} key={conversationId} conversationId={conversationId} />
    );
    rerender(inWindow("rozmowa-1"));
    await pickFiles(container, photo("a.png"));
    rerender(inWindow("rozmowa-2"));
    expect(trayNames()).toEqual([]);
    rerender(<div />);
    rerender(inWindow("rozmowa-1"));
    expect(trayNames()).toEqual(["a.png"]);
    expect(revokedObjectUrls).toEqual([]);
  });

  it("tacka oddaje miejsce, a rząd z „Wyślij” nigdy - ekran telefonu go nie utnie", async () => {
    const { container } = renderComposer();
    await pickFiles(container, photo("a.png"));
    const [tray, row] = container.children;
    expect(row).toContainElement(screen.getByRole("button", { name: t.send }));
    expect(row).toHaveClass("shrink-0");
    expect(tray).toHaveClass("shrink-[999]");
  });

  it("przy edycji nie da się dołożyć plików do wysłanej wiadomości", async () => {
    const editing = chatMessage({ id: "msg-edit", body: "Treść", sender_id: CHAT_IDS.me });
    const { container } = renderComposer({ editing });
    expect(screen.queryByRole("button", { name: t.attach })).toBeNull();
    expect(container.querySelector('input[type="file"]')).toBeNull();
  });
});

describe("limity długości - nic nie znika po cichu", () => {
  const field = () => textarea();

  it("wklejony za długi tekst zostaje w całości, a wysłanie czeka na skrócenie", () => {
    const { props } = renderComposer();
    type("a".repeat(8_010));
    expect(field().value).toHaveLength(8_010);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Wiadomość może mieć najwyżej 8000 znaków. Skróć ją o 10.",
    );
    expect(field()).toHaveAttribute("aria-invalid", "true");
    expect(field()).toHaveAccessibleDescription(/Skróć ją o 10/);
    expect(screen.getByRole("button", { name: t.send })).toBeDisabled();
    fireEvent.keyDown(field(), { key: "Enter" });
    expect(props.onSend).not.toHaveBeenCalled();
  });

  it("podpis pod plikami ma własny, krótszy limit", async () => {
    const { container, props } = renderComposer();
    type("a".repeat(2_001));
    expect(screen.queryByRole("alert")).toBeNull();
    await pickFiles(container, pdf("raport.pdf"));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Podpis pod plikami może mieć najwyżej 2000 znaków. Skróć go o 1.",
    );
    expect(screen.getByRole("button", { name: t.send })).toBeDisabled();

    type("a".repeat(2_000));
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: t.send }));
    expect(props.onSend).toHaveBeenCalledTimes(1);
  });

  it("odliczanie pokazuje się dopiero pod koniec", () => {
    renderComposer();
    type("a".repeat(7_000));
    expect(screen.queryByText(/Zostało znaków/)).toBeNull();
    type("a".repeat(7_990));
    expect(screen.getByText("Zostało znaków: 10")).toBeInTheDocument();
  });
});

describe("notatki głosowe - to, co kompozytor robi z nagraniem", () => {
  /** Nagranie w kształcie, jaki oddaje `useVoiceRecorder`. */
  function recordedVoice(sizeBytes = 4096, durationSeconds = 7): RecordedVoice {
    const file = new File(["x"], "voice-1.webm", { type: "audio/webm" });
    Object.defineProperty(file, "size", { value: sizeBytes, configurable: true });
    return { file, durationSeconds };
  }

  /** Stop przenosi do odsłuchu; wysyłka wymaga osobnego kliknięcia. */
  async function stopAndSend(): Promise<void> {
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: t.voice.stop }));
    });
    aMomentLater();
    const send = screen.queryByRole("button", { name: t.voice.send });
    if (send) {
      await act(async () => {
        fireEvent.click(send);
      });
    }
  }

  beforeEach(() => {
    URL.createObjectURL = vi.fn(() => "blob:voice");
    URL.revokeObjectURL = vi.fn();
  });

  it("STOP nie wysyła - nagranie czeka na odsłuch, a Usuń je odrzuca", async () => {
    h.recorder.state = "recording";
    h.recorder.finish = vi.fn(async () => recordedVoice(4096, 7));
    const { props } = renderComposer();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: t.voice.stop }));
    });
    expect(h.uploads).toHaveLength(0);
    expect(props.onSend).not.toHaveBeenCalled();
    expect(smallTouchTargets(document.body)).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: t.voice.delete }));
    expect(screen.queryByRole("button", { name: t.voice.send })).toBeNull();
    expect(h.uploads).toHaveLength(0);
  });

  it("drugie stuknięcie w STOP nie wysyła nagrania, którego nikt nie odsłuchał", async () => {
    h.recorder.state = "recording";
    h.recorder.finish = vi.fn(async () => recordedVoice(4096, 7));
    renderComposer();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: t.voice.stop }));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: t.voice.send }));
    });
    expect(h.uploads).toHaveLength(0);

    aMomentLater();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: t.voice.send }));
    });
    expect(h.uploads).toHaveLength(1);
  });

  it("zakończone nagranie leci jako wiadomość `audio` z DŁUGOŚCIĄ", async () => {
    h.recorder.state = "recording";
    h.recorder.finish = vi.fn(async () => recordedVoice(4096, 7));
    const replyTo = chatMessage({ id: "cytowana" });
    const { props } = renderComposer({ replyTo });

    await stopAndSend();

    expect(h.uploads).toHaveLength(1);
    expect(props.onSend).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "audio",
        attachment: expect.objectContaining({ duration: 7 }),
      }),
    );
    expect(props.onClearReply).toHaveBeenCalledWith(replyTo);
  });

  it("PUSTE nagranie nie wysyła niczego", async () => {
    h.recorder.state = "recording";
    h.recorder.finish = vi.fn(async () => null);
    const { props } = renderComposer();

    await stopAndSend();

    expect(h.uploads).toHaveLength(0);
    expect(props.onSend).not.toHaveBeenCalled();
  });

  it("nieudane przesłanie notatki nazywa awarię i zdejmuje pasek postępu", async () => {
    h.uploadOutcome = { kind: "reject", error: new Error("chat-attachment:network") };
    h.recorder.state = "recording";
    h.recorder.finish = vi.fn(async () => recordedVoice());
    renderComposer();

    await stopAndSend();

    expect(h.toast.error).toHaveBeenCalledWith(t.uploadFailed);
    await waitFor(() => expect(screen.queryByText("42%")).toBeNull());

    // Nagranie wraca do odsłuchu - drugi raz nie da się go powiedzieć tak samo.
    h.uploadOutcome = { kind: "resolve" };
    aMomentLater();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: t.voice.send }));
    });
    expect(h.uploads.map((call) => call.file.name)).toEqual(["voice-1.webm", "voice-1.webm"]);
  });

  it("OSIĄGNIĘTY LIMIT DŁUGOŚCI przechodzi do odsłuchu - wysyłka dopiero po kliknięciu", async () => {
    renderComposer();
    expect(h.recorderOptions?.onLimitReached).toBeTypeOf("function");

    await act(async () => {
      h.recorderOptions?.onLimitReached?.(recordedVoice(2048, 600));
      await Promise.resolve();
    });

    expect(h.uploads).toHaveLength(0);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: t.voice.send }));
    });
    await waitFor(() => expect(h.uploads).toHaveLength(1));
  });

  it("odmowa mikrofonu i brak wsparcia mają OSOBNE komunikaty", () => {
    renderComposer();
    h.recorderOptions?.onError?.("denied");
    expect(h.toast.error).toHaveBeenCalledWith(t.voice.micDenied);

    h.toast.error.mockClear();
    h.recorderOptions?.onError?.("unsupported");
    expect(h.toast.error).toHaveBeenCalledWith(t.voice.unsupported);
  });

  it("bez tenanta nagranie NIE jest przesyłane", async () => {
    h.auth.tenantId = null;
    h.recorder.state = "recording";
    h.recorder.finish = vi.fn(async () => recordedVoice());
    const { props } = renderComposer();

    await stopAndSend();

    expect(h.uploads).toHaveLength(0);
    expect(props.onSend).not.toHaveBeenCalled();
  });
});

describe("wstawianie emotki z pickera", () => {
  /** Otwiera popover emoji i czeka na doładowanie leniwego pickera. */
  async function openEmojiPicker(): Promise<void> {
    fireEvent.click(screen.getByRole("button", { name: t.emoji }));
    await screen.findByPlaceholderText(t.emojiSearch);
  }

  /** Klika pierwszą emotkę w siatce i zwraca jej znak. */
  function clickFirstEmoji(): string {
    // Kafelki mają `role="option"` (siatka jest listboksem), a nie `button` -
    // zapytanie po roli przycisku trafiłoby w zakładki kategorii.
    const first = screen.getAllByRole("option")[0];
    if (!first) throw new Error("test: picker nie wyrenderował ani jednej emotki");
    const emoji = first.textContent ?? "";
    fireEvent.click(first);
    return emoji;
  }

  it("wybrana emotka trafia W MIEJSCE KURSORA, nie na koniec", async () => {
    renderComposer();
    type("ab");
    const el = textarea();
    el.setSelectionRange(1, 1);

    await openEmojiPicker();
    const emoji = clickFirstEmoji();

    await waitFor(() => expect(textarea().value).toBe(`a${emoji}b`));
  });

  it("zaznaczony fragment jest ZASTĘPOWANY emotką", async () => {
    renderComposer();
    type("abc");
    textarea().setSelectionRange(0, 3);

    await openEmojiPicker();
    const emoji = clickFirstEmoji();

    await waitFor(() => expect(textarea().value).toBe(emoji));
  });
});

describe("telefon trzymany poziomo", () => {
  afterEach(() => vi.unstubAllGlobals());
  const row = () => textarea().parentElement?.parentElement;

  it("pole i narzędzia stoją w jednym rzędzie", () => {
    const phone = stubTouchScreen(844, 390);
    renderComposer();
    expect(row()).toHaveClass("items-end");
    expect(row()).not.toHaveClass("flex-col");
    expect(textarea().parentElement).toHaveClass("flex-1");

    phone.resize(390, 664);
    expect(row()).toHaveClass("flex-col");
  });

  it("przy klawiaturze długi tekst nie zabiera miejsca wiadomościom", () => {
    const phone = stubTouchScreen(844, 390);
    renderComposer();
    expect(textarea()).toHaveClass("max-h-[120px]");
    phone.resize(844, 200);
    expect(textarea()).toHaveClass("max-h-14");
    expect(row()).toHaveClass("py-0");
    expect(row()?.parentElement).toHaveClass("py-1");
  });
});

describe("sesja anonimowa", () => {
  it("bez zalogowanego użytkownika pole startuje puste i nie zapisuje wersji roboczej", () => {
    h.auth.user = null;
    h.auth.tenantId = null;
    setDraft("user-inny", CHAT_IDS.conversation, "cudza wersja robocza");
    renderComposer();
    expect(textarea().value).toBe("");
    type("cokolwiek");
    expect(getDraft("user-inny", CHAT_IDS.conversation)).toBe("cudza wersja robocza");
  });
});

describe("wzmianki w kręgu", () => {
  /** Odległość pola od góry okna - happy-dom nie liczy układu. */
  let fieldTop = 400;
  beforeEach(() => {
    fieldTop = 400;
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
      () => new DOMRect(0, fieldTop),
    );
  });
  afterEach(() => {
    vi.mocked(HTMLElement.prototype.getBoundingClientRect).mockRestore();
  });

  const person = (slug: string, name: string): MentionCandidate => ({
    kind: "person",
    slug,
    name,
    avatarUrl: null,
    logoUrl: null,
    website: null,
    subtitle: null,
    verified: false,
  });
  const circle = [
    person("anna-testowa", "Anna Testowa"),
    person("lukasz-przykladowy", "Łukasz Przykładowy"),
  ];
  const list = () => screen.queryByRole("listbox", { name: t.group.mentionListLabel });
  const openList = () => screen.findByRole("listbox", { name: t.group.mentionListLabel });
  const enter = (init: KeyboardEventInit = {}) =>
    fireEvent.keyDown(textarea(), { key: "Enter", ...init });

  it("Enter przy otwartej liście wybiera osobę, a wysyła dopiero następny", async () => {
    const { props } = renderComposer({ mentionables: circle });
    type("Cześć @lu");
    await openList();

    enter();
    expect(textarea().value).toBe("Cześć @lukasz-przykladowy ");
    expect(props.onSend).not.toHaveBeenCalled();
    expect(list()).toBeNull();

    enter();
    expect(props.onSend).toHaveBeenCalledTimes(1);
    expect(props.onSend).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "text", body: "Cześć @lukasz-przykladowy" }),
    );
  });

  it("lista bez miejsca nad polem znika, a Enter wysyła wiadomość", async () => {
    fieldTop = 20;
    const { props } = renderComposer({ mentionables: circle });
    type("Cześć @lu");
    await waitFor(() => expect(textarea()).toHaveAttribute("aria-expanded", "false"));
    expect(list()).toBeNull();

    enter();
    expect(props.onSend).toHaveBeenCalledWith(expect.objectContaining({ body: "Cześć @lu" }));

    // Gdy miejsce wróci (klawiatura schowana), następna litera znów podpowiada.
    fieldTop = 400;
    type("@an");
    expect(await openList()).toBeInTheDocument();
  });

  it("Enter zgłoszony w trakcie składania słowa na telefonie też nie wysyła", async () => {
    const { props } = renderComposer({ mentionables: circle });
    type("@an");
    await openList();
    enter({ isComposing: true });
    expect(props.onSend).not.toHaveBeenCalled();
    expect(textarea().value).toBe("@anna-testowa ");
  });

  it("Enter zatwierdzający konwersję IME (kod 229) nie wybiera i nie wysyła", async () => {
    const { props } = renderComposer({ mentionables: circle });
    type("@an");
    await openList();
    enter({ keyCode: 229 });
    expect(textarea().value).toBe("@an");
    expect(props.onSend).not.toHaveBeenCalled();
  });

  it("nikt nie pasuje: listy nie ma, a Enter wysyła wpisany tekst", () => {
    const { props } = renderComposer({ mentionables: circle });
    type("pytanie do @zespol");
    expect(list()).toBeNull();
    enter();
    expect(props.onSend).toHaveBeenCalledWith(
      expect.objectContaining({ body: "pytanie do @zespol" }),
    );
  });

  it("Escape zamyka samą listę i nie dociera do okna wokół", async () => {
    const onKeyDown = vi.fn();
    render(
      <div onKeyDown={onKeyDown}>
        <ComposerInWindow {...composerProps({ mentionables: circle })} />
      </div>,
    );
    type("@an");
    await openList();
    fireEvent.keyDown(textarea(), { key: "Escape" });
    expect(list()).toBeNull();
    expect(textarea().value).toBe("@an");
    expect(onKeyDown).not.toHaveBeenCalled();

    fireEvent.keyDown(textarea(), { key: "Escape" });
    expect(onKeyDown).toHaveBeenCalledTimes(1);
  });

  it("wybór palcem lub myszą wstawia osobę", async () => {
    renderComposer({ mentionables: circle });
    type("@");
    const options = within(await openList()).getAllByRole("option");
    expect(options).toHaveLength(2);
    fireEvent.mouseDown(options[1] as HTMLElement);
    expect(textarea().value).toBe("@lukasz-przykladowy ");
  });

  it("wyjście z pola zamyka listę", async () => {
    renderComposer({ mentionables: circle });
    type("@an");
    await openList();
    fireEvent.blur(textarea());
    expect(list()).toBeNull();
  });

  it("pole mówi czytnikowi ekranu o liście", async () => {
    renderComposer({ mentionables: circle });
    expect(screen.getByRole("combobox")).toHaveAttribute("aria-expanded", "false");
    type("@an");
    const listbox = await openList();
    const field = screen.getByRole("combobox", { name: t.inputPlaceholder });
    expect(field).toHaveAttribute("aria-expanded", "true");
    expect(field).toHaveAttribute("aria-controls", listbox.id);
    const [first] = within(listbox).getAllByRole("option");
    expect(field).toHaveAttribute("aria-activedescendant", first?.id);
  });

  it("podpowiada też w podpisie zdjęcia i przy edycji", async () => {
    const { container, rerender } = renderComposer({ mentionables: circle });
    await pickFiles(container, photo("wykres.png"));
    type("@an");
    await openList();

    const editing = chatMessage({ id: "m-edit", body: "Treść" });
    rerender(<ComposerInWindow {...composerProps({ mentionables: circle, editing })} />);
    expect(list()).toBeNull();
    type("Treść @lu");
    await openList();
    enter();
    expect(textarea().value).toBe("Treść @lukasz-przykladowy ");
  });

  it.each([undefined, []])("bez członków kręgu pole zostaje zwykłym polem", (mentionables) => {
    const { props } = renderComposer({ mentionables });
    expect(screen.queryByRole("combobox")).toBeNull();
    type("@an");
    expect(list()).toBeNull();
    enter();
    expect(props.onSend).toHaveBeenCalledWith(expect.objectContaining({ body: "@an" }));
  });

  it("wczytany szkic z „@” nie otwiera listy sam z siebie", () => {
    setDraft(CHAT_IDS.me, "inna-rozmowa", "@an");
    const { rerender } = renderComposer({ mentionables: circle });
    type("@lu");
    rerender(
      <ComposerInWindow
        {...composerProps({ mentionables: circle, conversationId: "inna-rozmowa" })}
      />,
    );
    expect(textarea().value).toBe("@an");
    expect(list()).toBeNull();
  });

  it("cytat w pasku odpowiedzi pokazuje nazwę zamiast sluga", () => {
    renderComposer({
      mentionables: circle,
      mentionNames: new Map([["anna-testowa", "Anna Testowa"]]),
      replyTo: chatMessage({ body: "Pyta @anna-testowa" }),
      replyToAuthor: "Osoba",
    });
    expect(screen.getByText("Pyta @Anna Testowa")).toBeTruthy();
  });
});
