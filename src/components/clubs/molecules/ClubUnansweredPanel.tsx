// Wpisy bez odpowiedzi - lista prowadzącego klubu.
//
// PO CO. Osoba, której pierwszy wpis został bez odpowiedzi, rzadko pisze drugi.
// Sortowanie „Bez odpowiedzi" zna tylko wątki; ta lista zna też wpisy ściany
// i stawia nowe osoby na początku.
//
// DWA NOŚNIKI, JEDNA LISTA. Od `xl` panel otwiera prawą szynę. Niżej szyna leży
// pod całym strumieniem, który doładowuje się w trakcie przewijania, więc
// prowadzący nigdy by do panelu nie doszedł - tam lista otwiera się
// z przycisku obok „Filtrów", w rzędzie, który i tak stoi nad strumieniem.
// W szynie stoją pierwsze trzy wpisy, bez zdania wstępu: pełna lista wypychała
// najbliższe spotkanie poza ekran 800 i 900 px. Reszta rozwija się w miejscu,
// a warstwa pokazuje od razu wszystko.
//
// MILCZY, GDY NIE MA CZEGO POKAZAĆ: ładowanie, pustka, awaria i baza przed
// migracją wyglądają tak samo - to pomoc przy pracy, a nie ekran.
//
// WIERSZ ZAMASKOWANY nie dostaje inicjałów ani linku do profilu; baza nie
// oddaje jego autora i interfejs nie ma go sugerować.
import { useId, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { Reply } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ClubAuthorAvatar } from "@/components/clubs/atoms/ClubAuthorAvatar";
import {
  ClubRailPanel,
  HUB_CONTROL,
  HUB_COUNT,
  HUB_LABEL,
  HUB_LABEL_QUIET,
} from "@/components/clubs/atoms/ClubHubPrimitives";
import { ClubFeedTime } from "@/components/clubs/molecules/ClubFeedCard";
import type { ClubUnansweredItem } from "@/lib/clubs/unansweredApi";
import { useClubUnanswered } from "@/lib/clubs/useClubUnanswered";
import { uiLang } from "@/lib/i18n/format";
import { pickLocalized } from "@/lib/i18n/pickLocalized";
import { cn } from "@/lib/utils";

const PANEL_CONTROL = cn(
  HUB_CONTROL,
  "border-border/60 bg-card text-foreground transition-colors hover:border-primary/40 pointer-coarse:min-h-11",
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
);

const RAIL_ITEMS = 3;

function UnansweredRow({
  item,
  clubSlug,
  onFollow,
}: {
  item: ClubUnansweredItem;
  clubSlug: string;
  onFollow?: () => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const author = item.isMasked
    ? t("club.hub.unanswered.anonymousAuthor")
    : (item.authorName ?? t("club.deletedAuthor"));
  const group = pickLocalized(item, "group_name", lang);
  const text = item.title ?? item.excerpt ?? t("club.hub.unanswered.attachmentPost");
  const reply = {
    className: cn(PANEL_CONTROL, "ml-auto"),
    onClick: onFollow,
    "aria-label": t("club.hub.unanswered.replyAria", { title: text }),
  };

  return (
    <li className="rounded-lg border border-border/60 bg-background/60 p-2">
      <div className="flex items-start gap-2">
        <ClubAuthorAvatar
          name={item.isMasked ? "" : author}
          avatarUrl={item.authorAvatar}
          size="sm"
          muted={item.authorName === null}
        />
        <div className="min-w-0 flex-1">
          <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
            <span className="font-medium text-foreground">{author}</span>
            {" · "}
            <ClubFeedTime iso={item.createdAt} lang={lang} />
            {group !== "" ? ` · ${group}` : null}
          </p>
          {/* W szynie na niskim oknie (laptop 800 px) jeden wiersz: inaczej
              najbliższe spotkanie pod spodem kończy się na samym nagłówku. */}
          <p className="mt-1 line-clamp-2 text-sm leading-snug [overflow-wrap:anywhere] xl:[@media(max-height:50rem)]:line-clamp-1">
            {text}
          </p>
          <div className="mt-1.5 flex items-center gap-2">
            {item.isNewcomer ? (
              <span className={cn(HUB_LABEL, HUB_LABEL_QUIET)}>
                {t("club.hub.unanswered.newcomer")}
              </span>
            ) : null}
            {item.type === "thread" ? (
              <Link
                to="/club/$clubSlug/t/$threadSlug"
                params={{ clubSlug, threadSlug: item.threadSlug }}
                search={{ reply: true }}
                {...reply}
              >
                {t("club.reply")}
              </Link>
            ) : (
              <Link
                to="/club/$clubSlug"
                params={{ clubSlug }}
                search={{ post: item.id, reply: true }}
                // Hub sam przewija do karty wpisu - powrót na górę strony
                // przerywałby to przewijanie.
                resetScroll={false}
                {...reply}
              >
                {t("club.reply")}
              </Link>
            )}
          </div>
        </div>
      </div>
    </li>
  );
}

export function ClubUnansweredPanel({
  clubId,
  clubSlug,
  className,
  showAll = false,
  onFollow,
}: {
  clubId: string;
  clubSlug: string;
  className?: string;
  /** Warstwa ma miejsce na całość; szyna dzieli ekran z innymi panelami. */
  showAll?: boolean;
  /** Wejście w pozycję - warstwa na telefonie zamyka się razem z kliknięciem. */
  onFollow?: () => void;
}) {
  const { t } = useTranslation();
  const { data } = useClubUnanswered(clubId);
  const [expanded, setExpanded] = useState(false);
  const listId = useId();
  if (data === undefined || data.items.length === 0) return null;
  const hidden = showAll ? 0 : Math.max(0, data.items.length - RAIL_ITEMS);
  const items = hidden === 0 || expanded ? data.items : data.items.slice(0, RAIL_ITEMS);

  return (
    <ClubRailPanel
      title={t("club.hub.unanswered.title")}
      icon={Reply}
      className={className}
      action={
        <span className={cn(HUB_COUNT, "bg-primary/10 text-xs font-semibold text-foreground")}>
          <span aria-hidden="true">{data.total}</span>
          <span className="sr-only">{t("club.hub.unanswered.count", { count: data.total })}</span>
        </span>
      }
    >
      {showAll ? (
        <p className="mb-2 text-xs text-muted-foreground">{t("club.hub.unanswered.lead")}</p>
      ) : null}
      <ul id={listId} className="flex flex-col gap-2">
        {items.map((item) => (
          <UnansweredRow key={item.id} item={item} clubSlug={clubSlug} onFollow={onFollow} />
        ))}
      </ul>
      {hidden > 0 ? (
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={listId}
          onClick={() => setExpanded(!expanded)}
          className={cn(PANEL_CONTROL, "mt-2 w-full justify-center")}
        >
          {expanded
            ? t("club.hub.unanswered.less")
            : t("club.hub.unanswered.more", { count: hidden })}
        </button>
      ) : null}
    </ClubRailPanel>
  );
}

/** Wejście poniżej `xl`: licznik w rzędzie wyszukiwania, lista w warstwie. */
export function ClubUnansweredEntry({ clubId, clubSlug }: { clubId: string; clubSlug: string }) {
  const { data } = useClubUnanswered(clubId);
  // Stan otwarcia mieszka niżej: gdy lista opustoszeje, znika razem z warstwą,
  // więc następny czekający wpis nie otworzy jej sam i nie zabierze fokusu.
  if (data === undefined || data.items.length === 0) return null;
  return <UnansweredLayer clubId={clubId} clubSlug={clubSlug} total={data.total} />;
}

function UnansweredLayer({
  clubId,
  clubSlug,
  total,
}: {
  clubId: string;
  clubSlug: string;
  total: number;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        ref={triggerRef}
        aria-label={t("club.hub.unanswered.count", { count: total })}
        className={cn(
          HUB_CONTROL,
          "border-border/60 bg-card text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground xl:hidden",
        )}
      >
        <Reply className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span className="hidden sm:inline">{t("club.hub.unanswered.title")}</span>
        <span className={cn(HUB_COUNT, "bg-primary font-semibold text-primary-foreground")}>
          {total}
        </span>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        aria-label={t("club.hub.unanswered.title")}
        // Portal wyprowadza warstwę poza powłokę klubu - patrz `ClubStreamFilters`.
        data-club-typography=""
        data-club-neutral=""
        collisionPadding={{ top: 8, bottom: 64, left: 12, right: 12 }}
        className="w-[min(22rem,calc(100vw-2rem))] overflow-y-auto overscroll-contain p-0"
        style={{ maxHeight: "min(34rem, var(--radix-popover-content-available-height))" }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          // Fokus stoi już gdzie indziej: w polu dotkniętym obok warstwy albo
          // w komentarzu wybranego wpisu. Przycisk by go odebrał.
          if (document.activeElement !== null && document.activeElement !== document.body) return;
          // Bez przewijania - hub właśnie jedzie do karty wybranego wpisu.
          triggerRef.current?.focus({ preventScroll: true });
        }}
      >
        <ClubUnansweredPanel
          clubId={clubId}
          clubSlug={clubSlug}
          className="border-0 bg-transparent"
          showAll
          onFollow={() => setOpen(false)}
        />
      </PopoverContent>
    </Popover>
  );
}
