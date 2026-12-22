// Dolna granica pisma w klubach.
//
// Moduł klubów sprowadza `text-[10px]`, `text-[11px]` i `text-xs` do jednego
// tokenu, więc o czytelności rozstrzyga JEDNA reguła w `src/styles.css`, a nie
// klasy w komponentach. Skasowana albo przeniesiona przed regułę wspólną
// (ta sama specyficzność) po cichu przywraca 11 px - w kodzie komponentów nie
// widać wtedy żadnej różnicy, dlatego pilnuje tego test.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(resolve(process.cwd(), "src/styles.css"), "utf8");

const CLUB_RULE = /^\[data-club-typography\]\[data-club-typography\] \{([^}]*)\}/m;

describe("Pismo w klubach ma dolną granicę", () => {
  it("podpisy nie schodzą poniżej 12 px, treść poniżej 14 px", () => {
    const body = CLUB_RULE.exec(css)?.[1] ?? "";
    expect(body).toMatch(/--tt-fs-xs:\s*max\(12px,/);
    expect(body).toMatch(/--tt-fs-sm:\s*max\(14px,/);
    // Panel motywu nadal może pismo POWIĘKSZYĆ.
    expect(body.match(/var\(--fs-small,/g)).toHaveLength(2);
  });

  it("reguła klubowa stoi PO wspólnej, bo mają tę samą specyficzność", () => {
    const clubAt = css.search(CLUB_RULE);
    const sharedAt = css.lastIndexOf("--tt-fs-xs:", clubAt);
    expect(clubAt).toBeGreaterThan(-1);
    expect(sharedAt).toBeGreaterThan(-1);
    // Po regule klubowej nikt już tych tokenów nie ustawia na nowo.
    const afterRule = css.slice(clubAt).replace(CLUB_RULE, "");
    expect(afterRule).not.toMatch(/--tt-fs-(xs|sm):/);
  });
});
