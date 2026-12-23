// Cały edytor bloków z rodzicem, który jak formularz wpisu oddaje mu to, co
// ostatnio dostał.
import { useState, type ComponentProps } from "react";
import { act, screen, within } from "@testing-library/react";
import { PostBlockEditor } from "@/components/admin/blocks/PostBlockEditor";
import type { Block, LocalizedBlocks } from "@/lib/blocks/types";
import "@/lib/i18n-admin-core";
import { outline } from "./blockCanvas";
import { realT } from "./i18nReal";
import { renderWithQueryClient } from "./renderWithQueryClient";

const t = realT("pl");

type EditorProps = Omit<ComponentProps<typeof PostBlockEditor>, "value" | "onChange">;

export const localized = (pl: Block[], en: Block[] = []): LocalizedBlocks => ({
  pl: { version: 1, blocks: pl },
  en: { version: 1, blocks: en },
});

export function mountEditor(start: LocalizedBlocks | null, props: Partial<EditorProps> = {}) {
  const writes: LocalizedBlocks[] = [];
  let current = start;
  let set: (next: LocalizedBlocks | null) => void = () => {};
  function Parent() {
    const [value, setValue] = useState(start);
    current = value;
    set = setValue;
    return (
      <PostBlockEditor
        documentPane={<p>Ustawienia wpisu</p>}
        {...props}
        value={value}
        onChange={(next) => {
          writes.push(next);
          setValue(next);
        }}
      />
    );
  }
  renderWithQueryClient(<Parent />);
  return {
    writes,
    get value() {
      return current ?? localized([]);
    },
    /** Układ polskiej wersji, jak w `outline`. */
    get outline() {
      return outline(current?.pl.blocks ?? []);
    },
    /** Treść podmieniona przez rodzica: wczytanie, przywrócona wersja. */
    replace: (next: LocalizedBlocks) => act(() => set(next)),
  };
}

export const editorPanel = () =>
  within(screen.getByRole("complementary", { name: t("editorPanel.label") }));

const PANEL_VIEWS = new RegExp(
  ["library", "options", "document"].map((view) => t(`editorPanel.tabs.${view}`)).join("|"),
);
/** Otwarta zakładka panelu. */
export const panelView = () =>
  editorPanel().getByRole("tab", { selected: true, name: PANEL_VIEWS }).textContent;
