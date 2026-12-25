// Chat attachments - client-side mirror of the storage bucket contract
// (bucket "chat-attachments": private, 50 MB cap, strict MIME allowlist) and of
// the `messages.attachments` limits (30 files, 50 MB per message). The database
// enforces the same rules; this module exists so users get instant, translated
// feedback instead of storage errors.
import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { transliterateAtomicLetters } from "@/lib/content/anchorSlug";
import { chatKeys } from "./keys";
import { isHeic } from "./imageProcessing";

/** Limit jednej wiadomości: pojedynczy plik może zająć całość. */
export const MAX_BATCH_BYTES = 50 * 1024 * 1024;
export const MAX_ATTACHMENT_BYTES = MAX_BATCH_BYTES;
/** Limit liczby plików w jednej wiadomości (zdjęcia i dokumenty razem). */
export const MAX_BATCH_FILES = 30;
/**
 * Zdjęcie przed zmniejszeniem bywa większe niż limit wiadomości, a po nim mieści
 * się bez trudu. Powyżej tej granicy przeglądarka telefonu potrafi się wywrócić.
 */
export const MAX_SOURCE_IMAGE_BYTES = 100 * 1024 * 1024;

// No SVG: active content (embedded scripts) - the server-side bucket allowlist
// rejects it, so offering it here only produced a late, confusing error.
export const IMAGE_MIME_TYPES: ReadonlySet<string> = new Set([
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
]);

export const FILE_MIME_TYPES: ReadonlySet<string> = new Set([
  "application/pdf",
  // text files
  "text/plain",
  "text/markdown",
  "text/csv",
  "application/rtf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.oasis.opendocument.text",
  // spreadsheets
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.oasis.opendocument.spreadsheet",
  // presentations
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/vnd.oasis.opendocument.presentation",
]);

// Voice notes are recorded in-app (MediaRecorder), never via the file picker,
// so they are NOT part of ATTACHMENT_ACCEPT. Mirrors the bucket allowlist.
export const AUDIO_MIME_TYPES: ReadonlySet<string> = new Set([
  "audio/webm",
  "audio/ogg",
  "audio/mp4",
  "audio/mpeg",
]);

/** Hard cap for a single voice note (mirrors the DB CHECK). */
export const MAX_VOICE_SECONDS = 600;

const TYPE_BY_EXTENSION: Readonly<Record<string, string>> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
  webp: "image/webp",
  pdf: "application/pdf",
  txt: "text/plain",
  md: "text/markdown",
  csv: "text/csv",
  rtf: "application/rtf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  odt: "application/vnd.oasis.opendocument.text",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ods: "application/vnd.oasis.opendocument.spreadsheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  odp: "application/vnd.oasis.opendocument.presentation",
};

const extensionsOf = (types: ReadonlySet<string>): string[] =>
  Object.keys(TYPE_BY_EXTENSION)
    .filter((extension) => types.has(TYPE_BY_EXTENSION[extension]))
    .map((extension) => `.${extension}`);

// Obok typów stoją rozszerzenia: okno wyboru w części systemów nie zna typu
// `.md` ani `.odt` i pokazałoby te pliki jako niedostępne.
export const IMAGE_ACCEPT = [
  ...IMAGE_MIME_TYPES,
  "image/heic",
  "image/heif",
  ...extensionsOf(IMAGE_MIME_TYPES),
  ".heic",
  ".heif",
].join(",");
export const DOCUMENT_ACCEPT = [...FILE_MIME_TYPES, ...extensionsOf(FILE_MIME_TYPES)].join(",");
export const ATTACHMENT_ACCEPT = `${IMAGE_ACCEPT},${DOCUMENT_ACCEPT}`;

/**
 * Plik z typem, który znamy. Systemy nie podają typu dla części dokumentów albo
 * podają go po swojemu (`text/rtf`, `image/jpg`) - wtedy decyduje rozszerzenie.
 */
export function withKnownType(file: File): File {
  if (attachmentKindForMime(file.type) || isHeic(file)) return file;
  const type = TYPE_BY_EXTENSION[/\.([^.]+)$/.exec(file.name)?.[1]?.toLowerCase() ?? ""];
  return type ? new File([file], file.name, { type, lastModified: file.lastModified }) : file;
}

/** Zdjęcie do zmniejszenia przed wysłaniem (także HEIC, którego magazyn nie zna). */
export const isImageFile = (file: File): boolean => IMAGE_MIME_TYPES.has(file.type) || isHeic(file);

export type AttachmentKind = "image" | "file" | "audio";

export function attachmentKindForMime(mime: string): AttachmentKind | null {
  if (IMAGE_MIME_TYPES.has(mime)) return "image";
  if (FILE_MIME_TYPES.has(mime)) return "file";
  if (AUDIO_MIME_TYPES.has(mime)) return "audio";
  return null;
}

export type AttachmentValidationError = "type" | "size" | "empty";

/** Kontrola wybranego pliku, PRZED zmniejszeniem zdjęcia. */
export function validateAttachment(file: File): AttachmentValidationError | null {
  const image = isImageFile(file);
  if (!image && !attachmentKindForMime(file.type)) return "type";
  if (file.size <= 0) return "empty";
  if (file.size > (image ? MAX_SOURCE_IMAGE_BYTES : MAX_ATTACHMENT_BYTES)) return "size";
  return null;
}

export function formatBytes(bytes: number, lang: "pl" | "en"): string {
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const rounded = unit === 0 ? String(value) : value.toFixed(value >= 10 ? 0 : 1);
  return `${rounded.replace(".", lang === "pl" ? "," : ".")} ${units[unit]}`;
}

/** Megabajty do licznika „18,4 z 50 MB". W górę, żeby 50,04 nie udawało 50. */
export function megabytes(bytes: number, lang: "pl" | "en"): string {
  const tenths = Math.ceil((bytes / (1024 * 1024)) * 10) / 10;
  return String(tenths).replace(".", lang === "pl" ? "," : ".");
}

/**
 * Magazyn przyjmuje w ścieżce tylko ASCII, więc „Załącznik.pdf" trafia tam jako
 * „Zalacznik.pdf". Nazwę z polskimi znakami niesie wiadomość.
 */
export function storageSafeFileName(name: string): string {
  const ascii = transliterateAtomicLetters(name)
    .normalize("NFKD")
    .replace(/\p{Mn}/gu, "")
    .replace(/[^A-Za-z0-9._-]+/g, "_");
  return ascii.slice(-100).replace(/^[._]+/, "") || "file";
}

/** Path contract enforced by storage RLS: <tenant>/<conversation>/<uid>/<file>. */
export function attachmentStoragePath(target: {
  tenantId: string;
  conversationId: string;
  userId: string;
  fileName: string;
}): string {
  const { tenantId, conversationId, userId, fileName } = target;
  return `${tenantId}/${conversationId}/${userId}/${crypto.randomUUID()}-${storageSafeFileName(fileName)}`;
}

/**
 * One file into the private bucket via a signed URL + XHR (the only browser API
 * with real upload progress).
 */
export async function putAttachment(
  path: string,
  file: File,
  options: { signal?: AbortSignal; onProgress?: (loadedBytes: number) => void } = {},
): Promise<void> {
  const { signal, onProgress } = options;
  const { data: signed, error } = await supabase.storage
    .from("chat-attachments")
    .createSignedUploadUrl(path);
  if (error || !signed) throw error ?? new Error("chat-attachment:sign");
  await new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error("chat-attachment:aborted"));
      return;
    }
    const xhr = new XMLHttpRequest();
    const abort = (): void => xhr.abort();
    signal?.addEventListener("abort", abort, { once: true });
    xhr.open("PUT", signed.signedUrl);
    xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress?.(event.loaded);
    };
    xhr.onloadend = () => signal?.removeEventListener("abort", abort);
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`HTTP ${xhr.status}`));
    xhr.onerror = () => reject(new Error("chat-attachment:network"));
    xhr.onabort = () => reject(new Error("chat-attachment:aborted"));
    xhr.send(file);
  });
}

export interface UploadedAttachment {
  path: string;
  name: string;
  mime: string;
  size: number;
}

/** Jeden plik z własną rezerwacją limitu - głosówka. Paczki wysyła `outbox`. */
export async function uploadChatAttachment(params: {
  file: File;
  tenantId: string;
  conversationId: string;
  userId: string;
  onProgress?: (percent: number) => void;
}): Promise<UploadedAttachment> {
  const { file, onProgress, ...target } = params;
  const invalid = validateAttachment(file);
  if (invalid) throw new Error(`chat-attachment:${invalid}`);
  const { error } = await supabase.rpc("chat_reserve_upload", { p_files: 1, p_bytes: file.size });
  if (error) throw error;
  const path = attachmentStoragePath({ ...target, fileName: file.name });
  await putAttachment(path, file, {
    onProgress: (loaded) => onProgress?.(Math.round((loaded / file.size) * 100)),
  });
  return { path, name: file.name, mime: file.type, size: file.size };
}

// 15 min: short-lived so a leaked/cached signed URL has a small window; the
// per-path query refreshes ~5 min before expiry, so playback/preview never
// break mid-session. (Was 1h - tightened for attachment confidentiality.)
const SIGNED_URL_TTL_SECONDS = 15 * 60;

/** Pliki otwieranego wątku pytają o adres w tej samej chwili, a odświeżają go niemal razem. */
const SIGN_BATCH_MS = 20;
/** Magazyn odrzuca w całości zapytanie o więcej niż tysiąc plików. */
const SIGN_BATCH_MAX = 200;

interface SignBatch {
  readonly paths: Set<string>;
  readonly urls: Promise<ReadonlyMap<string, string>>;
}
let openBatch: SignBatch | null = null;

function newSignBatch(): SignBatch {
  const paths = new Set<string>();
  const urls = new Promise<void>((resolve) => setTimeout(resolve, SIGN_BATCH_MS)).then(async () => {
    if (openBatch?.paths === paths) openBatch = null;
    const { data, error } = await supabase.storage
      .from("chat-attachments")
      .createSignedUrls([...paths], SIGNED_URL_TTL_SECONDS);
    if (error) throw error;
    return new Map(
      data.flatMap(({ path, signedUrl }) =>
        path && signedUrl ? [[path, signedUrl] as const] : [],
      ),
    );
  });
  return { paths, urls };
}

/** Podpisuje plik razem z innymi, o które wątek pyta w tej samej chwili: jedno żądanie na wszystkie. */
async function signedUrl(path: string): Promise<string> {
  if (!openBatch || openBatch.paths.size >= SIGN_BATCH_MAX) openBatch = newSignBatch();
  openBatch.paths.add(path);
  const url = (await openBatch.urls).get(path);
  if (!url) throw new Error("chat-attachment:sign");
  return url;
}

/**
 * Local previews only (demo bot, a message still uploading). An http(s) "path"
 * from the database would open a stranger's page, so it is not a URL.
 */
const LOCAL_PREVIEW = /^(blob:|data:image\/)/i;

/**
 * Resolve a signed URL for a private attachment. Cached and refreshed before
 * the URL expires; only conversation members pass the storage RLS check.
 */
export function useAttachmentUrl(path: string | null): UseQueryResult<string> {
  // Podgląd z pamięci karty jest gotowy od razu, także bez sieci, która wstrzymuje zapytania.
  const local = path !== null && LOCAL_PREVIEW.test(path) ? path : undefined;
  return useQuery({
    queryKey: chatKeys.attachmentUrl(path ?? "none"),
    enabled: !!path && !local,
    initialData: local,
    staleTime: (SIGNED_URL_TTL_SECONDS - 300) * 1000,
    // Otwarty wątek stoi godzinami: bez odświeżania „Pobierz" trafiałoby w wygasły
    // adres. Lokalny podgląd własnego zdjęcia zamienia się wtedy na podpisany.
    refetchInterval: (SIGNED_URL_TTL_SECONDS - 300) * 1000,
    // Karta w tle nie odświeża adresów, więc nadrabia to po powrocie do niej.
    refetchOnWindowFocus: true,
    gcTime: SIGNED_URL_TTL_SECONDS * 1000,
    queryFn: async (): Promise<string> => {
      if (!path) throw new Error("chat-attachment:path");
      return signedUrl(path);
    },
  });
}

/**
 * Adres, który zapisuje plik pod jego prawdziwą nazwą. Sam atrybut `download` nie
 * działa dla adresu z innej domeny: PDF otwierałby się w karcie, a zdjęcie
 * dostawałoby nazwę z magazynu.
 */
export function attachmentDownloadUrl(url: string, name: string): string {
  if (!/^https?:/i.test(url)) return url;
  const target = new URL(url);
  target.searchParams.set("download", name);
  return target.href;
}
