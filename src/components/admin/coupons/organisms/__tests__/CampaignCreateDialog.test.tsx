// Dialog tworzenia kampanii kuponowej.
//
// PO CO TEN PLIK ISTNIEJE. Ten formularz nie zaklada jednego kuponu - zaklada
// PRZEPIS na masowe wygenerowanie do 10 000 dzialajacych kodow. Wszystko, co
// tu zle wpisane, zwielokrotnia sie przy pierwszym kliknieciu „Generuj" na
// stronie kampanii, a kodow nie da sie potem wycofac pojedynczo.
//   1. RABAT MUSI BYC JEDNOZNACZNY. `discount_percent` i `discount_cents`
//      wykluczaja sie - wiersz z obiema wartosciami jest dla kasy niejasny,
//      a przepis rozniesie te niejasnosc na kazdy kod.
//   2. CZAS TRWANIA ABONAMENTU BEZ POZIOMU NIC NIE ZNACZY. Zapisany mimo
//      braku poziomu zostaje w bazie jako liczba dni dostepu do niczego.
//   3. POLA OPCJONALNE ZAPISUJA SIE JAKO NULL. Pusty napis w `newsletter_segment`
//      to segment o nazwie „" - wysylka trafia wtedy albo do nikogo, albo do
//      wszystkich, zaleznie od interpretacji filtru.
//   4. ODMOWA BAZY NIE ZAMYKA DIALOGU - inaczej ginie caly wypelniony przepis.
//   5. SEGMENT TO LISTA MAILINGOWA (S1, P04, R-25). Byl wolnym tekstem, ktorego
//      serwer wysylki nie znal - kody szly do CALEJ listy. Teraz to wybor
//      z `newsletter_settings.popup_mailing_lists` (zapis = `id` listy) albo
//      JAWNA opcja „cala lista" (zapis = NULL) z ostrzezeniem; bez wyboru
//      kampania sie nie zapisze. ZMIANA SWIADOMA: dawny przypadek „segment
//      przycinany z wolnego tekstu" zastapily przypadki wyboru z listy, a
//      `renderDialog` wybiera domyslnie liste „vip", zeby pozostale przypadki
//      sprawdzaly to, co sprawdzaly.
//
// GRANICE vs SASIEDZI: `DatePickerField` (`@/components/admin/coupons/*`)
// i `pickLocalized` biegna PRAWDZIWE; atrapowane sa klient Supabase, toasty,
// i18n oraz Radiksowe Select i Dialog.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { fail, ok, type SupabaseFromStub } from "@/test/supabaseChain";

const h = vi.hoisted(() => ({
  from: null as unknown,
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
  /** Jezyk interfejsu widziany przez dialog (przelaczany per przypadek). */
  lang: "pl",
  /** Listy mailingowe z ustawien newslettera (`undefined` = jeszcze nie doszly). */
  lists: undefined as { id: string; label_pl: string; label_en: string }[] | undefined,
}));

vi.mock("react-i18next", async () =>
  (await import("@/test/i18nStub")).reactI18nextStub(() => h.lang),
);
vi.mock("sonner", () => ({ toast: { success: h.toastSuccess, error: h.toastError } }));

vi.mock("@/integrations/supabase/client", async () => {
  const { supabaseFromStub } = await import("@/test/supabaseChain");
  const from = supabaseFromStub();
  h.from = from;
  return { supabase: { from: from.from } };
});

vi.mock("@/hooks/useNewsletterSettings", () => ({
  useNewsletterSettings: () => ({
    data: h.lists === undefined ? undefined : { popup_mailing_lists: h.lists },
  }),
}));

vi.mock("@/components/ui/select", async () =>
  (await import("@/test/reactStubs")).radixSelectStub(await import("react")),
);

vi.mock("@/components/ui/dialog", async () => {
  const React = await import("react");
  return {
    DialogContent: ({ children }: { children?: ReactNode }) =>
      React.createElement("div", null, children as never),
    DialogHeader: ({ children }: { children?: ReactNode }) =>
      React.createElement("div", null, children as never),
    DialogFooter: ({ children }: { children?: ReactNode }) =>
      React.createElement("div", null, children as never),
    DialogTitle: ({ children }: { children?: ReactNode }) =>
      React.createElement("h2", null, children as never),
  };
});

import { CampaignCreateDialog } from "../CampaignCreateDialog";

const db = () => h.from as SupabaseFromStub;

const POZIOMY = [
  { key: "premium", name_pl: "Premium", name_en: "Premium" },
  { key: "vip", name_pl: "VIP", name_en: "VIP" },
];

/** Ustawiona przez test, ktory planuje odmowe zapisu przed renderem. */
let zaplanowanaOdmowa = false;

const SEGMENT = "adminCoupons.segmentField.label";

/** Wybor segmentu (lista mailingowa albo `__whole_list__`). */
function wybierzSegment(wartosc: string): void {
  fireEvent.change(screen.getByLabelText(SEGMENT), { target: { value: wartosc } });
}

/**
 * Dialog z wybrana lista „vip" - segment jest obowiazkowy, a pozostale
 * przypadki dotycza innych pol. `segment: null` zostawia wybor pusty.
 */
function renderDialog(onCreated = vi.fn(), opcje: { segment?: string | null } = {}) {
  if (!zaplanowanaOdmowa) db().setResponse("b2b_coupon_campaigns", ok(null));
  const utils = render(<CampaignCreateDialog tiers={POZIOMY} onCreated={onCreated} />);
  const segment = opcje.segment === undefined ? "vip" : opcje.segment;
  if (segment !== null) wybierzSegment(segment);
  return { ...utils, onCreated };
}

function pole(etykieta: string): HTMLElement {
  // Etykiety nie sa zwiazane z polami przez `htmlFor` (ten sam brak, co
  // w dialogu kuponu), wiec szukamy kontrolki w kontenerze etykiety.
  const label = screen.getByText(etykieta);
  const control = label.parentElement?.querySelector("input, textarea, select");
  if (!control) throw new Error(`brak kontrolki dla etykiety ${etykieta}`);
  return control as HTMLElement;
}

function zapisz(): HTMLElement {
  return screen.getByRole("button", { name: "adminCoupons.createCampaign" });
}

function insertPayload(): Record<string, unknown> {
  return db()
    .chainsFor("b2b_coupon_campaigns")
    .find((c) => c.has("insert"))
    ?.argsOf("insert")?.[0] as Record<string, unknown>;
}

beforeEach(() => {
  db().reset();
  zaplanowanaOdmowa = false;
  h.lang = "pl";
  h.lists = [
    { id: "vip", label_pl: "Lista VIP", label_en: "VIP list" },
    { id: "partnerzy", label_pl: "Partnerzy", label_en: "Partners" },
  ];
  h.toastSuccess.mockReset();
  h.toastError.mockReset();
});

describe("CampaignCreateDialog - walidacja", () => {
  it("PUSTA nazwa blokuje zapis", async () => {
    // Nazwa jest jedynym identyfikatorem kampanii w panelu i w nazwie pliku
    // CSV - kampania bez nazwy jest nieodnajdywalna.
    renderDialog();
    fireEvent.click(zapisz());
    await waitFor(() => expect(h.toastError).toHaveBeenCalledWith("adminCoupons.enterName"));
    expect(db().chainsFor("b2b_coupon_campaigns")).toHaveLength(0);
  });

  it("sama SPACJA to nadal pusta nazwa", async () => {
    renderDialog();
    fireEvent.change(pole("adminCoupons.name"), { target: { value: "   " } });
    fireEvent.click(zapisz());
    await waitFor(() => expect(h.toastError).toHaveBeenCalledWith("adminCoupons.enterName"));
    expect(db().chainsFor("b2b_coupon_campaigns")).toHaveLength(0);
  });
});

describe("CampaignCreateDialog - ladunek zapisu", () => {
  it("wartosci domyslne przepisu ida do bazy tak, jak je widzi redaktor", async () => {
    // Redaktor moze kliknac „Utworz" nie dotykajac zadnego pola poza nazwa.
    // Wtedy to WLASNIE te liczby zostana przepisem na kody, wiec musza byc
    // tym, co pokazuje formularz: 8 znakow, 100 kodow, 20%.
    renderDialog();
    fireEvent.change(pole("adminCoupons.name"), { target: { value: "Q1 2026 VIP" } });
    fireEvent.click(zapisz());
    await waitFor(() => expect(insertPayload()).toBeDefined());
    expect(insertPayload()).toMatchObject({
      name: "Q1 2026 VIP",
      code_length: 8,
      code_count: 100,
      discount_kind: "percent",
      discount_percent: 20,
    });
  });

  it("DLUGOSC i LICZBA kodow z pol ida do przepisu jako LICZBY", async () => {
    // To sa dwie liczby, ktore RPC `bulk_generate_coupons_for_campaign`
    // mnozy w realne kody. Napis „500" zamiast liczby 500 to albo odmowa
    // typu w bazie, albo - gorzej - porownanie leksykalne limitow.
    renderDialog();
    fireEvent.change(pole("adminCoupons.name"), { target: { value: "Masowa" } });
    fireEvent.change(pole("adminCoupons.codeLength"), { target: { value: "12" } });
    fireEvent.change(pole("adminCoupons.codeCount"), { target: { value: "500" } });
    expect(pole("adminCoupons.codeLength")).toHaveValue(12);
    expect(pole("adminCoupons.codeCount")).toHaveValue(500);
    fireEvent.click(zapisz());
    await waitFor(() => expect(insertPayload()).toBeDefined());
    expect(insertPayload().code_length).toBe(12);
    expect(insertPayload().code_count).toBe(500);
  });

  it("PREFIKS jest podnoszony do wielkich liter JUZ W POLU", async () => {
    // Kontrast z dialogiem pojedynczego kuponu, gdzie wielkie litery robi samo
    // CSS: tutaj wartosc pola faktycznie sie zmienia, wiec to, co widzi
    // redaktor, jest tym, co pojdzie do kazdego kodu kampanii.
    renderDialog();
    const prefiks = pole("adminCoupons.prefix");
    fireEvent.change(prefiks, { target: { value: "nes-" } });
    expect(prefiks).toHaveValue("NES-");
  });

  it("kampania PROCENTOWA nie niesie kwoty ani waluty", async () => {
    renderDialog();
    fireEvent.change(pole("adminCoupons.name"), { target: { value: "Procentowa" } });
    fireEvent.change(pole("adminCoupons.percent"), { target: { value: "35" } });
    fireEvent.click(zapisz());
    await waitFor(() => expect(insertPayload()).toBeDefined());
    expect(insertPayload()).toMatchObject({
      discount_kind: "percent",
      discount_percent: 35,
      discount_cents: null,
      currency: null,
    });
  });

  it("kampania KWOTOWA nie niesie procentu, a waluta idzie WIELKIMI literami", async () => {
    renderDialog();
    fireEvent.change(pole("adminCoupons.name"), { target: { value: "Kwotowa" } });
    fireEvent.change(screen.getAllByRole("combobox")[0], { target: { value: "fixed" } });
    fireEvent.change(pole("adminCoupons.amountCents2"), { target: { value: "4500" } });
    fireEvent.change(pole("adminCoupons.currency"), { target: { value: "eur" } });
    fireEvent.click(zapisz());
    await waitFor(() => expect(insertPayload()).toBeDefined());
    expect(insertPayload()).toMatchObject({
      discount_kind: "fixed",
      discount_percent: null,
      discount_cents: 4500,
      currency: "EUR",
    });
  });

  it("opis jest PRZYCINANY, a pusty zapisuje sie jako NULL", async () => {
    renderDialog();
    fireEvent.change(pole("adminCoupons.name"), { target: { value: "Kampania" } });
    fireEvent.change(pole("adminCoupons.descriptionOptional"), { target: { value: "   " } });
    fireEvent.click(zapisz());
    await waitFor(() => expect(insertPayload()).toBeDefined());
    expect(insertPayload()).toMatchObject({ description: null, newsletter_segment: "vip" });
  });

  it("liczba dni abonamentu zapisuje sie TYLKO razem z poziomem", async () => {
    // Pole startuje z wartoscia „30" i jest zablokowane. Bez tego warunku
    // kazda kampania bez abonamentu zapisywalaby 30 dni dostepu do niczego.
    renderDialog();
    fireEvent.change(pole("adminCoupons.name"), { target: { value: "Bez abonamentu" } });
    fireEvent.click(zapisz());
    await waitFor(() => expect(insertPayload()).toBeDefined());
    expect(insertPayload()).toMatchObject({
      grants_tier_key: null,
      grants_duration_days: null,
    });
  });

  it("wybrany POZIOM odblokowuje pole dni i oba trafiaja do ladunku", async () => {
    renderDialog();
    fireEvent.change(pole("adminCoupons.name"), { target: { value: "Z abonamentem" } });
    expect(pole("adminCoupons.durationDays")).toBeDisabled();
    fireEvent.change(screen.getAllByRole("combobox")[1], { target: { value: "premium" } });
    expect(pole("adminCoupons.durationDays")).not.toBeDisabled();
    fireEvent.change(pole("adminCoupons.durationDays"), { target: { value: "90" } });
    fireEvent.click(zapisz());
    await waitFor(() => expect(insertPayload()).toBeDefined());
    expect(insertPayload()).toMatchObject({
      grants_tier_key: "premium",
      grants_duration_days: 90,
    });
  });

  it("wybor `brak poziomu` zapisuje NULL, a nie techniczne `none`", async () => {
    renderDialog();
    fireEvent.change(pole("adminCoupons.name"), { target: { value: "Bez poziomu" } });
    const listy = screen.getAllByRole("combobox");
    fireEvent.change(listy[1], { target: { value: "vip" } });
    fireEvent.change(listy[1], { target: { value: "none" } });
    fireEvent.click(zapisz());
    await waitFor(() => expect(insertPayload()).toBeDefined());
    expect(insertPayload().grants_tier_key).toBeNull();
  });

  it("lista poziomow pokazuje nazwy z katalogu w jezyku interfejsu", async () => {
    renderDialog();
    expect(screen.getByRole("option", { name: "Premium" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "VIP" })).toBeInTheDocument();
  });

  it("w interfejsie ANGIELSKIM poziomy ida z kolumny `name_en`, nie `name_pl`", async () => {
    // Katalog poziomow trzyma nazwy w dwoch kolumnach. Redaktor pracujacy po
    // angielsku musi widziec te same nazwy, ktore zobaczy klient na fakturze
    // w swoim jezyku - inaczej wybiera poziom po nazwie, ktorej nie zna.
    h.lang = "en";
    db().setResponse("b2b_coupon_campaigns", ok(null));
    render(
      <CampaignCreateDialog
        tiers={[{ key: "member", name_pl: "Czlonek", name_en: "Member" }]}
        onCreated={vi.fn()}
      />,
    );
    expect(screen.getByRole("option", { name: "Member" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Czlonek" })).toBeNull();
  });

  it("w interfejsie POLSKIM ten sam poziom idzie z kolumny `name_pl`", async () => {
    db().setResponse("b2b_coupon_campaigns", ok(null));
    render(
      <CampaignCreateDialog
        tiers={[{ key: "member", name_pl: "Czlonek", name_en: "Member" }]}
        onCreated={vi.fn()}
      />,
    );
    expect(screen.getByRole("option", { name: "Czlonek" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Member" })).toBeNull();
  });

  it("wybrana DATA waznosci zapisuje sie jako ISO", async () => {
    // `DatePickerField` biegnie prawdziwy - razem z nim sprawdzamy, ze wybor
    // dnia w kalendarzu daje znacznik czasu, a nie `undefined`.
    renderDialog();
    fireEvent.change(pole("adminCoupons.name"), { target: { value: "Z data" } });
    fireEvent.click(screen.getByRole("button", { name: /Wybierz dat/ }));
    const komorka = await screen.findByRole("gridcell", { name: "15" });
    fireEvent.click(komorka.querySelector("button") ?? komorka);
    fireEvent.click(zapisz());
    await waitFor(() => expect(insertPayload()).toBeDefined());
    const iso = insertPayload().valid_until;
    expect(typeof iso).toBe("string");
    const koniec = new Date(String(iso));
    expect(koniec.getDate()).toBe(15);
    // „Wazne do 15" obejmuje CALY 15. dzien, nie konczy sie o polnocy na jego poczatku.
    expect([koniec.getHours(), koniec.getMinutes(), koniec.getSeconds()]).toEqual([23, 59, 59]);
  });

  it("BEZ wybranej daty `valid_until` zapisuje sie jako NULL", async () => {
    renderDialog();
    fireEvent.change(pole("adminCoupons.name"), { target: { value: "Bezterminowa" } });
    fireEvent.click(zapisz());
    await waitFor(() => expect(insertPayload()).toBeDefined());
    expect(insertPayload().valid_until).toBeNull();
  });
});

describe("CampaignCreateDialog - wynik zapisu", () => {
  it("SUKCES melduje sie toastem i zamyka dialog przez `onCreated`", async () => {
    const { onCreated } = renderDialog();
    fireEvent.change(pole("adminCoupons.name"), { target: { value: "Kampania OK" } });
    fireEvent.click(zapisz());
    await waitFor(() => expect(onCreated).toHaveBeenCalledTimes(1));
    expect(h.toastSuccess).toHaveBeenCalledWith("adminCoupons.campaignCreatedDraft");
  });

  it("ODMOWA bazy pokazuje komunikat i NIE zamyka dialogu", async () => {
    db().setResponse("b2b_coupon_campaigns", fail("permission denied", "42501"));
    zaplanowanaOdmowa = true;
    const { onCreated } = renderDialog();
    fireEvent.change(pole("adminCoupons.name"), { target: { value: "Kampania odrzucona" } });
    fireEvent.click(zapisz());
    await waitFor(() => expect(h.toastError).toHaveBeenCalledWith("permission denied"));
    expect(onCreated).not.toHaveBeenCalled();
    expect(pole("adminCoupons.name")).toHaveValue("Kampania odrzucona");
  });

  it("po ODMOWIE przycisk zapisu WRACA do stanu klikalnego", async () => {
    db().setResponse("b2b_coupon_campaigns", fail("nie udalo sie zapisac", "XX000"));
    zaplanowanaOdmowa = true;
    renderDialog();
    fireEvent.change(pole("adminCoupons.name"), { target: { value: "Kampania" } });
    fireEvent.click(zapisz());
    await waitFor(() => expect(h.toastError).toHaveBeenCalled());
    expect(zapisz()).not.toBeDisabled();
  });

  it("kampania powstaje jako SZKIC - status ustawia baza, nie formularz", async () => {
    // Formularz swiadomie NIE wysyla `status`: kampania ma sie zaczac od
    // szkicu (domyslka kolumny), zeby zadne pole formularza nie moglo jej
    // od razu oznaczyc jako wygenerowanej albo wyslanej.
    renderDialog();
    fireEvent.change(pole("adminCoupons.name"), { target: { value: "Nowa" } });
    fireEvent.click(zapisz());
    await waitFor(() => expect(insertPayload()).toBeDefined());
    expect(Object.keys(insertPayload())).not.toContain("status");
    expect(Object.keys(insertPayload())).not.toContain("generated_count");
  });
});

describe("CampaignCreateDialog - segment = lista mailingowa (S1, P04, R-25)", () => {
  it("opcje segmentu to listy z ustawien newslettera ORAZ jawna „cala lista”", () => {
    renderDialog(vi.fn(), { segment: null });
    const segment = screen.getByLabelText(SEGMENT) as HTMLSelectElement;
    expect(Array.from(segment.options).map((o) => [o.value, o.textContent])).toEqual([
      ["vip", "Lista VIP"],
      ["partnerzy", "Partnerzy"],
      ["__whole_list__", "adminCoupons.segmentField.wholeList"],
    ]);
  });

  it("zapis niesie IDENTYFIKATOR listy - ten sam, ktory subskrybent ma w preferencjach", async () => {
    renderDialog(vi.fn(), { segment: "partnerzy" });
    fireEvent.change(pole("adminCoupons.name"), { target: { value: "Dla partnerow" } });
    fireEvent.click(zapisz());
    await waitFor(() => expect(insertPayload()).toBeDefined());
    expect(insertPayload().newsletter_segment).toBe("partnerzy");
  });

  it("BEZ wyboru segmentu kampania sie NIE zapisuje - kody nie pojda do wszystkich przez przeoczenie", async () => {
    renderDialog(vi.fn(), { segment: null });
    fireEvent.change(pole("adminCoupons.name"), { target: { value: "Bez segmentu" } });
    fireEvent.click(zapisz());
    await waitFor(() =>
      expect(h.toastError).toHaveBeenCalledWith("adminCoupons.segmentField.required"),
    );
    expect(db().chainsFor("b2b_coupon_campaigns")).toHaveLength(0);
    // Blad jest przy polu (`role="alert"` w atomie FormSelect), nie tylko w toascie.
    expect(screen.getByRole("alert")).toHaveTextContent("adminCoupons.segmentField.required");
  });

  it("„cala lista” zapisuje NULL i pokazuje OSTRZEZENIE przed wyborem", async () => {
    renderDialog(vi.fn(), { segment: "__whole_list__" });
    expect(screen.getByRole("status")).toHaveTextContent(
      "adminCoupons.segmentField.wholeListWarning",
    );
    fireEvent.change(pole("adminCoupons.name"), { target: { value: "Do wszystkich" } });
    fireEvent.click(zapisz());
    await waitFor(() => expect(insertPayload()).toBeDefined());
    expect(insertPayload().newsletter_segment).toBeNull();
  });

  it("brak list w ustawieniach jest powiedziany wprost - zostaje tylko „cala lista”", () => {
    h.lists = [];
    renderDialog(vi.fn(), { segment: null });
    expect(screen.getByText("adminCoupons.segmentField.noLists")).toBeInTheDocument();
    const segment = screen.getByLabelText(SEGMENT) as HTMLSelectElement;
    expect(Array.from(segment.options).map((o) => o.value)).toEqual(["__whole_list__"]);
  });

  it("w interfejsie ANGIELSKIM listy maja etykiety `label_en`", () => {
    h.lang = "en";
    renderDialog(vi.fn(), { segment: null });
    expect(screen.getByRole("option", { name: "VIP list" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Lista VIP" })).toBeNull();
  });
});
