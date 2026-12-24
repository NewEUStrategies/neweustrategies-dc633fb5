// Reguły pola wiadomości jako czyste funkcje: co robi klawisz, co pokazuje
// przycisk, ile tekstu się zmieści i co właściwie wyjdzie po naciśnięciu
// „Wyślij". Komponent `ChatComposer` tylko je maluje.
import type { ChatMessage } from "./types";

/** Odstęp między broadcastami „pisze…" (jeden kanał, wiele klawiszy). */
export const TYPING_THROTTLE_MS = 2500;

/** Limit treści wiadomości - lustro bazy, która liczy znaki, a nie jednostki UTF-16. */
export const MAX_BODY_LENGTH = 8000;

/** Limit podpisu pod plikami. */
export const MAX_CAPTION_LENGTH = 2000;

// --- klawiatura --------------------------------------------------------------

/**
 * Intencja klawisza w polu tekstowym.
 *
 * `newline` jest JAWNA, choć kompozytor nie robi wtedy nic: to jedyny sposób,
 * żeby test odróżnił „Shift+Enter świadomie nie wysyła" od „Shift+Enter wpadł
 * do gałęzi domyślnej przez pomyłkę".
 */
export type ComposerKeyIntent = "send" | "newline" | "cancel-edit" | "clear-staged" | "none";

export interface ComposerKeyEvent {
  key: string;
  shiftKey: boolean;
}

export interface ComposerKeyContext {
  /** Trwa edycja własnej wiadomości (bufor edycji, nie wersja robocza). */
  editing: boolean;
  /** Załącznik czeka na podpis i wysyłkę. */
  staged: boolean;
}

/**
 * Enter wysyła, Shift+Enter łamie linię, Escape wychodzi - najpierw z edycji,
 * potem z załącznika. Kolejność jest częścią kontraktu: podczas edycji Escape
 * NIE zdejmuje załącznika (edycja nie ma czego zdejmować), a poza edycją nie
 * ma czego anulować.
 */
export function composerKeyIntent(
  event: ComposerKeyEvent,
  ctx: ComposerKeyContext,
): ComposerKeyIntent {
  if (event.key === "Enter") return event.shiftKey ? "newline" : "send";
  if (event.key === "Escape") {
    if (ctx.editing) return "cancel-edit";
    if (ctx.staged) return "clear-staged";
  }
  return "none";
}

/**
 * Czy intencja klawisza musi zatrzymać propagację. Dotyczy WYŁĄCZNIE wyjścia
 * z edycji: okno w doku zamyka się na Escape, więc bez `stopPropagation`
 * anulowanie edycji zamykałoby całą rozmowę.
 */
export function keyIntentStopsPropagation(intent: ComposerKeyIntent): boolean {
  return intent === "cancel-edit";
}

/** Czy intencja klawisza przejmuje zdarzenie od przeglądarki. */
export function keyIntentPreventsDefault(intent: ComposerKeyIntent): boolean {
  return intent === "send" || intent === "cancel-edit" || intent === "clear-staged";
}

// --- morfowanie przycisku ----------------------------------------------------

export interface ComposerSurfaceContext {
  editing: boolean;
  text: string;
  staged: boolean;
}

/**
 * Próg morfowania mikrofonu w przycisk wysyłki (WhatsApp). Puste pole bez
 * załącznika i poza edycją = nagrywanie; cokolwiek do wysłania = wysyłka.
 * Brak wsparcia dla `MediaRecorder` również daje przycisk wysyłki - inaczej
 * przeglądarka bez mikrofonu nie miałaby czym wysłać pustej rozmowy.
 */
export function composerPrimaryAction(
  ctx: ComposerSurfaceContext & { recorderSupported: boolean },
): "record" | "send" {
  return isComposerEmpty(ctx) && ctx.recorderSupported ? "record" : "send";
}

/** Czy przycisk szybkiej emotki jest widoczny (obietnica dialogu wyglądu). */
export function quickEmojiVisible(ctx: ComposerSurfaceContext): boolean {
  return isComposerEmpty(ctx);
}

function isComposerEmpty(ctx: ComposerSurfaceContext): boolean {
  return !ctx.editing && ctx.text.trim().length === 0 && !ctx.staged;
}

// --- throttling „pisze…" -----------------------------------------------------

/**
 * Czy nadać kolejny broadcast „pisze…". Zegar jest PARAMETREM, nie odczytem
 * `Date.now()` w środku - dzięki temu test opisuje próg, a nie czeka na niego.
 */
export function shouldEmitTyping(
  now: number,
  lastEmittedAt: number,
  throttleMs: number = TYPING_THROTTLE_MS,
): boolean {
  return now - lastEmittedAt > throttleMs;
}

// --- schowek ------------------------------------------------------------------

/**
 * Pliki do wzięcia ze schowka. Word i Excel obok tekstu kładą obrazek tego
 * samego fragmentu - wtedy użytkownik wkleja tekst, a nie zrzut.
 */
export function pastedFiles(clipboard: Pick<DataTransfer, "files" | "getData">): File[] {
  const richText = clipboard.getData("text/html") !== "" && clipboard.getData("text/plain") !== "";
  return richText ? [] : [...clipboard.files];
}

// --- długość tekstu -----------------------------------------------------------

export interface TextLimit {
  readonly field: "body" | "caption";
  readonly max: number;
  /** Ile znaków zostało; ujemne, gdy tekst jest za długi. */
  readonly left: number;
}

export function textLimit(ctx: {
  text: string;
  editing: ChatMessage | null;
  /** Nad polem czekają pliki, więc tekst jest ich podpisem. */
  attached: boolean;
}): TextLimit {
  const caption = ctx.editing ? ctx.editing.kind !== "text" : ctx.attached;
  const max = caption ? MAX_CAPTION_LENGTH : MAX_BODY_LENGTH;
  // Emotka to jeden znak dla bazy, a dwie jednostki dla `length`.
  const used = Array.from(ctx.text.trim()).length;
  return { field: caption ? "caption" : "body", max, left: max - used };
}

/** Licznik pokazujemy dopiero przy końcu, żeby nie rozpraszał przy zwykłym pisaniu. */
export const limitIsNear = (limit: TextLimit): boolean => limit.left <= limit.max / 10;

// --- pasek odpowiedzi --------------------------------------------------------

/** Treść podglądu cytatu: własny tekst, nazwa rodzaju wiadomości albo nagrobek. */
export type ReplyPreview =
  | { readonly kind: "deleted" }
  | { readonly kind: "body"; readonly body: string }
  | { readonly kind: "photo" }
  | { readonly kind: "voice" }
  | { readonly kind: "file" };

export type ReplyBarState =
  | { readonly kind: "hidden" }
  | { readonly kind: "editing" }
  | {
      readonly kind: "reply";
      readonly author: string | null;
      readonly preview: ReplyPreview;
    };

/**
 * Stan paska nad polem tekstowym. EDYCJA WYGRYWA Z ODPOWIEDZIĄ - dwa paski
 * naraz obiecywałyby, że zapis edycji jest jednocześnie odpowiedzią, a nie
 * jest (`submit` w trybie edycji nigdy nie czyta `replyTo`).
 */
export function replyBarState(ctx: {
  editing: boolean;
  replyTo: ChatMessage | null;
  replyToAuthor: string | null;
}): ReplyBarState {
  if (ctx.editing) return { kind: "editing" };
  if (!ctx.replyTo) return { kind: "hidden" };
  return {
    kind: "reply",
    author: ctx.replyToAuthor,
    preview: replyPreview(ctx.replyTo),
  };
}

function replyPreview(message: ChatMessage): ReplyPreview {
  if (message.deleted_at) return { kind: "deleted" };
  if (message.body?.trim()) return { kind: "body", body: message.body };
  if (message.kind === "image") return { kind: "photo" };
  if (message.kind === "audio") return { kind: "voice" };
  return { kind: "file" };
}

// --- plan wysyłki ------------------------------------------------------------

export type ComposerSubmitPlan =
  | { readonly kind: "none" }
  /** Tekst albo pliki przekraczają limit. Powód stoi już obok pola. */
  | { readonly kind: "blocked" }
  /** Zdjęcia jeszcze się przygotowują - wiadomość wyjdzie, gdy będą gotowe. */
  | { readonly kind: "wait" }
  | { readonly kind: "save-edit"; readonly messageId: string; readonly body: string }
  | { readonly kind: "cancel-edit" }
  | { readonly kind: "send-files"; readonly caption: string | undefined }
  | { readonly kind: "send-text"; readonly body: string };

export interface ComposerSubmitContext {
  text: string;
  editing: ChatMessage | null;
  /** Pliki czekające na wysłanie; `null`, gdy ich nie ma. */
  files: { readonly preparing: boolean; readonly tooHeavy: boolean } | null;
}

/**
 * Jedno wyjście dla trzech trybów wysyłki (zapis edycji, pliki z podpisem,
 * zwykły tekst). Kolejność gałęzi jest kontraktem: edycja wygrywa z plikami,
 * pliki wygrywają z tekstem, a za długi tekst nigdy nie jest ucinany.
 */
export function composerSubmitPlan(ctx: ComposerSubmitContext): ComposerSubmitPlan {
  const body = ctx.text.trim();
  if (textLimit({ ...ctx, attached: ctx.files !== null }).left < 0) return { kind: "blocked" };

  if (ctx.editing) {
    // Zapis BEZ zmiany treści to nie zapis - kolumna `edited_at` nie może
    // kłamać, że wiadomość była poprawiana. Wyjątkiem jest poprawka, która wróciła
    // po nieudanym zapisie (`failed`): baza jej jeszcze nie ma.
    const changed = body !== (ctx.editing.body ?? "").trim() || ctx.editing.failed;
    return body && changed
      ? { kind: "save-edit", messageId: ctx.editing.id, body }
      : { kind: "cancel-edit" };
  }

  if (ctx.files) {
    if (ctx.files.tooHeavy) return { kind: "blocked" };
    if (ctx.files.preparing) return { kind: "wait" };
    return { kind: "send-files", caption: body || undefined };
  }

  return body ? { kind: "send-text", body } : { kind: "none" };
}
