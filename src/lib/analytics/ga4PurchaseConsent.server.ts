// Odczyt zgody analitycznej z BIEŻĄCEGO żądania przy tworzeniu sesji checkoutu
// (patrz `ga4PurchaseConsent.ts`). Poza kontekstem żądania (zadanie w tle,
// wywołanie z webhooka) nie ma czego czytać - wynik to brak flagi, czyli brak
// wysyłki zakupu do GA4.
import { getRequest } from "@tanstack/react-start/server";
import { ga4PurchaseConsentMetadata } from "./ga4PurchaseConsent";

export function ga4PurchaseConsentForRequest(): Record<string, string> {
  let headers: Headers | null = null;
  try {
    headers = getRequest()?.headers ?? null;
  } catch {
    headers = null;
  }
  return ga4PurchaseConsentMetadata(headers);
}
