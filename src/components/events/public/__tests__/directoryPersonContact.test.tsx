// Kontakt prelegenta w oknie osoby.
//
// Kto widzi e-mail i telefon, rozstrzyga BAZA (`event_speaker_detail`, migracja
// 20261222170400; macierz widzów: supabase/tests/event_speaker_detail_test.sql).
// Tu jest druga połowa: okno pokazuje kontakt tylko wtedy, gdy baza go oddała,
// a bez niego nie zostawia pustego działu ani śladu, że coś zostało ukryte.
import type { ReactNode } from "react";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PublicSpeakerRow } from "@/lib/builder/speakersQuery";

const h = vi.hoisted(() => ({ rpc: vi.fn(), user: null as { id: string } | null }));

vi.mock("react-i18next", async () => {
  const { reactI18nextStub } = await import("@/test/i18nStub");
  return reactI18nextStub();
});
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: h.rpc } }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: h.user }) }));
vi.mock("@/components/events/SpeakerMaterialsList", () => ({ SpeakerMaterialsList: () => null }));

import { DirectoryPersonView } from "@/components/events/public/directory/DirectoryPersonView";
import { buildEventDirectory } from "@/lib/events/eventDirectory";

const SPEAKER: PublicSpeakerRow = {
  user_id: "",
  speaker_profile_id: "sp-1",
  slug: null,
  display_name: "Anna Kowalska",
  avatar_url: null,
  job_title: "Dyrektor",
  company: "NASK",
  headline_pl: null,
  headline_en: null,
  bio_pl: null,
  bio_en: null,
  topics_pl: [],
  topics_en: [],
  languages: [],
  talks_count: 0,
  rating: 0,
  reviews_count: 0,
  is_expert: false,
  has_speaker_profile: true,
  sort_order: 0,
};
const PUBLIC_PART = { bio_pl: "Biogram prelegentki", bio_en: null, social_links: {} };

const newClient = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });

function Providers({ client, children }: { client: QueryClient; children: ReactNode }) {
  return (
    <QueryClientProvider client={client}>
      <Dialog open>
        <DialogContent aria-describedby={undefined}>{children}</DialogContent>
      </Dialog>
    </QueryClientProvider>
  );
}

function view(live: boolean, client: QueryClient) {
  const directory = buildEventDirectory({ speakers: [SPEAKER] }, "pl");
  const [person] = [...directory.people.values()];
  return (
    <Providers client={client}>
      <DirectoryPersonView
        person={person}
        directory={directory}
        lang="pl"
        slug="kongres"
        eventId="e-1"
        live={live}
        titleId="t"
        onOpenCompany={() => undefined}
      />
    </Providers>
  );
}

const open = (live: boolean) => render(view(live, newClient()));

const answer = (contact: { email: string | null; phone: string | null }) =>
  h.rpc.mockResolvedValue({ data: { ...PUBLIC_PART, ...contact }, error: null });

beforeEach(() => {
  h.rpc.mockReset();
  h.user = null;
});

describe("DirectoryPersonView - kontakt prelegenta", () => {
  it("bez kontaktu z bazy: biogram jest, działu „Kontakt” nie ma", async () => {
    answer({ email: null, phone: null });
    open(true);

    expect(await screen.findByText("Biogram prelegentki")).toBeInTheDocument();
    expect(screen.queryByText("eventFront.directory.contact")).toBeNull();
    expect(document.querySelector('a[href^="mailto:"], a[href^="tel:"]')).toBeNull();
    expect(h.rpc).toHaveBeenCalledWith("event_speaker_detail", {
      p_event_id: "e-1",
      p_speaker_profile_id: "sp-1",
      p_preview: false,
    });
  });

  it("uczestnik: e-mail i telefon jako odnośniki", async () => {
    h.user = { id: "u-1" };
    answer({ email: "anna@example.org", phone: "+48 500 000 001" });
    open(true);

    expect(await screen.findByRole("link", { name: "anna@example.org" })).toHaveAttribute(
      "href",
      "mailto:anna@example.org",
    );
    expect(screen.getByRole("link", { name: "+48 500 000 001" })).toHaveAttribute(
      "href",
      "tel:+48500000001",
    );
    expect(screen.getByText("eventFront.directory.contact")).toBeInTheDocument();
  });

  it.each([
    ["sam e-mail", { email: "anna@example.org", phone: null }, "anna@example.org"],
    ["sam telefon", { email: null, phone: "+48 500 000 001" }, "+48 500 000 001"],
  ])("%s: dział pokazuje tylko to, co udostępniono", async (_nazwa, contact, name) => {
    h.user = { id: "u-1" };
    answer(contact);
    open(true);

    expect(await screen.findByRole("link", { name })).toBeInTheDocument();
    expect(document.querySelectorAll('a[href^="mailto:"], a[href^="tel:"]')).toHaveLength(1);
  });

  it("logowanie nie zostawia karty gościa z pamięci: uczestnik dostaje własną odpowiedź", async () => {
    const client = newClient();
    answer({ email: null, phone: null });
    const { rerender } = render(view(true, client));
    expect(await screen.findByText("Biogram prelegentki")).toBeInTheDocument();

    h.user = { id: "u-1" };
    answer({ email: "anna@example.org", phone: null });
    rerender(view(true, client));

    expect(await screen.findByRole("link", { name: "anna@example.org" })).toBeInTheDocument();
    expect(h.rpc).toHaveBeenCalledTimes(2);
  });

  it("podgląd w studiu pyta w trybie podglądu, a bez konta nie pyta wcale", async () => {
    answer({ email: null, phone: null });
    open(false);
    expect(h.rpc).not.toHaveBeenCalled();

    h.user = { id: "admin" };
    open(false);
    await vi.waitFor(() =>
      expect(h.rpc).toHaveBeenCalledWith(
        "event_speaker_detail",
        expect.objectContaining({ p_preview: true }),
      ),
    );
  });
});
