// WSPÓLNY ODCZYT PUBLICZNYCH PROFILI AUTORÓW - jedno źródło dla bylinów
// post-list, autorów slidera, nadzbioru najnowszych wpisów i autorów strony
// wpisu.
//
// DLACZEGO. Każdy z tych odczytów pytał `profiles_public` własnym `select`
// i własnym kluczem cache (lista id widgetu), więc ten sam autor był czytany
// osobno przez każdy widget i każdy artykuł - w `pg_stat_statements` dwa
// najczęstsze odczyty profili (ok. 160 tys. wywołań) różniły się tylko
// listą kolumn. Serwis ma garstkę autorów, a jeden izolat renderuje wiele
// stron tych samych autorów.
//
// JAK. Jeden literał kolumn (suma kolumn wszystkich konsumentów) i cache
// izolatu PER AUTOR (`edgeTtlCache`, zakres hosta tenanta z konstrukcji,
// 60 s - ten sam TTL co klucze, które go owijają). Wywołanie z listą id robi
// najwyżej JEDEN round-trip: pierwszy brakujący autor uruchamia odczyt
// `.in("id", ...)` całej listy wywołania, a jego wynik zasila wszystkie
// brakujące wpisy. Równoległe wywołania o tego samego autora dołączają do lotu
// w toku (single-flight `edgeTtlCache`).
//
// BEZ SERVE-STALE. Wołający (klucze widgetów, rezolucja treści) same serwują
// nieświeże wpisy i odświeżają je w tle; gdyby i ten poziom oddawał stare
// profile, wiek danych sumowałby się z dwóch warstw.
//
// PRZEGLĄDARKA. `edgeTtlCache` jest tam przezroczysty, a pamięć podręczną
// trzyma TanStack Query po kluczu widgetu - wywołanie robi wtedy jeden odczyt
// listy, jak dotąd.
import { supabase } from "@/integrations/supabase/client";
import { edgeTtlCache } from "@/lib/ssrCache";

/** Świeżość wpisu autora w izolacie (ms). */
export const PUBLIC_AUTHOR_PROFILE_TTL_MS = 60_000;

/** Wiersz `profiles_public` - suma kolumn wszystkich bylinów i strony wpisu. */
export interface PublicAuthorProfile {
  id: string;
  slug: string | null;
  display_name: string | null;
  first_name: string | null;
  last_name: string | null;
  avatar_url: string | null;
  bio_pl: string | null;
  bio_en: string | null;
}

/** Nakładka autora z `author_profiles_public` (bez kolumn kontaktowych). */
export interface PublicAuthorOverlayRow {
  avatar_url: string | null;
  job_title: string | null;
  company: string | null;
  bio_pl: string | null;
  bio_en: string | null;
  website_url: string | null;
  x_url: string | null;
  linkedin_url: string | null;
  facebook_url: string | null;
  instagram_url: string | null;
  spotify_url: string | null;
  custom_socials: unknown;
}

/** Klucz cache jednego autora (zakres hosta dokłada `edgeTtlCache`). */
export function publicAuthorProfileKey(id: string): string {
  return `public:author-profile:v1:${id}`;
}

/** Zdeduplikowane, niepuste id w kolejności podania. */
export function uniqueAuthorIds(ids: readonly (string | null | undefined)[]): string[] {
  return Array.from(new Set(ids.filter((id): id is string => typeof id === "string" && id !== "")));
}

/** Jeden round-trip po profile podanych autorów. Błąd RZUCA (nie trafia do cache). */
async function readPublicAuthorProfiles(ids: readonly string[]): Promise<PublicAuthorProfile[]> {
  const { data, error } = await supabase
    .from("profiles_public")
    .select("id, slug, display_name, first_name, last_name, avatar_url, bio_pl, bio_en")
    .in("id", [...ids]);
  if (error) throw error;
  return (data ?? []) as PublicAuthorProfile[];
}

/**
 * Profile podanych autorów - tylko znalezione, w kolejności `ids`. Autor bez
 * publicznego profilu (usunięty, poza tenantem) jest zapamiętywany jako brak,
 * więc kolejne wywołania nie pytają o niego bazy do końca TTL. Błąd odczytu
 * RZUCA i nie trafia do cache - wołający decyduje, czy go połknąć.
 */
export async function fetchPublicAuthorProfiles(
  ids: readonly (string | null | undefined)[],
): Promise<PublicAuthorProfile[]> {
  const wanted = uniqueAuthorIds(ids);
  if (wanted.length === 0) return [];
  // Posortowana lista = ten sam odczyt dla tej samej grupy autorów niezależnie
  // od kolejności slajdów czy kart.
  const readIds = [...wanted].sort();
  let batch: Promise<Map<string, PublicAuthorProfile>> | null = null;
  const loadBatch = (): Promise<Map<string, PublicAuthorProfile>> => {
    batch ??= readPublicAuthorProfiles(readIds).then(
      (rows) => new Map(rows.map((row) => [row.id, row] as const)),
    );
    return batch;
  };
  const rows = await Promise.all(
    wanted.map((id) =>
      edgeTtlCache<PublicAuthorProfile | null>(
        publicAuthorProfileKey(id),
        PUBLIC_AUTHOR_PROFILE_TTL_MS,
        () => loadBatch().then((byId) => byId.get(id) ?? null),
        { serveStale: false },
      ),
    ),
  );
  return rows.filter((row): row is PublicAuthorProfile => row !== null);
}

/**
 * Nakładka autora głównego wpisu (`author_profiles_public`: funkcja, firma,
 * social media) - w cache izolatu per autor, jak profile wyżej. Widok filtruje
 * `is_public` i tenanta po stronie bazy. Błąd RZUCA.
 */
export function fetchPublicAuthorOverlay(userId: string): Promise<PublicAuthorOverlayRow | null> {
  return edgeTtlCache<PublicAuthorOverlayRow | null>(
    `public:author-overlay:v1:${userId}`,
    PUBLIC_AUTHOR_PROFILE_TTL_MS,
    async () => {
      const { data, error } = await supabase
        .from("author_profiles_public")
        .select(
          "avatar_url, job_title, company, bio_pl, bio_en, website_url, x_url, linkedin_url, facebook_url, instagram_url, spotify_url, custom_socials",
        )
        .eq("user_id", userId)
        .maybeSingle();
      if (error) throw error;
      return (data as PublicAuthorOverlayRow | null) ?? null;
    },
    { serveStale: false },
  );
}
