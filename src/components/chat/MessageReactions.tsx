// Reakcje na dolnej krawędzi dymka. Dymek z reakcjami ma od dołu większy
// odstęp, więc plakietki nachodzą na jego brzeg, a nie na tekst i godzinę.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { ReactorProfile } from "@/lib/chat/thread";
import type { ReactionRow } from "@/lib/chat/types";
import { cn } from "@/lib/utils";
import { ChatAvatar } from "./ChatAvatar";

/** Starsza reakcja przyszła z historią, a historia pojawia się bez ruchu. */
const FRESH_MS = 5_000;

const isFresh = (row: ReactionRow): boolean => Date.now() - Date.parse(row.created_at) < FRESH_MS;

export interface MessageReactionsProps {
  reactions: ReadonlyArray<ReactionRow>;
  myUserId: string;
  profiles?: ReadonlyMap<string, ReactorProfile>;
  mine: boolean;
  /** Emotki bez dymka nie mają brzegu, na który plakietki mogłyby nachodzić. */
  overlap: boolean;
  onReact: (emoji: string, current: string | null) => void;
}

export function MessageReactions({
  reactions,
  myUserId,
  profiles,
  mine,
  overlap,
  onReact,
}: MessageReactionsProps) {
  if (reactions.length === 0) return null;
  const grouped = new Map<string, ReactionRow[]>();
  for (const row of reactions) grouped.set(row.emoji, [...(grouped.get(row.emoji) ?? []), row]);
  const myReaction = reactions.find((row) => row.user_id === myUserId)?.emoji ?? null;
  return (
    <div
      className={cn(
        "relative z-[1] flex max-w-full flex-wrap gap-1 px-2 pointer-coarse:gap-y-3 pointer-coarse:pb-3",
        overlap ? "-mt-2.5" : "mt-0.5",
        mine ? "justify-end" : "justify-start",
      )}
    >
      {[...grouped].map(([emoji, rows]) => (
        <ReactionChip
          key={emoji}
          emoji={emoji}
          rows={rows}
          myUserId={myUserId}
          profiles={profiles}
          onClick={() => onReact(emoji, myReaction)}
        />
      ))}
    </div>
  );
}

function ReactionChip({
  emoji,
  rows,
  myUserId,
  profiles,
  onClick,
}: {
  emoji: string;
  rows: readonly ReactionRow[];
  myUserId: string;
  profiles?: ReadonlyMap<string, ReactorProfile>;
  onClick: () => void;
}) {
  const { t } = useTranslation();
  const [pop] = useState(() => rows.some(isFresh));
  const mine = rows.some((row) => row.user_id === myUserId);
  const nameOf = (userId: string): string | undefined =>
    userId === myUserId ? t("chat.reactions.you") : profiles?.get(userId)?.display_name;
  const names = rows.flatMap((row) => nameOf(row.user_id) || []);
  const label = [
    t("chat.reactions.reactorsTitle", { emoji }),
    names.join(", "),
    t(mine ? "chat.reactions.removeHint" : "chat.reactions.addHint"),
  ];
  return (
    <Tooltip delayDuration={120}>
      <TooltipTrigger asChild>
        <button
          type="button"
          data-emoji={emoji}
          onClick={onClick}
          aria-pressed={mine}
          aria-label={label.filter(Boolean).join(" \u2022 ")}
          className={cn(
            // Pole dotyku rośnie tylko w dół, w odstęp zostawiony pod rzędem:
            // rozciągnięte w obie strony wchodziło na dymek i sąsiedni rząd.
            "relative after:absolute after:inset-x-0 after:top-0 pointer-coarse:min-h-8 pointer-coarse:after:-bottom-3",
            "inline-flex h-6 min-w-6 items-center justify-center gap-1 rounded-[6px] bg-[var(--chat-peer-surface)] px-1.5 pointer-coarse:min-w-11",
            "text-foreground shadow-[0_1px_2px_rgb(0_0_0/0.14)] transition-shadow focus-visible:outline-2 focus-visible:outline-ring",
            mine
              ? "ring-[1.5px] ring-[var(--chat-user-to)]"
              : "ring-1 ring-border/70 hover:ring-foreground/30",
            pop && "chat-reaction-pop",
          )}
        >
          <span aria-hidden className="text-[13px] leading-none">
            {emoji}
          </span>
          {rows.length > 1 && (
            <span className="text-[11px] font-semibold leading-none tabular-nums">
              {rows.length}
            </span>
          )}
        </button>
      </TooltipTrigger>
      <TooltipContent
        side="top"
        align="center"
        sideOffset={6}
        collisionPadding={12}
        className="z-[100] min-w-[160px] max-w-[240px] overflow-visible rounded-[6px] border-border/70 p-0 shadow-lg"
      >
        <div className="border-b border-border/50 px-2.5 py-1.5 text-[11px] font-semibold text-muted-foreground">
          <span aria-hidden className="mr-1 align-middle text-[13px]">
            {emoji}
          </span>
          {t("chat.reactions.tooltip")}
        </div>
        <ul className="max-h-[180px] overflow-y-auto py-1">
          {rows.map((row) => {
            const name = nameOf(row.user_id) || t("chat.reactions.someone");
            return (
              <li
                key={row.id}
                className="flex items-center gap-2 px-2.5 py-1 text-[12px] text-foreground"
              >
                <ChatAvatar
                  name={name}
                  avatarUrl={profiles?.get(row.user_id)?.avatar_url}
                  size="xs"
                />
                <span className="min-w-0 truncate">{name}</span>
              </li>
            );
          })}
        </ul>
      </TooltipContent>
    </Tooltip>
  );
}
