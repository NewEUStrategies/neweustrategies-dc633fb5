// Równość adresu e-mail w zapytaniu PostgREST - bez wielkości liter i bez
// wieloznaczników. Surowe `.ilike("email", adres)` traktuje `_` jako dowolny
// znak: karta `jan_nowak@x.pl` pokazywała wiadomości i zgody `janxnowak@x.pl`.
import { ilikeEqualityExpressible, likeLiteral } from "@/lib/supabase/postgrestFilterValue";

interface EmailFilterQuery<Q> {
  eq(column: string, value: unknown): Q;
  ilike(column: string, value: string): Q;
}

/** Zawęża zapytanie do wierszy o DOKŁADNIE tym adresie (`email`). */
export function whereEmail<Q extends EmailFilterQuery<Q>>(query: Q, email: string): Q {
  const address = email.trim();
  // `*` nie ma dosłownej postaci we wzorcu PostgREST - zostaje porównanie wprost.
  return ilikeEqualityExpressible(address)
    ? query.ilike("email", likeLiteral(address))
    : query.eq("email", address);
}
