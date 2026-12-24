// Poziom uwierzytelnienia (`aal`) sesji BIEŻĄCEGO żądania (server-only).
//
// PO CO. Bramki, które dostają samego klienta wołającego i `userId`
// (`assertAdmin`/`assertSuperAdmin` w rozliczeniach), nie widzą `claims`
// z middleware. Token czytamy z nagłówka tego samego żądania, z którego
// `requireSupabaseAuth` go wziął i ZWERYFIKOWAŁ, więc tu wystarcza odczyt
// ładunku. Wynik służy wyłącznie do ODMOWY (`assertMfaStepUp`): brak żądania,
// brak tokenu albo nieczytelny ładunek to `null`, czyli sesja bez drugiego
// składnika, nigdy zgoda.
import { getRequest } from "@tanstack/react-start/server";

export function requestSessionAal(): string | null {
  try {
    const token = getRequest()
      ?.headers?.get("authorization")
      ?.replace(/^Bearer /, "");
    const payload = token?.split(".")[1];
    if (!payload) return null;
    const claims: unknown = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    const aal =
      claims !== null && typeof claims === "object" ? Reflect.get(claims, "aal") : undefined;
    return typeof aal === "string" ? aal : null;
  } catch {
    return null;
  }
}
