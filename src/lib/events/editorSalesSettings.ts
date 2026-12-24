// Cena, adres transmisji i tryb zapisow - jedyne ustawienia wydarzenia, ktore
// zmienia REDAKTOR (studio wydarzenia otwiera wylacznie administrator).
//
// ZAPIS IDZIE WPROST DO TABELI, nie przez `admin_event_general_save` - tamta
// funkcja stoi za `assert_event_admin_tenant()`. Polityka „events staff write"
// wpuszcza redaktora wlasnej organizacji, a wyzwalacz
// `events_00_admin_only_lifecycle` nadal broni statusu, limitu miejsc i kasowania.
//
// REGULY POL SA WSPOLNE z ekranem administratora (`registrationSettingsDraft`):
// dwa zestawy regul dla tej samej ceny rozjechalyby sie przy pierwszej zmianie.
import { supabase } from "@/integrations/supabase/client";
import { asEventFormat } from "@/lib/events/eventTypes";
import {
  registrationSettingsPayload,
  registrationSettingsWarnings,
  validateRegistrationSettingsDraft,
  type RegistrationSettingsDraft,
  type RegistrationSettingsField,
  type RegistrationSettingsFieldError,
} from "@/lib/events/registrationSettingsDraft";

/** Pola szkicu, ktore ten ekran pokazuje. Reszta szkicu jest tylko kontekstem. */
export const EDITOR_SALES_FIELDS = [
  "registrationMode",
  "externalRegistrationUrl",
  "ticketPrice",
  "ticketCurrency",
  "joinUrl",
] as const satisfies readonly RegistrationSettingsField[];

const FIELDS: ReadonlySet<RegistrationSettingsField> = new Set(EDITOR_SALES_FIELDS);

/** Ostrzezenia o polach, ktorych tu nie ma, bylyby poleceniem nie do wykonania. */
const WARNINGS: ReadonlySet<string> = new Set([
  "adminEvents.studio.registrationSettings.warnings.onlineWithoutJoinUrl",
  "adminEvents.studio.registrationSettings.warnings.pricedWithoutRegistration",
]);

export interface EditorSalesPatch {
  registration_mode: string;
  external_registration_url: string | null;
  ticket_price_cents: number | null;
  ticket_currency: string;
  join_url: string | null;
}

/** Bledy WIDOCZNYCH pol: blad w polu ukrytym gasilby zapis bez powodu na ekranie. */
export function editorSalesErrors(
  draft: RegistrationSettingsDraft,
): readonly RegistrationSettingsFieldError[] {
  return validateRegistrationSettingsDraft(draft).filter((error) => FIELDS.has(error.field));
}

export function editorSalesWarnings(
  draft: RegistrationSettingsDraft,
  format: string | null,
): readonly string[] {
  return registrationSettingsWarnings(draft, asEventFormat(format)).filter((key) =>
    WARNINGS.has(key),
  );
}

export function editorSalesPatch(draft: RegistrationSettingsDraft): EditorSalesPatch {
  const payload = registrationSettingsPayload("", draft);
  return {
    registration_mode: payload.registration_mode,
    external_registration_url: payload.external_registration_url || null,
    ticket_price_cents:
      payload.ticket_price_cents === "" ? null : Number(payload.ticket_price_cents),
    ticket_currency: payload.ticket_currency,
    join_url: payload.join_url || null,
  };
}

export function editorSalesDirty(
  draft: RegistrationSettingsDraft,
  saved: RegistrationSettingsDraft,
): boolean {
  return (
    JSON.stringify(editorSalesPatch(draft)) !== JSON.stringify(editorSalesPatch(saved)) ||
    // Kwota nieczytelna daje w ladunku to samo, co puste pole.
    editorSalesErrors(draft).length > 0
  );
}

/** Zaden wiersz nie zostal zmieniony: ktos zapisal wydarzenie po jego otwarciu albo odebrano role. */
export class EventChangedElsewhereError extends Error {
  constructor() {
    super("event_changed_elsewhere");
    this.name = "EventChangedElsewhereError";
  }
}

/**
 * Zapis pod warunkiem, ze wiersz jest TEN SAM, ktory redaktor otworzyl.
 * `updated_at` ustawia wyzwalacz przy kazdej zmianie, wiec cudzy zapis
 * z miedzyczasu daje zero wierszy zamiast cichego nadpisania.
 */
export async function saveEditorSalesSettings(input: {
  eventId: string;
  loadedUpdatedAt: string;
  patch: EditorSalesPatch;
}): Promise<void> {
  const { data, error } = await supabase
    .from("events")
    .update(input.patch)
    .eq("id", input.eventId)
    .eq("updated_at", input.loadedUpdatedAt)
    .select("id");
  if (error) throw error;
  if ((data ?? []).length === 0) throw new EventChangedElsewhereError();
}
