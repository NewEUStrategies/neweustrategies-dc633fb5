// Cienki wrapper na useTranslation() dla bloków edytowanych na kanwie:
// `editor("quote", "textPh")` zamiast `t("blocks.editors.quote.textPh")`.
// Etykiety opcji w panelu mają własny słownik (`blockForm.*`).
//
// `blocks.*` NIE JEST W RDZENIU języka: mieszka w nakładce
// `lib/i18n-admin-blocks.ts` (chunk adminowy), którą ten moduł importuje
// efektem ubocznym - każdy użytkownik haka dostaje klucze bez własnego importu.
// Publiczny renderer bloków nie może więc sięgać po ten hak: jego chunk
// nie ma tej nakładki i pokazałby czytelnikowi surowy klucz.

import { useTranslation } from "react-i18next";
import "@/lib/i18n-admin-blocks";

export interface BlocksI18n {
  /** Surowy t (dla rzadkich kluczy spoza namespace). */
  t: (key: string, opts?: Record<string, unknown>) => string;
  /** blocks.editors.<group>.<key> */
  editor: (group: string, key: string, opts?: Record<string, unknown>) => string;
}

export function useBlocksI18n(): BlocksI18n {
  const { t } = useTranslation();
  return {
    t: (k, o) => t(k, o) as string,
    editor: (g, k, o) => t(`blocks.editors.${g}.${k}`, o) as string,
  };
}
