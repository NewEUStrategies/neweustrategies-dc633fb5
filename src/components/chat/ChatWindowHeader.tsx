// Molekuła: nagłówek rozmowy - powrót, osoba albo krąg, stan i przyciski.
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ArrowLeft, BellOff, Pin, type LucideIcon } from "lucide-react";
import type { HeaderSubtitle } from "@/lib/chat/thread";
import { cn } from "@/lib/utils";
import { ChatAvatar } from "./ChatAvatar";
import { CHAT_ICON_BUTTON_CLASS } from "./ChatIconButton";

export interface ChatWindowHeaderProps {
  /** Nazwa rozmówcy albo tytuł kręgu. */
  name: string;
  avatarUrl: string | null;
  /** Slug profilu publicznego - zdjęcie staje się linkiem do niego. */
  slug: string | null;
  isGroup: boolean;
  peerOnline: boolean;
  /** Dane zamiast napisu: odmiana liczebników należy do słownika. */
  subtitle: HeaderSubtitle;
  /** Rozmowa dwóch osób: stanowisko i firma rozmówcy. */
  profileMeta: string | null;
  muted: boolean;
  pinned: boolean;
  /** Telefon: powrót do listy rozmów. */
  onBack?: () => void;
  onOpenGroupInfo: () => void;
  /** Szukaj, pliki, menu. */
  actions: ReactNode;
}

function StateBadge({ icon: Icon, label }: { icon: LucideIcon; label: string }) {
  return (
    <span role="img" aria-label={label} title={label} className="shrink-0">
      <Icon className="h-3 w-3 text-muted-foreground" aria-hidden />
    </span>
  );
}

export function ChatWindowHeader(props: ChatWindowHeaderProps) {
  const { t } = useTranslation();
  const { name, avatarUrl, slug, isGroup, peerOnline, subtitle, profileMeta, onBack } = props;

  const status =
    subtitle.kind === "group"
      ? [
          t("chat.group.members", { count: subtitle.members }),
          subtitle.online > 0 && t("chat.group.online", { count: subtitle.online }),
        ]
          .filter(Boolean)
          .join(" · ")
      : t(subtitle.online ? "chat.online" : "chat.offline");

  const title = (
    <span className="min-w-0 flex-1">
      <span className="block truncate text-sm font-semibold leading-5">{name}</span>
      <span className="flex items-center gap-1 text-[11px] leading-4 text-muted-foreground">
        {props.muted && <StateBadge icon={BellOff} label={t("chat.menu.mutedBadge")} />}
        {props.pinned && <StateBadge icon={Pin} label={t("chat.menu.pinnedBadge")} />}
        <span className="truncate">{profileMeta ?? status}</span>
        {profileMeta && <span className="sr-only">{status}</span>}
      </span>
    </span>
  );

  // Nazwa zaczyna się w tym samym miejscu w kręgu i w rozmowie dwóch osób: odnośnik
  // do profilu ma pod palcem 44 px, więc samo zdjęcie dostaje resztę marginesem.
  const profile = !isGroup && slug ? `/people/${slug}` : undefined;
  const avatar = (
    <ChatAvatar
      name={name}
      avatarUrl={avatarUrl}
      online={!isGroup && peerOnline}
      size="md"
      to={profile}
      className={profile ? undefined : "pointer-coarse:mx-0.5"}
    />
  );

  return (
    <div className="flex items-center gap-1.5 border-b border-border/60 bg-card/80 px-2.5 py-2 backdrop-blur supports-[backdrop-filter]:bg-card/70 sm:gap-2.5 sm:px-4 sm:py-3 pointer-coarse:gap-0.5 pointer-coarse:py-1">
      {onBack && (
        <button
          type="button"
          onClick={onBack}
          className={cn(CHAT_ICON_BUTTON_CLASS, "md:hidden")}
          aria-label={t("chat.inbox.backToList")}
        >
          <ArrowLeft className="h-4 w-4" aria-hidden />
        </button>
      )}
      {isGroup ? (
        <button
          type="button"
          onClick={props.onOpenGroupInfo}
          className="flex min-w-0 flex-1 items-center gap-2 rounded-[6px] text-left sm:gap-2.5 transition-colors hover:bg-muted/40 focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:min-h-11"
          aria-haspopup="dialog"
          title={t("chat.group.info")}
        >
          {avatar}
          {title}
        </button>
      ) : (
        <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-2.5">
          {avatar}
          {title}
        </div>
      )}
      {props.actions}
    </div>
  );
}
