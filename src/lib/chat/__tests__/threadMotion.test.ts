// Co w wątku ma się ruszyć, a co pojawić od razu. Ruch dostaje tylko to, co dzieje
// się na oczach czytelnika: jego wysyłka, żywa wiadomość i zwinięcie wiersza.
import { describe, expect, it } from "vitest";
import { BASE_ISO, CHAT_IDS, chatMessage } from "@/test/chat/fixtures";
import {
  glideFrom,
  newTail,
  remainingShift,
  threadChange,
  threadSnapshot,
  type ThreadChange,
} from "../threadMotion";
import type { ChatMessage } from "../types";

const NOW = Date.parse(BASE_ISO);
const STILL: ThreadChange = { kind: "still" };

const theirs = (id: string, over: Partial<ChatMessage> = {}) => chatMessage({ id, ...over });
const mine = (id: string, over: Partial<ChatMessage> = {}) =>
  chatMessage({ id, sender_id: CHAT_IDS.me, ...over });

const change = (before: ChatMessage[], after: ChatMessage[], now = NOW): ThreadChange =>
  threadChange(threadSnapshot(before), after, CHAT_IDS.me, now);

const thread = [theirs("a"), mine("b"), theirs("c")];

describe("threadChange", () => {
  it("własna wiadomość w wysyłce to lot", () => {
    expect(change(thread, [...thread, mine("d", { pending: true })])).toEqual({
      kind: "sent",
      id: "d",
    });
  });

  it("potwierdzenie, awaria i edycja nie ruszają wątku", () => {
    const sending = [...thread, mine("d", { pending: true })];
    expect(change(sending, [...thread, mine("d")])).toEqual(STILL);
    expect(change(sending, [...thread, mine("d", { failed: true })])).toEqual(STILL);
    expect(change(thread, [theirs("a", { body: "po edycji" }), ...thread.slice(1)])).toEqual(STILL);
  });

  it("nieudana wiadomość odtworzona po powrocie do rozmowy pojawia się bez ruchu", () => {
    expect(change(thread, [...thread, mine("d", { failed: true })])).toEqual(STILL);
  });

  it("jedna albo dwie świeże wiadomości wchodzą łagodnie, większa paczka od razu", () => {
    expect(change(thread, [...thread, theirs("d")])).toEqual({ kind: "arrived", ids: ["d"] });
    expect(change(thread, [...thread, theirs("d"), theirs("e")])).toEqual({
      kind: "arrived",
      ids: ["d", "e"],
    });
    expect(change(thread, [...thread, theirs("d"), theirs("e"), theirs("f")])).toEqual(STILL);
  });

  it("wiadomość nadrobiona po przerwie w sieci nie udaje, że przyszła teraz", () => {
    expect(change(thread, [...thread, theirs("d")], NOW + 60_000)).toEqual(STILL);
  });

  it("starsza strona nie jest nowością", () => {
    const older = [theirs("stara-1"), theirs("stara-2"), ...thread];
    expect(newTail(threadSnapshot(thread), older)).toEqual([]);
    expect(change(thread, older)).toEqual(STILL);
  });

  it("cofnięta treść i odrzucony wiersz zwijają się w swoim miejscu", () => {
    const deleted = thread.map((message) =>
      message.id === "b" ? { ...message, deleted_at: BASE_ISO } : message,
    );
    expect(change(thread, deleted)).toEqual({ kind: "collapsed", index: 1, id: "b" });
    expect(change(deleted, deleted)).toEqual(STILL);
    expect(change(thread, [thread[0], thread[2]])).toEqual({
      kind: "collapsed",
      index: 1,
      id: "b",
    });
  });

  it("zniknięcie kilku wierszy naraz to nie jest ruch do śledzenia", () => {
    expect(change(thread, [thread[2]])).toEqual(STILL);
  });
});

describe("przesunięcie historii", () => {
  it("dłuższe niż ekran skraca się do krótkiego dojścia, z zachowaniem kierunku", () => {
    expect(glideFrom(120, 600)).toBe(120);
    expect(glideFrom(5000, 600)).toBe(96);
    expect(glideFrom(-5000, 600)).toBe(-96);
    expect(glideFrom(900, 60)).toBe(60);
  });

  it("przerwany ruch oddaje następnemu dokładnie to, co zostało do przejścia", () => {
    const at = (progress: number | null) =>
      ({ effect: { getComputedTiming: () => ({ progress }) } }) as unknown as Animation;
    expect(remainingShift(at(0.25), 80)).toBe(60);
    expect(remainingShift(at(null), 80)).toBe(0);
    expect(remainingShift(null, 80)).toBe(0);
  });
});
