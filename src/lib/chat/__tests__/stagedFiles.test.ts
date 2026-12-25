// Pliki czekające na wysłanie: limity, kolejka przygotowania zdjęć i powody
// odmowy. Zmniejszanie zdjęcia jest tu sterowaną obietnicą - prawdziwe płótno ma
// `imageProcessing.test.ts`.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_ATTACHMENT_BYTES, MAX_BATCH_FILES } from "../attachments";
import type { ImageQuality, PreparedImage } from "../imageProcessing";
import {
  clearStagedFiles,
  clipFileName,
  createStagingStore,
  stagedBytes,
  stagedFilesFor,
} from "../stagedFiles";

const MB = 1024 * 1024;

/** Plik o zadanym typie i rozmiarze, bez zajmowania pamięci testu. */
function sized(name: string, type: string, size = 1024): File {
  const file = new File([], name, { type });
  Object.defineProperty(file, "size", { value: size, configurable: true });
  return file;
}
const photo = (name: string, size?: number) => sized(name, "image/jpeg", size);
const pdf = (name: string, size?: number) => sized(name, "application/pdf", size);

interface Job {
  readonly name: string;
  readonly quality: ImageQuality;
  readonly finish: (size?: number) => Promise<void>;
  readonly fail: () => Promise<void>;
}

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function setup() {
  const jobs: Job[] = [];
  const prepare = (file: File, quality: ImageQuality) =>
    new Promise<PreparedImage>((resolve, reject) => {
      jobs.push({
        name: file.name,
        quality,
        finish: async (size = 500) => {
          resolve({ file: photo(file.name, size), width: 2048, height: 1536 });
          await flush();
        },
        fail: async () => {
          reject(new Error("chat-image:decode"));
          await flush();
        },
      });
    });
  const store = createStagingStore(prepare);
  return { store, jobs, state: store.getSnapshot };
}

let revoked: string[] = [];
beforeEach(() => {
  revoked = [];
  let next = 0;
  vi.spyOn(URL, "createObjectURL").mockImplementation(() => `blob:${++next}`);
  vi.spyOn(URL, "revokeObjectURL").mockImplementation((url) => void revoked.push(url));
});
afterEach(() => vi.restoreAllMocks());

describe("dodawanie", () => {
  it("dokument jest gotowy od razu, zdjęcie dopiero po przygotowaniu", async () => {
    const { store, jobs, state } = setup();
    store.add([pdf("raport.pdf", 2000), photo("plaża.jpg", 9 * MB)]);

    expect(state().items.map((item) => [item.kind, item.preparing])).toEqual([
      ["file", false],
      ["image", true],
    ]);
    await jobs[0].finish(700);

    expect(state().items[1]).toMatchObject({
      preparing: false,
      outgoing: { name: "plaża.jpg", previewUrl: "blob:1", width: 2048, height: 1536 },
    });
    // Liczy się rozmiar po zmniejszeniu, a nie to, co leżało na dysku.
    expect(stagedBytes(state().items)).toBe(2700);
  });

  it("naraz przygotowuje najwyżej dwa zdjęcia - telefon nie rozpakuje trzydziestu", async () => {
    const { store, jobs } = setup();
    store.add(["a.jpg", "b.jpg", "c.jpg", "d.jpg"].map((name) => photo(name)));

    expect(jobs.map((job) => job.name)).toEqual(["a.jpg", "b.jpg"]);
    await jobs[1].finish();
    expect(jobs.map((job) => job.name)).toEqual(["a.jpg", "b.jpg", "c.jpg"]);
  });

  it("trzydziesty pierwszy plik zostaje poza wiadomością i jest wymieniony z nazwy", () => {
    const { store, state } = setup();
    store.add(Array.from({ length: MAX_BATCH_FILES - 1 }, (_, i) => pdf(`${i}.pdf`)));
    store.add([pdf("30.pdf"), pdf("31.pdf"), pdf("32.pdf")]);

    expect(state().items).toHaveLength(MAX_BATCH_FILES);
    expect(state().refusals).toEqual([
      { reason: "count", name: "31.pdf" },
      { reason: "count", name: "32.pdf" },
    ]);
  });

  it("dokument, z którym byłoby ponad 50 MB, odpada, a mniejszy za nim się mieści", () => {
    const { store, state } = setup();
    store.add([pdf("a.pdf", 40 * MB), pdf("b.pdf", 11 * MB), pdf("c.pdf", 9 * MB)]);

    expect(state().items.map((item) => item.name)).toEqual(["a.pdf", "c.pdf"]);
    expect(state().refusals).toEqual([{ reason: "total", name: "b.pdf" }]);
  });

  it("zdjęcie, które nawet po zmniejszeniu się nie mieści, odpada po przygotowaniu", async () => {
    const { store, jobs, state } = setup();
    store.add([pdf("a.pdf", 49 * MB), photo("b.jpg", 12 * MB)]);
    expect(state().refusals).toEqual([]);

    await jobs[0].finish(2 * MB);
    expect(state().items.map((item) => item.name)).toEqual(["a.pdf"]);
    expect(state().refusals).toEqual([{ reason: "total", name: "b.jpg" }]);
  });

  it("każdy powód odmowy jest nazwany po swojemu", () => {
    const { store, state } = setup();
    store.add([
      pdf("pusty.pdf", 0),
      sized("ikona.svg", "image/svg+xml"),
      sized("piosenka.mp3", "audio/mpeg"),
      pdf("ogromny.pdf", MAX_ATTACHMENT_BYTES + 1),
      photo("skan.jpg", 101 * MB),
    ]);
    expect(state().items).toEqual([]);
    expect(state().refusals.map(({ reason }) => reason)).toEqual([
      "empty",
      "type",
      "type",
      "size",
      "photoSize",
    ]);
  });

  it("nieczytelne zdjęcie znika z listy, zamiast wyjść z danymi o miejscu", async () => {
    const { store, jobs, state } = setup();
    store.add([photo("uszkodzone.heic")]);
    await jobs[0].fail();
    expect(state().items).toEqual([]);
    expect(state().refusals).toEqual([{ reason: "unreadable", name: "uszkodzone.heic" }]);
    expect(store.take()).toEqual([]);
  });

  it("plik bez typu rozpoznaje po rozszerzeniu", () => {
    const { store, state } = setup();
    const file = (name: string, type: string) => new File(["treść"], name, { type });
    store.add([file("notatki.MD", ""), file("list.rtf", "text/rtf"), file("dane.bin", "")]);
    expect(state().items.map((item) => item.source.type)).toEqual([
      "text/markdown",
      "application/rtf",
    ]);
    expect(state().refusals).toEqual([{ reason: "type", name: "dane.bin" }]);
  });
});

describe("usuwanie i zmiana jakości", () => {
  it("wynik dla usuniętego zdjęcia przepada i nic go nie wskrzesza", async () => {
    const { store, jobs, state } = setup();
    store.add([photo("a.jpg"), photo("b.jpg")]);
    store.remove(state().items[0].id);
    await jobs[0].finish();
    expect(state().items.map((item) => item.name)).toEqual(["b.jpg"]);
  });

  it("HD przygotowuje zdjęcia od nowa z oryginału; do tego czasu widać poprzednie", async () => {
    const { store, jobs, state } = setup();
    store.add([photo("a.jpg"), pdf("raport.pdf")]);
    await jobs[0].finish(500);

    store.setQuality("hd");
    expect(state().items[0]).toMatchObject({ preparing: true, outgoing: { previewUrl: "blob:1" } });
    expect(state().items[1].preparing).toBe(false);
    expect(jobs[1]).toMatchObject({ name: "a.jpg", quality: "hd" });

    await jobs[1].finish(1500);
    expect(state().items[0]).toMatchObject({
      preparing: false,
      outgoing: { previewUrl: "blob:2", file: { size: 1500 } },
    });
    expect(revoked).toEqual(["blob:1"]);
  });

  it("spóźniony wynik poprzedniej jakości nie nadpisuje nowszego", async () => {
    const { store, jobs, state } = setup();
    store.add([photo("a.jpg")]);
    store.setQuality("hd");
    await jobs[1].finish(1500);
    await jobs[0].finish(500);
    expect(state().items[0].outgoing?.file.size).toBe(1500);
  });

  it("HD ponad limit niczego nie wyrzuca - o tym, co usunąć, decyduje użytkownik", async () => {
    const { store, jobs, state } = setup();
    store.add([pdf("a.pdf", 45 * MB), photo("b.jpg")]);
    await jobs[0].finish(1 * MB);
    store.setQuality("hd");
    await jobs[1].finish(9 * MB);
    expect(state().items).toHaveLength(2);
    expect(stagedBytes(state().items)).toBe(54 * MB);
  });

  it("GIF nie ma wersji HD: idzie bez zmian, żeby nie zgubić animacji", async () => {
    const { store, jobs, state } = setup();
    store.add([sized("kot.gif", "image/gif")]);
    await jobs[0].finish();
    store.setQuality("hd");
    expect(jobs).toHaveLength(1);
    expect(state().items[0].preparing).toBe(false);
  });
});

describe("oddanie do wysyłki", () => {
  it("`take` opróżnia tackę, ale nie gasi podglądów - przejmuje je dymek", async () => {
    const { store, jobs, state } = setup();
    store.add([photo("a.jpg"), pdf("b.pdf")]);
    await jobs[0].finish();

    const files = store.take();
    expect(files.map((file) => [file.name, file.previewUrl])).toEqual([
      ["a.jpg", "blob:1"],
      ["b.pdf", null],
    ]);
    expect(state().items).toEqual([]);
    expect(revoked).toEqual([]);
  });

  it("`clear` zwalnia podglądy i unieważnia trwające przygotowanie", async () => {
    const { store, jobs, state } = setup();
    store.add([photo("a.jpg"), photo("b.jpg")]);
    await jobs[0].finish();
    store.clear();
    await jobs[1].finish();
    expect(state().items).toEqual([]);
    expect(revoked).toEqual(["blob:1"]);
  });
});

describe("clipFileName", () => {
  it("skraca środek, a rozszerzenie zostawia", () => {
    const clipped = clipFileName(`${"ż".repeat(300)}.docx`);
    expect(Array.from(clipped)).toHaveLength(255);
    expect(clipped.endsWith("ż.docx")).toBe(true);
    expect(clipFileName("raport.pdf")).toBe("raport.pdf");
  });
});

describe("pliki rozmowy", () => {
  const names = (uid: string, id: string) =>
    stagedFilesFor(uid, id)
      .getSnapshot()
      .items.map((item) => item.name);

  it("czekają na powrót do tej samej rozmowy, ale nie przechodzą do innej osoby ani rozmowy", () => {
    stagedFilesFor("u1", "c1").add([pdf("umowa.pdf")]);
    expect(names("u1", "c1")).toEqual(["umowa.pdf"]);
    expect(names("u1", "c2")).toEqual([]);
    expect(names("u2", "c1")).toEqual([]);
    clearStagedFiles();
    expect(names("u1", "c1")).toEqual([]);
  });
});
