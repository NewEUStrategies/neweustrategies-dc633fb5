// Granice nazwy kręgu i jedno zdanie na każdą odmowę bazy.
import { beforeEach, describe, expect, it, vi } from "vitest";

const toastError = vi.hoisted(() => vi.fn());
vi.mock("sonner", () => ({ toast: { error: toastError } }));

import i18n from "@/lib/i18n";
import { chatPl } from "@/lib/i18n-chat";
import { expertRequestPl } from "@/lib/i18n-expert-request";
import { isGroupTitleValid, toastGroupError } from "../groupRules";

const { group } = chatPl.chat;

beforeEach(() => toastError.mockClear());

it("nazwa ma od 2 do 80 znaków, bez odstępów z brzegów", () => {
  expect(["K", " K ", "KE", "x".repeat(80), "x".repeat(81)].map(isGroupTitleValid)).toEqual([
    false,
    false,
    true,
    true,
    false,
  ]);
});

describe("toastGroupError", () => {
  it.each([
    ["chat: module disabled", chatPl.chat.moduleDisabled],
    ["chat: invalid group title", group.titleInvalid],
    ["chat: members required", group.membersRequired],
    ["chat: no eligible members", group.noEligible],
    ["chat: too many members", group.tooMany],
    ["chat: owner required", group.ownerRequired],
    ["chat: group not found", group.gone],
    ["chat: not a participant", group.gone],
    ["chat: member not found", group.memberGone],
    ["Failed to fetch", group.renameError],
  ])("%s", (message, text) => {
    // Kształt z klienta Supabase: zwykły obiekt, nie `Error`.
    toastGroupError(i18n.t, { message }, "chat.group.renameError");
    expect(toastError.mock.calls).toEqual([[text]]);
  });

  it("odmowa z powodu planu prowadzi do cennika", () => {
    toastGroupError(i18n.t, { message: "chat: tier disabled" }, "chat.group.createError");
    expect(toastError).toHaveBeenCalledWith(
      expertRequestPl.expertRequest.chatGate.tierDisabledToast,
      expect.objectContaining({ action: expect.anything() }),
    );
  });
});
