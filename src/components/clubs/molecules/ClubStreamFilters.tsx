// Molekuła: zawężenia i kolejność strumienia za JEDNYM przyciskiem „Filtry".
//
// PO CO. Nad strumieniem stały osobno: działy, porządek, rodzaje, „Więcej"
// i obszary - na telefonie pięć rzędów kontrolek, zanim pojawił się pierwszy
// temat. Czytelnik zawęża rzadko, a czyta zawsze, więc wybór chowa się za
// przyciskiem, a na wierzchu zostaje wyłącznie to, co AKTUALNIE działa.
//
// UKRYTE NIE ZNACZY CICHE. Przycisk niesie licznik, a każde czynne zawężenie
// stoi nad strumieniem jako chip, który zdejmuje się jednym dotknięciem. Rząd
// chipów istnieje tylko wtedy, gdy coś jest włączone.
//
// DLACZEGO OSOBNO OD `ClubSegmented` NAD STRUMIENIEM. Tamten przełącznik
// zmienia ŹRÓDŁO (wątki / dokumenty / terminy), ten zawęża JEDNO źródło.
//
// DZIAŁ jest wyjątkiem: od `lg` wybiera się go w szynie, a wybrany ma własny
// panel z czyszczeniem - dlatego jego sekcja i chip stoją tylko poniżej `lg`,
// choć do licznika wchodzi zawsze.
//
// Filtry idą do RPC, nie do przeglądarki: `club_threads_list` przyjmuje
// `p_kind`, `p_anchored` i `p_unread_only` od migracji A26, a filtrowanie
// strony kursorowej po jej pobraniu dawałoby niepełne strony.
import { lazy, Suspense, useState, type RefObject } from "react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { SlidersHorizontal, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { HUB_CONTROL, HUB_COUNT } from "@/components/clubs/atoms/ClubHubPrimitives";
import { clubGroupName } from "@/components/clubs/molecules/ClubGroupTree";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { uiLang } from "@/lib/i18n/format";
import { topicLabel, type ClubTopicOption } from "@/lib/clubs/topicCatalog";
import type {
  ClubGroupRow,
  ClubThreadKind,
  ClubThreadListRow,
  ClubThreadSort,
} from "@/lib/clubs/types";

const ClubStreamFilterPanel = lazy(() =>
  import("@/components/clubs/molecules/ClubStreamFilterPanel").then((m) => ({
    default: m.ClubStreamFilterPanel,
  })),
);

/** Porządek domyślny - tylko odstępstwo od niego jest zawężeniem wartym chipa. */
export const DEFAULT_CLUB_SORT: ClubThreadSort = "hot";

export interface ClubStreamFilterState {
  groups: readonly ClubGroupRow[];
  groupId: string | null;
  onGroupChange: (next: string | null) => void;
  /** Dokumenty, terminy i wpisy nie mają rodzaju ani obszaru - zostaje sam dział. */
  threadFilters: boolean;
  kind: ClubThreadKind | null;
  onKindChange: (next: ClubThreadKind | null) => void;
  anchoredOnly: boolean;
  onAnchoredOnlyChange: (next: boolean) => void;
  unreadOnly: boolean;
  onUnreadOnlyChange: (next: boolean) => void;
  /** Nieprzeczytane liczą się z `last_read_at` wołającego - bez sesji filtr
   *  zwróciłby pustkę i sugerował, że klub jest pusty. */
  canFilterUnread: boolean;
  topic: string | null;
  onTopicChange: (next: string | null) => void;
  /** Wątki CAŁEGO klubu - liczniki obszarów nie mówią o bieżącym zawężeniu. */
  threads: readonly ClubThreadListRow[];
  catalog: readonly ClubTopicOption[];
  sort: ClubThreadSort;
  sorts: readonly ClubThreadSort[];
  onSortChange: (next: ClubThreadSort) => void;
}

interface ActiveFilter {
  key: "group" | "kind" | "anchored" | "unread" | "topic" | "sort";
  label: string;
  clear: () => void;
}

function activeFilters(
  state: ClubStreamFilterState,
  t: TFunction,
  lang: "pl" | "en",
): readonly ActiveFilter[] {
  const out: ActiveFilter[] = [];
  const group = state.groups.find((row) => row.id === state.groupId);
  if (group !== undefined) {
    out.push({
      key: "group",
      label: clubGroupName(group, lang),
      clear: () => state.onGroupChange(null),
    });
  }
  if (!state.threadFilters) return out;
  if (state.kind !== null) {
    out.push({
      key: "kind",
      label: t(`club.kind.${state.kind}`),
      clear: () => state.onKindChange(null),
    });
  }
  if (state.anchoredOnly) {
    out.push({
      key: "anchored",
      label: t("club.filters.anchorOnly"),
      clear: () => state.onAnchoredOnlyChange(false),
    });
  }
  if (state.canFilterUnread && state.unreadOnly) {
    out.push({
      key: "unread",
      label: t("club.filters.unreadOnly"),
      clear: () => state.onUnreadOnlyChange(false),
    });
  }
  if (state.topic !== null) {
    out.push({
      key: "topic",
      label: topicLabel(state.topic, lang, state.catalog),
      clear: () => state.onTopicChange(null),
    });
  }
  if (state.sort !== DEFAULT_CLUB_SORT) {
    out.push({
      key: "sort",
      label: t(`club.sort.${state.sort}`),
      clear: () => state.onSortChange(DEFAULT_CLUB_SORT),
    });
  }
  return out;
}

/** Przycisk „Filtry" z licznikiem i warstwą wyboru. */
export function ClubStreamFilters({
  state,
  triggerRef,
}: {
  state: ClubStreamFilterState;
  /** Wspólny z rzędem chipów: po zdjęciu chipa fokus wraca na ten przycisk. */
  triggerRef: RefObject<HTMLButtonElement | null>;
}) {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const active = activeFilters(state, t, uiLang(i18n.language));

  // Bez wątków zostaje sam dział, a ten od `lg` wybiera się w szynie.
  if (!state.threadFilters && state.groups.length === 0) return null;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        ref={triggerRef}
        data-testid="club-filters-trigger"
        aria-label={
          active.length > 0 ? t("club.filters.openLabel", { count: active.length }) : undefined
        }
        className={cn(
          HUB_CONTROL,
          "px-3 transition-colors",
          active.length > 0
            ? "border-primary/40 bg-primary/10 text-primary"
            : "border-border/60 bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground",
          !state.threadFilters && "lg:hidden",
        )}
      >
        <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{t("club.filters.title")}</span>
        {active.length > 0 ? (
          <span className={cn(HUB_COUNT, "bg-primary font-semibold text-primary-foreground")}>
            {active.length}
          </span>
        ) : null}
      </PopoverTrigger>
      <PopoverContent
        align="end"
        aria-label={t("club.filters.title")}
        // Portal wyprowadza warstwę poza powłokę klubu, więc skala pisma
        // i neutralna paleta muszą przyjechać razem z nią.
        data-club-typography=""
        data-club-neutral=""
        // Dolny margines zostawia miejsce na przyklejony pasek nawigacji.
        collisionPadding={{ top: 8, bottom: 64, left: 12, right: 12 }}
        className="flex w-[min(22rem,calc(100vw-2rem))] flex-col p-0"
        style={{ maxHeight: "min(34rem, var(--radix-popover-content-available-height))" }}
      >
        {/* Zaślepka ma wysokość zbliżoną do treści: po niej Radix wybiera stronę,
            po której warstwa się otworzy - niska zostawiała na telefonie pasek
            wyboru wysoki na trzy chipy. */}
        <Suspense fallback={<div className="h-80" aria-busy="true" />}>
          <ClubStreamFilterPanel
            state={state}
            onClear={active.length > 0 ? () => active.forEach((item) => item.clear()) : null}
            onDone={() => setOpen(false)}
          />
        </Suspense>
      </PopoverContent>
    </Popover>
  );
}

/** Czynne zawężenia nad strumieniem - każde zdejmuje się osobno. */
export function ClubActiveFilterChips({
  state,
  triggerRef,
  className,
}: {
  state: ClubStreamFilterState;
  triggerRef: RefObject<HTMLButtonElement | null>;
  className?: string;
}) {
  const { t, i18n } = useTranslation();
  const active = activeFilters(state, t, uiLang(i18n.language));
  if (active.length === 0) return null;

  return (
    <div
      role="group"
      aria-label={t("club.filters.active")}
      data-testid="club-active-filters"
      className={cn(
        "flex flex-wrap gap-1.5",
        // Sam dział ma od `lg` własny panel - pusty rząd zostawiałby odstęp.
        active.every((item) => item.key === "group") && "lg:hidden",
        className,
      )}
    >
      {active.map((item) => (
        <button
          key={item.key}
          type="button"
          aria-label={t("club.filters.remove", { name: item.label })}
          onClick={() => {
            item.clear();
            // Chip zaraz zniknie razem z fokusem - przenosimy go, zanim spadnie
            // na początek strony.
            triggerRef.current?.focus();
          }}
          className={cn(
            HUB_CONTROL,
            "border-primary/40 bg-primary/10 text-primary transition-colors hover:border-primary",
            item.key === "group" && "lg:hidden",
          )}
        >
          <span className="min-w-0">{item.label}</span>
          <X className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}
