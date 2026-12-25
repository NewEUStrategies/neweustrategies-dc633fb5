// Kontrakty wspólnego lewego panelu edytorów. Panel nie zna ani `WidgetNode`,
// ani `Block` - każdy edytor opisuje swoje elementy tymi typami.
import type { ComponentType, ReactNode } from "react";
import type { ElementCategory } from "@/lib/content-model/elementCategories";
import type { HtmlEdit } from "@/lib/content/editText";

export type PanelIcon = ComponentType<{ className?: string }>;

/** Widok panelu: biblioteka, opcje zaznaczonego elementu, ustawienia dokumentu, ocena tekstu. */
export type PanelView = "library" | "options" | "document" | "review";

/** Tekst na kanwie dla zakładki „Ocena". */
export interface ReviewFrame {
  lang: "pl" | "en";
  /** Pokazuje fragment na kanwie; `false`, gdy go tam nie ma. */
  showText: (text: string) => Promise<boolean>;
  /**
   * Poprawka jednego pola z tekstem, do cofnięcia; `false`, gdy nic nie pasowało.
   * `null` - tekst w składni, której nie wolno zmieniać jak HTML-u (Markdown).
   */
  editText: ((edit: HtmlEdit) => boolean) | null;
}

/** Element biblioteki (widget albo blok) gotowy do pokazania na kafelku. */
export interface LibraryElement {
  /** Typ z rejestru silnika - klucz kafelka i ślad „ostatnio używanych". */
  id: string;
  /** Nazwa w języku panelu. */
  label: string;
  category: ElementCategory;
  icon: PanelIcon;
  /** Dodatkowe napisy, po których element ma się dać znaleźć. */
  terms: readonly string[];
  /** Jednozdaniowy opis w języku panelu; bez tłumaczenia zostaje pominięty. */
  description?: string;
}

/** Działanie na zaznaczonym elemencie w nagłówku opcji. */
export interface ElementAction {
  id: string;
  label: string;
  icon: PanelIcon;
  onSelect: () => void;
  disabled?: boolean;
  /** Stan przełącznika (np. element ukryty) - trafia do `aria-pressed`. */
  pressed?: boolean;
  danger?: boolean;
  /** Pozycja w menu „Więcej działań" zamiast przycisku w pasku. */
  overflow?: boolean;
}

/** Okruszek położenia elementu; klik zaznacza element nadrzędny. */
export interface ElementCrumb {
  id: string;
  label: string;
  onSelect: () => void;
}

export interface OptionTab {
  id: string;
  label: string;
  content: ReactNode;
}
