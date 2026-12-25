// Lista ankiet do osadzenia. Strona nie pokazuje ankiety klubu, więc redaktor nie
// może jej wybrać: dostałby na stronie puste miejsce bez wyjaśnienia.
import { screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { ok, type SupabaseFromStub } from "@/test/supabaseChain";
import { renderWithQueryClient } from "@/test/renderWithQueryClient";

vi.mock("@/integrations/supabase/client", async () => {
  const { supabaseFromStub } = await import("@/test/supabaseChain");
  return { supabase: supabaseFromStub() };
});

import { supabase } from "@/integrations/supabase/client";
import { PollEditor } from "../PollEditor";

it("czyta ankiety bez klubowych, najnowsze najpierw", async () => {
  const stub = supabase as unknown as SupabaseFromStub;
  stub.setResponse(
    "polls",
    ok([{ id: "p1", question_pl: "Wspólna armia?", question_en: "", status: "open" }]),
  );
  renderWithQueryClient(
    <PollEditor block={{ id: "b1", type: "poll", data: { pollId: "p1" } }} onChange={vi.fn()} />,
  );
  expect(await screen.findByText(/Wspólna armia\?/)).toBeInTheDocument();
  const query = stub.lastChain("polls");
  expect(query?.argsOf("is")).toEqual(["club_thread_id", null]);
  expect(query?.argsOf("order")).toEqual(["created_at", { ascending: false }]);
});
