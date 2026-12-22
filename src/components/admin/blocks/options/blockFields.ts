// Pola opcji bloku opisane DANYMI - ta sama zasada co schematy widgetów w CMS
// Elementor. Formularz składa `BlockForm`, więc każdy blok ma te same kontrolki,
// etykiety i odstępy, a nowy blok nie wymaga pisania formularza.
//
// Napisy to klucze `blockForm.*` (`@/lib/i18n-block-forms`). Wartość domyślna
// jest tą, którą przyjmuje strona, gdy pola nie ma w dokumencie - panel nie może
// pokazywać innej niż rysuje renderer.
import type { ComponentType } from "react";
import type { Block, Json } from "@/lib/blocks/types";
import type { BlockFormText } from "@/lib/i18n-block-forms";

export type BlockData = Record<string, Json>;

export interface BlockFormProps {
  block: Block;
  onChange: (next: Block) => void;
}

export type OptionTabId = "content" | "style" | "advanced";

interface FieldBase {
  key: string;
  label: BlockFormText;
  hint?: BlockFormText;
  /** Zakładka opcji; bez niej pole należy do treści. */
  tab?: Exclude<OptionTabId, "content">;
  /** Tytuł zwijanej grupy; pola bez grupy stoją na początku. */
  group?: BlockFormText;
  /** Pole ma sens tylko przy tych danych (np. numer początkowy listy numerowanej). */
  when?: (data: BlockData) => boolean;
  /** Klucze, które przesłaniałyby nową wartość (np. typ zapisany przy każdej pozycji). */
  clears?: readonly string[];
}

type OptionValue = string | number | boolean;

export interface BlockFieldOption {
  value: OptionValue;
  label: BlockFormText;
}

export type BlockField = FieldBase &
  (
    | { type: "text"; placeholder?: string; default?: string }
    | { type: "textarea"; placeholder?: string; rows?: number; mono?: boolean }
    /** Link: podpowiada strony i wpisy serwisu. */
    | { type: "link" }
    /**
     * Obraz: wgranie, biblioteka mediów albo adres. `measured` zapisuje obok
     * wymiary pliku (`width`, `height`), żeby strona rezerwowała na niego miejsce.
     */
    | { type: "image"; measured?: boolean }
    /** Adres pliku (wideo, dźwięk, dokument), także z biblioteki mediów. */
    | { type: "file"; placeholder?: string }
    | { type: "icon" }
    | { type: "color" }
    /** Nazwany kolor z palety motywu (`BLOCK_PALETTE_KEYS`). */
    | { type: "palette" }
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
        default: OptionValue;
        options: readonly BlockFieldOption[];
        /** Wszystkie opcje widoczne naraz, jako przyciski - do czterech krótkich. */
        segments?: boolean;
      }
    /** Do lewej / do środka / do prawej. */
    | { type: "align"; default: "left" | "center" }
    /** Lista napisów, jeden w wierszu. */
    | { type: "lines"; rows?: number }
    | {
        type: "list";
        /** Pole pozycji, którego treść nazywa ją na zwiniętej liście. */
        titleKey: string;
        fields: readonly BlockField[];
        /** Nowa pozycja jest PUSTA: przykładowe teksty trafiały na stronę. */
        create: () => BlockData;
        max?: number;
      }
  );

/** Formularz, którego nie da się opisać listą pól (arkusz danych wykresu, mapa). */
export type BlockEditor = ComponentType<BlockFormProps>;
