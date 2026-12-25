// Reguły pola wiadomości bez renderowania czegokolwiek. Sklejenie ich z ekranem
// sprawdza `ChatComposer.test.tsx`.
//
// RODO: żadnych prawdziwych osób ani treści - nadawcy to identyfikatory
// z `CHAT_IDS`, a treści wiadomości są zmyślone.
import { describe, expect, it } from "vitest";
import { chatMessage } from "@/test/chat/fixtures";
import {
  MAX_BODY_LENGTH,
  MAX_CAPTION_LENGTH,
  TYPING_THROTTLE_MS,
  composerKeyIntent,
  composerPrimaryAction,
  composerSubmitPlan,
  keyIntentPreventsDefault,
  keyIntentStopsPropagation,
  limitIsNear,
  pastedFiles,
  quickEmojiVisible,
  replyBarState,
  shouldEmitTyping,
  textLimit,
} from "../composerRules";

describe("composerKeyIntent", () => {
  const idle = { editing: false, staged: false };

  it("Enter wysyła, Shift+Enter łamie linię", () => {
    expect(composerKeyIntent({ key: "Enter", shiftKey: false }, idle)).toBe("send");
    expect(composerKeyIntent({ key: "Enter", shiftKey: true }, idle)).toBe("newline");
  });

  it("Escape wychodzi z edycji, a poza edycją zdejmuje załącznik", () => {
    expect(composerKeyIntent({ key: "Escape", shiftKey: false }, { ...idle, editing: true })).toBe(
      "cancel-edit",
    );
    expect(composerKeyIntent({ key: "Escape", shiftKey: false }, { ...idle, staged: true })).toBe(
      "clear-staged",
    );
  });

  it("edycja WYGRYWA z załącznikiem - jeden Escape nie robi dwóch rzeczy naraz", () => {
    expect(
      composerKeyIntent({ key: "Escape", shiftKey: false }, { editing: true, staged: true }),
    ).toBe("cancel-edit");
  });

  it("Escape bez czego wyjść nie porywa zdarzenia oknu rozmowy", () => {
    const intent = composerKeyIntent({ key: "Escape", shiftKey: false }, idle);
    expect(intent).toBe("none");
    expect(keyIntentPreventsDefault(intent)).toBe(false);
    expect(keyIntentStopsPropagation(intent)).toBe(false);
  });

  it("pozostałe klawisze przechodzą do przeglądarki nietknięte", () => {
    for (const key of ["a", "Tab", "ArrowUp", "Backspace"]) {
      expect(composerKeyIntent({ key, shiftKey: false }, idle)).toBe("none");
    }
  });

  it("tylko wyjście z edycji zatrzymuje propagację (Escape w doku zamyka okno)", () => {
    expect(keyIntentStopsPropagation("cancel-edit")).toBe(true);
    for (const intent of ["send", "newline", "clear-staged", "none"] as const) {
      expect(keyIntentStopsPropagation(intent)).toBe(false);
    }
  });

  it("nowa linia NIE przejmuje zdarzenia - inaczej Shift+Enter nic by nie robił", () => {
    expect(keyIntentPreventsDefault("newline")).toBe(false);
    expect(keyIntentPreventsDefault("send")).toBe(true);
    expect(keyIntentPreventsDefault("cancel-edit")).toBe(true);
    expect(keyIntentPreventsDefault("clear-staged")).toBe(true);
  });
});

describe("composerPrimaryAction - próg morfowania mikrofonu w wysyłkę", () => {
  const base = { editing: false, text: "", staged: false, recorderSupported: true };

  it("puste pole pokazuje mikrofon", () => {
    expect(composerPrimaryAction(base)).toBe("record");
  });

  it("same białe znaki to nadal puste pole", () => {
    expect(composerPrimaryAction({ ...base, text: "   \n\t " })).toBe("record");
  });

  it("pierwszy znak treści zamienia mikrofon w przycisk wysyłki", () => {
    expect(composerPrimaryAction({ ...base, text: "a" })).toBe("send");
  });

  it("czekający załącznik też morfuje przycisk, mimo pustego tekstu", () => {
    expect(composerPrimaryAction({ ...base, staged: true })).toBe("send");
  });

  it("w trybie edycji nie ma czego nagrywać", () => {
    expect(composerPrimaryAction({ ...base, editing: true })).toBe("send");
  });

  it("przeglądarka bez MediaRecordera dostaje przycisk wysyłki, nie martwy mikrofon", () => {
    expect(composerPrimaryAction({ ...base, recorderSupported: false })).toBe("send");
  });
});

describe("quickEmojiVisible", () => {
  it("obiecany warunek to DOKŁADNIE puste pole poza edycją i bez załącznika", () => {
    expect(quickEmojiVisible({ editing: false, text: "", staged: false })).toBe(true);
    expect(quickEmojiVisible({ editing: false, text: "  ", staged: false })).toBe(true);
    expect(quickEmojiVisible({ editing: false, text: "x", staged: false })).toBe(false);
    expect(quickEmojiVisible({ editing: false, text: "", staged: true })).toBe(false);
    expect(quickEmojiVisible({ editing: true, text: "", staged: false })).toBe(false);
  });
});

describe("shouldEmitTyping", () => {
  it("pierwszy klawisz nadaje od razu - licznik startuje z zera epoki", () => {
    // Kompozytor trzyma `lastTypingRef` zainicjowane zerem, a `now` to
    // `Date.now()`, więc pierwsze naciśnięcie zawsze przekracza próg.
    expect(shouldEmitTyping(new Date("2026-08-18T10:00:00.000Z").getTime(), 0)).toBe(true);
  });

  it("dokładnie na progu jeszcze NIE nadaje (warunek jest ostry)", () => {
    expect(shouldEmitTyping(TYPING_THROTTLE_MS, 0)).toBe(false);
    expect(shouldEmitTyping(TYPING_THROTTLE_MS + 1, 0)).toBe(true);
  });

  it("milisekunda po nadaniu nie nadaje drugi raz", () => {
    expect(shouldEmitTyping(10_001, 10_000)).toBe(false);
  });

  it("próg jest parametrem - test opisuje regułę, nie czeka na zegar", () => {
    expect(shouldEmitTyping(50, 0, 40)).toBe(true);
    expect(shouldEmitTyping(30, 0, 40)).toBe(false);
  });
});

describe("pastedFiles - schowek", () => {
  const shot = new File(["x"], "image.png", { type: "image/png" });
  const clipboard = (text: Record<string, string>, files: File[]) =>
    ({ files, getData: (type: string) => text[type] ?? "" }) as unknown as DataTransfer;

  it("zrzut ekranu i pliki skopiowane z folderu trafiają do wiadomości", () => {
    expect(pastedFiles(clipboard({}, [shot]))).toEqual([shot]);
    // Obrazek skopiowany ze strony niesie obok siebie sam znacznik HTML.
    expect(pastedFiles(clipboard({ "text/html": "<img>" }, [shot]))).toEqual([shot]);
  });

  it("komórki z arkusza wklejają się jako tekst, a nie jako obrazek tych komórek", () => {
    const cells = { "text/plain": "1\t2", "text/html": "<table></table>" };
    expect(pastedFiles(clipboard(cells, [shot]))).toEqual([]);
  });
});

describe("textLimit - ile tekstu się zmieści", () => {
  const plain = { text: "", editing: null, attached: false };

  it("wiadomość ma 8000 znaków, podpis pod plikami 2000", () => {
    expect(textLimit({ ...plain, text: "abc" })).toEqual({ field: "body", max: 8000, left: 7997 });
    expect(textLimit({ ...plain, text: "abc", attached: true })).toEqual({
      field: "caption",
      max: 2000,
      left: 1997,
    });
  });

  it("liczy tak jak baza: emotka to jeden znak, a spacje z brzegów odpadają", () => {
    expect(textLimit({ ...plain, text: "  👍👍  " }).left).toBe(MAX_BODY_LENGTH - 2);
  });

  it("poprawiany podpis ma limit podpisu, choć nad polem nie ma plików", () => {
    const editing = chatMessage({ kind: "image", body: "Podpis" });
    expect(textLimit({ text: "Podpis", editing, attached: false }).max).toBe(MAX_CAPTION_LENGTH);
  });

  it("licznik pojawia się dopiero, gdy zostało najwyżej 10% miejsca", () => {
    expect(limitIsNear({ field: "caption", max: 2000, left: 201 })).toBe(false);
    expect(limitIsNear({ field: "caption", max: 2000, left: 200 })).toBe(true);
    expect(limitIsNear({ field: "caption", max: 2000, left: -5 })).toBe(true);
  });
});

describe("replyBarState", () => {
  it("edycja WYGRYWA z odpowiedzią - dwa paski obiecywałyby jeden zapis dwóm rzeczom", () => {
    const state = replyBarState({
      editing: true,
      replyTo: chatMessage({ body: "Do zacytowania" }),
      replyToAuthor: "Zofia Testowa",
    });
    expect(state).toEqual({ kind: "editing" });
  });

  it("bez cytatu i bez edycji pasek nie istnieje", () => {
    expect(replyBarState({ editing: false, replyTo: null, replyToAuthor: null })).toEqual({
      kind: "hidden",
    });
  });

  it("cytat tekstowy niesie treść i autora", () => {
    const state = replyBarState({
      editing: false,
      replyTo: chatMessage({ body: "Spotkanie o dziesiątej" }),
      replyToAuthor: "Zofia Testowa",
    });
    expect(state).toEqual({
      kind: "reply",
      author: "Zofia Testowa",
      preview: { kind: "body", body: "Spotkanie o dziesiątej" },
    });
  });

  it("pusty podpis pod zdjęciem to nie cytat - pasek mówi, że to zdjęcie", () => {
    const state = replyBarState({
      editing: false,
      replyTo: chatMessage({ body: " ", kind: "image", attachment_path: "t/c/u/a.png" }),
      replyToAuthor: null,
    });
    expect(state).toEqual({ kind: "reply", author: null, preview: { kind: "photo" } });
  });

  it("załącznik bez podpisu dostaje zastępnik zależny od rodzaju", () => {
    const photo = replyBarState({
      editing: false,
      replyTo: chatMessage({ body: null, kind: "image", attachment_path: "t/c/u/a.png" }),
      replyToAuthor: null,
    });
    expect(photo).toMatchObject({ preview: { kind: "photo" } });

    const file = replyBarState({
      editing: false,
      replyTo: chatMessage({ body: null, kind: "file", attachment_path: "t/c/u/a.pdf" }),
      replyToAuthor: null,
    });
    expect(file).toMatchObject({ preview: { kind: "file" } });

    const voice = replyBarState({
      editing: false,
      replyTo: chatMessage({ body: null, kind: "audio", attachment_path: "t/c/u/a.webm" }),
      replyToAuthor: null,
    });
    expect(voice).toMatchObject({ preview: { kind: "voice" } });
  });

  it("cytat wiadomości cofniętej pokazuje nagrobek, NIE treść", () => {
    const state = replyBarState({
      editing: false,
      replyTo: chatMessage({ body: "Treść do ukrycia", deleted_at: "2026-08-18T10:05:00.000Z" }),
      replyToAuthor: "Zofia Testowa",
    });
    expect(state).toMatchObject({ preview: { kind: "deleted" } });
  });
});

describe("composerSubmitPlan", () => {
  const empty = { text: "", editing: null, files: null };
  const ready = { preparing: false, tooHeavy: false };

  it("puste pole bez załącznika nie wysyła nic", () => {
    expect(composerSubmitPlan(empty)).toEqual({ kind: "none" });
    expect(composerSubmitPlan({ ...empty, text: "   \n " })).toEqual({ kind: "none" });
  });

  it("zwykły tekst leci przycięty z obu stron", () => {
    expect(composerSubmitPlan({ ...empty, text: "  Dzień dobry  " })).toEqual({
      kind: "send-text",
      body: "Dzień dobry",
    });
  });

  it("za długi tekst zatrzymuje wysyłkę - końcówka nigdy nie ginie po cichu", () => {
    const tooLong = "x".repeat(MAX_BODY_LENGTH + 1);
    expect(composerSubmitPlan({ ...empty, text: tooLong })).toEqual({ kind: "blocked" });
    expect(composerSubmitPlan({ ...empty, text: tooLong.slice(1) })).toMatchObject({
      kind: "send-text",
    });
    // Poprawka zapisuje się na tych samych zasadach.
    const editing = chatMessage({ id: "msg-edit", body: "Stara treść" });
    expect(composerSubmitPlan({ ...empty, editing, text: tooLong })).toEqual({ kind: "blocked" });
  });

  it("zapis edycji leci tylko przy ZMIENIONEJ treści", () => {
    const editing = chatMessage({ id: "msg-edit", body: "Stara treść" });
    expect(composerSubmitPlan({ ...empty, editing, text: "Nowa treść" })).toEqual({
      kind: "save-edit",
      messageId: "msg-edit",
      body: "Nowa treść",
    });
  });

  it("edycja bez zmiany treści tylko wychodzi z trybu - `edited_at` nie może kłamać", () => {
    const editing = chatMessage({ id: "msg-edit", body: "Stara treść" });
    expect(composerSubmitPlan({ ...empty, editing, text: "Stara treść" })).toEqual({
      kind: "cancel-edit",
    });
    // Zmiana wyłącznie w białych znakach to nadal brak zmiany.
    expect(composerSubmitPlan({ ...empty, editing, text: "  Stara treść  " })).toEqual({
      kind: "cancel-edit",
    });
  });

  it("poprawka po nieudanym zapisie da się zapisać bez zmieniania jej jeszcze raz", () => {
    const editing = chatMessage({ id: "msg-edit", body: "Poprawiona treść", failed: true });
    expect(composerSubmitPlan({ ...empty, editing, text: "Poprawiona treść" })).toEqual({
      kind: "save-edit",
      messageId: "msg-edit",
      body: "Poprawiona treść",
    });
  });

  it("wyczyszczenie pola w edycji NIE kasuje wiadomości - to wyjście z trybu", () => {
    const editing = chatMessage({ id: "msg-edit", body: "Stara treść" });
    expect(composerSubmitPlan({ ...empty, editing, text: "" })).toEqual({ kind: "cancel-edit" });
  });

  it("edycja wiadomości bez treści (załącznik) przyjmuje pierwszy podpis", () => {
    const editing = chatMessage({ id: "msg-img", body: null, kind: "image" });
    expect(composerSubmitPlan({ ...empty, editing, text: "Podpis" })).toEqual({
      kind: "save-edit",
      messageId: "msg-img",
      body: "Podpis",
    });
  });

  it("edycja WYGRYWA z czekającym załącznikiem", () => {
    const editing = chatMessage({ id: "msg-edit", body: "Stara treść" });
    expect(
      composerSubmitPlan({ ...empty, editing, text: "Nowa treść", files: ready }),
    ).toMatchObject({ kind: "save-edit" });
  });

  it("pliki bez podpisu lecą z `undefined`, nie z pustym stringiem", () => {
    expect(composerSubmitPlan({ ...empty, files: ready, text: "   " })).toEqual({
      kind: "send-files",
      caption: undefined,
    });
    expect(composerSubmitPlan({ ...empty, files: ready, text: " Podpis " })).toEqual({
      kind: "send-files",
      caption: "Podpis",
    });
  });

  it("podpis dłuższy niż 2000 znaków zatrzymuje wysyłkę, choć jako wiadomość by się zmieścił", () => {
    const text = "y".repeat(MAX_CAPTION_LENGTH + 1);
    expect(composerSubmitPlan({ ...empty, files: ready, text })).toEqual({ kind: "blocked" });
    expect(composerSubmitPlan({ ...empty, text })).toMatchObject({ kind: "send-text" });
  });

  it("nieprzygotowane zdjęcia odkładają wysyłkę, a za ciężkie pliki ją zatrzymują", () => {
    expect(composerSubmitPlan({ ...empty, files: { preparing: true, tooHeavy: false } })).toEqual({
      kind: "wait",
    });
    expect(composerSubmitPlan({ ...empty, files: { preparing: true, tooHeavy: true } })).toEqual({
      kind: "blocked",
    });
  });
});
