import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { RebuildWaitlistForm } from "../RebuildWaitlistForm";

const h = vi.hoisted(() => ({ submit: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: () => h.submit }));
vi.mock("@/lib/contact.functions", () => ({ submitContactMessage: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: React.ReactNode }) => <span>{children}</span>,
}));
beforeEach(() => h.submit.mockReset());

it("does not submit without explicit relaunch consent", () => {
  render(<RebuildWaitlistForm lang="pl" />);
  fireEvent.change(screen.getByLabelText("Adres e-mail"), {
    target: { value: "reader@example.org" },
  });
  fireEvent.submit(screen.getByRole("form"));
  expect(h.submit).not.toHaveBeenCalled();
  expect(screen.getByRole("alert")).toBeInTheDocument();
});

it("shows success only after persistence and never opts into newsletter", async () => {
  h.submit.mockResolvedValue({ ok: true, id: "saved-id" });
  render(<RebuildWaitlistForm lang="en" />);
  fireEvent.change(screen.getByLabelText("Email address"), {
    target: { value: "reader@example.org" },
  });
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.submit(screen.getByRole("form"));
  await waitFor(() =>
    expect(screen.getByRole("status")).toHaveTextContent("Your request has been received"),
  );
  expect(h.submit).toHaveBeenCalledWith({
    data: expect.objectContaining({
      newsletterOptIn: false,
      consent: true,
      formId: "homepage-rebuild-waitlist",
    }),
  });
});

it("preserves the email and never claims success when Cloud is unavailable", async () => {
  h.submit.mockResolvedValue({ ok: false });
  render(<RebuildWaitlistForm lang="pl" />);
  fireEvent.change(screen.getByLabelText("Adres e-mail"), {
    target: { value: "reader@example.org" },
  });
  fireEvent.click(screen.getByRole("checkbox"));
  await act(async () => {
    fireEvent.submit(screen.getByRole("form"));
  });
  await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Nie udało się zapisać"));
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
  expect(screen.getByLabelText("Adres e-mail")).toHaveValue("reader@example.org");
});
