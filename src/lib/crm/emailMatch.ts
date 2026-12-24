// Równość adresu e-mail w zapytaniu PostgREST - bez wielkości liter i bez
// wieloznaczników. Surowe `.ilike("email", adres)` traktuje `_` jako dowolny
// znak: karta `jan_nowak@x.pl` pokazywała wiadomości i zgody `janxnowak@x.pl`.
import { ilikeEqualityExpressible, likeLiteral } from "@/lib/supabase/postgrestFilterValue";

interface EmailFilterQuery {
  eq(column: string, value: unknown): unknown;
  ilike(column: string, value: string): unknown;
}

/**
 * Zawęża zapytanie do wierszy o DOKŁADNIE tym adresie (`email`).
 *
 * Kształt buildera nie jest tu ograniczeniem typu `Q`: jego sprawdzenie na
 * kliencie bez schematu przekracza limit zagnieżdżenia kompilatora (TS2589).
 */
export function whereEmail<Q extends object>(query: Q, email: string): Q {
  const filterable = query as unknown as EmailFilterQuery;
  const address = email.trim();
  // `*` nie ma dosłownej postaci we wzorcu PostgREST - zostaje porównanie wprost.
  const filtered = ilikeEqualityExpressible(address)
    ? filterable.ilike("email", likeLiteral(address))
    : filterable.eq("email", address);
  // Filtry buildera oddają to samo zapytanie, stąd powrót do `Q`.
  return filtered as Q;
}
