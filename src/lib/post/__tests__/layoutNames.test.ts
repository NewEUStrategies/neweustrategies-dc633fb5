// Nazwy układów wpisu stały w kodzie po polsku, także w angielskim panelu.
import { describe, expect, it } from "vitest";
import "@/lib/i18n-admin-layouts";
import { layoutNameKey } from "@/lib/post/layoutPanelRules";
import { AUDIO_LAYOUTS, GALLERY_LAYOUTS, STANDARD_LAYOUTS, VIDEO_LAYOUTS } from "@/lib/postLayouts";
import { realT } from "@/test/i18nReal";

describe("nazwy układów wpisu", () => {
  it.each(["pl", "en"] as const)("każdy układ ma własną nazwę (%s)", (lang) => {
    const t = realT(lang);
    const names = STANDARD_LAYOUTS.map((preset) => t(layoutNameKey(preset.id)));
    expect(new Set(names).size).toBe(STANDARD_LAYOUTS.length);
    for (const preset of [
      ...STANDARD_LAYOUTS,
      ...VIDEO_LAYOUTS,
      ...AUDIO_LAYOUTS,
      ...GALLERY_LAYOUTS,
    ])
      expect(t(layoutNameKey(preset.id))).not.toContain("layoutNames");
  });

  it("nazwa idzie za językiem panelu, a wideo, audio i galeria dzielą ją z wpisem", () => {
    expect(realT("pl")(layoutNameKey("layout-3"))).toBe("Układ 3 - z paskiem bocznym");
    expect(realT("en")(layoutNameKey("layout-3"))).toBe("Layout 3 - with sidebar");
    expect(layoutNameKey("video-3")).toBe(layoutNameKey("layout-3"));
  });
});
