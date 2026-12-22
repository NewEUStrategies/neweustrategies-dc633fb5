// Wpisy bez odpowiedzi (`club_unanswered_list`) - lista prowadzącego klubu.
//
// OSOBNY MODUŁ, bo czyta go wyłącznie leniwy panel prowadzącego: czytelnik bez
// tej roli nie pobiera ani tego kodu, ani zapytania.
//
// PARSER ZAMYKA SIĘ W STRONĘ ANONIMOWOŚCI. Wiersz uznajemy za podpisany tylko
// wtedy, gdy baza mówi to wprost (`is_masked === false`). Każda inna wartość -
// brak kolumny, zmieniony kształt odpowiedzi - zdejmuje nazwisko, zdjęcie
// i znacznik nowej osoby także po stronie klienta.
import { supabase } from "@/integrations/supabase/client";
import { isMigrationPending } from "@/lib/supabase/migrationPending";

/** Ile pozycji pokazuje panel; reszta mieści się w liczniku przy tytule. */
export const CLUB_UNANSWERED_LIMIT = 5;

interface ClubUnansweredBase {
  id: string;
  title: string | null;
  excerpt: string | null;
  group_name_pl: string | null;
  group_name_en: string | null;
  isMasked: boolean;
  /** `null` w wierszu zamaskowanym - panel pokazuje wtedy autora anonimowego. */
  authorName: string | null;
  authorAvatar: string | null;
  isNewcomer: boolean;
  createdAt: string;
}

/** Wątek ma adres (slug), wpis ściany otwiera się w hubie po identyfikatorze. */
export type ClubUnansweredItem = ClubUnansweredBase &
  ({ type: "thread"; threadSlug: string } | { type: "post"; threadSlug: null });

export interface ClubUnansweredPage {
  items: ClubUnansweredItem[];
  /** WSZYSTKIE czekające wpisy, nie długość strony. */
  total: number;
}

const EMPTY_PAGE: ClubUnansweredPage = { items: [], total: 0 };

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

function parseItem(raw: unknown): ClubUnansweredItem | null {
  if (raw === null || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  const id = text(row.item_id);
  const createdAt = text(row.created_at);
  if (id === null || createdAt === null) return null;

  const isMasked = row.is_masked !== false;
  const base: ClubUnansweredBase = {
    id,
    title: text(row.title),
    excerpt: text(row.excerpt),
    group_name_pl: text(row.group_name_pl),
    group_name_en: text(row.group_name_en),
    isMasked,
    authorName: isMasked ? null : text(row.author_name),
    authorAvatar: isMasked ? null : text(row.author_avatar),
    isNewcomer: !isMasked && row.is_newcomer === true,
    createdAt,
  };
  if (row.item_type === "post") return { ...base, type: "post", threadSlug: null };
  const threadSlug = text(row.thread_slug);
  if (row.item_type !== "thread" || threadSlug === null) return null;
  return { ...base, type: "thread", threadSlug };
}

export async function fetchClubUnanswered(
  clubId: string,
  limit: number = CLUB_UNANSWERED_LIMIT,
): Promise<ClubUnansweredPage> {
  const { data, error } = await supabase.rpc("club_unanswered_list", {
    p_club_id: clubId,
    p_limit: limit,
  });
  if (error) {
    // Baza przed migracją: panel milczy, bez ponowień i bez komunikatu.
    if (isMigrationPending(error)) return EMPTY_PAGE;
    throw error;
  }
  // Wygenerowane typy obiecują kolumny bez NULL-i, a baza ich nie obiecuje.
  const rows: readonly unknown[] = Array.isArray(data) ? data : [];
  const items = rows.map(parseItem).filter((item) => item !== null);
  const total = Number((rows[0] as { total_count?: unknown } | undefined)?.total_count);
  return { items, total: Number.isFinite(total) ? Math.max(total, items.length) : items.length };
}
