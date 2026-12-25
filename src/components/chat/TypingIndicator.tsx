// Dymek „pisze...": w kręgu z imionami, w rozmowie dwóch osób sam awatar i kropki,
// bo imię stoi już w nagłówku.
import { useTranslation } from "react-i18next";
import type { TypingPeople } from "@/lib/chat/useTypingRow";
import { ChatAvatar } from "./ChatAvatar";

export function TypingIndicator({ people, isGroup }: { people: TypingPeople; isGroup: boolean }) {
  const { t } = useTranslation();
  const [first = "", second = ""] = people.names;
  const label =
    people.names.length >= 3
      ? t("chat.typingMany")
      : people.names.length === 2
        ? t("chat.typingTwo", { a: first, b: second })
        : isGroup
          ? t("chat.group.typing", { name: first })
          : `${first} ${t("chat.typing")}`;
  return (
    <div
      role="img"
      aria-label={label}
      className="mt-2 flex items-end gap-1.5 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-200"
    >
      <ChatAvatar name={first || "?"} avatarUrl={people.avatarUrl} size="xs" className="mb-0.5" />
      <div className="flex min-w-0 flex-col items-start gap-0.5">
        {isGroup && (
          <span className="max-w-[240px] truncate px-1 text-[11px] text-muted-foreground">
            {label}
          </span>
        )}
        <div className="flex h-8 items-center gap-1 rounded-[16px] bg-[var(--chat-peer-surface)] px-3 shadow-[var(--chat-peer-shadow)]">
          {[0, 1, 2].map((dot) => (
            <span
              key={dot}
              className="chat-typing-dot h-1.5 w-1.5 rounded-full bg-muted-foreground"
              style={{ animationDelay: `${dot * 160}ms` }}
              aria-hidden
            />
          ))}
        </div>
      </div>
    </div>
  );
}
