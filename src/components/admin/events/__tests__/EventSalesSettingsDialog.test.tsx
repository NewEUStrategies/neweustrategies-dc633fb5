// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";

const h = vi.hoisted(() => ({
  row: null as Record<string, unknown> | null,
  reads: 0,
  save: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
}));

vi.mock("sonner", () => ({ toast: { success: h.success, error: h.error } }));
vi.mock("@/lib/admin/community", () => ({
  fetchAdminEvent: () => {
    h.reads += 1;
    return Promise.resolve(h.row);
  },
}));
vi.mock("@/lib/events/editorSalesSettings", async (original) => ({
  ...(await original<typeof import("@/lib/events/editorSalesSettings")>()),
  saveEditorSalesSettings: h.save,
}));

import { EventSalesSettingsDialog } from "@/components/admin/events/organisms/EventSalesSettingsDialog";
import { EventChangedElsewhereError } from "@/lib/events/editorSalesSettings";
import i18n from "@/lib/i18n";
import { renderWithQueryClient } from "@/test/renderWithQueryClient";

const onClose = vi.fn();
const open = async () => {
  renderWithQueryClient(
    <EventSalesSettingsDialog event={{ id: "ev-1", title: "Kongres" }} onClose={onClose} />,
  );
  return (await screen.findByLabelText("Cena wejściówki")) as HTMLInputElement;
};
const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;

beforeEach(async () => {
  await i18n.changeLanguage("pl");
  vi.clearAllMocks();
  h.reads = 0;
  h.save.mockResolvedValue(undefined);
  h.row = {
    id: "ev-1",
    updated_at: "2026-12-24T10:00:00+00:00",
    format: "onsite",
    registration_mode: "rsvp",
    ticket_price_cents: 25000,
    ticket_currency: "PLN",
    join_url: null,
    external_registration_url: null,
    timezone: "Europe/Warsaw",
  };
});

describe("EventSalesSettingsDialog", () => {
  it("pokazuje wyłącznie ustawienia redaktora", async () => {
    const price = await open();
    expect(price.value).toBe("250.00");
    expect(screen.getByLabelText("Link do spotkania")).toBeTruthy();
    expect(screen.getAllByRole("radio")).toHaveLength(4);
    expect(screen.queryByLabelText("Limit miejsc")).toBeNull();
    expect(screen.queryByLabelText("Adres nagrania")).toBeNull();
    expect(button("Zapisz").disabled).toBe(true);
  });

  it("zapisuje cenę z wersją wiersza i zamyka okno", async () => {
    fireEvent.change(await open(), { target: { value: "300,50" } });
    fireEvent.click(button("Zapisz"));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(h.save.mock.calls[0]?.[0]).toMatchObject({
      eventId: "ev-1",
      loadedUpdatedAt: "2026-12-24T10:00:00+00:00",
      patch: { ticket_price_cents: 30050, registration_mode: "rsvp" },
    });
    expect(h.success).toHaveBeenCalled();
  });

  it("rejestracja zewnętrzna bez adresu nie wychodzi do bazy", async () => {
    await open();
    fireEvent.click(screen.getAllByRole("radio")[2]!);
    expect(screen.getByLabelText("Adres rejestracji zewnętrznej")).toBeTruthy();
    fireEvent.click(button("Zapisz"));
    expect(await screen.findByText(/podaj adres, pod który mamy ich odesłać/)).toBeTruthy();
    expect(h.save).not.toHaveBeenCalled();
  });

  it("po cudzej zmianie wczytuje ustawienia ponownie i nie zamyka okna", async () => {
    h.save.mockRejectedValue(new EventChangedElsewhereError());
    fireEvent.change(await open(), { target: { value: "300" } });
    h.row = { ...h.row, ticket_price_cents: 40000 };
    fireEvent.click(button("Zapisz"));
    await waitFor(() => expect(h.reads).toBe(2));
    await waitFor(() =>
      expect((screen.getByLabelText("Cena wejściówki") as HTMLInputElement).value).toBe("400.00"),
    );
    expect(h.error).toHaveBeenCalledWith(expect.stringContaining("Ktoś zmienił"));
    expect(onClose).not.toHaveBeenCalled();
  });

  it("brak wydarzenia daje komunikat z ponowieniem, a nie pusty formularz", async () => {
    h.row = null;
    renderWithQueryClient(
      <EventSalesSettingsDialog event={{ id: "ev-1", title: "Kongres" }} onClose={onClose} />,
    );
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(button("Spróbuj ponownie")).toBeTruthy();
  });
});
