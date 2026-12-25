// Panel rejestracji pokazuje ustawienia pól całej witryny wszędzie tam, gdzie
// widget nie ma własnych - tak samo czyta je formularz na stronie.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import "@/test/i18nReal";
import { renderWidgetEditor } from "@/test/builder/editorHost";
import type { WidgetContent } from "@/lib/builder/types";
import { RegisterFormEditor } from "../RegisterFormEditor";

const site = vi.hoisted(() => ({ fields: [] as Array<Record<string, unknown>> }));

vi.mock("@/hooks/useNewsletterSettings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/useNewsletterSettings")>()),
  useNewsletterSettings: () => ({ data: { popup_fields: site.fields } }),
}));
vi.mock("@/components/admin/editor-panel/panelSections", async () =>
  (await import("@/test/editorPanel")).openPanelSectionsStub(),
);
vi.mock("@/hooks/useAuth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/useAuth")>()),
  useRequiredTenant: () => "tenant-test",
}));
vi.mock("@/integrations/supabase/client", async () => ({
  supabase: (await import("@/test/builder/memoryDb")).memorySupabase,
}));

const mount = (c: WidgetContent = {}, lang: "pl" | "en" = "pl") =>
  renderWidgetEditor((props) => <RegisterFormEditor {...props} />, c, lang);

/** Wiersz jednego pola formularza razem z jego ustawieniami. */
function row(name: string): HTMLElement {
  const found = screen.getByRole("switch", { name }).closest<HTMLElement>("[data-option-row]");
  if (!found) throw new Error(`test: brak wiersza „${name}”`);
  return found;
}
const shown = (name: string) => screen.getByRole("switch", { name });

beforeEach(() => {
  site.fields = [];
});
afterEach(cleanup);

describe("panel rejestracji", () => {
  it.each([
    ["Telefon", "phone", "showPhone"],
    ["Firma", "company", "showCompany"],
    ["Stanowisko", "job", "showJob"],
    ["Profil LinkedIn", "linkedin", "showLinkedin"],
  ])("„%s”: widoczność z witryny, dopóki widget jej nie ustawi", (name, siteKey, key) => {
    mount();
    expect(shown(name)).toBeChecked();
    cleanup();

    site.fields = [{ key: siteKey, enabled: false }];
    const { last } = mount();
    expect(shown(name)).not.toBeChecked();
    fireEvent.click(shown(name));
    expect(last(key)).toBe(true);
    expect(shown(name)).toBeChecked();
  });

  it("wymagane imię i podpowiedź w polu także pochodzą z witryny", () => {
    site.fields = [{ key: "first_name", required: true, placeholder_pl: "Twoje imię" }];
    const { written } = mount({ showFirstName: true });
    const name = within(row("Imię"));
    expect(name.getByRole("switch", { name: "Wymagane" })).toBeChecked();
    expect(name.getByLabelText("Podpowiedź w polu (PL)")).toHaveAttribute(
      "placeholder",
      "Twoje imię",
    );
    expect(written).toEqual([]);
  });

  it("dawny wspólny przełącznik imienia i nazwiska działa dalej", () => {
    mount({ showName: false });
    expect(shown("Imię")).not.toBeChecked();
    expect(shown("Nazwisko")).not.toBeChecked();
  });
});
