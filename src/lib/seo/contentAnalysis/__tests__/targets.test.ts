import { describe, expect, it } from "vitest";
import {
  EMPTY_TARGETS,
  parseSynonyms,
  rowFromTargets,
  SYNONYMS_MAX,
  targetsFromRow,
} from "../targets";

describe("cel treści", () => {
  it("synonimy: separatory, puste pozycje, powtórzenia i limit", () => {
    expect(parseSynonyms(" plan UE,, plan ue ; armia\nwojsko ")).toEqual([
      "plan UE",
      "armia",
      "wojsko",
    ]);
    const many = Array.from({ length: SYNONYMS_MAX + 5 }, (_, i) => `s${i}`).join(",");
    expect(parseSynonyms(many)).toHaveLength(SYNONYMS_MAX);
  });

  it("nieznany etap z bazy nie trafia do silnika", () => {
    const row = {
      keyphrase_pl: null,
      keyphrase_en: "defence",
      synonyms_pl: [],
      synonyms_en: ["army"],
      funnel_stage: "loyalty",
      search_intent: "commercial",
      pillar: true,
    };
    expect(targetsFromRow(row)).toEqual({
      keyphrase: { pl: "", en: "defence" },
      synonyms: { pl: [], en: ["army"] },
      stage: null,
      intent: "commercial",
      pillar: true,
    });
    expect(targetsFromRow(null)).toEqual(EMPTY_TARGETS);
  });

  it("wiersz zapisu nie niesie najemcy ani autora - ustala je baza", () => {
    const row = rowFromTargets({ kind: "page", id: "x" }, EMPTY_TARGETS);
    expect(row).not.toHaveProperty("tenant_id");
    expect(row).not.toHaveProperty("updated_by");
    expect(row.keyphrase_pl).toBeNull();
  });
});
