// Notka w panelu widgetu „Darowizny" mówi, co jest ustawione w module, a nie
// powtarza na sztywno nazwę jednego operatora.
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { DONATIONS_DEFAULTS, type DonationsConfig } from "@/lib/billing/donationsConfig";
import { DonationsModuleNote } from "../DonationsModuleNote";

vi.mock("react-i18next", async () => {
  const { reactI18nextStub } = await import("@/test/i18nStub");
  return reactI18nextStub();
});
vi.mock("@/lib/billing/donations.functions", () => ({ getDonationsConfig: vi.fn() }));

function renderNote(config: Partial<DonationsConfig>) {
  const client = new QueryClient();
  client.setQueryData(["donations", "config"], { ...DONATIONS_DEFAULTS, ...config });
  render(
    <QueryClientProvider client={client}>
      <DonationsModuleNote />
    </QueryClientProvider>,
  );
}

describe("DonationsModuleNote", () => {
  it.each<[Partial<DonationsConfig>, string]>([
    [{ provider: "stripe" }, "builder.donationsNote.internal"],
    [{ provider: "external" }, "builder.donationsNote.external"],
    [{ enabled: false }, "builder.donationsNote.disabled"],
  ])("ustawienia %j", (config, text) => {
    renderNote(config);
    expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.getByRole("link")).toHaveAttribute("href", "/admin/donations");
  });
});
