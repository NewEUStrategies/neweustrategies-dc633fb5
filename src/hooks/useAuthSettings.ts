// Odczyt ustawień logowania przez stronę. Formularz panelu (odczyt z bazy
// i zapis) żyje w `useAuthSettingsAdmin.ts`; nie importuj go stąd.
//
// Odczyt idzie przez `readAuthSettings` (czysty moduł `lib/authSettingsRules`),
// nie przez rozlanie surowego wiersza na domyślne: wiersz w `site_settings.value`
// to `jsonb`, więc baza potrafi zwrócić wartość spoza enuma albo złego typu,
// a `{...DEFAULTS, ...row}` wpuszczałby ją prosto do widoku. Reguły tego odczytu
// (brak wiersza, wiersz częściowy, wartość nieznana) mają tabelę przypadków
// w `src/lib/__tests__/authSettingsRules.test.ts`.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AUTH_DEFAULTS, AUTH_SETTINGS_KEY, type AuthSettings } from "@/lib/authSettings";
import { readAuthSettings } from "@/lib/authSettingsRules";
import { siteSettingsQueryOptions, type SettingsMap } from "@/lib/useSiteSetting";

export function useAuthSettings(): AuthSettings {
  const queryClient = useQueryClient();
  const bulkState = queryClient.getQueryState(siteSettingsQueryOptions.queryKey);
  const { data } = useQuery({
    queryKey: ["site_settings_public", AUTH_SETTINGS_KEY],
    // A first-use dialog must honour SSR settings on its first render. Without
    // this seed it briefly used AUTH_DEFAULTS before ensureQueryData settled,
    // so an immediate sign-in request could ignore a configured redirect.
    initialData: () => {
      const settings = queryClient.getQueryData<SettingsMap>(siteSettingsQueryOptions.queryKey);
      return settings && bulkState?.dataUpdatedAt
        ? readAuthSettings(settings[AUTH_SETTINGS_KEY])
        : undefined;
    },
    initialDataUpdatedAt: bulkState?.dataUpdatedAt,
    queryFn: async ({ client }): Promise<AuthSettings> => {
      const settings = await client.ensureQueryData(siteSettingsQueryOptions);
      return readAuthSettings(settings[AUTH_SETTINGS_KEY]);
    },
    staleTime: 60_000,
  });
  // `undefined` z `useQuery` znaczy „zapytanie w locie ALBO nieudane" - w obu
  // przypadkach widok dostaje domyślne, bo strona logowania musi się wyrenderować
  // także wtedy, gdy ustawienia nie przyszły. Panel rozróżnia te dwa stany
  // (`useAuthSettingsAdmin`).
  return data ?? AUTH_DEFAULTS;
}
