// O co pyta blok rejestracji (`register-form.askedFields`). Pole, którego blok nie
// ustawia, bierze widoczność z rejestracji całej witryny - przełącznik ma pokazać
// tamto ustawienie, a zapisać tylko to, co zmieniła redakcja.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import "@/test/i18nReal";
import { mountForm } from "@/test/blockForm";
import { BLOCK_FIELDS } from "../blockForms";

const site = vi.hoisted(() => ({ fields: [] as Array<Record<string, unknown>> }));

vi.mock("@/hooks/useNewsletterSettings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/useNewsletterSettings")>()),
  useNewsletterSettings: () => ({ data: { popup_fields: site.fields } }),
}));

const ASKED = [
  ["Pytaj o imię i nazwisko", "showName", "first_name"],
  ["Pytaj o telefon", "showPhone", "phone"],
  ["Pytaj o firmę", "showCompany", "company"],
  ["Pytaj o stanowisko", "showJob", "job"],
  ["Pytaj o profil LinkedIn", "showLinkedin", "linkedin"],
] as const;

const mount = (data: Record<string, unknown> = {}) =>
  mountForm(
    (BLOCK_FIELDS["register-form"] ?? []).filter((f) => f.key === "askedFields"),
    data as Parameters<typeof mountForm>[1],
  );

beforeEach(() => {
  site.fields = [];
});
afterEach(cleanup);

describe("pola rejestracji w bloku", () => {
  it.each(ASKED)("„%s” bez zapisu w bloku pokazuje ustawienie witryny", (label, _key, siteKey) => {
    mount();
    expect(screen.getByRole("switch", { name: label })).toBeChecked();
    cleanup();
    site.fields = [{ key: siteKey, enabled: false }];
    mount();
    expect(screen.getByRole("switch", { name: label })).not.toBeChecked();
  });

  it.each(ASKED)("„%s” zapisuje %s i wygrywa z ustawieniem witryny", (label, key, siteKey) => {
    site.fields = [{ key: siteKey, enabled: false }];
    const form = mount({ title: "Konto" });
    fireEvent.click(screen.getByRole("switch", { name: label }));
    expect(form.data).toEqual({ title: "Konto", [key]: true });
    expect(screen.getByRole("switch", { name: label })).toBeChecked();
    fireEvent.click(screen.getByRole("switch", { name: label }));
    expect(form.data).toEqual({ title: "Konto", [key]: false });
  });

  it("dawny zapis napisem „0” jest wyłączonym polem", () => {
    mount({ showCompany: "0" });
    expect(screen.getByRole("switch", { name: "Pytaj o firmę" })).not.toBeChecked();
  });
});
