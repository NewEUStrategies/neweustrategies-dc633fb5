// Warstwa danych ustawień logowania: odczyt przez STRONĘ.
//
// CO TEN PLIK DOWODZI. `useAuthSettings` czyta wiersz, od którego zależy wygląd
// i zachowanie WEJŚCIA na serwis (popup kontra /login, własny adres logowania,
// rejestracja publiczna, etykiety przycisków). Odczyt degraduje do domyślnych,
// nie rzuca: hook jedzie w `/login` i w headerze każdej strony, więc wyjątek
// z zapytania zabrałby wejście, a nie tylko ilustrację.
//
// CZEGO ŚWIADOMIE NIE DUBLUJE.
// - REGUŁ ODCZYTU: co znaczy wiersz częściowy, wartość spoza enuma i zły typ,
//   ma tabelę przypadków w `src/lib/__tests__/authSettingsRules.test.ts`. Tutaj
//   dowodzimy, że hook TEN odczyt wywołuje i respektuje jego wynik.
// - FORMULARZA PANELU (odczyt z bazy, awaria kontra pustka, zapis):
//   `src/lib/theme/__tests__/themeSettingsAdmin.test.tsx`.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

const h = vi.hoisted(() => ({
  /** Mapa `site_settings` widziana przez hooki - `null` = odczyt nieudany. */
  settingsMap: null as Record<string, unknown> | null,
}));

// Bulk odczyt ustawień jest wspólny dla całej aplikacji (jeden round-trip na
// render). Atrapa podmienia WYŁĄCZNIE jego `queryFn`, więc hooki nadal idą
// przez prawdziwe `ensureQueryData` - w tym przez jego cache.
vi.mock("@/lib/useSiteSetting", () => ({
  siteSettingsQueryOptions: {
    queryKey: ["site_settings_public", "all"],
    queryFn: async (): Promise<Record<string, unknown>> => {
      if (h.settingsMap === null) throw new Error("test: odczyt site_settings nieudany");
      return h.settingsMap;
    },
  },
}));

import { useAuthSettings } from "@/hooks/useAuthSettings";
import { AUTH_DEFAULTS, AUTH_SETTINGS_KEY } from "@/lib/authSettings";

function harness() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return { queryClient, wrapper };
}

beforeEach(() => {
  h.settingsMap = {};
});

describe("useAuthSettings - widok publiczny zawsze coś pokazuje", () => {
  it("zapytanie w locie oddaje domyślne, nie undefined", () => {
    // Pierwszy render jest synchroniczny: gdyby hook zwracał `undefined`,
    // `settings.login_position` w `AuthPortal` rzucałoby przy pierwszym renderze.
    const { wrapper } = harness();
    const { result } = renderHook(() => useAuthSettings(), { wrapper });
    expect(result.current).toEqual(AUTH_DEFAULTS);
  });

  it("honours hydrated login settings synchronously on the first render", () => {
    const { queryClient, wrapper } = harness();
    queryClient.setQueryData(["site_settings_public", "all"], {
      [AUTH_SETTINGS_KEY]: { popup_enabled: false, custom_login_url: "/membership/login" },
    });
    const { result } = renderHook(() => useAuthSettings(), { wrapper });
    expect(result.current.popup_enabled).toBe(false);
    expect(result.current.custom_login_url).toBe("/membership/login");
  });

  it("wiersz z bazy nakłada się na domyślne", async () => {
    h.settingsMap = {
      [AUTH_SETTINGS_KEY]: { popup_enabled: false, custom_login_url: "/membership/login" },
    };
    const { wrapper } = harness();
    const { result } = renderHook(() => useAuthSettings(), { wrapper });
    await waitFor(() => expect(result.current.popup_enabled).toBe(false));
    expect(result.current.custom_login_url).toBe("/membership/login");
    expect(result.current.signin_label_pl).toBe(AUTH_DEFAULTS.signin_label_pl);
  });

  it("odczyt idzie przez `readAuthSettings` - wartość spoza enuma nie przechodzi", async () => {
    h.settingsMap = { [AUTH_SETTINGS_KEY]: { login_position: "top", hero_title_pl: "Wejdź" } };
    const { wrapper } = harness();
    const { result } = renderHook(() => useAuthSettings(), { wrapper });
    await waitFor(() => expect(result.current.hero_title_pl).toBe("Wejdź"));
    expect(result.current.login_position).toBe(AUTH_DEFAULTS.login_position);
  });

  it("brak klucza w mapie ustawień daje domyślne bez wyjątku", async () => {
    h.settingsMap = { reading_time: { enabled: true } };
    const { wrapper } = harness();
    const { result } = renderHook(() => useAuthSettings(), { wrapper });
    await waitFor(() => expect(result.current).toEqual(AUTH_DEFAULTS));
  });

  it("nieudany odczyt degraduje do domyślnych, nie rzuca", async () => {
    h.settingsMap = null;
    const { wrapper } = harness();
    const { result } = renderHook(() => useAuthSettings(), { wrapper });
    await waitFor(() => expect(result.current).toEqual(AUTH_DEFAULTS));
  });
});
