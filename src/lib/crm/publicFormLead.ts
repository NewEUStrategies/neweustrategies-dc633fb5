// Zgłoszenie z publicznego formularza a kontakt w CRM.
//
// PO CO. Formularz nie wie, kto go wypełnia: adres e-mail i nazwisko wpisuje
// dowolna osoba. `crm_upsert_from_form` uzupełnia puste pola dopasowanego
// kontaktu (po adresie, a przy braku - po samym imieniu i nazwisku), więc obcy
// mógł dopisać telefon, firmę czy LinkedIn do cudzej karty.
//
// REGUŁA. Publiczne zgłoszenie:
//   - do kontaktu, który JUŻ istnieje pod tym adresem, dokłada wyłącznie
//     historię (źródło, licznik, pola własne w `aliases.custom`) - pola karty
//     zostają nietknięte; pełna treść zgłoszenia jest w skrzynce wiadomości,
//   - nowy kontakt zakłada z podanymi danymi, ale imię i nazwisko jadą osobnym
//     zapisem PO utworzeniu wiersza, żeby baza nie dopasowała zgłoszenia do
//     innej osoby o tym samym imieniu i nazwisku.

export interface PublicLeadFields {
  readonly firstName: string;
  readonly lastName: string;
  readonly phone: string;
  readonly company: string;
  readonly position: string;
  readonly linkedin: string;
  readonly country: string;
}

export interface PublicLeadNameBackfill {
  readonly first_name: string | null;
  readonly last_name: string | null;
}

export interface PublicLeadSyncPlan {
  /** Pola przekazywane do `crm_upsert_from_form`. */
  readonly rpcFields: PublicLeadFields;
  /** Imię i nazwisko do zapisania na ŚWIEŻO utworzonym kontakcie; `null` = nic. */
  readonly nameBackfill: PublicLeadNameBackfill | null;
}

/** Okno, w którym wiersz uznajemy za utworzony przez to zgłoszenie. */
export const PUBLIC_LEAD_FRESH_WINDOW_MS = 5 * 60 * 1000;

const NO_FIELDS: PublicLeadFields = {
  firstName: "",
  lastName: "",
  phone: "",
  company: "",
  position: "",
  linkedin: "",
  country: "",
};

/** Postać adresu, pod którą baza trzyma kontakt (`email_norm`). */
export function publicLeadEmailNorm(email: string): string {
  return email.trim().toLowerCase();
}

/** Postać telefonu, pod którą baza trzyma kontakt (lustro `crm_normalize_phone`). */
export function publicLeadPhoneNorm(phone: string): string {
  const digits = phone.replace(/[^0-9]/g, "");
  return phone.trim().startsWith("+") ? `+${digits}` : digits;
}

export function planPublicLeadSync(
  leadExists: boolean,
  fields: PublicLeadFields,
): PublicLeadSyncPlan {
  if (leadExists) return { rpcFields: NO_FIELDS, nameBackfill: null };
  const first = fields.firstName.trim();
  const last = fields.lastName.trim();
  return {
    rpcFields: { ...fields, firstName: "", lastName: "" },
    nameBackfill: first || last ? { first_name: first || null, last_name: last || null } : null,
  };
}
