// KTO WIDZI KTÓRY EKRAN PANELU - jedna tabela dla menu, wyszukiwarki ⌘K i komunikatu
// o braku dostępu.
//
// PO CO. Menu pokazywało autorowi i redaktorowi ekrany, których baza im nie oddaje: RLS
// milcząco zwracał zero wierszy, więc „Kupony" wyglądały na puste, choć były pełne, a
// „Zapisz" kończyło się błędem. Wartości poniżej opisują polityki RLS i bramki RPC tabel
// danego ekranu; autorytetem zostaje baza, ta tabela tylko nie obiecuje więcej niż ona.
//
// BRAK WPISU = ekran dla całej redakcji (admin, redaktor, autor).

export type AdminScreenLevel = "editor" | "admin" | "superAdmin";

type AdminScreenRule = {
  level: AdminScreenLevel;
  /**
   * Rola poniżej progu nie zapisze, ale ekran pokazuje jej prawdziwe dane (ustawienia
   * czytelne dla wszystkich). Pozycja znika z menu, wejście z adresu zostaje.
   */
  readable?: true;
};

const EDITOR: AdminScreenRule = { level: "editor" };
const ADMIN: AdminScreenRule = { level: "admin" };
const SUPER_ADMIN: AdminScreenRule = { level: "superAdmin" };
const ADMIN_READABLE: AdminScreenRule = { level: "admin", readable: true };
const EDITOR_READABLE: AdminScreenRule = { level: "editor", readable: true };

const SCREEN_RULES: Readonly<Record<string, AdminScreenRule>> = {
  // Treść i taksonomie
  "/admin/content-area": EDITOR_READABLE,
  "/admin/versions": EDITOR,
  "/admin/transparency": EDITOR,
  "/admin/related-posts": EDITOR_READABLE,
  "/admin/personalized": ADMIN_READABLE,
  "/admin/categories": EDITOR_READABLE,
  "/admin/category-colors": EDITOR_READABLE,
  "/admin/web-stories": EDITOR_READABLE,
  "/admin/tracker": EDITOR,
  "/admin/programs": EDITOR_READABLE,
  "/admin/research-programs": EDITOR_READABLE,
  "/admin/comments": EDITOR,
  // Wygląd: tokeny motywu zapisuje też redaktor, reszta to ustawienia serwisu
  "/admin/appearance": EDITOR_READABLE,
  "/admin/appearance/header": ADMIN_READABLE,
  "/admin/appearance/footer": ADMIN_READABLE,
  "/admin/appearance/category-archive": ADMIN_READABLE,
  "/admin/appearance/tag-archive": ADMIN_READABLE,
  "/admin/theme-options": ADMIN_READABLE,
  "/admin/post-layouts": EDITOR_READABLE,
  "/admin/expert-layouts": ADMIN_READABLE,
  "/admin/settings/mobile-bottom-bar": ADMIN_READABLE,
  "/admin/key-takeaways": ADMIN_READABLE,
  "/admin/toc": ADMIN_READABLE,
  "/admin/reading-time": ADMIN_READABLE,
  "/admin/icons": EDITOR_READABLE,
  "/admin/greetings": ADMIN_READABLE,
  // Monetyzacja i rozliczenia
  "/admin/monetization": EDITOR,
  "/admin/monetization-ledger": ADMIN,
  "/admin/paywall": EDITOR,
  "/admin/pricing": ADMIN,
  "/admin/membership": ADMIN,
  "/admin/members": ADMIN,
  "/admin/gifting": EDITOR,
  "/admin/coupons": EDITOR,
  "/admin/library": EDITOR,
  "/admin/organizations": ADMIN,
  "/admin/ads": EDITOR,
  "/admin/billing": ADMIN,
  "/admin/billing-reconcile": ADMIN,
  "/admin/billing-settlements": ADMIN,
  "/admin/billing-audit": ADMIN,
  "/admin/donations": ADMIN,
  // Marketing
  "/admin/newsletter": EDITOR,
  "/admin/popups": EDITOR,
  "/admin/settings/social-preview": ADMIN_READABLE,
  "/admin/experiments": EDITOR,
  "/admin/seo": EDITOR,
  "/admin/redirects": EDITOR,
  // Kontakty
  "/admin/crm": EDITOR,
  "/admin/companies": EDITOR,
  "/admin/workflows": EDITOR,
  "/admin/integrations": EDITOR,
  "/admin/contact": EDITOR,
  // `admin_list_expert_requests` i rozstrzyganie: wyłącznie superadministrator.
  "/admin/expert-requests": SUPER_ADMIN,
  "/admin/careers": EDITOR,
  // Społeczność: `club_admin_*` i odznaki (`admin_*_profile_badge`, domeny)
  // wymagają administratora, statystyki - redakcji
  "/admin/community": EDITOR,
  "/admin/community/badges": ADMIN,
  "/admin/community/clubs": ADMIN,
  // Wydarzenia: listę czyta redaktor, zapisy i rodzaje stoją za administratorem
  "/admin/events": EDITOR,
  "/admin/events/types": ADMIN,
  "/admin/events/account-bindings": ADMIN,
  // Pomiar i system
  "/admin/analytics": ADMIN,
  "/admin/analytics/bi": ADMIN_READABLE,
  "/admin/audience": ADMIN,
  "/admin/performance": ADMIN,
  "/admin/users": ADMIN,
  "/admin/authors": ADMIN,
  "/admin/permissions": ADMIN_READABLE,
  "/admin/i18n": ADMIN_READABLE,
  "/admin/settings": ADMIN_READABLE,
};

/** Reguła NAJBLIŻSZEGO przodka: `/admin/crm/123` dziedziczy po `/admin/crm`. */
export function adminScreenRule(path: string): AdminScreenRule | undefined {
  let current = path.replace(/\/+$/, "");
  while (current.startsWith("/admin/")) {
    const rule = SCREEN_RULES[current];
    if (rule) return rule;
    current = current.slice(0, current.lastIndexOf("/"));
  }
  return undefined;
}

export type AdminScreenSession = { isAdmin: boolean; roles: readonly string[] };

function meetsLevel(level: AdminScreenLevel, { isAdmin, roles }: AdminScreenSession): boolean {
  // `isAdmin` obejmuje superadministratora, więc jego osobny próg czytamy z ról.
  if (level === "superAdmin") return roles.includes("super_admin");
  return isAdmin || (level === "editor" && roles.includes("editor"));
}

/** Czy pozycja ma stać w menu tej roli. */
export function isAdminScreenListed(path: string, session: AdminScreenSession): boolean {
  const rule = adminScreenRule(path);
  return !rule || meetsLevel(rule.level, session);
}

/**
 * Próg, którego sesji brakuje, gdy ekran nie miałby jej czego pokazać; `null` = wpuść.
 * To nie jest zabezpieczenie (tym są RLS i RPC), tylko komunikat zamiast pustej listy.
 */
export function missingAdminScreenLevel(
  path: string,
  session: AdminScreenSession,
): AdminScreenLevel | null {
  const rule = adminScreenRule(path);
  if (!rule || rule.readable || meetsLevel(rule.level, session)) return null;
  return rule.level;
}

/** Próg zapisu, którego sesji brakuje na ekranie dostępnym do odczytu; `null` = wolno. */
export function readOnlyAdminScreenLevel(
  path: string,
  session: AdminScreenSession,
): AdminScreenLevel | null {
  const rule = adminScreenRule(path);
  return rule?.readable && !meetsLevel(rule.level, session) ? rule.level : null;
}

/** Adresy z tabeli - dla testu, który pilnuje, że wskazują istniejące trasy. */
export const ADMIN_SCREEN_RULE_PATHS: readonly string[] = Object.keys(SCREEN_RULES);
