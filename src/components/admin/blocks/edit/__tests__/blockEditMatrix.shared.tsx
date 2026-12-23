// Zaplecze testów edytorów bloków: granice aplikacji i montaż edytora tak, jak
// robi to kanwa. Import tego modułu stoi w teście PIERWSZY - niesie `vi.mock`.
// i18n jest prawdziwe, więc brak klucza w słowniku oblewa test.
import type { ReactNode } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { afterAll, beforeAll, vi } from "vitest";

import { renderWithQueryClient } from "@/test/renderWithQueryClient";
import type { Block } from "@/lib/blocks/types";
import { BlockTreeProvider, type BlockTreeContextValue } from "../../BlockEditorContext";
import type { BlockEditorProps } from "../textEditing";

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

// Radix pod happy-dom nie rozwija listy. Atrapa rysuje natywny `<select>`, więc
// widać pełną dziedzinę pola i wartość, której w niej nie ma.
vi.mock("@/components/ui/select", async () => {
  const React = await import("react");
  const { radixSelectStub } = await import("@/test/reactStubs");
  return radixSelectStub(React);
});
vi.mock("@/components/ui/switch", async () => {
  const React = await import("react");
  const { radixSwitchStub } = await import("@/test/reactStubs");
  return radixSwitchStub(React);
});

// `<Link>` bez `RouterProvider` rzuca, a kieruje do niego m.in. edytor relacji.
vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  Link: (await import("@/test/routerLinkStub")).RouterLinkStub,
}));

vi.mock("@/integrations/supabase/client", async () => {
  const { supabaseFromStub, ok } = await import("@/test/supabaseChain");
  const stub = supabaseFromStub();
  for (const table of ["polls", "profiles", "posts", "media", "experts"]) {
    stub.setResponse(table, ok([]));
  }
  return { supabase: stub };
});

// `MediaPickerDialog` wymaga najemcy z sesji i bez niej rzuca.
vi.mock("@/hooks/useAuth", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...actual,
    useRequiredTenant: () => "tenant-test",
    useCurrentTenantId: () => "tenant-test",
  };
});

// Edytor mapy dociąga geometrię z `public/geo/*.json`.
const realFetch = globalThis.fetch;
beforeAll(() => {
  globalThis.fetch = (() =>
    Promise.resolve({
      ok: true,
      status: 200,
      json: () => Promise.resolve({ type: "FeatureCollection", features: [] }),
    })) as unknown as typeof fetch;
});
afterAll(() => {
  globalThis.fetch = realFetch;
});

export type BlockEditor = (props: BlockEditorProps) => ReactNode;

const NOOP = () => undefined;
const FALSE = () => false;

/** Kontener pyta o działania na blokach, których ten przejazd nie sprawdza. */
const TREE: BlockTreeContextValue = {
  ops: {
    insert: NOOP,
    replace: NOOP,
    replaceWith: NOOP,
    replaceMany: NOOP,
    deleteEmpty: NOOP,
    mergeWithPrevious: FALSE,
    focusNeighbor: FALSE,
    move: NOOP,
    reorder: NOOP,
    duplicate: NOOP,
    toggleHidden: NOOP,
    remove: NOOP,
  },
  transforms: { options: () => [], apply: NOOP },
  actions: () => [],
  onRowSelect: NOOP,
  onSelectAll: NOOP,
  onExtendSelection: FALSE,
};

/**
 * Montuje edytor jak kanwa. `changes` zbiera każdy zapis bloku, a `show` podaje
 * temu samemu edytorowi nową treść - własny zapis albo cofnięcie.
 */
export function renderEditor(Editor: BlockEditor, block: Block) {
  const changes: Block[] = [];
  const canvas = (current: Block) => (
    <BlockTreeProvider value={TREE} activeId={null}>
      <Editor
        block={current}
        isActive
        onChange={(next) => changes.push(next)}
        onTransform={NOOP}
        onInsertAfter={NOOP}
        onDeleteEmpty={NOOP}
        onMergeWithPrevious={FALSE}
        onFocusPrevious={FALSE}
        onFocusNext={FALSE}
        onSelectAllBlocks={NOOP}
        onExtendBlockSelection={FALSE}
      />
    </BlockTreeProvider>
  );
  const { rerender, queryClient, ...view } = renderWithQueryClient(canvas(block));
  const show = (next: Block) =>
    rerender(<QueryClientProvider client={queryClient}>{canvas(next)}</QueryClientProvider>);
  return { ...view, queryClient, changes, show };
}
