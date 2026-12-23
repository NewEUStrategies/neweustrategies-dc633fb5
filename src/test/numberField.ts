// Pole liczbowe paneli (`ClampedNumberInput`) w testach.
//
// Liczba w zakresie zapisuje się w trakcie pisania, a pustka i wartość spoza
// zakresu dopiero po wyjściu z pola - test, który tylko zmienia wartość, takich
// zapisów nie zobaczy.
import { fireEvent } from "@testing-library/react";

/** Wpisanie wartości i wyjście z pola - tak, jak robi to redaktor. */
export function enterNumber(field: Element, value: string): void {
  fireEvent.focus(field);
  fireEvent.change(field, { target: { value } });
  fireEvent.blur(field);
}

export const NUMBER_FIELD = 'input[role="spinbutton"]';

export const numberFields = (root: ParentNode = document): HTMLInputElement[] =>
  Array.from(root.querySelectorAll<HTMLInputElement>(NUMBER_FIELD));
