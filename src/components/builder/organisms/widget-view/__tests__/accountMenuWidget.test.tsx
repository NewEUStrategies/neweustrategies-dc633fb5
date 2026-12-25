// AccountMenuWidget: menu konta w chrome nagłówka. Przypinane kontrakty:
// stan gościa (Zaloguj | Załóż konto), stan zalogowanego (powitanie + panel
// z sekcjami auth/staff), rozwiązywanie pozycji (preset -> href, custom,
// separator, strona z indeksu pages), wylogowanie przez signOut.
//
// Panel (Popover, Avatar, powitanie) to ZESTAW ładowany dynamicznym importem
// (P2.3, `accountMenuWidget.intent.test.tsx`). Te przypadki sprawdzają sam
// panel, więc zestaw jest rozgrzany przed nimi (`warmKit`) - tak jak u
// zalogowanego po starcie albo u gościa po najechaniu. Gotowy zestaw `use()`
// czyta synchronicznie, więc pierwszy render jest pełnym panelem.
import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, fireEvent, cleanup, waitFor, act } from "@testing-library/react";

import { WIDGETS } from "@/lib/builder/registry";
import { AccountMenuWidget, type AccountMenuConfig } from "../AccountMenuWidget";

const auth = vi.hoisted(() => ({
  session: null as { user: { id: string } } | null,
  user: null as { id: string; email: string } | null,
  signOut: vi.fn(async () => {}),
  isStaff: false,
  isAdmin: false,
  isSuperAdmin: false,
}));

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => auth,
}));
const hydration = vi.hoisted(() => ({ mounted: true }));
vi.mock("@/hooks/useHasMounted", () => ({ useHasMounted: () => hydration.mounted }));
vi.mock("@/lib/profile/useHeaderProfile", () => ({
  useHeaderProfile: () => ({
    data: auth.user
      ? { first_name: "Anna", display_name: "Anna Kowalska", avatar_url: null }
      : null,
  }),
}));
vi.mock("@/lib/greetings/useGreeting", () => ({
  useGreeting: () => (auth.user ? "Dzień dobry, Anno" : ""),
}));
vi.mock("@/components/notifications/NotificationsBell", () => ({
  NotificationsBell: () => <span data-testid="bell" />,
}));
vi.mock("@/integrations/supabase/client", () => {
  const chain: Record<string, unknown> = {};
  for (const m of ["from", "select", "eq", "order", "in", "limit"]) {
    chain[m] = () => chain;
  }
  (chain as { then: (onF: (v: unknown) => unknown) => Promise<unknown> }).then = (onF) =>
    Promise.resolve({
      data: [{ slug: "o-nas", title_pl: "O nas", title_en: "About us" }],
      error: null,
    }).then(onF);
  return { supabase: chain };
});
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (k: string, o?: { defaultValue?: string }) => o?.defaultValue ?? k,
    i18n: { language: "pl", changeLanguage: () => {} },
  }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));

const CONFIG: AccountMenuConfig = {
  signin_pl: "Zaloguj",
  signup_pl: "Załóż konto",
  logout_pl: "Wyloguj się",
  items: [
    { id: "i1", section: "guest", kind: "custom", customHref: "/pricing", label_pl: "Cennik" },
    { id: "i2", section: "auth", kind: "preset", presetKey: "profile" },
    { id: "i3", section: "auth", kind: "separator" },
    { id: "i4", section: "auth", kind: "page", pageSlug: "o-nas" },
    { id: "i5", section: "auth", kind: "logout", label_pl: "Wyloguj się" },
    { id: "i6", section: "staff", kind: "preset", presetKey: "admin" },
  ],
};

function renderWidget(config: AccountMenuConfig = CONFIG) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <AccountMenuWidget config={config} lang="pl" />
    </QueryClientProvider>,
  );
}

/**
 * Rozgrzewa zestaw panelu tak, jak robi to najechanie na przycisk gościa, i
 * czeka na jego import (te same instancje modułów), po którym `use()` dostaje
 * gotową wartość bez zawieszenia.
 */
async function warmKit(): Promise<void> {
  const view = renderWidget();
  fireEvent.pointerEnter(screen.getByRole("button", { name: "Zaloguj / Załóż konto" }));
  await act(async () => {
    await Promise.all([
      import("@/components/ui/popover"),
      import("@/components/ui/avatar"),
      import("@/lib/greetings/useGreeting"),
    ]);
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  view.unmount();
}

describe("AccountMenuWidget", () => {
  beforeAll(warmKit);

  beforeEach(() => {
    cleanup();
    auth.session = null;
    auth.user = null;
    auth.isStaff = false;
    auth.isAdmin = false;
    auth.isSuperAdmin = false;
    auth.signOut.mockClear();
    hydration.mounted = true;
  });

  it("gość widzi Zaloguj | Załóż konto, a panel zawiera pozycje sekcji guest", async () => {
    renderWidget();
    const trigger = screen.getByRole("button", { name: "Zaloguj / Załóż konto" });
    expect(trigger).toHaveTextContent("Zaloguj");
    expect(trigger).toHaveTextContent("Załóż konto");
    expect(screen.getByText("Załóż konto").getAttribute("style")).toContain(
      "color: var(--widget-orange-accent)",
    );

    fireEvent.click(trigger);
    const cennik = await screen.findByText("Cennik");
    expect(cennik.closest("a")).toHaveAttribute("href", "/pricing");
    expect(screen.queryByText("Mój profil")).not.toBeInTheDocument();
  });

  it("domyślne pozycje gościa prowadzą pod adresy ustawione w polach widgetu", async () => {
    const defaults = WIDGETS.find((w) => w.type === "account-link")?.defaults() ?? {};
    renderWidget({
      ...(defaults as AccountMenuConfig),
      signinHref: "/strefa-klienta",
      signupHref: "/dolacz",
    });
    fireEvent.click(screen.getByRole("button", { name: "Zaloguj / Zarejestruj" }));
    const signup = await screen.findByText("Załóż konto");
    expect(signup.closest("a")).toHaveAttribute("href", "/dolacz");
    const hrefs = Array.from(document.querySelectorAll(".account-menu-item"), (a) =>
      a.getAttribute("href"),
    );
    expect(hrefs).toEqual(["/strefa-klienta", "/dolacz"]);
  });

  it("uszkodzone etykiety i pozycje nie wywracają nagłówka", async () => {
    const broken = {
      signin_pl: {},
      signup_pl: [null],
      items: [null, { id: "x", section: "guest", kind: "custom", customHref: {}, label_pl: {} }],
    } as unknown as AccountMenuConfig;
    renderWidget(broken);
    const trigger = screen.getByRole("button", { name: "Zaloguj / Zarejestruj" });
    fireEvent.click(trigger);
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  });

  it("zalogowany widzi powitanie, sekcję auth (preset + strona) i wylogowanie", async () => {
    auth.session = { user: { id: "u1" } };
    auth.user = { id: "u1", email: "anna@example.org" };
    renderWidget();

    const trigger = screen.getByRole("button", { name: "Anna Kowalska" });
    expect(trigger).toHaveTextContent("Dzień dobry, Anno");
    fireEvent.click(trigger);

    const profil = await screen.findByText("Mój profil");
    expect(profil.closest("a")).toHaveAttribute("href", "/profile");
    // Strona z indeksu pages rozwiązuje się do /slug z tytułem PL.
    await waitFor(() => {
      expect(screen.getByText("O nas").closest("a")).toHaveAttribute("href", "/o-nas");
    });
    // Separator sekcji jest obecny.
    expect(document.querySelector('[role="separator"]')).toBeTruthy();
    // Bez roli staff sekcja staff nie renderuje się.
    expect(screen.queryByText("Panel admina")).not.toBeInTheDocument();

    fireEvent.click(screen.getByText("Wyloguj się"));
    await waitFor(() => expect(auth.signOut).toHaveBeenCalledTimes(1));
  });

  it("kolor tekstu panelu obejmuje także podpisy, nagłówki i ikony", async () => {
    renderWidget({ ...CONFIG, panelBg: "#141414" });
    fireEvent.click(screen.getByRole("button", { name: "Zaloguj / Załóż konto" }));
    expect(await screen.findByRole("dialog")).not.toHaveAttribute("data-own-color");
    cleanup();
    renderWidget({ ...CONFIG, panelBg: "#141414", panelText: "#ffffff" });
    fireEvent.click(screen.getByRole("button", { name: "Zaloguj / Załóż konto" }));
    expect(await screen.findByRole("dialog")).toHaveAttribute("data-own-color");
  });

  it("REGRESJA #418: przed hydratacją NIE ma powitania zależnego od pory dnia", () => {
    // `pickGreeting` wybiera pulę po porze dnia i losuje wariant z okna
    // 30-minutowego, więc serwer i przeglądarka potrafiły wypisać RÓŻNY tekst
    // dla tego samego użytkownika. React zgłaszał to jako „Minified React
    // error #418" i regenerował poddrzewo, a szerokość przycisku zmieniała się
    // po hydratacji. Pierwszy render (serwer i klient) musi więc pokazać
    // deterministyczny podpis z profilu.
    hydration.mounted = false;
    auth.session = { user: { id: "u1" } };
    auth.user = { id: "u1", email: "anna@example.org" };
    renderWidget();
    const trigger = screen.getByRole("button", { name: "Anna Kowalska" });
    expect(trigger).not.toHaveTextContent("Dzień dobry, Anno");
    expect(trigger).toHaveTextContent("Anna");
  });

  it("REGRESJA CLS: podpis ma stabilną szerokość minimalną, ale pełne powitanie nie jest ucinane", () => {
    // Podpis dojeżdża etapami (sesja -> profil -> powitanie). Bez stałej
    // szerokości każdy etap zmieniałby szerokość przycisku, a za nim całego
    // paska narzędzi nagłówka.
    auth.session = { user: { id: "u1" } };
    auth.user = { id: "u1", email: "anna@example.org" };
    renderWidget();
    const label = screen.getByText("Dzień dobry, Anno");
    const classes = label.className.split(" ");
    expect(label.className).toContain("min-w-[9rem]");
    expect(label.className).toContain("whitespace-nowrap");
    expect(classes).not.toContain("truncate");
    expect(classes).not.toContain("w-[9rem]");
    expect(classes).not.toContain("max-w-[200px]");
  });

  it("staff dostaje dodatkowo sekcję staff (Panel admina)", async () => {
    auth.session = { user: { id: "u2" } };
    auth.user = { id: "u2", email: "staff@example.org" };
    auth.isStaff = true;
    renderWidget();
    fireEvent.click(screen.getByRole("button", { name: "Anna Kowalska" }));
    const admin = await screen.findByText("Panel admina");
    expect(admin.closest("a")).toHaveAttribute("href", "/admin");
  });
});
