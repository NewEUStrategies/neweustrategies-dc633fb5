// Ślad „tę rolę nadało TO zaproszenie" - w metadanych zaproszenia.
//
// `user_roles` nie mówi, skąd wziął się wiersz, a zapis roli przy wysyłce
// pomija duplikat, więc samo zaproszenie nie odróżnia „nadałem" od „ta osoba
// już ją miała". Dlatego identyfikator wiersza roli powstaje PRZED zapisem
// i trafia do metadanych. Jeśli rola istniała wcześniej, wiersz o tym
// identyfikatorze nie powstanie - i wycofanie zaproszenia jej nie ruszy.
// Ręczna zmiana roli (`change_user_role`) zakłada nowy wiersz, więc też
// zrywa ślad: decyzji administratora wycofanie zaproszenia nie cofa.
import { z } from "zod";

const roleGrantSchema = z.object({ id: z.guid(), user_id: z.guid(), role: z.string() });

export type RoleGrant = z.infer<typeof roleGrantSchema>;

/** Wynik wycofania po stronie roli - panel mówi go wprost. */
export type RoleOutcome =
  /** Rola nadana tym zaproszeniem została odebrana. */
  | "removed"
  /** Osoba ma rolę, ale nie z tego zaproszenia. */
  | "kept"
  /** Osoba ma rolę, a zaproszenie nie niesie śladu jej nadania. */
  | "unknown"
  /** Tę samą rolę daje drugie, czynne zaproszenie. */
  | "otherInvitation"
  /** Osoba nie ma tej roli. */
  | "none";

/** Wynik wycofania po stronie linku i hasła z wiadomości. */
export type LinkOutcome =
  | "disabled"
  | "otherInvitation"
  /** Konta o tym adresie nie ma już w organizacji - linku nie ruszano. */
  | "unavailable"
  | "notSent";

export interface WithdrawalResult {
  ok: true;
  role: string;
  roleOutcome: RoleOutcome;
  linkOutcome: LinkOutcome;
}

export function readRoleGrant(metadata: unknown): RoleGrant | null {
  const record = metadata as { role_grant?: unknown } | null | undefined;
  const parsed = roleGrantSchema.safeParse(record?.role_grant);
  return parsed.success ? parsed.data : null;
}

/** Ślad do zapisania przy wysyłce; ponowienie tej samej roli zachowuje stary. */
export function roleGrantFor(
  metadata: unknown,
  userId: string,
  role: string,
): { grant: RoleGrant; isNew: boolean } {
  const existing = readRoleGrant(metadata);
  if (existing && existing.user_id === userId && existing.role === role) {
    return { grant: existing, isNew: false };
  }
  return { grant: { id: crypto.randomUUID(), user_id: userId, role }, isNew: true };
}
