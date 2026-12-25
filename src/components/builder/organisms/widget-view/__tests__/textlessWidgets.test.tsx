// `TEXTLESS_WIDGETS` decyduje, w których widgetach panel nie pokazuje sekcji
// „Typografia”. Wpis jest prawdziwy tylko wtedy, gdy strona nie rysuje w widgecie
// żadnego napisu - także przy wypełnionych wszystkich polach tekstowych.
import "@/test/i18nReal";
import { cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WidgetView } from "@/components/builder/organisms/WidgetView";
import { makeWidget } from "@/lib/builder/registry";
import { WIDGET_SCHEMAS } from "@/lib/builder/schemas";
import { TEXTLESS_WIDGETS } from "@/lib/builder/textlessWidgets";
import type { Json, WidgetType } from "@/lib/builder/types";
import { renderWithQueryClient } from "@/test/renderWithQueryClient";

vi.mock(
  "@/components/builder/organisms/widget-view/lazyWidgets",
  () => import("@/test/eagerWidgetChunks"),
);
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

afterEach(cleanup);

/** Każde pole tekstowe wypełnione, adresy wskazują prawdziwy plik. */
function filled(type: WidgetType) {
  const node = makeWidget(type);
  const content: Record<string, Json> = { ...node.content };
  for (const field of WIDGET_SCHEMAS[type] ?? []) {
    if (field.type === "i18nText") content[`${field.key}_pl`] = `Napis ${field.key}`;
    if (field.type === "text") content[field.key] = `Napis ${field.key}`;
    if (field.type === "url") content[field.key] = "https://example.com/film.mp4";
    if (field.type === "bool") content[field.key] = true;
  }
  return { ...node, content };
}

const drawn = (type: WidgetType) =>
  renderWithQueryClient(<WidgetView node={filled(type)} lang="pl" device="desktop" />).container;

describe("widgety bez napisów", () => {
  it.each([...TEXTLESS_WIDGETS])("%s nie rysuje na stronie żadnego tekstu", (type) => {
    const container = drawn(type);
    expect(container.firstElementChild).not.toBeNull();
    expect(container.textContent?.trim()).toBe("");
  });

  it("ten sam przejazd widzi napis tam, gdzie widget go rysuje", () => {
    expect(drawn("heading").textContent).toContain("Napis text");
  });
});
