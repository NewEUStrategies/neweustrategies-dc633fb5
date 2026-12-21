// Monogram klubu - dwie litery nazwy.
//
// Osobny moduł, bo tym samym znakiem posługują się trzy nagłówki: pełna
// tożsamość na stronie „O klubie", niski nagłówek huba i linia kontekstu nad
// wątkiem. Trzy kopie reguły rozjechałyby się przy pierwszej nazwie jednowyrazowej.
export function clubMonogram(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const first = words[0]?.[0] ?? "K";
  const second = words[1]?.[0] ?? words[0]?.[1] ?? "";
  return (first + second).toUpperCase();
}
