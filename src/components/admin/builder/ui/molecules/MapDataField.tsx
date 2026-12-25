// Pole danych mapy w opcjach widgetu: tekst „ISO2; wartość" i arkusz mapy
// (import z pliku, nazwy krajów, uwagi wierszy, podgląd).
//
// WKLEJENIE ARKUSZA. Zakres z Excela przychodzi tabulatorami, a pole czyta
// średniki, więc „PL<TAB>12,5" ginęło bez słowa. Tabela ze schowka zamienia się
// na zapis pola (`clipboardToMapText`), a problemy (nieznane kraje, pominięte
// kolumny) stoją pod polem, dopóki trzyma ono tekst z tej wklejki. Skorowidz
// nazw idzie z regionu widgetu: kraj, którego region nie rysuje, ma wyjść jako
// nierozpoznany, a nie zniknąć na mapie.
//
// WKLEJENIE NIE KASUJE POLA. Tabela zastępuje treść tylko wtedy, gdy pole jest
// puste albo zaznaczone w całości; inaczej kraje DOCHODZĄ do wierszy pola.
import { useMemo, useState } from "react";
import "@/lib/i18n-map-editor";
import { ImportProblemList } from "@/components/admin/charts/ImportProblemList";
import { MapDataDialog } from "@/components/admin/charts/MapDataDialog";
import { mergeWidgetMapText } from "@/components/admin/charts/mapGridState";
import { clipboardToMapText } from "@/components/admin/charts/textareaPaste";
import { useMapCountries } from "@/components/admin/charts/useMapCountries";
import { Textarea } from "@/components/ui/textarea";
import { clipboardPayloadOf } from "@/lib/charts/clipboardTable";
import type { ImportProblem } from "@/lib/charts/importTable";
import { parseMapFocus } from "@/lib/charts/mapFocus";
import type { MapRegion } from "@/lib/charts/types";

interface Props {
  value: string;
  onChange: (next: string) => void;
  region: MapRegion;
  content: Record<string, unknown>;
  lang: "pl" | "en";
  rows?: number;
  placeholder?: string;
}

export function MapDataField({ value, onChange, region, content, lang, rows, placeholder }: Props) {
  const { focusCountries } = content;
  const focus = useMemo(() => parseMapFocus(focusCountries), [focusCountries]);
  const { index } = useMapCountries(region, focus).lookup;
  const [pasted, setPasted] = useState<{
    text: string;
    problems: readonly ImportProblem[];
  } | null>(null);

  return (
    <div className="space-y-2">
      <Textarea
        rows={rows ?? 6}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onPaste={(e) => {
          const table = clipboardToMapText(clipboardPayloadOf(e), index);
          if (table === null) return;
          e.preventDefault();
          const { selectionStart, selectionEnd, value: shown } = e.currentTarget;
          const replaces =
            value.trim() === "" || (selectionStart === 0 && selectionEnd === shown.length);
          const text =
            table.values.length === 0
              ? value
              : replaces
                ? table.text
                : mergeWidgetMapText(value, table.values);
          if (text !== value) onChange(text);
          setPasted({ text, problems: table.problems });
        }}
        className="font-mono text-xs"
        placeholder={placeholder}
      />
      <ImportProblemList problems={pasted?.text === value ? pasted.problems : []} />
      <MapDataDialog
        value={value}
        onChange={onChange}
        region={region}
        content={content}
        lang={lang}
      />
    </div>
  );
}
