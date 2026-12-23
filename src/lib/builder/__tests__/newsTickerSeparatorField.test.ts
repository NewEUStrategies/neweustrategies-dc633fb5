// Pole „Separator” ma sens tylko tam, gdzie wpisy stoją obok siebie. W układzie
// pionowym (domyślnym) widać jeden wpis naraz i ustawienie niczego nie zmieniało.
import { describe, it, expect } from "vitest";
import { WIDGET_SCHEMAS } from "@/lib/builder/schemas";

describe("pasek wiadomości: pole separatora", () => {
  const field = WIDGET_SCHEMAS["news-ticker"]?.find((f) => f.key === "separator");
  it.each([
    [{}, false],
    [{ direction: "vertical" }, false],
    [{ direction: "horizontal" }, true],
  ])("%o -> widoczne: %s", (content, visible) => {
    expect(field?.visibleWhen?.(content)).toBe(visible);
  });
});
