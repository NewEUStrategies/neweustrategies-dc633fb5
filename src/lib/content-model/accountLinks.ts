// Adresy ekranów konta w blokach i widgetach.
//
// Wartości domyślne starszych formularzy prowadziły donikąd: `?mode=signup`
// w artykule otwierało ten sam artykuł, `/auth` nie istnieje, a `/register`
// i `/lost-password` to strony po wtyczce WordPressa (wycofane z publikacji).

import { linkHref } from "@/lib/content/linkAddress";

export type AccountMode = "signin" | "signup" | "reset";

const LOGIN = "/login";
const OLD_DEFAULTS: readonly string[] = ["/auth", "/register", "/lost-password"];

export const accountHref = (mode: AccountMode): string => `${LOGIN}?mode=${mode}`;

/** Adres zapisany w treści albo ekran konta, gdy redaktor nie podał własnego. */
export function readAccountHref(stored: unknown, mode: AccountMode): string {
  const href = linkHref(stored);
  if (!href || OLD_DEFAULTS.includes(href)) return mode === "signin" ? LOGIN : accountHref(mode);
  return href.startsWith("?mode=") ? `${LOGIN}${href}` : href;
}
