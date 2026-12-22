// Słownik własnej widoczności na listach wydarzenia: parytet PL/EN, zgodność ze
// zdaniami o tej samej zgodzie w profilu i zdania, które muszą być prawdą.
//
// To są zdania o ZGODZIE NA CAŁY SERWIS, pokazane przed kliknięciem. Brak klucza
// w jednym języku zostawiłby uczestnika z nazwą techniczną w miejscu skutku.
import { describe, expect, it, vi } from "vitest";

import i18n from "@/lib/i18n";
import {
  accountVisibilityEn,
  accountVisibilityPl,
  ensureI18n,
} from "@/lib/i18n-account-visibility";
import { chatEn, chatPl } from "@/lib/i18n-chat";
import { eventFrontEn, eventFrontPl } from "@/lib/i18n-event-front";
import { eventMeetingsEn, eventMeetingsPl } from "@/lib/i18n-event-meetings";

function leaves(tree: object, prefix = ""): [string, unknown][] {
  return Object.entries(tree).flatMap(([key, value]) => {
    const path = prefix === "" ? key : `${prefix}.${key}`;
    return typeof value === "object" && value !== null
      ? leaves(value as object, path)
      : [[path, value] as [string, unknown]];
  });
}

describe("i18n accountVisibility (PL/EN)", () => {
  it("oba języki mają ten sam zbiór kluczy i żaden napis nie jest pusty", () => {
    const pl = leaves(accountVisibilityPl);
    const en = leaves(accountVisibilityEn);
    expect(pl.map(([path]) => path).sort()).toEqual(en.map(([path]) => path).sort());
    for (const [path, value] of [...pl, ...en]) {
      expect(typeof value === "string" && value.trim() !== "", path).toBe(true);
    }
  });

  it("rejestruje się przy imporcie, a ponowne wywołanie nie scala słownika drugi raz", () => {
    expect(i18n.getResource("pl", "translation", "accountVisibility.turnOn")).toBe(
      accountVisibilityPl.accountVisibility.turnOn,
    );
    expect(i18n.getResource("en", "translation", "accountVisibility.turnOn")).toBe(
      accountVisibilityEn.accountVisibility.turnOn,
    );
    const add = vi.spyOn(i18n, "addResourceBundle");
    ensureI18n();
    expect(add).not.toHaveBeenCalled();
    add.mockRestore();
  });

  it.each([
    ["pl", accountVisibilityPl, chatPl],
    ["en", accountVisibilityEn, chatEn],
  ] as const)(
    "po %s ustawienie w profilu powtarza KAŻDY skutek z karty słowo w słowo",
    (_lang, card, chat) => {
      // Ta sama kolumna, dwa ekrany. Rozjazd znaczyłby zgodę na co innego, niż
      // działa. Wielkość liter pomijamy: w profilu zdanie zaczyna się wcześniej.
      const hint = chat.profilePrivacy.discoverableHint.toLowerCase();
      for (const sentence of Object.values(card.accountVisibility.effects)) {
        expect(hint).toContain(sentence.toLowerCase());
      }
    },
  );

  it.each([
    [
      "pl",
      accountVisibilityPl.accountVisibility.effects,
      {
        // `get_member_profile` oddaje też opis, lokalizację i linki.
        search: [/Zalogowani użytkownicy/, /wyszukiwarce osób/, /opis, lokalizację i linki/],
        // `connection_request` wymaga widocznego konta, rozmowa 1-1 - przyjętego zaproszenia.
        contact: [/zaprosić Cię do sieci kontaktów/, /dopiero, gdy przyjmiesz zaproszenie/],
        // `event_people` jest jedno na konto, więc udostępnienie z jednego wydarzenia
        // działa na wszystkich - po włączeniu widoczności dane wychodzą od razu.
        events: [
          /listach uczestników wydarzeń/,
          /e-mail lub telefon, zobaczą je/,
          /zaprosić Cię na spotkanie/,
        ],
        // `policy_item_followers` pokazuje obserwujących dossier; obserwowania
        // tematów z preferencji nie widzi nikt, więc słowo „tematy" byłoby nieprawdą.
        // `get_contributor_leaderboard` oddaje punkty z podziałem na źródła.
        communities: [
          /kluby, do których należysz/,
          /dossier, które obserwujesz/,
          /tablicy kontrybutorów razem z ich źródłami/,
        ],
      },
    ],
    [
      "en",
      accountVisibilityEn.accountVisibility.effects,
      {
        search: [/Signed-in users/, /people search/, /bio, location and links/],
        contact: [/invite you to their contact network/, /only after you accept/],
        events: [
          /attendee lists of the events/,
          /e-mail or phone with attendees, they will see it/,
          /invite you to a meeting/,
        ],
        communities: [
          /clubs you belong to/,
          /dossiers you follow/,
          /contributor board together with their sources/,
        ],
      },
    ],
  ] as const)(
    "po %s karta wymienia to, co przełącznik naprawdę otwiera",
    (_lang, effects, tresc) => {
      expect(Object.keys(effects).sort()).toEqual(Object.keys(tresc).sort());
      for (const [key, sentence] of Object.entries(effects)) {
        for (const pattern of tresc[key as keyof typeof tresc]) {
          expect(sentence, key).toMatch(pattern);
        }
      }
    },
  );

  it.each([
    ["pl", accountVisibilityPl.accountVisibility.effects.contact, chatPl.people],
    ["en", accountVisibilityEn.accountVisibility.effects.contact, chatEn.people],
  ] as const)(
    "po %s baner w katalogu osób nie obiecuje rozmowy z obcymi",
    (_lang, contact, people) => {
      // Rozmowę 1-1 otwiera dopiero przyjęte zaproszenie do sieci - baner ma to
      // powiedzieć tak samo jak karta, w obu położeniach przełącznika.
      const czat = contact.split(". ")[1];
      expect(people.discoverBannerBody).toContain(czat);
      expect(people.discoverBannerOnBody).toContain(czat);
      for (const text of [people.discoverBannerBody, people.discoverBannerOnBody]) {
        expect(text).not.toMatch(/napisać do Ciebie|message you/);
      }
    },
  );

  it.each([
    [
      "pl",
      chatPl.people,
      ["w całym serwisie", "listach uczestników", "giełdzie", "klubach", "dossier", "tablicy"],
    ],
    [
      "en",
      chatEn.people,
      ["whole site", "attendee lists", "meeting exchange", "clubs", "dossiers", "board"],
    ],
  ] as const)(
    "po %s baner w katalogu osób mówi, gdzie jeszcze widać konto",
    (_l, people, where) => {
      // To trzeci przełącznik TEJ SAMEJ zgody. Sama wyszukiwarka w opisie znaczyłaby
      // zgodę węższą niż to, co się włącza.
      for (const text of [people.discoverBannerBody, people.discoverBannerOnBody]) {
        for (const place of where) expect(text).toContain(place);
      }
    },
  );

  it("nazwa przełącznika w profilu nie zawęża zgody do wyszukiwarki", () => {
    expect(chatPl.profilePrivacy.discoverableLabel).not.toMatch(/wyszukiwar/);
    expect(chatEn.profilePrivacy.discoverableLabel).not.toMatch(/search/);
  });

  it("konto z innego serwisu dostaje wyjaśnienie bez obietnicy, że coś się tu włączy", () => {
    const { elsewhere: pl } = accountVisibilityPl.accountVisibility;
    const { elsewhere: en } = accountVisibilityEn.accountVisibility;
    expect(pl.title).toMatch(/należy do innego serwisu/);
    expect(en.title).toMatch(/belongs to another site/);
    expect(`${pl.title} ${pl.body}`).not.toMatch(/ukryte|włącz/i);
    expect(`${en.title} ${en.body}`).not.toMatch(/hidden|turn on/i);
  });
});

describe("podpis własnej widoczności na liście uczestników", () => {
  it("nie obiecuje, że e-mail i telefon nigdy nie wyjdą - mówi, od czego to zależy", () => {
    // `event_attendees` oddaje oba, gdy uczestnik włączył ich udostępnianie
    // (`event_people.email_visible` / `phone_visible`).
    expect(eventFrontPl.eventFront.attendees.listedHint).toMatch(
      /e-mail i telefon tylko wtedy, gdy udostępnisz je/,
    );
    expect(eventFrontEn.eventFront.attendees.listedHint).toMatch(
      /e-mail and phone only if you share them/,
    );
    expect(eventFrontPl.eventFront.attendees.listedHint).not.toMatch(/nigdy/i);
    expect(eventFrontEn.eventFront.attendees.listedHint).not.toMatch(/never/i);
  });

  it.each([
    ["lista uczestników, pl", eventFrontPl.eventFront.attendees],
    ["lista uczestników, en", eventFrontEn.eventFront.attendees],
    ["giełda spotkań, pl", eventMeetingsPl.eventMeetings.participant.directory],
    ["giełda spotkań, en", eventMeetingsEn.eventMeetings.participant.directory],
  ] as const)("%s: podpis przełącznika jest prawdą w obu położeniach", (_ekran, copy) => {
    // „Jesteś widoczny" obok wyłączonego przełącznika mówiło ukrytej osobie, że
    // jest na liście. O stanie mówi osobne słowo, bez rodzaju gramatycznego osoby.
    expect(copy.listedLabel).toMatch(/^(Widoczność|Visibility) /);
    expect(["Włączona", "On"]).toContain(copy.listedOn);
    expect(["Wyłączona", "Off"]).toContain(copy.listedOff);
  });
});

describe("Chatham House na liście uczestników", () => {
  it.each([
    ["pl", eventFrontPl.eventFront.attendees],
    ["en", eventFrontEn.eventFront.attendees],
  ] as const)(
    "po %s: liczba nie udaje całej sali, a przełącznik nie obiecuje nazwiska",
    (lang, copy) => {
      // `event_attendees` liczy tylko widoczne konta bez wypisania się, także przy
      // Chatham House - zero przy trzech zapisanych jest poprawną odpowiedzią.
      const pl = lang === "pl";
      expect(copy.chathamBody).toMatch(
        pl ? /widocznym kontem, które nie ukryły się/ : /visible account who have not hidden/,
      );
      expect(copy.chathamBody).not.toMatch(pl ? /ilu was będzie/ : /how many of you/);
      expect(copy.groupsHeading).toMatch(pl ? /^Widoczni uczestnicy/ : /^Visible attendees/);
      // Nazwiska widzi organizator i osoba, z którą umówiono spotkanie - obietnica
      // „nikomu" byłaby nieprawdą, a stoi obok przełącznika prywatności.
      for (const text of [copy.chathamBody, copy.listedHintChatham]) {
        expect(text).toMatch(pl ? /ie widzą listy nazwisk/ : /not see a list of names/);
        expect(text).not.toMatch(pl ? /nikomu/ : /anyone/);
      }
      // Podpis przełącznika nie może obok tego zdania mówić, że uczestnicy widzą
      // wizytówkę.
      expect(copy.listedHintChatham).not.toBe(copy.listedHint);
      expect(copy.listedHintChatham).toMatch(
        pl ? /tylko o tym, czy liczymy Cię/ : /only decides whether we count you/,
      );
    },
  );
});
