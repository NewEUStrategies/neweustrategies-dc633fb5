// Publiczne formularze (kontakt, brief, newsletter, „Dołącz do nas") kontra
// PRAWDZIWE walidatory serwera.
//
// Panel pozwalał ukryć albo zwolnić pola, których serwer i tak wymagał, więc
// gość widział „Wystąpił błąd", a zgłoszenie przepadało. Tu każde ustawienie
// przechodzi przez ten sam schemat, który stoi na serwerze.
//
// Przy okazji: każda kontrolka ma nazwę dla czytnika ekranu, a dwa egzemplarze
// formularza na jednej stronie nie dzielą identyfikatorów.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import { validateServerFnInput } from "@/test/serverFnHarness";
import { renderWithQueryClient } from "@/test/renderWithQueryClient";

const h = vi.hoisted(() => ({ calls: [] as { fn: unknown; data: unknown }[] }));

vi.mock("@tanstack/react-start", async (importOriginal) => {
  const { serverFnStubModule } = await import("@/test/serverFnHarness");
  return {
    ...(await importOriginal<typeof import("@tanstack/react-start")>()),
    ...serverFnStubModule(),
    useServerFn: (fn: unknown) => (input: { data: unknown }) => {
      h.calls.push({ fn, data: input.data });
      return Promise.resolve({ ok: true, status: "pending" });
    },
  };
});
vi.mock("@tanstack/react-start/server", () => ({ getRequest: () => null }));
vi.mock("@/integrations/supabase/client", async () => {
  const { supabaseFromStub } = await import("@/test/supabaseChain");
  const db = supabaseFromStub();
  return {
    supabase: {
      from: (table: string) => db.from(table),
      auth: {
        getSession: () => Promise.resolve({ data: { session: null } }),
        getUser: () => Promise.resolve({ data: { user: null } }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
      },
    },
  };
});
vi.mock("react-i18next", async () => {
  const { reactI18nextStub } = await import("@/test/i18nStub");
  return reactI18nextStub(() => "pl");
});
vi.mock("@/hooks/useNewsletterSettings", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/hooks/useNewsletterSettings")>();
  return {
    ...actual,
    useNewsletterInlineSettings: () => ({
      data: actual.projectNewsletterInlineSettings({
        ...actual.defaultNewsletterSettings(),
        enabled: true,
        inline_doc: null,
      }),
    }),
  };
});
vi.mock("@/hooks/useMyNewsletterStatus", () => ({ useMyNewsletterStatus: () => ({}) }));
vi.mock("@/hooks/useInterests", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/useInterests")>()),
  useMyInterests: () => ({ data: undefined, userId: null, save: vi.fn() }),
}));

import { ContactFormView } from "../ContactFormView";
import { ContactFormView as MarketingContactFormView } from "../MarketingContactFormView";
import { NewsletterForm } from "@/components/NewsletterForm";
import { JoinUsForm } from "@/components/interests/JoinUsForm";
import { OnboardingFormView } from "@/components/builder/organisms/widget-view/OnboardingFormView";

beforeEach(() => {
  h.calls = [];
});
afterEach(cleanup);

const CUSTOM_CONSENT = (required: boolean) => [
  JSON.stringify({ id: "kontakt", type: "checkbox", labelPl: "Zgoda na kontakt", required }),
];

/** Wypełnia wyłącznie pola oznaczone jako wymagane i zaznacza wskazane zgody. */
function submitRequiredOnly(ticks: readonly (string | RegExp)[] = []): void {
  for (const el of document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
    "input[required], textarea[required]",
  )) {
    if (el.type === "checkbox") continue;
    fireEvent.change(el, { target: { value: el.type === "email" ? "gosc@example.com" : "Treść" } });
  }
  for (const name of ticks) fireEvent.click(screen.getByRole("checkbox", { name }));
  fireEvent.submit(document.querySelector("form")!);
}

async function acceptedPayload(): Promise<Record<string, unknown>> {
  await waitFor(() => expect(h.calls).toHaveLength(1));
  const [{ fn, data }] = h.calls;
  // Walidator rzuca, gdy serwer odrzuciłby zgłoszenie.
  return validateServerFnInput<Record<string, unknown>>(fn, data);
}

const SWITCHES = ["showFirstName", "showLastName", "showMessage"] as const;
const REQUIRES = ["requireFirstName", "requireMessage", "requireConsent"] as const;
const KEYS = [...SWITCHES, ...REQUIRES];

/** Wszystkie układy przełączników (64), łącznie z „ukryte, ale wymagane". */
const CONTACT_CONFIGS = Array.from({ length: 2 ** KEYS.length }, (_, mask) =>
  Object.fromEntries(KEYS.map((key, bit) => [key, (mask >> bit) & 1 ? "1" : "0"])),
);

describe("formularz kontaktowy a walidator serwera", () => {
  it("serwer przyjmuje zgłoszenie z KAŻDEGO układu pól dostępnego w panelu", async () => {
    for (const config of CONTACT_CONFIGS) {
      h.calls = [];
      renderWithQueryClient(<ContactFormView data={config} lang="pl" widgetId="w" />);
      const consent = config.requireConsent === "1";
      submitRequiredOnly(consent ? [CONSENT_PL] : []);
      const sent = await acceptedPayload();
      expect(sent.consent, JSON.stringify(config)).toBe(consent);
      // Polityka najemcy wymaga wiadomości i zgody - brak musi być zadeklarowany.
      const optional = (sent.optionalFields ?? []) as string[];
      if (!sent.message) expect(optional, JSON.stringify(config)).toContain("message");
      if (!sent.consent) expect(optional, JSON.stringify(config)).toContain("consent");
      cleanup();
    }
  });

  it("wyczyszczona w panelu treść zgody i przycisku wraca do domyślnej", async () => {
    renderWithQueryClient(
      <ContactFormView data={{ consentText_pl: "", submitLabel_pl: " " }} lang="pl" />,
    );
    expect(screen.getByRole("button", { name: "Wyślij" })).toBeInTheDocument();
    submitRequiredOnly([CONSENT_PL]);
    expect(await acceptedPayload()).toMatchObject({ consents: [{ text: CONSENT_PL }] });
  });
});

const CONSENT_PL = "Wyrażam zgodę na przetwarzanie danych w celu odpowiedzi na zapytanie.";

describe("własne pole zgody w formularzach", () => {
  const forms: ReadonlyArray<[string, (required: boolean) => ReactElement]> = [
    [
      "kontakt",
      (required) => (
        <ContactFormView
          data={{ customFields: CUSTOM_CONSENT(required), requireConsent: "0" }}
          lang="pl"
        />
      ),
    ],
    [
      "newsletter",
      (required) => (
        <NewsletterForm widgetConfig={{ customFields: CUSTOM_CONSENT(required) }} lang="pl" />
      ),
    ],
    ["join-us", (required) => <JoinUsForm customFieldsSource={CUSTOM_CONSENT(required)} />],
  ];
  /** Stała zgoda „Dołącz do nas" jest osobnym, zawsze wymaganym polem. */
  const tickBuiltIn = (form: string) => {
    if (form === "join-us") {
      fireEvent.click(document.querySelector<HTMLElement>('button[role="checkbox"]')!);
    }
  };

  it.each(forms)("%s: zaznaczona zgoda dociera do serwera", async (form, build) => {
    for (const required of [true, false]) {
      h.calls = [];
      renderWithQueryClient(build(required));
      tickBuiltIn(form);
      submitRequiredOnly([/^Zgoda na kontakt/]);
      expect(await acceptedPayload()).toMatchObject({ custom: { kontakt: "1" } });
      cleanup();
    }
  });

  it.each(forms)("%s: wymagana i niezaznaczona blokuje wysyłkę", async (form, build) => {
    renderWithQueryClient(build(true));
    tickBuiltIn(form);
    submitRequiredOnly();
    await waitFor(() => expect(document.querySelector(".text-destructive")).toBeTruthy());
    expect(h.calls).toEqual([]);
  });
});

const ALL: Record<string, unknown> = {
  showPhone: "1",
  showCompany: "1",
  showSubject: "1",
  showNewsletterOptIn: "1",
  customFields: [
    JSON.stringify({ id: "a", type: "text", labelPl: "Tekst" }),
    JSON.stringify({ id: "b", type: "textarea", labelPl: "Dłuższy tekst" }),
    JSON.stringify({ id: "c", type: "select", labelPl: "Lista", options: [{ value: "x" }] }),
    JSON.stringify({ id: "d", type: "checkbox", labelPl: "Zgoda" }),
  ],
};

const EVERY_FORM: ReadonlyArray<[string, ReactElement]> = [
  ["kontakt", <ContactFormView data={ALL} lang="pl" />],
  ["kontakt (blok)", <MarketingContactFormView showPhone lang="pl" />],
  ["newsletter", <NewsletterForm widgetConfig={ALL} lang="pl" />],
  ["join-us", <JoinUsForm customFieldsSource={ALL.customFields} showPhone showLastName />],
  ["brief", <OnboardingFormView c={{}} lang="pl" />],
];

describe("dostępność formularzy", () => {
  it.each(EVERY_FORM)("%s: każda kontrolka ma nazwę", (_name, form) => {
    renderWithQueryClient(form);
    const controls = screen
      .getAllByRole("textbox")
      .concat(screen.queryAllByRole("combobox"), screen.queryAllByRole("checkbox"));
    for (const control of controls) expect(control, control.outerHTML).toHaveAccessibleName();
  });

  it.each(EVERY_FORM)("%s: dwa egzemplarze nie dzielą identyfikatorów", (_name, form) => {
    renderWithQueryClient(
      <>
        <div>{form}</div>
        <div>{form}</div>
      </>,
    );
    const ids = [...document.querySelectorAll("[id]")].map((el) => el.id);
    expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
  });

  it("błąd zajmuje miejsce etykiety, ale pole zachowuje nazwę i dostaje opis", async () => {
    renderWithQueryClient(<ContactFormView data={{ requireConsent: "0" }} lang="pl" />);
    fireEvent.submit(document.querySelector("form")!);
    const email = await screen.findByRole("textbox", { name: "E-mail" });
    await waitFor(() => expect(email).toHaveAttribute("aria-invalid", "true"));
    expect(email).toHaveAccessibleDescription(/Pole wymagane/);
  });
});
