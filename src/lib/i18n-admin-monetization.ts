// i18n panelu monetyzacji (PL/EN). Rejestracja przez `ensureI18n()` wołane
// w komponencie trasy - słownik jedzie w chunku panelu, nie w entry.
import i18n from "./i18n";

export const adminMonetizationPl = {
  adminMonetization: {
    rangeError: "Wybierz poprawny zakres dat.",
    filtersError: "Nie udało się pobrać opcji filtrów.",
    dataError: "Nie udało się pobrać danych monetyzacji.",
    retentionError: "Nie udało się pobrać danych retencji.",
    dashboardLoading: "Ładowanie danych…",
    dashboard: {
      revenue: "Przychód netto (opłacone)",
      ordersHint: "Opłacone: {{paid}} · złożone: {{total}}",
      couponHint: "Rabat: {{discount}} · rezerwacje: {{reserved}}",
      definition:
        "Przychód i użycia kuponów: płatności produkcyjne z datą zapłaty w wybranym okresie, minus zwroty, każda waluta osobno.",
      planScope: "Filtr planu zawęża tylko zamówienia i przychód.",
      organizationScope: "Filtr organizacji zawęża tylko kupony i ich użycia.",
    },
    title: "Monetyzacja",
    intro:
      "Wpłaty, przydziały członkostwa i linki prezentowe jednego najemcy. Rejestr jest zawężony do domeny, na której pracujesz.",
    loading: "Wczytywanie rejestru...",
    error: "Nie udało się wczytać rejestru.",
    retry: "Spróbuj ponownie",
    environment: {
      label: "Środowisko",
      all: "Wszystkie",
      live: "Produkcyjne",
      sandbox: "Testowe",
      unknown: "Nieokreślone",
    },
    summary: {
      paid: "Wpłaty netto (produkcyjne)",
      paidSandbox: "Wpłaty netto (testowe)",
      refunds: "Zwroty: {{amount}}",
      donations: "Wpłaty łącznie",
      pending: "Oczekujące",
      grants: "Aktywne przydziały",
      giftLinks: "Aktywne linki",
      noPaid: "Brak rozliczonych wpłat",
    },
    sections: {
      donations: "Wpłaty",
      grants: "Przydziały członkostwa",
      giftLinks: "Linki prezentowe",
    },
    empty: "Brak wierszy dla wybranego środowiska.",
    donations: {
      amount: "Kwota",
      refunded: "Zwrot",
      status: "Status",
      donor: "Darczyńca",
      recurring: "Cykliczna",
      created: "Utworzono",
      anonymous: "Anonimowo",
      yes: "Tak",
      no: "Nie",
    },
    grants: {
      tier: "Warstwa",
      source: "Źródło",
      status: "Status",
      period: "Okres",
      note: "Notatka",
      indefinite: "Bezterminowo",
      statuses: {
        active: "Aktywny",
        revoked: "Cofnięty",
        expired: "Wygasły",
        scheduled: "Zaplanowany",
      },
    },
    giftLinks: {
      code: "Kod",
      status: "Status",
      redemptions: "Kliknięcia",
      unlimited: "Bez limitu",
      created: "Utworzono",
      statuses: {
        active: "Aktywny",
        revoked: "Unieważniony",
        expired: "Wygasły",
        exhausted: "Wyczerpany",
      },
    },
  },
};

export const adminMonetizationEn = {
  adminMonetization: {
    rangeError: "Choose a valid date range.",
    filtersError: "Could not load filter options.",
    dataError: "Could not load monetization data.",
    retentionError: "Could not load retention data.",
    dashboardLoading: "Loading data…",
    dashboard: {
      revenue: "Net revenue (paid)",
      ordersHint: "Paid: {{paid}} · placed: {{total}}",
      couponHint: "Discount: {{discount}} · reservations: {{reserved}}",
      definition:
        "Revenue and coupon use: live payments paid within the selected period, minus refunds, each currency separately.",
      planScope: "The plan filter narrows orders and revenue only.",
      organizationScope: "The organisation filter narrows coupons and their use only.",
    },
    title: "Monetisation",
    intro:
      "Donations, membership grants and gift links for a single tenant. The ledger is scoped to the domain you are working on.",
    loading: "Loading ledger...",
    error: "The ledger could not be loaded.",
    retry: "Try again",
    environment: {
      label: "Environment",
      all: "All",
      live: "Live",
      sandbox: "Sandbox",
      unknown: "Unspecified",
    },
    summary: {
      paid: "Net donations (live)",
      paidSandbox: "Net donations (test)",
      refunds: "Refunds: {{amount}}",
      donations: "Donations total",
      pending: "Pending",
      grants: "Active grants",
      giftLinks: "Active links",
      noPaid: "No settled donations",
    },
    sections: {
      donations: "Donations",
      grants: "Membership grants",
      giftLinks: "Gift links",
    },
    empty: "No rows for the selected environment.",
    donations: {
      amount: "Amount",
      refunded: "Refund",
      status: "Status",
      donor: "Donor",
      recurring: "Recurring",
      created: "Created",
      anonymous: "Anonymous",
      yes: "Yes",
      no: "No",
    },
    grants: {
      tier: "Tier",
      source: "Source",
      status: "Status",
      period: "Period",
      note: "Note",
      indefinite: "Indefinite",
      statuses: {
        active: "Active",
        revoked: "Revoked",
        expired: "Expired",
        scheduled: "Scheduled",
      },
    },
    giftLinks: {
      code: "Code",
      status: "Status",
      redemptions: "Redemptions",
      unlimited: "Unlimited",
      created: "Created",
      statuses: {
        active: "Active",
        revoked: "Revoked",
        expired: "Expired",
        exhausted: "Exhausted",
      },
    },
  },
};

/** No-op wołany w komponencie trasy - patrz i18n-donate.ts. */
// Explicit registration must survive both Vite and Nitro tree shaking.
// Keep the legacy side-effect import contract, and avoid repeated deep merges.
let registered = false;
export function ensureI18n(): void {
  if (registered) return;
  registered = true;
  i18n.addResourceBundle("pl", "translation", adminMonetizationPl, true, true);
  i18n.addResourceBundle("en", "translation", adminMonetizationEn, true, true);
}
ensureI18n();
