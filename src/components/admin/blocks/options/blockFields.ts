// Pola opcji bloku opisane DANYMI - ta sama zasada co schematy widgetów w CMS
// Elementor. Formularz składa `BlockForm`, więc każdy blok ma te same kontrolki,
// etykiety i odstępy, a nowy blok nie wymaga pisania formularza.
//
// Napisy to klucze `blockForm.*` (`@/lib/i18n-block-forms`). Wartość domyślna
// jest tą, którą przyjmuje strona, gdy pola nie ma w dokumencie - panel nie może
// pokazywać innej niż rysuje renderer.
import type { ComponentType } from "react";
import type { Block, Json } from "@/lib/blocks/types";
import type { FieldNote } from "@/lib/content-model/fieldNote";
import type { BlockFormText } from "@/lib/i18n-block-forms";

export type BlockData = Record<string, Json>;

/**
 * Zmiana policzona z BIEŻĄCEJ treści, nie z tej, którą widział formularz: obraz
 * wgrywa się kilka sekund, a redaktor w tym czasie pisze dalej, przechodzi do
 * innego bloku albo do drugiej wersji językowej.
 */
export type Change<T> = (now: T) => T;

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
  /** Uwagi zależne od danych całego bloku; `uiLang` zapisuje w nich liczby. */
  notes?: (data: BlockData, uiLang: "pl" | "en") => readonly FieldNote[];
}

type OptionValue = string | number | boolean;
type Alignment = "left" | "center" | "right";

/** `name` = nazwa własna (X, LinkedIn, 3:2), której się nie tłumaczy. */
export type BlockFieldOption = { value: OptionValue } & (
  { label: BlockFormText; name?: never } | { name: string; label?: never }
);

/** Granica zależna od reszty bloku, np. ocena nie wyższa niż skala recenzji. */
export type FieldLimit = number | ((data: BlockData) => number);

/** Kontrolka, której nie da się opisać danymi (arkusz wykresu, próbki skali barw). */
export interface BlockControlProps {
  label: string;
  hint?: string;
  data: BlockData;
  /** Dopisuje klucze do bloku; `null` = brak ustawienia. */
  patch: (values: BlockData) => void;
}

export type BlockField = FieldBase &
  (
    | { type: "text"; placeholder?: string; default?: string }
    | {
        type: "textarea";
        placeholder?: string;
        rows?: number;
        mono?: boolean;
        /** Opis obrazu: klucz z adresem tego obrazu - z niego AI proponuje opis. */
        describes?: string;
      }
    /** Tekst z pogrubieniem, listami i linkami - ten sam edytor co w CMS Elementor. */
    | { type: "richtext"; rows?: number }
    /** Link: podpowiada strony i wpisy serwisu; `external` = adres spoza serwisu. */
    | { type: "link"; external?: boolean }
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
        min?: number;
        max?: FieldLimit;
        step?: number;
        precision?: number;
        /** Brak = pole może być puste. */
        default?: number;
        /** Ile jednostek dokumentu ma jednostka w polu: 1000 = sekundy z milisekund. */
        per?: number;
        /** Przesunięcie w polu: 1 = dokument liczy od zera, a redaktor od jednego. */
        offset?: number;
        /** Odczyt strony tam, gdzie różni się od zwykłej liczby pod `key`. */
        read?: (data: BlockData) => number | null | undefined;
      }
    | {
        type: "select";
        default: OptionValue;
        /** Funkcja = opcje z treści bloku, np. serie wykresu. */
        options: readonly BlockFieldOption[] | ((data: BlockData) => readonly BlockFieldOption[]);
        /** Odczyt strony tam, gdzie różni się od zwykłej wartości pod `key`. */
        read?: (data: BlockData) => OptionValue;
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
    | { type: "custom"; component: ComponentType<BlockControlProps> }
  );

/** Formularz, którego nie da się opisać listą pól (arkusz danych wykresu, mapa). */
export type BlockEditor = ComponentType<BlockFormProps>;
