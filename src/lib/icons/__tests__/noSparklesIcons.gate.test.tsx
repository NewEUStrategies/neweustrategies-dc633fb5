// BRAMKA: ikon „sparkles" nie ma w serwisie (decyzja właściciela, 25.12.2026).
// Kod ich nie importuje, wybieraki nie podpowiadają, a nazwa zapisana wcześniej
// w treści, menu albo powiadomieniu rysuje się jako gwiazdka.
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { BLOCK_ICONS } from "@/components/blocks/blockIcons";
import { ICON_OPTIONS } from "@/lib/admin/pricingDrafts";
import { KEY_TAKEAWAYS_ICON_CHOICES } from "@/lib/keyTakeaways/panelRules";
import { CURATED_ICON_NAMES } from "../curatedIconNames";
import { DynamicIcon } from "../DynamicIcon";
import iconNames from "../iconNames.generated.json";
import { isRetiredIconName } from "../retiredIconNames";

const SOURCES = import.meta.glob(
  [
    "/src/**/*.{ts,tsx}",
    "!/src/**/__tests__/**",
    "!/src/lib/icons/chunks/**",
    "!/src/lib/icons/lucideIconNodes.generated.ts",
  ],
  { query: "?raw", import: "default", eager: true },
) as Record<string, string>;

/** Komponent z rodziny albo jej nazwa jako cały napis (`icon: "sparkles"`). */
const USE = /\b(?:\w*Sparkles?|Wand2)\b|["'`](?:[a-z]+-)?(?:sparkles?|wand-2)["'`]/;

describe("ikony sparkles", () => {
  it("nie występują w kodzie serwisu", () => {
    const files = Object.entries(SOURCES);
    expect(files.length).toBeGreaterThan(1000);
    expect(files.filter(([, code]) => USE.test(code)).map(([path]) => path)).toEqual([]);
  });

  it("nie ma ich na listach wyboru", () => {
    const offered = [
      ...CURATED_ICON_NAMES,
      ...ICON_OPTIONS,
      ...KEY_TAKEAWAYS_ICON_CHOICES,
      ...Object.keys(BLOCK_ICONS),
    ];
    expect(offered.filter(isRetiredIconName)).toEqual([]);
  });

  it("rodzina obejmuje każdą taką ikonę katalogu i nic poza nią", () => {
    expect((iconNames as string[]).filter(isRetiredIconName).sort()).toEqual(
      (iconNames as string[]).filter((n) => /sparkle|^stars$|^wand-2$/.test(n)).sort(),
    );
    expect(["star", "wand", "zap", "Star"].filter(isRetiredIconName)).toEqual([]);
  });

  it.each(["sparkles", "Sparkles", "wand-sparkles", "wand-2", "Wand2", "stars"])(
    "zapisana nazwa %s rysuje gwiazdkę, także w menu",
    (name) => {
      const star = renderToStaticMarkup(<DynamicIcon name="star" />);
      expect(renderToStaticMarkup(<DynamicIcon name={name} />)).toBe(star);
      expect(renderToStaticMarkup(<DynamicIcon name={name} allowFull={false} />)).toBe(star);
    },
  );
});
