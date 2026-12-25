// Rejestr „Nie powtarzaj wpisów”: właściciel zastępuje swoje zgłoszenie, nigdy
// nie wyklucza sam siebie, a o tym, kto jest „wcześniej”, decyduje dokument.
import { describe, it, expect } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import type { BuilderDocument } from "@/lib/builder/types";
import {
  UsedPostIdsProvider,
  createUsedPostIdsRegistry,
  documentWidgetIds,
  usePagePosts,
  usePublishShownPosts,
} from "@/lib/builder/usedPostIds";
import { column, section, wgt } from "@/test/builder/canvasHarness";

describe("rejestr pokazanych wpisów", () => {
  it("nowe zgłoszenie zastępuje poprzednie, a własne wpisy nie wracają do właściciela", () => {
    const registry = createUsedPostIdsRegistry();
    registry.setOrder(["a", "b"]);
    registry.publish("a", ["p1", "", "p2"]);
    expect(registry.shownBefore("a")).toBe("");
    expect(registry.shownBefore("b")).toBe("p1,p2");
    registry.publish("a", ["p3"]);
    expect(registry.shownBefore("b")).toBe("p3");
    registry.release("a");
    expect(registry.shownBefore("b")).toBe("");
  });

  it("wcześniej znaczy: wyżej w dokumencie, a nie: szybciej wczytany", () => {
    const registry = createUsedPostIdsRegistry();
    registry.setOrder(["a", "b"]);
    registry.publish("b", ["p1"]);
    registry.publish("a", ["p1"]);
    expect(registry.shownBefore("a")).toBe("");
    expect(registry.shownBefore("b")).toBe("p1");
    registry.setOrder(["b", "a"]);
    expect(registry.shownBefore("a")).toBe("p1");
    expect(registry.shownBefore("b")).toBe("");
  });

  it("bez kolejności dokumentu rozstrzyga kolejność zgłoszeń", () => {
    const registry = createUsedPostIdsRegistry();
    registry.publish("a", ["p1"]);
    registry.publish("b", ["p2"]);
    expect(registry.shownBefore("a")).toBe("");
    expect(registry.shownBefore("b")).toBe("p1");
    expect(registry.shownBefore("nowy")).toBe("p1,p2");
  });

  it("kolejność dokumentu obejmuje kolumny sekcji wewnętrznych", () => {
    const doc: BuilderDocument = {
      version: 1,
      sections: [
        section("s1", [
          column("c1", [wgt("w1")]),
          {
            id: "i1",
            kind: "inner-section",
            columns: [column("c2", [wgt("w2"), wgt("w3")])],
          } as BuilderDocument["sections"][number]["children"][number],
        ]),
        section("s2", [column("c3", [wgt("w4")])]),
      ],
    };
    expect(documentWidgetIds(doc)).toEqual(["w1", "w2", "w3", "w4"]);
  });
});

describe("usePagePosts", () => {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <UsedPostIdsProvider>{children}</UsedPostIdsProvider>
  );
  const rows = [{ id: "p1" }, { id: "p2" }, { id: "p3" }];

  it("reaguje na zmianę listy wcześniejszego widgetu", () => {
    const { result, rerender } = renderHook(
      ({ earlier }: { earlier: string[] }) => {
        usePublishShownPosts("a", earlier);
        return usePagePosts({ widgetId: "b", rows, limit: 2, unique: true });
      },
      { wrapper, initialProps: { earlier: ["p1"] } },
    );
    expect(result.current.map((r) => r.id)).toEqual(["p2", "p3"]);
    act(() => rerender({ earlier: ["p2"] }));
    expect(result.current.map((r) => r.id)).toEqual(["p1", "p3"]);
  });

  it("bez dostawcy (podgląd w panelu) pokazuje wiersze bez wykluczeń", () => {
    const { result } = renderHook(() =>
      usePagePosts({ widgetId: "b", rows, limit: 2, unique: true }),
    );
    expect(result.current.map((r) => r.id)).toEqual(["p1", "p2"]);
  });
});
