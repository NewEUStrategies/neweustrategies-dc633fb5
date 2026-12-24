// Molekuła: KARTA słownika - ramka wokół wierszy osi.
//
// Karta znika, gdy nie ma w niej ŻADNEGO wiersza. Dostaje wyłącznie wiersze,
// które filtr zostawił (`visibleAxes` w `ClubElementsCatalog`) - element Reacta
// jest obiektem także wtedy, gdy jego render zwróci `null`, więc karta sama
// nie odróżni pustego wiersza od pełnego.
import { Card, CardContent } from "@/components/ui/card";

export function ClubInboxCatalogVocabCard({ children }: { children: React.ReactNode }) {
  const rendered = Array.isArray(children) ? children.filter(Boolean) : children;
  if (Array.isArray(rendered) && rendered.every((child) => child === null)) return null;
  return (
    <Card>
      <CardContent className="p-4 sm:p-5">{children}</CardContent>
    </Card>
  );
}
