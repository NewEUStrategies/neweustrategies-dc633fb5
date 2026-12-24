// PREFERENCJE NAWIGACJI PANELU - zwinięte grupy i przypięte pozycje.
//
// Obie są preferencją WIDOKU tej przeglądarki (localStorage), nie stanem
// aplikacji: nie decydują o dostępie do żadnego ekranu, więc brak dostępu do
// magazynu (tryb prywatny) schodzi do układu domyślnego, nigdy do wyjątku.
//
// DLACZEGO GRUPY STARTUJĄ ZWINIĘTE. Mapa panelu ma około dziewięćdziesięciu
// pozycji w jedenastu grupach. Rozwinięta w całości dawała sześć ekranów
// przewijania i ani jednej grupy widocznej razem z następną, czyli lista była
// spisem, a nie nawigacją. Domyślnie otwarte są treści (najczęstsza praca
// redakcji) i grupa bieżącej trasy; reszta stoi pod własną etykietą, a skrót
// do dowolnego ekranu daje wyszukiwarka i przypięte. Kto kiedykolwiek kliknął
// etykietę grupy, ma zapisany WŁASNY układ i on zawsze wygrywa.
import type { AdminNavGroup } from "@/lib/admin/adminNav";

/** Klucz preferencji zwiniętych grup nawigacji panelu. */
export const NAV_COLLAPSED_KEY = "nes.admin.nav.collapsedGroups";

/** Klucz listy przypiętych pozycji (kolejność = kolejność przypinania). */
export const NAV_PINNED_KEY = "nes.admin.nav.pinned";

/** Górna granica przypiętych: dalej lista przestaje być skrótem. */
export const MAX_PINNED_NAV_ITEMS = 8;

/** Grupy otwarte, zanim ktokolwiek ustawi własny układ. */
const DEFAULT_OPEN_GROUPS: readonly string[] = ["content"];

/** Domyślnie zwinięte grupy: wszystkie z etykietą poza `DEFAULT_OPEN_GROUPS`. */
export function defaultCollapsedNavGroups(groups: readonly AdminNavGroup[]): string[] {
  return groups
    .filter((group) => group.label && !DEFAULT_OPEN_GROUPS.includes(group.id))
    .map((group) => group.id);
}

function readStringList(key: string): string[] | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    return parsed.filter((value): value is string => typeof value === "string");
  } catch {
    // Brak dostępu do magazynu albo uszkodzony wpis - układ domyślny.
    return null;
  }
}

function writeStringList(key: string, value: readonly string[]): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* preferencja widoku nie jest warta wyjątku */
  }
}

/** Zapisany układ grup albo `null`, gdy nikt go jeszcze nie ustawił. */
export function readCollapsedNavGroups(): string[] | null {
  return readStringList(NAV_COLLAPSED_KEY);
}

export function saveCollapsedNavGroups(ids: readonly string[]): void {
  writeStringList(NAV_COLLAPSED_KEY, ids);
}

export function readPinnedNavItems(): string[] {
  return (readStringList(NAV_PINNED_KEY) ?? []).slice(0, MAX_PINNED_NAV_ITEMS);
}

export function savePinnedNavItems(keys: readonly string[]): void {
  writeStringList(NAV_PINNED_KEY, keys);
}

/** Przypnij albo odepnij pozycję; pełna lista nie przyjmuje kolejnej. */
export function togglePinnedNavItem(pinned: readonly string[], key: string): string[] {
  if (pinned.includes(key)) return pinned.filter((entry) => entry !== key);
  if (pinned.length >= MAX_PINNED_NAV_ITEMS) return [...pinned];
  return [...pinned, key];
}
