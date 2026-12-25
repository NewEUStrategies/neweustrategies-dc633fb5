// FILTR TEMATU `/admin/pages` - liczniki liczone po stronie klienta.
//
// CO DOWODZI TEN PLIK. Filtr decyduje, które kubełki tematów redakcja w ogóle
// widzi: pusty kubełek znika z listy, chyba że jest właśnie wybrany (inaczej
// filtr bez wyników nie miałby nazwy). Liczniki biorą się z JEDNEGO zapytania
// o same slugi bieżącego widoku, więc asercje sprawdzają też, że widok kosza
// pyta o strony usunięte, a widok aktywny - o nieusunięte, zawsze w obrębie
// tenanta. Nieudany odczyt nie ma prawa wyglądać jak zero stron.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import type { SupabaseFromStub } from "@/test/supabaseChain";

const stubs = vi.hoisted(() => ({ from: null as SupabaseFromStub | null }));

vi.mock("react-i18next", async () => (await import("@/test/i18nStub")).reactI18nextStub());
vi.mock("@/components/ui/select", async () =>
  (await import("@/test/reactStubs")).radixSelectStub(await import("react")),
);
vi.mock("@/integrations/supabase/client", async () => {
  const { supabaseFromStub } = await import("@/test/supabaseChain");
  const from = supabaseFromStub();
  stubs.from = from;
  return { supabase: { from: from.from } };
});

import { fail, ok } from "@/test/supabaseChain";
import { renderWithQueryClient } from "@/test/renderWithQueryClient";
import { TOPICS } from "@/lib/admin/pageTopics";
import { TopicFilter } from "../TopicFilter";

function db(): SupabaseFromStub {
  if (!stubs.from) throw new Error("Atrapa klienta Supabase nie powstała");
  return stubs.from;
}

const SLUGS = ["home", "blog", "regulamin", "zupelnie-inna-strona"];
const ALL = "admin.pages.topicAll";

beforeEach(() => {
  db().reset();
  db().setResponse("pages", ok(SLUGS.map((slug) => ({ slug }))));
});

afterEach(cleanup);

const select = () => screen.getByRole("combobox") as HTMLSelectElement;
const options = () => Array.from(select().options).map((o) => o.textContent ?? "");

describe("TopicFilter - liczniki", () => {
  it("„Wszystkie tematy” liczą całość, a każdy slug trafia do dokładnie jednego tematu", async () => {
    renderWithQueryClient(
      <TopicFilter tenantId="t1" view="active" value="all" onChange={() => {}} lang="pl" />,
    );
    await waitFor(() => expect(options()).toContain(`${ALL} (4)`));
    expect(options()).toContain("Strony podstawowe (2)");
    const sum = options()
      .filter((label) => !label.startsWith(ALL))
      .reduce((acc, label) => acc + Number(label.match(/\((\d+)\)$/)?.[1] ?? 0), 0);
    expect(sum).toBe(4);
  });

  it("pusty kubełek znika, ale wybrany pusty kubełek zostaje", async () => {
    const { rerender, queryClient } = renderWithQueryClient(
      <TopicFilter tenantId="t1" view="active" value="all" onChange={() => {}} lang="pl" />,
    );
    await waitFor(() => expect(options()).toContain(`${ALL} (4)`));
    expect(options().some((label) => label.startsWith("Podcasty"))).toBe(false);

    rerender(
      <QueryClientProvider client={queryClient}>
        <TopicFilter tenantId="t1" view="active" value="podcasts" onChange={() => {}} lang="pl" />
      </QueryClientProvider>,
    );
    expect(select().value).toBe("podcasts");
    expect(options()).toContain("Podcasty (0)");
  });

  it("wybór oddaje klucz tematu", async () => {
    const onChange = vi.fn();
    renderWithQueryClient(
      <TopicFilter tenantId="t1" view="active" value="all" onChange={onChange} lang="pl" />,
    );
    await waitFor(() => expect(options()).toContain("Strony podstawowe (2)"));
    fireEvent.change(select(), { target: { value: "basic" } });
    expect(onChange).toHaveBeenCalledWith("basic");
  });

  it("etykiety tematów idą za językiem panelu", async () => {
    renderWithQueryClient(
      <TopicFilter tenantId="t1" view="active" value="all" onChange={() => {}} lang="en" />,
    );
    await waitFor(() => expect(options()).toContain("Basic pages (2)"));
  });
});

describe("TopicFilter - zapytanie", () => {
  it("widok aktywny pyta o NIEUSUNIĘTE strony tenanta", async () => {
    renderWithQueryClient(
      <TopicFilter tenantId="t1" view="active" value="all" onChange={() => {}} lang="pl" />,
    );
    await waitFor(() => expect(db().lastChain("pages")).toBeTruthy());
    const chain = db().lastChain("pages");
    expect(chain?.argsOf("select")).toEqual(["slug"]);
    expect(chain?.argsOf("eq")).toEqual(["tenant_id", "t1"]);
    expect(chain?.argsOf("is")).toEqual(["deleted_at", null]);
    expect(chain?.has("not")).toBe(false);
  });

  it("widok kosza pyta o strony USUNIĘTE", async () => {
    renderWithQueryClient(
      <TopicFilter tenantId="t1" view="trash" value="all" onChange={() => {}} lang="pl" />,
    );
    await waitFor(() => expect(db().lastChain("pages")).toBeTruthy());
    const chain = db().lastChain("pages");
    expect(chain?.argsOf("not")).toEqual(["deleted_at", "is", null]);
    expect(chain?.has("is")).toBe(false);
  });

  it("bez tenanta nie ma zapytania ani zmyślonych liczb", () => {
    renderWithQueryClient(
      <TopicFilter tenantId={null} view="active" value="all" onChange={() => {}} lang="pl" />,
    );
    expect(db().chainsFor("pages")).toHaveLength(0);
    expect(options()).toEqual([ALL]);
  });

  it("błąd odczytu nie udaje zera: tematy zostają do wyboru, bez liczb", async () => {
    db().setResponse("pages", fail("permission denied"));
    renderWithQueryClient(
      <TopicFilter tenantId="t1" view="active" value="all" onChange={() => {}} lang="pl" />,
    );
    await waitFor(() => expect(options()).toHaveLength(TOPICS.length));
    expect(options().some((label) => /\(\d+\)$/.test(label))).toBe(false);
  });

  it("pusta odpowiedź (`data: null`) to zero stron, nie awaria", async () => {
    db().setResponse("pages", ok(null));
    renderWithQueryClient(
      <TopicFilter tenantId="t1" view="active" value="all" onChange={() => {}} lang="pl" />,
    );
    await waitFor(() => expect(options()).toEqual([`${ALL} (0)`]));
  });
});
