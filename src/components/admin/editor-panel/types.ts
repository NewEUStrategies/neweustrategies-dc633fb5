// Kontrakty wspólnego lewego panelu edytorów. Panel nie zna ani `WidgetNode`,
// ani `Block` - każdy edytor opisuje swoje elementy tymi typami.
import type { ComponentType, ReactNode } from "react";
import type { ElementCategory } from "@/lib/content-model/elementCategories";

export type PanelIcon = ComponentType<{ className?: string }>;

/** Widok panelu: biblioteka, opcje zaznaczonego elementu, ustawienia dokumentu. */
export type PanelView = "library" | "options" | "document";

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
