// Personalizacja rozmowy: wspólny motyw, tapeta i szybka emotka oraz pseudonimy
// uczestników. Każdy wybór działa od razu, a sprawdza go serwer
// (chat_set_appearance, chat_set_nickname).
import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Check, Palette, Pencil, X } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAuth } from "@/hooks/useAuth";
import { useNicknames, useSetNickname, nicknameFor } from "@/lib/chat/nicknames";
import {
  CHAT_THEMES,
  CHAT_WALLPAPERS,
  DEFAULT_QUICK_EMOJI,
  QUICK_EMOJI_CHOICES,
  normalizeQuickEmoji,
  normalizeTheme,
  normalizeWallpaper,
  themeClass,
  themeDbValue,
  themeLabelKey,
  wallpaperClass,
  wallpaperDbValue,
  wallpaperLabelKey,
  type ChatThemeId,
  type ChatWallpaperId,
} from "@/lib/chat/themes";
import { usePeerProfiles, useSetConversationAppearance } from "@/lib/chat/useConversations";
import type { ConversationView, PeerProfile } from "@/lib/chat/types";
import { cn } from "@/lib/utils";
import { bubbleRadius, OWN_SURFACE, PEER_SURFACE } from "./bubbleSurface";
import { ChatAvatar } from "./ChatAvatar";

export interface ChatAppearanceDialogProps {
  view: ConversationView;
  open: boolean;
  onClose: () => void;
}

/** Dwa dymki w wybranym motywie i na wybranej tapecie. */
function ThemePreview({ theme, wallpaper }: { theme: ChatThemeId; wallpaper: ChatWallpaperId }) {
  const { t } = useTranslation();
  const bubble = "max-w-[75%] px-3 py-1.5 text-[13px] leading-5";
  return (
    <div className={themeClass(theme)}>
      <div
        className={cn("flex flex-col gap-2 rounded-[6px] px-3 py-3", wallpaperClass(wallpaper))}
        aria-hidden
      >
        <div className={cn(bubble, "self-start", bubbleRadius(false, true, true), PEER_SURFACE)}>
          {t("chat.appearance.previewIncoming")}
        </div>
        <div className={cn(bubble, "self-end", bubbleRadius(true, true, true), OWN_SURFACE)}>
          {t("chat.appearance.previewOutgoing")}
        </div>
      </div>
    </div>
  );
}

const STEP: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

interface ChoicesProps<Value extends string> {
  label: string;
  values: readonly Value[];
  value: string;
  onPick: (value: Value) => void;
  /** Nazwa opcji dla czytnika i w dymku, gdy sama treść jej nie niesie. */
  nameOf: (value: Value) => string;
  className: string;
  optionClassName: string;
  children: (value: Value, active: boolean) => ReactNode;
}

/**
 * Wybór jednej opcji. Strzałki tylko przenoszą fokus, a zatwierdza Enter albo
 * spacja: wybór zapisuje się od razu u wszystkich uczestników rozmowy.
 */
function Choices<Value extends string>(props: ChoicesProps<Value>) {
  const { label, values, value, onPick, nameOf, className, optionClassName, children } = props;
  const tabStop = Math.max(0, values.indexOf(value as Value));
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = STEP[event.key];
    if (!step) return;
    event.preventDefault();
    const options = [...event.currentTarget.querySelectorAll<HTMLElement>("[role=radio]")];
    const at = options.findIndex((option) => option === document.activeElement);
    options[(at + step + options.length) % options.length]?.focus();
  };
  return (
    <div role="radiogroup" aria-label={label} className={className} onKeyDown={onKeyDown}>
      {values.map((id, index) => {
        const active = id === value;
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={nameOf(id)}
            title={nameOf(id)}
            tabIndex={index === tabStop ? 0 : -1}
            onClick={() => !active && onPick(id)}
            className={cn(
              "group rounded-[6px] border transition-colors focus-visible:outline-2 focus-visible:outline-ring",
              active
                ? "border-ring bg-muted/60"
                : "border-border/60 hover:border-border hover:bg-muted/40",
              optionClassName,
            )}
          >
            {children(id, active)}
          </button>
        );
      })}
    </div>
  );
}

const TILE = "flex flex-col items-center gap-1 p-1.5";
const TILE_NAME = "w-full truncate text-center text-[11px] leading-tight text-muted-foreground";

/** Osoba z pseudonimem edytowanym w miejscu. */
function NicknameRow({
  conversationId,
  userId,
  isMe,
  profile,
  nickname,
  editing,
  onEditingChange,
}: {
  conversationId: string;
  userId: string;
  isMe: boolean;
  profile: PeerProfile | undefined;
  nickname: string | null;
  editing: boolean;
  onEditingChange: (editing: boolean) => void;
}) {
  const { t } = useTranslation();
  const setNickname = useSetNickname();
  const [draft, setDraft] = useState("");
  const returnFocus = useRef(false);

  const realName = profile?.display_name ?? "...";
  const shownName = nickname ?? realName;

  const startEdit = () => {
    setDraft(nickname ?? "");
    returnFocus.current = true;
    onEditingChange(true);
  };

  const save = () => {
    const trimmed = draft.trim();
    onEditingChange(false);
    if (trimmed === (nickname ?? "")) return;
    setNickname.mutate(
      { conversationId, userId, nickname: trimmed },
      {
        onSuccess: () =>
          toast.success(
            trimmed ? t("chat.appearance.nicknameSaved") : t("chat.appearance.nicknameCleared"),
          ),
        onError: () => toast.error(t("chat.appearance.nicknameError")),
      },
    );
  };

  return (
    <li className="flex items-center gap-2.5 rounded-[6px] px-2 py-1.5">
      <ChatAvatar name={realName} avatarUrl={profile?.avatar_url} size="sm" />
      {editing ? (
        <span className="flex min-w-0 flex-1 items-center gap-1.5">
          <input
            type="text"
            value={draft}
            autoFocus
            maxLength={60}
            placeholder={t("chat.appearance.nicknamePlaceholder")}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              // Bez tego ten sam Enter naciska ołówek, na który wraca skupienie.
              e.preventDefault();
              save();
            }}
            aria-label={t("chat.appearance.nicknameEdit", { name: realName })}
            className="!h-8 pointer-coarse:min-h-11 min-w-0 flex-1 rounded-[6px] border border-input bg-muted/40 px-2 text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <button
            type="button"
            onClick={save}
            disabled={setNickname.isPending}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] pointer-coarse:min-h-11 pointer-coarse:min-w-11 bg-primary text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
            aria-label={t("chat.appearance.nicknameSave")}
            title={t("chat.appearance.nicknameSave")}
          >
            <Check className="h-4 w-4" aria-hidden />
          </button>
          <button
            type="button"
            onClick={() => onEditingChange(false)}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] pointer-coarse:min-h-11 pointer-coarse:min-w-11 border border-border/60 text-muted-foreground transition-colors hover:bg-muted"
            aria-label={t("chat.close")}
            title={t("chat.close")}
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </span>
      ) : (
        <>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13px] font-medium">
              {shownName}
              {isMe && (
                <span className="ml-1 text-[11px] font-normal text-muted-foreground">
                  ({t("chat.you")})
                </span>
              )}
            </span>
            {nickname && (
              <span className="block truncate text-[11px] text-muted-foreground">{realName}</span>
            )}
          </span>
          <button
            type="button"
            ref={(button) => {
              if (!button || !returnFocus.current) return;
              returnFocus.current = false;
              button.focus();
            }}
            onClick={startEdit}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] pointer-coarse:min-h-11 pointer-coarse:min-w-11 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            aria-label={t("chat.appearance.nicknameEdit", { name: realName })}
            title={t("chat.appearance.nicknameEdit", { name: realName })}
          >
            <Pencil className="h-3.5 w-3.5" aria-hidden />
          </button>
        </>
      )}
    </li>
  );
}

export function ChatAppearanceDialog({ view, open, onClose }: ChatAppearanceDialogProps) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const conversationId = view.conversation.id;

  const theme = normalizeTheme(view.conversation.theme);
  const wallpaper = normalizeWallpaper(view.conversation.wallpaper);
  const quickEmoji = normalizeQuickEmoji(view.conversation.quick_emoji);

  const memberIds = [view.me.user_id, ...view.peers.map((p) => p.user_id)];
  const profilesQ = usePeerProfiles(memberIds);
  const nicknamesQ = useNicknames();
  const setAppearance = useSetConversationAppearance();

  const [editingId, setEditingId] = useState<string | null>(null);

  const save = (change: Parameters<typeof setAppearance.mutate>[0]) =>
    setAppearance.mutate(change, { onError: () => toast.error(t("chat.appearance.error")) });

  const sectionHeading = "text-[11px] font-semibold uppercase tracking-wide text-muted-foreground";

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        className="max-w-md gap-0 p-0"
        onEscapeKeyDown={(event) => {
          if (editingId === null) return;
          event.preventDefault();
          setEditingId(null);
        }}
      >
        <DialogHeader className="border-b border-border/60 py-3 pl-4 pr-12 text-left">
          <DialogTitle className="flex min-h-6 items-center gap-2 text-sm">
            <Palette className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
            {t("chat.appearance.title")}
          </DialogTitle>
          <DialogDescription className="text-[12px]">
            {t("chat.appearance.sharedHint")}
          </DialogDescription>
        </DialogHeader>

        <div className="flex max-h-[65vh] flex-col gap-4 overflow-y-auto p-4">
          <section aria-label={t("chat.appearance.preview")}>
            <ThemePreview theme={theme} wallpaper={wallpaper} />
          </section>

          <section>
            <h3 className={cn(sectionHeading, "mb-2")}>{t("chat.appearance.themeSection")}</h3>
            <Choices
              label={t("chat.appearance.themeSection")}
              values={CHAT_THEMES}
              value={theme}
              onPick={(id) => save({ conversationId, theme: themeDbValue(id) })}
              nameOf={(id) => t(themeLabelKey(id))}
              className="grid grid-cols-4 gap-2"
              optionClassName={TILE}
            >
              {(id, active) => (
                <>
                  <span className={themeClass(id)}>
                    <span
                      className={cn(
                        OWN_SURFACE,
                        "flex h-9 w-9 items-center justify-center rounded-full motion-safe:transition-transform motion-safe:group-hover:scale-105",
                      )}
                      data-icon-inherit
                      aria-hidden
                    >
                      {active && <Check className="h-4 w-4" aria-hidden />}
                    </span>
                  </span>
                  <span className={TILE_NAME}>{t(themeLabelKey(id))}</span>
                </>
              )}
            </Choices>
          </section>

          <section>
            <h3 className={cn(sectionHeading, "mb-2")}>{t("chat.appearance.wallpaperSection")}</h3>
            <Choices
              label={t("chat.appearance.wallpaperSection")}
              values={CHAT_WALLPAPERS}
              value={wallpaper}
              onPick={(id) => save({ conversationId, wallpaper: wallpaperDbValue(id) })}
              nameOf={(id) => t(wallpaperLabelKey(id))}
              className={cn("grid grid-cols-4 gap-2", themeClass(theme))}
              optionClassName={TILE}
            >
              {(id, active) => (
                <>
                  <span
                    className={cn(
                      "flex h-9 w-full items-center justify-center rounded-[6px] border border-border/40",
                      wallpaperClass(id),
                    )}
                    aria-hidden
                  >
                    {active && <Check className="h-4 w-4 text-foreground/70" />}
                  </span>
                  <span className={TILE_NAME}>{t(wallpaperLabelKey(id))}</span>
                </>
              )}
            </Choices>
          </section>

          <section>
            <h3 className={cn(sectionHeading, "mb-1")}>{t("chat.appearance.quickEmojiSection")}</h3>
            <p className="mb-2 text-[11px] text-muted-foreground">
              {t("chat.appearance.quickEmojiHint")}
            </p>
            <Choices
              label={t("chat.appearance.quickEmojiSection")}
              values={QUICK_EMOJI_CHOICES}
              value={quickEmoji}
              onPick={(emoji) =>
                save({ conversationId, quickEmoji: emoji === DEFAULT_QUICK_EMOJI ? null : emoji })
              }
              nameOf={(emoji) => emoji}
              className="flex flex-wrap gap-1"
              optionClassName="flex h-9 w-9 items-center justify-center text-lg leading-none pointer-coarse:min-h-11 pointer-coarse:min-w-11"
            >
              {(emoji) => emoji}
            </Choices>
          </section>

          <section>
            <h3 className={cn(sectionHeading, "mb-1")}>{t("chat.appearance.nicknamesSection")}</h3>
            <p className="mb-2 text-[11px] text-muted-foreground">
              {t("chat.appearance.nicknamesHint")}
            </p>
            <ul
              className="flex flex-col gap-0.5"
              aria-label={t("chat.appearance.nicknamesSection")}
            >
              {memberIds.map((id) => (
                <NicknameRow
                  key={id}
                  conversationId={conversationId}
                  userId={id}
                  isMe={id === user?.id}
                  profile={profilesQ.data?.get(id)}
                  nickname={nicknameFor(nicknamesQ.data, conversationId, id)}
                  editing={editingId === id}
                  onEditingChange={(editing) => setEditingId(editing ? id : null)}
                />
              ))}
            </ul>
          </section>
        </div>
      </DialogContent>
    </Dialog>
  );
}
