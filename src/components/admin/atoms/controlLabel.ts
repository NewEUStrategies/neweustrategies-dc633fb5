// Nazwa kontrolki z podpisu ramki, w której stoi.
//
// Ramka pola rysuje podpis obok kontrolki. Bez powiązania czytnik ekranu
// ogłasza bezimienne „pole edycji". Ramka podaje tu id podpisu, a kontrolka
// bierze je tylko wtedy, gdy nie ma własnej nazwy. `aria-labelledby`, a nie
// `id`, bo w ramce bywa kilka kontrolek, a identyfikator musi być jeden.
import { createContext, useContext } from "react";

export const ControlLabelContext = createContext<string | undefined>(undefined);

export function useControlLabel(props: {
  id?: string;
  "aria-label"?: string;
  "aria-labelledby"?: string;
}): string | undefined {
  const labelId = useContext(ControlLabelContext);
  const named = props.id || props["aria-label"] || props["aria-labelledby"];
  return named ? undefined : labelId;
}
