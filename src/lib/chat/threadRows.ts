// Wiersze wątku: gdzie zaczyna się nowy dzień i które wiadomości tworzą grupę.
import { crossesDay, sameGroup } from "./time";
import type { ChatMessage } from "./types";

export interface ThreadRow {
  message: ChatMessage;
  newDay: boolean;
  groupStart: boolean;
  groupEnd: boolean;
}

const joined = (a: ChatMessage, b: ChatMessage): boolean =>
  a.sender_id === b.sender_id &&
  !crossesDay(a.created_at, b.created_at) &&
  sameGroup(a.created_at, b.created_at);

export function threadRows(messages: readonly ChatMessage[]): ThreadRow[] {
  return messages.map((message, index) => {
    const prev = messages[index - 1];
    const next = messages[index + 1];
    return {
      message,
      newDay: crossesDay(prev?.created_at, message.created_at),
      groupStart: !prev || !joined(prev, message),
      groupEnd: !next || !joined(message, next),
    };
  });
}
