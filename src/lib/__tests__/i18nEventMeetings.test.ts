// Parytet PL/EN slownika gieldy spotkan 1-1 plus pokrycie kontraktu bazy.
//
// Klucze bledow i stanow spotkania sa indeksowane DYNAMICZNIE (`eventMeetings.
// errors.<klucz>`, `eventMeetings.status.<stan>`), wiec brak tlumaczenia nie
// wywala builda - uczestnik zobaczylby `participant_busy` w miejscu, w ktorym
// ma zrozumiec, dlaczego zaproszenie nie doszlo. Dlatego pilnujemy pokrycia
// KAZDEJ wartosci unii w obu jezykach.
import { describe, expect, it } from "vitest";
import { eventMeetingsEn, eventMeetingsPl } from "@/lib/i18n-event-meetings";
import { DIRECTORY_BLOCKS, directoryBlockKey } from "@/lib/events/meetingDirectory";
import { MEETING_ERROR_KEYS } from "@/lib/events/meetingsErrors";
import { MEETING_STATUSES } from "@/lib/events/meetingsApi";

function keyPaths(obj: Record<string, unknown>, prefix = ""): string[] {
  const out: string[] = [];
  for (const [key, value] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === "object" && !Array.isArray(value)) {
      out.push(...keyPaths(value as Record<string, unknown>, path));
    } else {
      out.push(path);
    }
  }
  return out;
}

function read(bundle: Record<string, unknown>, path: string): unknown {
  return path
    .split(".")
    .reduce<unknown>(
      (acc, part) =>
        acc && typeof acc === "object" ? (acc as Record<string, unknown>)[part] : undefined,
      bundle,
    );
}

describe("i18n eventMeetings (PL/EN)", () => {
  it("oba jezyki maja ten sam zbior kluczy", () => {
    const pl = keyPaths(eventMeetingsPl).sort();
    const en = keyPaths(eventMeetingsEn).sort();
    expect({
      onlyPl: pl.filter((k) => !en.includes(k)),
      onlyEn: en.filter((k) => !pl.includes(k)),
    }).toEqual({ onlyPl: [], onlyEn: [] });
  });

  it("zaden ciag nie jest pusty", () => {
    for (const bundle of [eventMeetingsPl, eventMeetingsEn]) {
      const empties = keyPaths(bundle).filter((path) => {
        const value = read(bundle, path);
        return typeof value !== "string" || value.trim().length === 0;
      });
      expect(empties).toEqual([]);
    }
  });

  it("kazdy klucz bledu z kontraktu bazy ma zdanie w obu jezykach", () => {
    for (const key of MEETING_ERROR_KEYS) {
      expect(read(eventMeetingsPl, `eventMeetings.errors.${key}`)).toBeTypeOf("string");
      expect(read(eventMeetingsEn, `eventMeetings.errors.${key}`)).toBeTypeOf("string");
    }
  });

  it("kazdy powod braku katalogu ma WLASNE zdanie w obu jezykach", () => {
    // Powod dopisany do `DIRECTORY_BLOCKS` bez zdania pokazalby uczestnikowi
    // nazwe klucza zamiast listy. Zdania sa rozne, bo rozny jest nastepny krok.
    for (const bundle of [eventMeetingsPl, eventMeetingsEn]) {
      const sentences = DIRECTORY_BLOCKS.map((block) => read(bundle, directoryBlockKey(block)));
      for (const [index, sentence] of sentences.entries()) {
        expect(sentence, DIRECTORY_BLOCKS[index]).toBeTypeOf("string");
      }
      expect(new Set(sentences).size).toBe(DIRECTORY_BLOCKS.length);
    }
  });

  it("slownik uczestnika nie mowi o zablokowaniu osoby - baza odpowiada wtedy brakiem okna", () => {
    // Odmowa przy blokadzie jest celowo ta sama, co przy braku dostepnosci. Zdanie
    // o blokadzie gdziekolwiek w slowniku zdradzaloby, kto kogo zablokowal.
    const sentences = [eventMeetingsPl, eventMeetingsEn].flatMap((bundle) =>
      keyPaths(bundle).map((path) => String(read(bundle, path))),
    );
    expect(sentences.filter((text) => /zablokow|\bblock(ed|s)?\b/i.test(text))).toEqual([]);
  });

  it("kazdy stan spotkania ma etykiete w obu jezykach", () => {
    for (const status of [...MEETING_STATUSES, "pending", "expired", "all"]) {
      expect(read(eventMeetingsPl, `eventMeetings.status.${status}`)).toBeTypeOf("string");
      expect(read(eventMeetingsEn, `eventMeetings.status.${status}`)).toBeTypeOf("string");
    }
  });
});
