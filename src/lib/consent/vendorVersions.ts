// WERSJE LIST DOSTAWCÓW W KATEGORIACH ZGÓD - jedno źródło prawdy.
//
// PO CO. Zgoda jest świadoma tylko co do tego, co odwiedzający widział w chwili
// decyzji (art. 4 pkt 11 i art. 7 RODO, art. 399 PKE). Gdy do kategorii
// dochodzi nowy dostawca (2026-11-24: piksel TikTok w marketingu), wcześniejsza
// zgoda go NIE obejmuje: dostawca ładuje się dopiero po nowej decyzji. Zgoda
// sprzed zmiany nadal obejmuje dostawców, których znała - nie odbieramy jej.
//
// MODEL. Każdy dostawca ładowany za zgodą ma `since` - wersję listy (data
// ISO), od której jest w swojej kategorii. Wersja kategorii to najnowsze
// `since` jej dostawców. Zapis decyzji (`consent.ts`, `nes_cookie_consent`)
// niesie wersję każdej kategorii z chwili decyzji; zapis bez wersji (sprzed
// wersjonowania) ma wersję bazową, czyli obejmuje wszystkich dostawców
// sprzed TikToka. Dostawca ładuje się, gdy kategoria ma zgodę ORAZ wersja tej
// zgody >= `since` dostawcy.
//
// PONOWNE PYTANIE. Baner pyta ponownie WYŁĄCZNIE osobę, która w kategorii ma
// zgodę starszą niż bieżąca wersja (`staleGrantedCategories`). Odmowy nie
// ponawiamy - nowy dostawca nie zmienia odpowiedzi „nie", a ponawianie pytania
// po odmowie jest presją (wytyczne CNIL z 17.09.2020: odmowę zapamiętuje się
// tak samo jak zgodę).
//
// Moduł trafia do chunku wejściowego (czyta go `consent.ts` i skrypt inline
// powłoki), więc zostaje mały: same stałe i czyste funkcje, bez zależności.

/** Kategorie zgód z wersjonowaną listą dostawców (niezbędne nie mają przełącznika). */
export const VERSIONED_CONSENT_CATEGORIES = ["functional", "analytics", "marketing"] as const;
export type VersionedConsentCategory = (typeof VERSIONED_CONSENT_CATEGORIES)[number];

/** Wersje kategorii zapisane z decyzją (brak klucza = wersja bazowa). */
export type ConsentVersions = Partial<Record<VersionedConsentCategory, string>>;

/**
 * Wersja przypisywana zapisom sprzed wersjonowania: lista dostawców ujawniona
 * w polityce cookies do 2026-11-21 (ostatnia zmiana przed TikTokiem - piksel
 * X Ads). Decyzja bez pola `versions` obejmuje wszystkich dostawców z tą datą.
 */
export const CONSENT_BASELINE_VERSION = "2026-11-21";

export type ConsentVendorId =
  "ga4" | "gtm" | "clarity" | "plausible" | "google_ads" | "meta" | "linkedin" | "x" | "tiktok";

export interface ConsentVendor {
  id: ConsentVendorId;
  category: VersionedConsentCategory;
  /** Wersja listy, od której dostawca jest w kategorii (data ISO). */
  since: string;
  /** Nazwa pokazywana w komunikacie o zmianie listy. */
  name: { pl: string; en: string };
}

/**
 * Dostawcy ładowani za zgodą przez `ConsentScriptInjector`. Dopisanie dostawcy
 * do kategorii = wpis z `since` równym dacie zmiany polityki cookies; wersja
 * kategorii przesunie się sama, a baner ponownie zapyta osoby ze zgodą.
 */
export const CONSENT_VENDORS: readonly ConsentVendor[] = [
  {
    id: "ga4",
    category: "analytics",
    since: CONSENT_BASELINE_VERSION,
    name: { pl: "Google Analytics", en: "Google Analytics" },
  },
  {
    id: "gtm",
    category: "analytics",
    since: CONSENT_BASELINE_VERSION,
    name: { pl: "Google Tag Manager", en: "Google Tag Manager" },
  },
  {
    id: "clarity",
    category: "analytics",
    since: CONSENT_BASELINE_VERSION,
    name: { pl: "Microsoft Clarity", en: "Microsoft Clarity" },
  },
  {
    id: "plausible",
    category: "analytics",
    since: CONSENT_BASELINE_VERSION,
    name: { pl: "Plausible", en: "Plausible" },
  },
  {
    id: "google_ads",
    category: "marketing",
    since: CONSENT_BASELINE_VERSION,
    name: { pl: "Google Ads", en: "Google Ads" },
  },
  {
    id: "meta",
    category: "marketing",
    since: CONSENT_BASELINE_VERSION,
    name: { pl: "Meta (Facebook, Instagram)", en: "Meta (Facebook, Instagram)" },
  },
  {
    id: "linkedin",
    category: "marketing",
    since: CONSENT_BASELINE_VERSION,
    name: { pl: "LinkedIn", en: "LinkedIn" },
  },
  {
    id: "x",
    category: "marketing",
    since: CONSENT_BASELINE_VERSION,
    name: { pl: "X", en: "X" },
  },
  {
    id: "tiktok",
    category: "marketing",
    since: "2026-11-24",
    name: { pl: "TikTok", en: "TikTok" },
  },
];

const VERSION_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** Czy napis jest wersją listy dostawców (data ISO `RRRR-MM-DD`). */
export function isConsentVersion(value: unknown): value is string {
  return typeof value === "string" && VERSION_PATTERN.test(value);
}

/** Bieżąca wersja każdej kategorii: najnowsze `since` jej dostawców. */
export const CONSENT_CATEGORY_VERSIONS: Readonly<Record<VersionedConsentCategory, string>> =
  (() => {
    const out: Record<VersionedConsentCategory, string> = {
      functional: CONSENT_BASELINE_VERSION,
      analytics: CONSENT_BASELINE_VERSION,
      marketing: CONSENT_BASELINE_VERSION,
    };
    for (const vendor of CONSENT_VENDORS) {
      if (vendor.since > out[vendor.category]) out[vendor.category] = vendor.since;
    }
    return out;
  })();

/** Najnowsza wersja spośród kategorii - wersja treści banera w audycie. */
export const CONSENT_LIST_VERSION: string = VERSIONED_CONSENT_CATEGORIES.reduce(
  (max, cat) => (CONSENT_CATEGORY_VERSIONS[cat] > max ? CONSENT_CATEGORY_VERSIONS[cat] : max),
  CONSENT_BASELINE_VERSION,
);

/**
 * Wersje do zapisu z NOWĄ decyzją - bieżące wersje wszystkich kategorii, także
 * odrzuconych (decyzja zapadła wobec bieżącej listy). Kolejność kluczy jest
 * stała, bo rekord z powłoki i z banera muszą być identyczne bajt w bajt.
 */
export function currentConsentVersions(): Record<VersionedConsentCategory, string> {
  return {
    functional: CONSENT_CATEGORY_VERSIONS.functional,
    analytics: CONSENT_CATEGORY_VERSIONS.analytics,
    marketing: CONSENT_CATEGORY_VERSIONS.marketing,
  };
}

/** Odczyt `versions` z zapisu: tylko poprawne wersje, `undefined` gdy brak. */
export function parseConsentVersions(raw: unknown): ConsentVersions | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const source = raw as Record<string, unknown>;
  const out: ConsentVersions = {};
  for (const cat of VERSIONED_CONSENT_CATEGORIES) {
    if (isConsentVersion(source[cat])) out[cat] = source[cat];
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/** Wersja zgody w kategorii; zapis bez wersji = wersja bazowa. */
export function categoryVersionOf(
  versions: ConsentVersions | undefined,
  category: VersionedConsentCategory,
): string {
  const value = versions?.[category];
  return isConsentVersion(value) ? value : CONSENT_BASELINE_VERSION;
}

/**
 * Wersja zgody cookie zapisana w rejestrze RODO (`user_consents.version`).
 * Wpisy sprzed wersjonowania mają wersję formatu „2.0" - to wersja bazowa.
 */
export function normalizeCookieConsentVersion(value: string | null | undefined): string {
  return isConsentVersion(value) ? value : CONSENT_BASELINE_VERSION;
}

export function vendorById(id: ConsentVendorId): ConsentVendor {
  const vendor = CONSENT_VENDORS.find((v) => v.id === id);
  if (!vendor) throw new Error(`Nieznany dostawca zgody: ${id}`);
  return vendor;
}

/** Czy zgoda (kategorie + wersje z decyzji) obejmuje danego dostawcę. */
export function isVendorCovered(
  id: ConsentVendorId,
  categories: Partial<Record<VersionedConsentCategory, boolean>>,
  versions: ConsentVersions | undefined,
): boolean {
  const vendor = vendorById(id);
  if (categories[vendor.category] !== true) return false;
  return categoryVersionOf(versions, vendor.category) >= vendor.since;
}

/** Mapa „dostawca -> objęty zgodą" dla bieżącej decyzji. */
export function coveredVendors(
  categories: Partial<Record<VersionedConsentCategory, boolean>>,
  versions: ConsentVersions | undefined,
): Record<ConsentVendorId, boolean> {
  const out = {} as Record<ConsentVendorId, boolean>;
  for (const vendor of CONSENT_VENDORS) {
    out[vendor.id] = isVendorCovered(vendor.id, categories, versions);
  }
  return out;
}

/** Dostawcy kategorii dodani po wersji `version` (nieobjęci taką zgodą). */
export function vendorsAddedAfter(
  category: VersionedConsentCategory,
  version: string,
): ConsentVendor[] {
  return CONSENT_VENDORS.filter((v) => v.category === category && v.since > version);
}

/**
 * Kategorie, w których odwiedzający ma ZGODĘ starszą niż bieżąca lista - tylko
 * te uzasadniają ponowne pytanie. Odmowa nigdy tu nie trafia.
 */
export function staleGrantedCategories(
  categories: Partial<Record<VersionedConsentCategory, boolean>>,
  versions: ConsentVersions | undefined,
): VersionedConsentCategory[] {
  return VERSIONED_CONSENT_CATEGORIES.filter(
    (cat) =>
      categories[cat] === true && categoryVersionOf(versions, cat) < CONSENT_CATEGORY_VERSIONS[cat],
  );
}

export interface ConsentListChange {
  category: VersionedConsentCategory;
  vendors: ConsentVendor[];
}

/** Co się zmieniło od decyzji - per kategoria z nieaktualną zgodą. */
export function consentListChanges(
  categories: Partial<Record<VersionedConsentCategory, boolean>>,
  versions: ConsentVersions | undefined,
): ConsentListChange[] {
  return staleGrantedCategories(categories, versions).map((category) => ({
    category,
    vendors: vendorsAddedAfter(category, categoryVersionOf(versions, category)),
  }));
}

/**
 * Komunikat banera przy ponownym pytaniu. Nazwy kategorii podaje wołający (te
 * same, które baner pokazuje przy przełącznikach - mogą pochodzić z panelu).
 */
export function consentListChangeNotice(
  lang: "pl" | "en",
  changes: readonly ConsentListChange[],
  categoryName: (category: VersionedConsentCategory) => string,
): string {
  const parts = changes.map((change) => {
    const names = change.vendors.map((v) => v.name[lang]).join(", ");
    return lang === "pl"
      ? `w kategorii „${categoryName(change.category)}”: ${names}`
      : `in “${categoryName(change.category)}”: ${names}`;
  });
  return lang === "pl"
    ? `Od Twojej ostatniej decyzji dodaliśmy nowych dostawców ${parts.join("; ")}. Wcześniejsza zgoda ich nie obejmuje i bez nowej decyzji nie zostaną uruchomieni - pozostali dostawcy działają jak dotąd.`
    : `Since your last decision we have added new providers ${parts.join("; ")}. Your earlier consent does not cover them and they will not run without a new decision - other providers work as before.`;
}
