// TYTUŁ KARTY PRZEGLĄDARKI dla ekranów panelu bez własnego `head()`.
//
// Trasa `/admin` ustawia ogólne „Admin", więc przy kilku otwartych kartach nie dało
// się odróżnić kuponów od newslettera, a historia przeglądarki miała sto wpisów
// o tej samej nazwie. Nazwę zna dopiero przeglądarka: zależy od języka panelu, a serwer
// oddaje szkielet bez sesji.
//
// Kolejność: `head()` trasy (`adminPageHead`) > tytuł nagłówka ekranu > pozycja menu.
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useRouterState } from "@tanstack/react-router";
import { useAdminNavPlace } from "@/components/admin/shell/adminNavContext";
import { adminDocumentTitle } from "@/lib/adminPageHead";

const SetScreenTitleContext = createContext<(title: string | null) => void>(() => undefined);

export function AdminDocumentTitle({ children }: { children: ReactNode }) {
  const [screenTitle, setScreenTitle] = useState<string | null>(null);
  const { group, item } = useAdminNavPlace();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const routeHasTitle = useRouterState({
    select: ({ matches }) =>
      matches
        .slice(matches.findIndex((match) => match.routeId === "/admin") + 1)
        .some((match) => match.meta?.some((tag) => Boolean(tag && "title" in tag && tag.title))),
  });
  const section = screenTitle ?? item?.label ?? group?.label;

  useEffect(() => {
    if (section && !routeHasTitle) document.title = adminDocumentTitle(section);
  }, [section, routeHasTitle, pathname]);

  return <SetScreenTitleContext value={setScreenTitle}>{children}</SetScreenTitleContext>;
}

/** Nagłówek ekranu zgłasza swój tytuł; poza panelem nic się nie dzieje. */
export function useAdminScreenTitle(title: ReactNode): void {
  const setScreenTitle = useContext(SetScreenTitleContext);
  const text = typeof title === "string" ? title : null;
  useEffect(() => {
    if (text === null) return;
    setScreenTitle(text);
    return () => setScreenTitle(null);
  }, [setScreenTitle, text]);
}
