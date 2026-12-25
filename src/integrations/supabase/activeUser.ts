// Id zalogowanego dla magazynów poza Reactem (szkice, zminimalizowane rozmowy).
// Ustawia je wyłącznie `AuthProvider`, w tej samej chwili co stan sesji, więc
// magazyn nie zdąży pokazać ani zapisać danych poprzedniego konta.
let activeUser: string | null = null;
const listeners = new Set<() => void>();

export const activeUserId = (): string | null => activeUser;

export function setActiveUser(uid: string | null): void {
  if (uid === activeUser) return;
  activeUser = uid;
  for (const listener of [...listeners]) listener();
}

export function onActiveUserChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
