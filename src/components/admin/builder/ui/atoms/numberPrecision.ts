// Precyzja pola liczbowego wynika z tego, jakie liczby pole przyjmuje.

/** Ile miejsc po przecinku mają podane liczby (największa z wartości); 0 = same całkowite. */
export function decimalsOf(...values: ReadonlyArray<number | undefined>): number {
  // Notacja wykładnicza („1e-7") nie ma kropki, więc liczy się jak liczba całkowita.
  return Math.max(0, ...values.map((value) => String(value ?? 0).split(".")[1]?.length ?? 0));
}
