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
  /**
   * Klucz w danych bloku. `{lang}` (pl/en) i `{Lang}` (Pl/En) oznaczają pole
   * trzymane osobno dla każdego języka - panel pokazuje język edytowanej wersji.
   */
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
type Alignment = "left" | "center" | "right";

/** `name` = nazwa własna (X, LinkedIn, 3:2), której się nie tłumaczy. */
export type BlockFieldOption = { value: OptionValue } & (
  { label: BlockFormText; name?: never } | { name: string; label?: never }
);

/** Granica zależna od reszty bloku, np. ocena nie wyższa niż skala recenzji. */
export type FieldLimit = number | ((data: BlockData) => number);

export type BlockField = FieldBase &
  (
    | { type: "text"; placeholder?: string; default?: string }
    | { type: "textarea"; placeholder?: string; rows?: number; mono?: boolean }
    /** Tekst z pogrubieniem, listami i linkami - ten sam edytor co w CMS Elementor. */
    | { type: "richtext"; rows?: number }
    /** Link: podpowiada strony i wpisy serwisu. */
    | { type: "link" }
    /** Obraz: wgranie, biblioteka mediów albo adres. */
    | { type: "image" }
    /** Adres pliku (wideo, dźwięk, dokument), także z biblioteki mediów. */
    | { type: "file"; placeholder?: string }
    /** Jedna z ikon, które umie narysować strona (`BLOCK_ICONS`). */
    | { type: "icon" }
    | { type: "color" }
    /** Nazwany kolor z palety motywu (`BLOCK_PALETTE_KEYS`). */
    | { type: "palette" }
    | { type: "date"; time?: boolean }
    /** Miesiąc i rok; pusty = bieżący. */
    | { type: "month" }
    /** Kategoria wpisów (adres, nie identyfikator); pusta = wszystkie. */
    | { type: "category" }
    /** Menu z „Wygląd → Menu". */
    | { type: "menu" }
    /** Osoba z bazy ekspertów; pusta = autor wpisu. */
    | { type: "person" }
    /**
     * `aliases` = starsze klucze tego samego ustawienia, czytane gdy brak `key`.
     * Formularze konta (także z pustą listą) przyjmują też zapis „0"/„1".
     */
    | { type: "switch"; default: boolean; aliases?: readonly string[] }
    | {
        type: "number";
        min: number;
        max?: FieldLimit;
        step?: number;
        precision?: number;
        /** Brak = pole może być puste. */
        default?: number;
        /** Ile jednostek dokumentu ma jednostka w polu: 1000 = sekundy z milisekund. */
        per?: number;
      }
    | {
        type: "select";
        default: OptionValue;
        options: readonly BlockFieldOption[];
        /** Wszystkie opcje widoczne naraz, jako przyciski - do czterech krótkich. */
        segments?: boolean;
      }
    /** Kilka opcji naraz; strona nie zna pustego zestawu, więc ostatnia zostaje. */
    | { type: "checks"; options: readonly BlockFieldOption[]; default: readonly string[] }
    /** Do lewej / do środka / do prawej. */
    | { type: "align"; default: Alignment; options?: readonly Alignment[] }
    /** Lista napisów, jeden w wierszu. */
    | { type: "lines"; rows?: number }
    /** Pola trzymane w obiekcie pod jednym kluczem. */
    | { type: "object"; fields: readonly BlockField[] }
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
