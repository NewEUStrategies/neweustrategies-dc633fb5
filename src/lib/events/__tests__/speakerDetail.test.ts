import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: h.rpc } }));

import { parseSpeakerDetail, speakerDetailQueryOptions } from "../speakerDetail";

describe("speaker detail fields", () => {
  it("preserves populated bio in both languages", () => {
    expect(parseSpeakerDetail({ bio_pl: "Biogram", bio_en: "Biography" })).toMatchObject({
      bioPl: "Biogram",
      bioEn: "Biography",
    });
  });
  it("only accepts http(s) social links", () => {
    expect(
      parseSpeakerDetail({
        social_links: {
          linkedin: "https://example.org/person",
          website: "javascript:alert(1)",
          x: "not a URL",
        },
      }).socials,
    ).toEqual({ linkedin: "https://example.org/person" });
  });
  it("does not invent contact when the safe projection withholds it", () => {
    expect(parseSpeakerDetail({ email: null, phone: null })).toMatchObject({
      email: "",
      phone: "",
    });
  });
  it("preserves valid provided contact", () => {
    expect(
      parseSpeakerDetail({ email: "speaker@example.org", phone: "+48 123 456 789" }),
    ).toMatchObject({ email: "speaker@example.org", phone: "+48 123 456 789" });
  });
});

describe("speaker detail query", () => {
  const ask = (viewerId: string | null) =>
    new QueryClient().fetchQuery({
      ...speakerDetailQueryOptions("e-1", "sp-1", false, viewerId),
      retry: false,
    });

  beforeEach(() => h.rpc.mockReset());

  it("asks the database and returns the parsed card", async () => {
    h.rpc.mockResolvedValue({ data: { email: "speaker@example.org", phone: null }, error: null });

    await expect(ask("u-1")).resolves.toMatchObject({ email: "speaker@example.org", phone: "" });
    expect(h.rpc).toHaveBeenCalledWith("event_speaker_detail", {
      p_event_id: "e-1",
      p_speaker_profile_id: "sp-1",
      p_preview: false,
    });
  });

  it("passes a database error on instead of an empty card", async () => {
    h.rpc.mockResolvedValue({ data: null, error: new Error("denied") });

    await expect(ask("u-1")).rejects.toThrow("denied");
  });

  it("keeps the attendee's card out of the visitor's cache", () => {
    // Contact depends on who asks, so signing out must not leave it on the screen.
    const key = (viewerId: string | null) =>
      speakerDetailQueryOptions("e-1", "sp-1", false, viewerId).queryKey;
    expect(key("u-1")).not.toEqual(key(null));
  });
});
