// Pliki wybrane do wysłania, zanim użytkownik naciśnie „Wyślij": limity,
// zmniejszanie zdjęć i powody, dla których coś zostało poza wiadomością.
//
// Stan trzyma zwykły obiekt, a nie komponent: przygotowanie 30 zdjęć trwa dłużej
// niż jeden render i kończy się w dowolnej kolejności, a obok może trwać zmiana
// jakości albo usuwanie plików.
import {
  MAX_BATCH_BYTES,
  MAX_BATCH_FILES,
  attachmentKindForMime,
  isImageFile,
  validateAttachment,
  withKnownType,
} from "./attachments";
import { prepareImage, type ImageQuality, type PreparedImage } from "./imageProcessing";
import type { OutgoingFile } from "./outbox";

/** Każde zdjęcie rozpakowane do obróbki to dziesiątki MB pamięci telefonu. */
const PARALLEL_PREPARE = 2;
/** Baza przyjmuje nazwę do 255 znaków. */
const MAX_NAME_LENGTH = 255;

export type RefusalReason =
  "type" | "empty" | "size" | "photoSize" | "count" | "total" | "unreadable";

export interface StagingRefusal {
  readonly reason: RefusalReason;
  readonly name: string;
}

export interface StagedFile {
  readonly id: string;
  readonly name: string;
  readonly kind: "image" | "file";
  readonly source: File;
  /** To, co wyjdzie. `null`, dopóki zdjęcie nie jest gotowe po raz pierwszy. */
  readonly outgoing: OutgoingFile | null;
  /** Zdjęcie czeka na zmniejszenie albo właśnie jest zmniejszane. */
  readonly preparing: boolean;
}

export interface StagingState {
  readonly items: readonly StagedFile[];
  readonly quality: ImageQuality;
  readonly refusals: readonly StagingRefusal[];
}

export interface StagingStore {
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => StagingState;
  add: (files: Iterable<File>) => void;
  remove: (id: string) => void;
  /** Usuwa wszystko i zwalnia podglądy. */
  clear: () => void;
  /** Oddaje gotowe pliki do wysyłki. Podglądy należą odtąd do `outbox`. */
  take: () => OutgoingFile[];
  setQuality: (quality: ImageQuality) => void;
  dismissRefusals: () => void;
}

export const stagedBytes = (items: readonly StagedFile[]): number =>
  items.reduce((sum, item) => sum + (item.outgoing?.file.size ?? 0), 0);

/** GIF wychodzi bez zmian (obróbka zgubiłaby animację), więc jakość go nie dotyczy. */
export const hasQualityChoice = (items: readonly StagedFile[]): boolean =>
  items.some((item) => item.kind === "image" && item.source.type !== "image/gif");

/** Nazwa skrócona od środka: rozszerzenie musi zostać, bo mówi, czym jest plik. */
export function clipFileName(name: string): string {
  const chars = Array.from(name);
  if (chars.length <= MAX_NAME_LENGTH) return name;
  const extension = Array.from(/\.[^.]{1,10}$/.exec(name)?.[0] ?? "");
  return [...chars.slice(0, MAX_NAME_LENGTH - extension.length), ...extension].join("");
}

/** Powód odmowy, który widać od razu po samym pliku. */
function refusalOf(file: File): RefusalReason | null {
  // Głosówki przyjmuje magazyn, ale powstają w nagrywarce, a nie z pliku.
  if (attachmentKindForMime(file.type) === "audio") return "type";
  const invalid = validateAttachment(file);
  return invalid === "size" && isImageFile(file) ? "photoSize" : invalid;
}

const EMPTY: StagingState = { items: [], quality: "standard", refusals: [] };

export function createStagingStore(
  prepare: (file: File, quality: ImageQuality) => Promise<PreparedImage> = prepareImage,
): StagingStore {
  let state = EMPTY;
  const listeners = new Set<() => void>();
  // Znacznik ostatniego zlecenia dla pliku: wynik starszego (inna jakość, plik
  // usunięty) nie może nadpisać nowszego.
  const jobs = new Map<string, symbol>();
  const queue: Array<{ id: string; job: symbol }> = [];
  let running = 0;

  const update = (patch: Partial<StagingState>): void => {
    state = { ...state, ...patch };
    listeners.forEach((listener) => listener());
  };
  const revoke = (item: StagedFile | undefined): void => {
    if (item?.outgoing?.previewUrl) URL.revokeObjectURL(item.outgoing.previewUrl);
  };
  const without = (id: string): readonly StagedFile[] => {
    jobs.delete(id);
    return state.items.filter((item) => item.id !== id);
  };
  const enqueue = (id: string): void => {
    const job = Symbol(id);
    jobs.set(id, job);
    queue.push({ id, job });
  };

  const settle = (id: string, prepared: PreparedImage): void => {
    const current = state.items.find((item) => item.id === id);
    if (!current) return;
    // Nowe zdjęcie, które się nie mieści, zostaje poza wiadomością. Po zmianie
    // jakości nic nie znika: przekroczony limit widać w liczniku i blokuje wysyłkę.
    if (!current.outgoing && stagedBytes(state.items) + prepared.file.size > MAX_BATCH_BYTES) {
      const refusal: StagingRefusal = { reason: "total", name: current.name };
      update({ items: without(id), refusals: [...state.refusals, refusal] });
      return;
    }
    const outgoing: OutgoingFile = {
      id,
      file: prepared.file,
      name: clipFileName(prepared.file.name),
      previewUrl: URL.createObjectURL(prepared.file),
      width: prepared.width,
      height: prepared.height,
    };
    update({
      items: state.items.map((item) =>
        item.id === id ? { ...item, name: outgoing.name, outgoing, preparing: false } : item,
      ),
    });
    revoke(current);
  };

  const pump = (): void => {
    while (running < PARALLEL_PREPARE) {
      const next = queue.shift();
      if (!next) return;
      const item = state.items.find((candidate) => candidate.id === next.id);
      if (!item || jobs.get(next.id) !== next.job) continue;
      running += 1;
      prepare(item.source, state.quality)
        .then((prepared) => {
          if (jobs.get(next.id) === next.job) settle(next.id, prepared);
        })
        .catch(() => {
          if (jobs.get(next.id) !== next.job) return;
          revoke(state.items.find((candidate) => candidate.id === next.id));
          update({
            items: without(next.id),
            refusals: [...state.refusals, { reason: "unreadable", name: item.name }],
          });
        })
        .finally(() => {
          running -= 1;
          pump();
        });
    }
  };

  return {
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getSnapshot: () => state,
    add: (files) => {
      const items = [...state.items];
      const refusals: StagingRefusal[] = [];
      for (const picked of files) {
        const source = withKnownType(picked);
        const refused =
          refusalOf(source) ?? (items.length >= MAX_BATCH_FILES ? ("count" as const) : null);
        if (refused) {
          refusals.push({ reason: refused, name: source.name });
          continue;
        }
        const id = crypto.randomUUID();
        const name = clipFileName(source.name);
        if (isImageFile(source)) {
          items.push({ id, name, kind: "image", source, outgoing: null, preparing: true });
          enqueue(id);
        } else if (stagedBytes(items) + source.size > MAX_BATCH_BYTES) {
          refusals.push({ reason: "total", name: source.name });
        } else {
          const outgoing: OutgoingFile = { id, file: source, name, previewUrl: null };
          items.push({ id, name, kind: "file", source, outgoing, preparing: false });
        }
      }
      update({ items, refusals });
      pump();
    },
    remove: (id) => {
      revoke(state.items.find((item) => item.id === id));
      update({ items: without(id) });
    },
    clear: () => {
      if (state.items.length === 0 && state.refusals.length === 0) return;
      state.items.forEach(revoke);
      jobs.clear();
      update({ items: [], refusals: [] });
    },
    take: () => {
      const files = state.items.flatMap((item) => item.outgoing ?? []);
      jobs.clear();
      update({ items: [], refusals: [] });
      return files;
    },
    setQuality: (quality) => {
      if (quality === state.quality) return;
      const redo = (item: StagedFile): boolean =>
        item.kind === "image" && item.source.type !== "image/gif";
      state.items.filter(redo).forEach((item) => enqueue(item.id));
      update({
        quality,
        items: state.items.map((item) => (redo(item) ? { ...item, preparing: true } : item)),
      });
      pump();
    },
    dismissRefusals: () => update({ refusals: [] }),
  };
}

const stores = new Map<string, StagingStore>();

/**
 * Pliki czekające w tej rozmowie. Wybór 30 zdjęć to dużo pracy, więc
 * minimalizacja i przejście do innej rozmowy go nie kasują; przeładowanie strony
 * i wylogowanie tak.
 */
export function stagedFilesFor(uid: string, conversationId: string): StagingStore {
  const key = `${uid}:${conversationId}`;
  const store = stores.get(key) ?? createStagingStore();
  stores.set(key, store);
  return store;
}

export function clearStagedFiles(): void {
  stores.forEach((store) => store.clear());
  stores.clear();
}
