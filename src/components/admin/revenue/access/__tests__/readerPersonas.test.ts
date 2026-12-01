// `readerPersonas` - czysty zarys decyzji serwera dla symulatora czytelnika.
//
// CO TEN PLIK DOWODZI (hasło otwiera WYŁĄCZNIE hasło, jak `has_content_access`):
//   1. Żadna z pięciu person - także subskrybent najwyższej warstwy - nie
//      przechodzi przez bramkę hasła, niezależnie od progu rangi w regule.
//   2. Scenariusze z inwentarza normalizują hasło do progu 0: ranga zostawiona
//      w regule po poprzednim trybie nie tworzy fałszywego „hasło · ranga N",
//      a reguła podglądu nie niesie progu.
//   3. Pozostałe tryby zachowują próg (ranga dalej decyduje o treści płatnej
//      i dla zalogowanych).
import { describe, expect, it } from "vitest";

import type { PaywallViewer } from "@/lib/access/paywallOffer";
import type { AccessInventoryDto } from "@/lib/revenue/access/dto";
import { ACCESS_INVENTORY, clone } from "../../overview/__tests__/hubFixtures";
import {
  READER_PERSONAS,
  personaHasAccess,
  previewRule,
  readerScenarios,
  type ReaderPersona,
  type ReaderScenario,
} from "../readerPersonas";

const inventory = () => clone(ACCESS_INVENTORY) as AccessInventoryDto;

/** Każda persona z rangą, która w trybie płatnym otworzyłaby treść z progiem 2. */
const VIEWERS: Readonly<Record<ReaderPersona, PaywallViewer>> = {
  guest: { signedIn: false, tierRank: 0 },
  signedIn: { signedIn: true, tierRank: 0 },
  lowerRank: { signedIn: true, tierRank: 1, tierKey: "plus" },
  subscriber: { signedIn: true, tierRank: 99, tierKey: "top" },
  orgMember: { signedIn: true, tierRank: 2, tierKey: "pro", org: { name: "Fundacja X" } },
};

describe("personaHasAccess - hasło", () => {
  it.each([0, 2])("próg %i: żadna persona nie przechodzi przez hasło", (minTierRank) => {
    const scenario: ReaderScenario = {
      id: `password:${minTierRank}`,
      mode: "password",
      minTierRank,
    };
    for (const persona of READER_PERSONAS) {
      expect(personaHasAccess(VIEWERS[persona], scenario), persona).toBe(false);
    }
  });

  it("ta sama persona z rangą przechodzi przez próg w trybie płatnym (kontrola fikstury)", () => {
    const paid: ReaderScenario = { id: "paid:2", mode: "paid", minTierRank: 2 };
    expect(personaHasAccess(VIEWERS.subscriber, paid)).toBe(true);
    expect(personaHasAccess(VIEWERS.lowerRank, paid)).toBe(false);
  });
});

describe("readerScenarios - hasło bez progu", () => {
  it("wiersze hasła ze starym progiem dają JEDEN scenariusz z progiem 0", () => {
    const stale = inventory();
    stale.rows = [
      ...stale.rows,
      { entityType: "post", mode: "password", minTierRank: 2, meteringPolicy: "metered", count: 4 },
      { entityType: "page", mode: "password", minTierRank: 5, meteringPolicy: "inherit", count: 1 },
    ];
    expect(readerScenarios(stale)).toEqual([
      { id: "paid:0", mode: "paid", minTierRank: 0 },
      { id: "members:2", mode: "members", minTierRank: 2 },
      { id: "password:0", mode: "password", minTierRank: 0 },
    ]);
  });

  it("sam wiersz hasła z progiem: scenariusz i reguła podglądu bez progu", () => {
    const only = inventory();
    only.rows = [
      { entityType: "media", mode: "password", minTierRank: 3, meteringPolicy: "exempt", count: 2 },
    ];
    const [scenario] = readerScenarios(only);
    expect(scenario).toEqual({ id: "password:0", mode: "password", minTierRank: 0 });
    expect(previewRule(scenario!, "Zajawka")).toMatchObject({
      mode: "password",
      min_tier_rank: 0,
      plan_ids: [],
      has_password: true,
    });
  });
});
