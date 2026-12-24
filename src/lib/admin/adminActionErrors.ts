// Odmowa bramki serwera (`requireAdmin`) przełożona na zdanie dla ekranów
// użytkowników i zaproszeń. Bez tego administrator z włączonym MFA i sesją
// `aal1` czytał surowe „Forbidden: mfa_required - verify your second factor…".
//
// Klucze idą do `t()` dynamicznie - ekran sam rejestruje `i18n-admin-users`.
import { isMfaRequiredError, isRoleDeniedError } from "@/lib/admin/journeys/access";

/** Klucz zdania o braku dostępu albo `null`, gdy to zwykła awaria. */
export function adminDenialKey(error: unknown): string | null {
  if (isMfaRequiredError(error)) return "adminUsers.mfaRequired";
  if (isRoleDeniedError(error)) return "adminUsers.adminRoleRequired";
  return null;
}

/** Tekst dla toastu: odmowa jako zdanie, każda inna awaria - swoim komunikatem. */
export function adminActionErrorText(error: unknown, t: (key: string) => string): string {
  const denial = adminDenialKey(error);
  if (denial) return t(denial);
  return error instanceof Error ? error.message : String(error);
}
