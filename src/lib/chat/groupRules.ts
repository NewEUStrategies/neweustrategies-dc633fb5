// Reguły kręgu wspólne dla okna tworzenia i okna zarządzania: te same granice,
// które sprawdza baza, i jeden komunikat na każdą jej odmowę.
import type { TFunction } from "i18next";
import { toast } from "sonner";
import { expertRequestErrorMessage } from "./expertRequestErrors";
import { textLength } from "./expertRequestForm";
import { toastChatTierUpsell } from "./tierUpsellToast";

/** Najwięcej osób w kręgu, razem z właścicielem. */
export const GROUP_MEMBER_LIMIT = 50;
export const GROUP_TITLE = { min: 2, max: 80 } as const;
export const GROUP_DESCRIPTION_MAX = 500;

export function isGroupTitleValid(title: string): boolean {
  const length = textLength(title);
  return length >= GROUP_TITLE.min && length <= GROUP_TITLE.max;
}

const REFUSALS: readonly (readonly [string, string])[] = [
  ["module disabled", "chat.moduleDisabled"],
  ["invalid group title", "chat.group.titleInvalid"],
  ["members required", "chat.group.membersRequired"],
  ["no eligible members", "chat.group.noEligible"],
  ["too many members", "chat.group.tooMany"],
  ["owner required", "chat.group.ownerRequired"],
  ["group not found", "chat.group.gone"],
  ["not a participant", "chat.group.gone"],
  ["member not found", "chat.group.memberGone"],
];

/** Kogo baza nie dodała. Powodu nie podajemy, bo zdradzałby blokadę albo ustawienia tej osoby. */
export function toastSkipped(
  t: TFunction,
  skipped: readonly string[],
  selected: ReadonlyMap<string, string>,
): void {
  if (skipped.length === 0) return;
  const names = skipped.map((id) => selected.get(id)).join(", ");
  toast.info(t("chat.group.skipped", { names }));
}

/** `fallback` to komunikat danej czynności, gdy powodu nie da się rozpoznać. */
export function toastGroupError(t: TFunction, error: unknown, fallback: string): void {
  const message = expertRequestErrorMessage(error).toLowerCase();
  if (message.includes("tier disabled")) {
    toastChatTierUpsell(t);
    return;
  }
  toast.error(t(REFUSALS.find(([needle]) => message.includes(needle))?.[1] ?? fallback));
}
