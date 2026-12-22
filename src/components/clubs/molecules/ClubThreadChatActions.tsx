// Molekuła: wątek -> czat. „Wyślij w wiadomości” i „Utwórz krąg roboczy”.
//
// Do trasy wątku wchodzą tylko te dwa przyciski; okna, wyszukiwarka osób
// i wysyłka wiadomości ładują się po pierwszym kliknięciu.
//
// Komponent nie dostaje autora ani niczego, co mówi o autorstwie, więc autor
// wątku anonimowego widzi dokładnie to samo, co każdy inny.
import { lazy, Suspense, useState } from "react";
import { useTranslation } from "react-i18next";
import { Send, UsersRound } from "lucide-react";
import {
  ClubHoverActionBody,
  clubHoverActionClass,
} from "@/components/clubs/atoms/ClubHoverAction";
import { useAuth } from "@/hooks/useAuth";
import {
  buildThreadShare,
  effectiveThreadVisibility,
  isThreadShareable,
} from "@/lib/clubs/threadChatShare";
import { useClubGroups } from "@/lib/clubs/useClubs";
import { useCommunityModules } from "@/lib/community/useCommunityModules";
import { ensureClubI18n } from "@/lib/i18n-club";

const loadShareDialog = () =>
  import("@/components/clubs/organisms/ClubThreadShareDialog").then((m) => ({
    default: m.ClubThreadShareDialog,
  }));
const loadCircleDialog = () =>
  import("@/components/clubs/organisms/ClubThreadCircleDialog").then((m) => ({
    default: m.ClubThreadCircleDialog,
  }));
const ShareDialogLazy = lazy(loadShareDialog);
const CircleDialogLazy = lazy(loadCircleDialog);

/** Rozgrzanie paczki z zamiaru; brak sieci ponowi import przy otwarciu. */
const warm = (load: () => Promise<unknown>) => () => void load().catch(() => undefined);

const ACTIONS = [
  { id: "send", icon: Send, onIntent: warm(loadShareDialog) },
  { id: "circle", icon: UsersRound, onIntent: warm(loadCircleDialog) },
] as const;
type ActionId = (typeof ACTIONS)[number]["id"];

export interface ClubThreadChatActionsProps {
  clubId: string;
  clubSlug: string;
  clubVisibility: string;
  groupId: string | null;
  threadSlug: string;
  threadTitle: string;
  threadStatus: string;
  attributionMode: string;
}

export function ClubThreadChatActions({
  clubId,
  clubSlug,
  clubVisibility,
  groupId,
  threadSlug,
  threadTitle,
  threadStatus,
  attributionMode,
}: ClubThreadChatActionsProps) {
  ensureClubI18n();
  const { t } = useTranslation();
  const { user } = useAuth();
  const chatEnabled = useCommunityModules().chat_enabled;
  // To samo zapytanie, które wczytuje rama strony klubu - bez nowego żądania.
  const groupsQ = useClubGroups(clubId);
  const [open, setOpen] = useState<ActionId | null>(null);
  // Okno raz otwarte zostaje zamontowane, żeby dograć zamknięcie i dokończyć
  // wysyłkę, która jeszcze trwa.
  const [opened, setOpened] = useState<ReadonlySet<ActionId>>(new Set());

  if (!user || !chatEnabled || !isThreadShareable(threadStatus)) return null;

  const share = buildThreadShare({
    origin: window.location.origin,
    clubSlug,
    threadSlug,
    title: threadTitle,
    visibility: effectiveThreadVisibility(clubVisibility, groupId, groupsQ.data),
  });
  const labels: Record<ActionId, string> = {
    send: t("club.chatBridge.send"),
    circle: t("club.chatBridge.circle"),
  };
  const dialogProps = (id: ActionId) => ({
    open: open === id,
    onOpenChange: (next: boolean) => setOpen(next ? id : null),
    share,
  });

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {ACTIONS.map(({ id, icon, onIntent }) => (
        <button
          key={id}
          type="button"
          aria-haspopup="dialog"
          onPointerEnter={onIntent}
          onFocus={onIntent}
          onClick={() => {
            setOpened((prev) => new Set(prev).add(id));
            setOpen(id);
          }}
          className={clubHoverActionClass({ className: "pointer-coarse:min-h-11" })}
        >
          <ClubHoverActionBody icon={icon} label={labels[id]} expanded />
        </button>
      ))}
      <Suspense fallback={null}>
        {opened.has("send") ? <ShareDialogLazy {...dialogProps("send")} /> : null}
      </Suspense>
      <Suspense fallback={null}>
        {opened.has("circle") ? (
          <CircleDialogLazy {...dialogProps("circle")} chatham={attributionMode === "chatham"} />
        ) : null}
      </Suspense>
    </div>
  );
}
