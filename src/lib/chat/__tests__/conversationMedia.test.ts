// Pliki z wiadomości jako listy: kształt kolumn, termin przechowywania, kolejność
// i adresowanie zdjęć w galerii.
import { describe, expect, it } from "vitest";
import { chatMessage } from "@/test/chat/fixtures";
import {
  conversationMedia,
  galleryIndex,
  galleryPhotos,
  mergeMediaMessages,
  messageMedia,
} from "../conversationMedia";
import { messageAttachments, toAttachmentsColumn } from "../messageAttachments";
import { attachmentExpiry, attachmentRetentionDays, expiryDate } from "../attachmentRetention";

const NOW = Date.parse("2026-12-23T12:00:00Z");
const day = (days: number) => new Date(NOW + days * 24 * 3600 * 1000).toISOString();

const image = (name: string) => ({ path: `t/c/u/${name}`, name, mime: "image/jpeg", size: 10 });
const pdf = (name: string) => ({ path: `t/c/u/${name}`, name, mime: "application/pdf", size: 20 });

const batch = (id: string, files: object[], extra = {}) =>
  chatMessage({ id, kind: "file", body: null, attachments: files as never, ...extra });

describe("messageAttachments", () => {
  it("czyta paczkę z nowej kolumny, a pojedynczy plik z dawnych", () => {
    expect(messageAttachments(batch("m1", [image("a.jpg"), pdf("b.pdf")]))).toHaveLength(2);
    const legacy = chatMessage({
      kind: "image",
      attachment_path: "t/c/u/x.png",
      attachment_name: "x.png",
      attachment_mime: "image/png",
      attachment_size: 5,
    });
    expect(messageAttachments(legacy)).toEqual([
      { path: "t/c/u/x.png", name: "x.png", mime: "image/png", size: 5 },
    ]);
  });

  it("nie pokazuje plików usuniętej wiadomości ani głosówki", () => {
    const deleted = batch("m1", [image("a.jpg")], { deleted_at: day(0) });
    expect(messageAttachments(deleted)).toEqual([]);
    expect(messageAttachments(chatMessage({ kind: "audio", attachment_path: "x" }))).toEqual([]);
  });

  it("uszkodzony wpis nie wywraca dymka, a do bazy idą tylko znane pola", () => {
    const files = messageAttachments(batch("m1", [null, "x", { path: 7, size: "duży" }] as never));
    expect(files).toEqual([{ path: null, name: "", mime: "", size: 0 }]);
    expect(toAttachmentsColumn([{ ...image("a.jpg"), width: 4, height: 3 }])).toEqual([
      { ...image("a.jpg"), width: 4, height: 3 },
    ]);
  });
});

describe("termin przechowywania", () => {
  it("ustawienie spoza listy znaczy 90 dni, a zero - bez terminu", () => {
    expect([30, "180", 0, 45, undefined].map(attachmentRetentionDays)).toEqual([
      30, 180, 0, 90, 90,
    ]);
  });

  it("ostrzega dopiero w ostatnim tygodniu", () => {
    const at = (days: number) => attachmentExpiry({ attachment_expires_at: day(days) }, NOW);
    expect(at(8)).toMatchObject({ state: "scheduled", daysLeft: 8, soon: false });
    expect(at(7)).toMatchObject({ state: "scheduled", daysLeft: 7, soon: true });
    expect(at(-1)).toEqual({ state: "expired" });
    expect(attachmentExpiry({}, NOW)).toEqual({ state: "none" });
  });

  it("data mówi o roku tylko wtedy, gdy jest inny", () => {
    expect(expiryDate(new Date("2026-12-30T12:00:00Z"), NOW, "pl")).toBe("30 grudnia");
    expect(expiryDate(new Date("2027-03-23T12:00:00Z"), NOW, "pl")).toBe("23 marca 2027");
    expect(expiryDate(new Date("2026-12-30T12:00:00Z"), NOW, "en")).toBe("30 December");
  });
});

describe("messageMedia i conversationMedia", () => {
  it("zdjęcia i dokumenty idą osobno, w kolejności wysłania", () => {
    const { photos, documents } = messageMedia(
      batch("m1", [image("a.jpg"), pdf("b.pdf"), image("c.jpg")]),
      NOW,
    );
    expect(photos.map((file) => file.name)).toEqual(["a.jpg", "c.jpg"]);
    expect(documents.map((file) => file.name)).toEqual(["b.pdf"]);
  });

  it("po terminie zostaje nazwa bez adresu, choćby baza jeszcze nie posprzątała", () => {
    const expired = batch("m1", [image("a.jpg")], { attachment_expires_at: day(-1) });
    const { photos } = conversationMedia([expired], NOW);
    expect(photos[0]).toMatchObject({
      file: { name: "a.jpg", path: null },
      expiry: { state: "expired" },
    });
    expect(galleryPhotos(photos)).toEqual([]);
  });

  it("galeria adresuje zdjęcie wiadomością i miejscem, więc nowa wiadomość go nie przesuwa", () => {
    const older = batch("m1", [image("a.jpg"), pdf("b.pdf"), image("c.jpg")]);
    const newer = batch("m2", [image("d.jpg")]);
    const target = { messageId: "m1", index: 1 };
    const gallery = galleryPhotos(conversationMedia([older, newer], NOW).photos);
    expect(gallery[galleryIndex(gallery, target)].name).toBe("c.jpg");
    expect(galleryIndex(gallery, { messageId: "usunięta", index: 0 })).toBe(-1);
    expect(galleryIndex(gallery, null)).toBe(-1);
  });
});

describe("mergeMediaMessages", () => {
  it("wczytany wątek poprawia pobraną wcześniej stronę: znika to, czego już nie ma", () => {
    const at = (id: string, hour: number, extra = {}) =>
      batch(id, [image(`${id}.jpg`)], { created_at: `2026-12-20T1${hour}:00:00Z`, ...extra });
    const live = [
      at("wysyłane", 5, { pending: true }),
      at("nowe", 4),
      at("usunięte", 3, { deleted_at: day(0) }),
      at("skasowane po terminie", 2, { attachment_purged_at: day(0) }),
      chatMessage({ id: "tekst", kind: "text" }),
    ];
    const history = [at("usunięte", 3), at("skasowane po terminie", 2), at("stare", 1)];
    expect(mergeMediaMessages(live, history).map((message) => message.id)).toEqual([
      "nowe",
      "stare",
    ]);
  });
});
