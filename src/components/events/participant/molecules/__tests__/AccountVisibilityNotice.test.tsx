// Własna widoczność na listach wydarzenia: karta „Twoje konto jest ukryte" jest
// jedynym miejscem na stronie wydarzenia, z którego jeden klik zmienia widoczność
// człowieka W CAŁYM SERWISIE.
//
// CO TEN PLIK DOWODZI:
//   1. SKUTEK STOI PRZED PRZYCISKIEM i jest z nim powiązany (`aria-describedby`):
//      cały serwis, wyszukiwarka osób i profil, sieć kontaktów i czat, listy
//      wydarzeń i spotkania, kluby i dossier, możliwość wyłączenia. Bez tego klik
//      nie byłby świadomą zgodą.
//   2. KLIK WYSYŁA `discoverable: true` DLA ZALOGOWANEGO i nic więcej - wypisanie
//      się z wydarzenia (`directory_opt_out`) zostaje, jak było.
//   3. TRWAJĄCY ZAPIS ODCINA PRZYCISK, a odmowa wraca zdaniem.
//   4. POTWIERDZENIE PRZEŻYWA ZNIKNIĘCIE KARTY - po udanym zapisie lista zdejmuje
//      ją z ekranu, zanim zapis się zakończy.
//   5. FOKUS NIE GINIE: po odmowie zostaje na przycisku, po zapisie przechodzi na
//      obszar, w którym stała karta - chyba że człowiek poszedł już dalej.
//   6. KONTO Z INNEGO SERWISU nie dostaje przycisku, bo żaden nic by nie zmienił.
//
// Zdania pochodzą z PRAWDZIWEGO słownika: treść zgody jest tu przedmiotem dowodu.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { axeViolations, summarize } from "@/test/axe";
import { fail, ok, supabaseFromStub, type SupabaseResult } from "@/test/supabase/chain";

const h = vi.hoisted(() => ({
  from: null as unknown,
  rpc: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
}));

vi.mock("@/integrations/supabase/client", async () => {
  const { supabaseFromStub: stub } = await import("@/test/supabase/chain");
  const from = stub();
  h.from = from;
  return { supabase: { from: from.from, rpc: h.rpc } };
});

vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "u-1" } }) }));

vi.mock("sonner", () => ({ toast: { success: h.success, error: h.error } }));

import i18n from "@/lib/i18n";
import { OwnVisibilityArea } from "@/components/events/participant/molecules/AccountVisibilityNotice";
import { accountVisibilityEn, accountVisibilityPl } from "@/lib/i18n-account-visibility";

type FromStub = ReturnType<typeof supabaseFromStub>;
const db = () => h.from as FromStub;

const pl = accountVisibilityPl.accountVisibility;
const en = accountVisibilityEn.accountVisibility;

/** Obszar z przełącznikiem zastępczym i polem obok, na które można przejść. */
function renderArea(discoverable: boolean | null, accountElsewhere = false) {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <OwnVisibilityArea discoverable={discoverable} accountElsewhere={accountElsewhere}>
        <button type="button">przelacznik-wydarzenia</button>
      </OwnVisibilityArea>
      <input aria-label="obok" />
    </QueryClientProvider>,
  );
}

const renderNotice = () => renderArea(false);
const przelacznik = () => screen.queryByRole("button", { name: "przelacznik-wydarzenia" });
const obszar = () => screen.getByRole("group", { name: pl.area });

/** Zapis, który czeka; obietnica oddaje rozstrzygnięcie, gdy zapytanie wyszło. */
function zapisWToku(): Promise<(value: SupabaseResult) => void> {
  return new Promise((wyszlo) => {
    db().setResponse("profiles", () => new Promise<SupabaseResult>((resolve) => wyszlo(resolve)));
  });
}

/** Klik z klawiatury: przycisk ma fokus, zanim zadziała. */
function wlaczZKlawiatury(): HTMLElement {
  const button = screen.getByRole("button", { name: pl.turnOn });
  button.focus();
  expect(document.activeElement).toBe(button);
  fireEvent.click(button);
  return button;
}

beforeEach(async () => {
  vi.clearAllMocks();
  db().reset();
  db().setResponse("profiles", ok(null));
  await i18n.changeLanguage("pl");
});

afterEach(async () => {
  cleanup();
  await i18n.changeLanguage("pl");
});

describe("OwnVisibilityArea - co stoi w obszarze", () => {
  it.each([
    ["widoczne", true],
    ["nieznane (starsza wersja bazy)", null],
  ])("konto %s zostawia przełącznik wydarzenia", (_opis, discoverable) => {
    renderArea(discoverable);
    expect(przelacznik()).toBeInTheDocument();
    expect(screen.queryByRole("region")).toBeNull();
  });

  it("ukryte konto stawia kartę ZAMIAST przełącznika", () => {
    renderArea(false);
    expect(screen.getByRole("region", { name: pl.title })).toBeInTheDocument();
    expect(przelacznik()).toBeNull();
  });

  it.each([
    ["pl", pl, false],
    ["en", en, null],
    ["pl", pl, true],
  ] as const)(
    "konto z innego serwisu (%s): samo wyjaśnienie, bez przycisku i przełącznika",
    async (lang, copy, discoverable) => {
      await i18n.changeLanguage(lang);
      renderArea(discoverable, true);

      const karta = screen.getByRole("region", { name: copy.elsewhere.title });
      expect(karta).toHaveTextContent(copy.elsewhere.body);
      // Zapis zgody nie wprowadziłby tego konta na listę, więc nie ma o co prosić.
      expect(screen.queryByRole("button")).toBeNull();
      expect(screen.queryByRole("link")).toBeNull();
      expect(screen.queryByText(copy.title)).toBeNull();
    },
  );

  it("wyjaśnienie o koncie z innego serwisu nie ma naruszeń dostępności", async () => {
    const { container } = renderArea(false, true);
    const violations = await axeViolations(container);
    expect(violations, summarize(violations)).toEqual([]);
  });
});

describe("karta ukrytego konta - co człowiek wie przed kliknięciem", () => {
  it.each([
    ["pl", pl],
    ["en", en],
  ] as const)("po %s: skutki stoją przed przyciskiem i go opisują", async (lang, copy) => {
    await i18n.changeLanguage(lang);
    renderNotice();

    expect(screen.getByRole("region", { name: copy.title })).toBeInTheDocument();
    const button = screen.getByRole("button", { name: copy.turnOn });
    for (const sentence of [
      copy.scope,
      copy.effects.search,
      copy.effects.contact,
      copy.effects.events,
      copy.effects.communities,
      copy.reversible,
    ]) {
      const node = screen.getByText(sentence);
      expect(
        node.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING,
        sentence,
      ).toBeTruthy();
      // Czytnik ekranu dostaje skutki razem z nazwą przycisku.
      expect(button).toHaveAccessibleDescription(expect.stringContaining(sentence));
    }
  });

  it("drugi krok prowadzi do ustawień prywatności profilu", () => {
    renderNotice();
    expect(screen.getByRole("link", { name: pl.privacyLink })).toHaveAttribute(
      "href",
      "/profile/privacy",
    );
  });

  it("nie ma naruszeń dostępności", async () => {
    const { container } = renderNotice();
    const violations = await axeViolations(container);
    expect(violations, summarize(violations)).toEqual([]);
  });
});

describe("karta ukrytego konta - klik", () => {
  it("włącza widoczność ZALOGOWANEGO i nie rusza wypisania się z wydarzenia", async () => {
    renderNotice();
    fireEvent.click(screen.getByRole("button", { name: pl.turnOn }));

    await waitFor(() => expect(h.success).toHaveBeenCalledWith(pl.saved));
    expect(db().chains).toHaveLength(1);
    expect(db().lastChain("profiles")?.argsOf("update")).toEqual([{ discoverable: true }]);
    expect(db().lastChain("profiles")?.argsOf("eq")).toEqual(["id", "u-1"]);
    expect(h.rpc).not.toHaveBeenCalled();
    expect(h.error).not.toHaveBeenCalled();
  });

  it("trwający zapis odcina przycisk, a potwierdzenie przychodzi także po zniknięciu karty", async () => {
    const zapis = zapisWToku();
    const view = renderNotice();
    const button = screen.getByRole("button", { name: pl.turnOn });
    expect(button).toHaveAttribute("aria-disabled", "false");
    fireEvent.click(button);

    await waitFor(() => expect(button).toHaveAttribute("aria-disabled", "true"));
    fireEvent.click(button);
    expect(h.success).not.toHaveBeenCalled();

    view.unmount();
    (await zapis)(ok(null));
    await waitFor(() => expect(h.success).toHaveBeenCalledWith(pl.saved));
    // Liczymy na końcu: drugi zapis wyszedłby dopiero w następnym obiegu pętli.
    expect(db().chainsFor("profiles")).toHaveLength(1);
  });

  it("odmowa bazy wraca zdaniem, a przycisk zostaje do ponowienia", async () => {
    db().setResponse("profiles", fail("permission denied for table profiles"));
    renderNotice();
    fireEvent.click(screen.getByRole("button", { name: pl.turnOn }));

    await waitFor(() => expect(h.error).toHaveBeenCalledWith(pl.saveError));
    expect(h.success).not.toHaveBeenCalled();

    const button = screen.getByRole("button", { name: pl.turnOn });
    await waitFor(() => expect(button).toHaveAttribute("aria-disabled", "false"));
    db().setResponse("profiles", ok(null));
    fireEvent.click(button);
    await waitFor(() => expect(h.success).toHaveBeenCalledWith(pl.saved));
    expect(db().chainsFor("profiles")).toHaveLength(2);
  });
});

describe("karta ukrytego konta - fokus klawiatury", () => {
  it("w trakcie zapisu i po ODMOWIE fokus zostaje na przycisku", async () => {
    const zapis = zapisWToku();
    renderNotice();
    const button = wlaczZKlawiatury();

    await waitFor(() => expect(button).toHaveAttribute("aria-disabled", "true"));
    // Atrybut `disabled` odbiera fokus w przeglądarce, a happy-dom tego nie
    // odtwarza - dlatego sprawdzamy też sam atrybut.
    expect(button).toBeEnabled();
    expect(document.activeElement).toBe(button);

    (await zapis)(fail("denied"));
    await waitFor(() => expect(h.error).toHaveBeenCalledWith(pl.saveError));
    expect(document.activeElement).toBe(button);
  });

  it("po udanym zapisie fokus przechodzi na obszar, w którym stała karta", async () => {
    renderNotice();
    wlaczZKlawiatury();

    await waitFor(() => expect(h.success).toHaveBeenCalled());
    expect(document.activeElement).toBe(obszar());
    // Obszar przyjmuje fokus z kodu, ale nie jest dodatkowym przystankiem Tab.
    expect(obszar()).toHaveAttribute("tabindex", "-1");
  });

  it("kto w trakcie zapisu przeszedł dalej, zostaje tam, gdzie jest", async () => {
    const zapis = zapisWToku();
    renderNotice();
    wlaczZKlawiatury();
    const obok = screen.getByRole("textbox", { name: "obok" });
    obok.focus();

    (await zapis)(ok(null));
    await waitFor(() => expect(h.success).toHaveBeenCalled());
    expect(document.activeElement).toBe(obok);
  });

  it("samo wyświetlenie karty nie zabiera fokusu", () => {
    renderNotice();
    expect(document.activeElement).toBe(document.body);
  });
});
