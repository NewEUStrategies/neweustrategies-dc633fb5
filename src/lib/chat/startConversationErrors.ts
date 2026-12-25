// Odmowy serwera przy otwieraniu rozmowy i wysyłce wiadomości - jeden
// klasyfikator dla wszystkich przycisków i list, które prowadzą do czatu.
//
// Bramki mieszkają w SQL-u, więc klient dostaje wyłącznie tekst wyjątku. Ten
// sam tekst był dopasowywany osobno w czterech miejscach i wszystkie cztery
// zostały przy starym brzmieniu bramki eksperta - baza od dawna mówi
// „requires inmail”, więc okno zapytania nigdy się nie otwierało.
import { expertRequestErrorMessage } from "./expertRequestErrors";

export type StartConversationErrorKind =
  | "expertGate"
  | "tierDisabled"
  | "moduleDisabled"
  | "notInNetwork"
  | "refused"
  | "rateLimited"
  | "generic";

/** Oba brzmienia bramki eksperta: obowiązujące w bazie i historyczne. */
export const EXPERT_GATE_SENTINELS = [
  "chat: expert requires inmail",
  "chat: expert requires request",
] as const;

const MATCHERS: readonly (readonly [string, StartConversationErrorKind])[] = [
  [EXPERT_GATE_SENTINELS[0], "expertGate"],
  [EXPERT_GATE_SENTINELS[1], "expertGate"],
  ["chat: tier disabled", "tierDisabled"],
  ["chat: module disabled", "moduleDisabled"],
  ["not in your network", "notInNetwork"],
  // Jedna klasa dla blokady i niedostępności: osobny komunikat zdradzałby,
  // że druga strona kogoś zablokowała.
  ["chat: blocked", "refused"],
  ["chat: peer not available", "refused"],
  ["chat: recipient unavailable", "refused"],
  ["rate limited", "rateLimited"],
];

export function classifyStartConversationError(error: unknown): StartConversationErrorKind {
  const message = expertRequestErrorMessage(error).toLowerCase();
  return MATCHERS.find(([needle]) => message.includes(needle))?.[1] ?? "generic";
}
