// Nazwa kontrolki z etykiety pola, w którym stoi.
//
// Napis obok pola nie nazywa go sam: bez powiązania czytnik ekranu czyta „pole
// edycji". Pole panelu (`PanelField`) podaje identyfikator swojej etykiety
// kontekstem, a wspólne kontrolki biorą go, o ile nie mają własnej nazwy.
import { createContext, useContext } from "react";

export const FieldLabelContext = createContext<string | undefined>(undefined);

interface OwnName {
  /** Kontrolka z `id` ma zwykle własne `<label htmlFor>`. */
  id?: string;
  "aria-label"?: string;
  "aria-labelledby"?: string;
}

/** Wartość `aria-labelledby` kontrolki: własna nazwa wygrywa z etykietą pola. */
export function useFieldLabel(own: OwnName = {}): string | undefined {
  const fieldLabel = useContext(FieldLabelContext);
  return own["aria-labelledby"] ?? (own.id || own["aria-label"] ? undefined : fieldLabel);
}
