// Pola opcji bloku opisane DANYMI - ta sama zasada co schematy widgetów w CMS
// Elementor. Formularz składa `BlockForm`, więc każdy blok ma te same kontrolki,
// etykiety i odstępy, a nowy blok nie wymaga pisania formularza.
//
// `label`, `hint`, `placeholder` i etykiety opcji to KLUCZE słownika. Wartość
// domyślna jest tą, którą przyjmuje strona, gdy pola nie ma w dokumencie -
// panel nie może pokazywać innej niż rysuje renderer.
import type { ComponentType } from "react";
import type { Block, Json } from "@/lib/blocks/types";

export type BlockData = Record<string, Json>;

export interface BlockFormProps {
  block: Block;
  onChange: (next: Block) => void;
}

interface FieldBase {
  key: string;
  label: string;
  hint?: string;
  /** Pole ma sens tylko przy tych danych (np. kolor wybranego wariantu). */
  when?: (data: BlockData) => boolean;
  /** Tytuł zwijanej grupy; pola bez grupy stoją na początku. */
  group?: string;
}

export interface BlockFieldOption {
  value: string;
  label: string;
}

export type BlockField = FieldBase &
  (
    | { type: "text"; placeholder?: string; default?: string }
    | { type: "textarea"; placeholder?: string; rows?: number; mono?: boolean }
    /** Link: podpowiada strony i wpisy serwisu. */
    | { type: "link"; placeholder?: string }
    /** Obraz: wgranie, biblioteka mediów albo adres. */
    | { type: "image" }
    /** Adres pliku (wideo, dźwięk, dokument), także z biblioteki mediów. */
    | { type: "file"; placeholder?: string }
    | { type: "icon" }
    | { type: "color" }
    | { type: "date"; time?: boolean }
    | { type: "switch"; default: boolean }
    | {
        type: "number";
        min: number;
        max?: number;
        step?: number;
        precision?: number;
        /** Brak = pole może być puste. */
        default?: number;
      }
    | {
        type: "select";
        default: string;
        options: readonly BlockFieldOption[];
        /** Dane przechowują liczbę (np. poziom nagłówka). */
        numeric?: boolean;
      }
    /** Lista napisów, jeden w wierszu. */
    | { type: "lines"; rows?: number }
    | {
        type: "list";
        /** Pole pozycji, którego treść nazywa ją na zwiniętej liście. */
        titleKey: string;
        fields: readonly BlockField[];
        /** Nowa pozycja; `t` tłumaczy na język TREŚCI, nie panelu. */
        create: (t: (key: string) => string) => BlockData;
        max?: number;
      }
  );

/** Formularz, którego nie da się opisać listą pól (arkusz danych wykresu, mapa). */
export type BlockEditor = ComponentType<BlockFormProps>;
