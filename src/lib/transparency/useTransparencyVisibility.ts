// Przełącznik widoczności sekcji przejrzystości w komponencie.
//
// ODCZYT PASYWNY Z CACHE, BEZ WŁASNEGO POBRANIA. Mapę ustawień rozgrzewa
// loader korzenia na każdej stronie (SSR i hydratacja widzą tę samą wartość),
// a subskrybuje ją m.in. stopka - hook tylko ją czyta i reaguje na jej
// zmiany. Dzięki temu nawigacja, przełącznik dokumentów i panel wersji nie
// dokładają zapytania i nie wymagają dostawcy react-query (np. w podglądzie
// renderowanym poza drzewem aplikacji). Brak mapy = wszystkie sekcje
// prywatne - zamknięcie jest domyślne.
import { useCallback, useContext, useSyncExternalStore } from "react";
import { QueryClientContext } from "@tanstack/react-query";
import { siteSettingsQueryOptions, type SettingsMap } from "@/lib/useSiteSetting";
import { resolveTransparencyVisibility, type TransparencyVisibility } from "./visibilityModel";

const noopUnsubscribe = () => undefined;

export function useTransparencyVisibility(): TransparencyVisibility {
  const client = useContext(QueryClientContext);
  const subscribe = useCallback(
    (onChange: () => void) =>
      client ? client.getQueryCache().subscribe(onChange) : noopUnsubscribe,
    [client],
  );
  const read = useCallback(
    () => client?.getQueryData<SettingsMap>(siteSettingsQueryOptions.queryKey),
    [client],
  );
  const map = useSyncExternalStore(subscribe, read, read);
  return resolveTransparencyVisibility(map);
}
