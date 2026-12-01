// Treść wpisów i stron dla NARZĘDZI REDAKCJI, czytana sesją użytkownika.
//
// Od migracji `20261130230100_content_body_column_acl.sql` kolumny treści
// `posts`/`pages` (`content_pl`, `content_en`, `builder_data`, `blocks_data`,
// `search_vector`, ...) nie są czytelne dla `anon` ani `authenticated`:
// `select` z którąkolwiek z nich, a także `select("*")`, kończy się 42501.
// Treść idzie wyłącznie bramkowanymi funkcjami bazy:
//   * czytelnik                -> `get_entity_content` (dostęp do treści),
//   * edytor po slugu          -> `get_post_for_edit` / `get_page_for_edit`,
//   * narzędzia redakcji po id -> `get_entity_bodies_for_edit` (TEN moduł):
//     tylko redakcja (`is_staff`), tylko najemca wołającego (`current_tenant_id`
//     z profilu, nigdy z ładunku), także szkice i treść na hasło.
// Metadane (slug, tytuł, status, filtry, kolejność, liczność) czyta się dalej
// zwykłym zapytaniem, a treść dokleja się z tej mapy po `id`.
//
// BŁĄD RZUCAMY, NIE POŁYKAMY. Odmowa (42501 dla konta bez roli redakcji) albo
// awaria sieci nie może wyglądać jak „wiersz bez treści": audyt tłumaczeń
// pokazałby „brak braków", a import scaliłby wpis z pustą treścią i skasował
// drugi język.
//
// NAZWA FUNKCJI JEST LITERAŁEM: bramka `generate:ts-sql-contract` sprawdza
// istnienie funkcji i nazwy jej argumentów po tekście wywołania.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/integrations/supabase/types";

/** Rodzaje treści, które funkcja obsługuje (`media` baza odrzuca kodem 22023). */
export type EntityBodyType = "post" | "page";

/**
 * Treść jednego wiersza. Wygenerowany typ `RETURNS TABLE` opisuje kolumny jako
 * niepuste, ale każda bywa NULL-em (strona nie ma `blocks_data` nigdy).
 */
export interface EntityBodyForEdit {
  content_pl: string | null;
  content_en: string | null;
  builder_data: Json | null;
  blocks_data: Json | null;
}

/** Górna granica `_entity_ids` jednego wywołania (więcej baza odrzuca: 22023). */
export const ENTITY_BODIES_FOR_EDIT_MAX_IDS = 1000;

/** Klient przeglądarki albo `context.supabase` server fn - byle z JWT redaktora. */
type RpcClient = Pick<SupabaseClient<Database>, "rpc">;

/**
 * Treść wierszy `ids` (bez powtórzeń, partiami po 1000) jako mapa `id -> treść`.
 *
 * Wiersza spoza najemcy wołającego albo nieistniejącego w mapie NIE MA - to
 * wołający rozstrzyga, czy brak oznacza „nie ma wiersza", czy błąd odczytu.
 * Pusta lista nie woła bazy.
 */
export async function fetchEntityBodiesForEdit(
  client: RpcClient,
  entityType: EntityBodyType,
  ids: readonly string[],
): Promise<Map<string, EntityBodyForEdit>> {
  const unique = [...new Set(ids)];
  const bodies = new Map<string, EntityBodyForEdit>();
  for (let from = 0; from < unique.length; from += ENTITY_BODIES_FOR_EDIT_MAX_IDS) {
    const { data, error } = await client.rpc("get_entity_bodies_for_edit", {
      _entity_type: entityType,
      _entity_ids: unique.slice(from, from + ENTITY_BODIES_FOR_EDIT_MAX_IDS),
    });
    if (error) throw error;
    for (const row of data ?? []) {
      bodies.set(row.entity_id, {
        content_pl: row.content_pl ?? null,
        content_en: row.content_en ?? null,
        builder_data: row.builder_data ?? null,
        blocks_data: row.blocks_data ?? null,
      });
    }
  }
  return bodies;
}
