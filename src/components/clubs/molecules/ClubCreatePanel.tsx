// Jedno miejsce, w którym w klubie coś się PISZE.
//
// PO CO SCALENIE. Do tej pory nad strumieniem stały dwie karty obok siebie:
// "Podziel się czymś z klubem" (wpis) i "Rozpocznij dyskusję" (wątek).
// Dwie powierzchnie o tym samym zamiarze zmuszały do wyboru, ZANIM
// użytkownik w ogóle napisał zdanie - a różnica między nimi jest różnicą
// formy, nie intencji. Zakładki robią z tego jedną decyzję, podjętą wewnątrz
// jednej karty, z domyślną formą krótką (wpis), bo tak wygląda 90% ruchu.
//
// ZAKŁADKA "STWÓRZ DYSKUSJĘ" jest wyborem MIEJSCA, nie formularzem: pełny
// kompozytor (tytuł, treść, kotwica, anonimowość) żyje na /new i tam zostaje.
// Tutaj wskazuje się cel - istniejący wątek albo dział klubu - i rodzaj
// wypowiedzi; reszta jedzie parametrami adresu.
//
// ZWINIĘTY DO JEDNEJ LINII. Do klubu wchodzi się głównie czytać, a otwarty
// formularz spychał pierwszą rozmowę o 200 px. Rozwija go kliknięcie (Enter,
// spacja), NIE sam fokus: czytelnik przechodzący klawiaturą obok nie ma
// wpadać w formularz ani widzieć, jak strona mu ucieka.
//
// Kursor trafia do pola W TYM SAMYM zdarzeniu (`flushSync`, potem `focus`) -
// iOS otwiera klawiaturę tylko wtedy. Dlatego formularz nie jest dociągany
// osobnym plikiem. Po pierwszym rozwinięciu zostaje zamontowany i tylko się
// chowa, więc tekst i załączniki przeżywają zwinięcie i zmianę zakładki.
import {
  useCallback,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MutableRefObject,
} from "react";
import { flushSync } from "react-dom";
import { uiLang } from "@/lib/i18n/format";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import {
  ChevronUp,
  HelpCircle,
  MessageSquarePlus,
  PenLine,
  Scale,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { HUB_SURFACE } from "@/components/clubs/atoms/ClubHubPrimitives";
import { ClubPostComposer } from "@/components/clubs/molecules/ClubPostComposer";
import { clubGroupName } from "@/components/clubs/molecules/ClubGroupTree";
import { clubPostDraftKey, hasFeedDraft } from "@/components/clubs/molecules/feedDrafts";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { ClubGroupRow, ClubThreadKind, ClubThreadListRow } from "@/lib/clubs/types";

/** Skróty rodzajów. Trzy, nie sześć: to ma być zachęta, nie pełna droplista. */
const KINDS: ReadonlyArray<{ kind: ClubThreadKind; icon: LucideIcon }> = [
  { kind: "discussion", icon: MessageSquarePlus },
  { kind: "question", icon: HelpCircle },
  { kind: "position", icon: Scale },
];

const NEW_THREAD = "new";
const GROUP_PREFIX = "g:";
const THREAD_PREFIX = "t:";

type CreateTab = "post" | "thread";

interface ClubCreatePanelProps {
  clubSlug: string;
  clubId: string;
  /** Aktywne zawężenie działu - staje się domyślnym celem nowej dyskusji. */
  groupId: string | null;
  groups: readonly ClubGroupRow[];
  threads: readonly ClubThreadListRow[];
  canPost: boolean;
  canPostThread: boolean;
  /** Z `clubs.who_can_post` - zdanie o tym, kto zakłada tematy w tym klubie. */
  whoCanPost: string;
  /** Klub sprawdza wpisy przed publikacją - zdanie stoi nad polem, nie po wysyłce. */
  preModerated?: boolean;
  className?: string;
}

function closedKey(whoCanPost: string): string {
  return `club.hub.composer.closed.${whoCanPost === "members" ? "members" : "moderators"}`;
}

export function ClubCreatePanel(props: ClubCreatePanelProps) {
  const { clubId, canPost, canPostThread, whoCanPost, className } = props;
  const { t } = useTranslation();
  const formId = useId();
  // Czekający szkic rozwija panel od razu: tekst schowany za jedną linią
  // wyglądałby na utracony.
  const [open, setOpen] = useState(() => hasFeedDraft(clubPostDraftKey(clubId)));
  const [mounted, setMounted] = useState(open);
  const openerRef = useRef<HTMLButtonElement | null>(null);
  const formRef = useRef<HTMLDivElement | null>(null);
  const fieldRef = useRef<HTMLTextAreaElement | null>(null);
  const targetRef = useRef<HTMLButtonElement | null>(null);
  const dirtyRef = useRef(false);
  const handleDirty = useCallback((dirty: boolean) => {
    dirtyRef.current = dirty;
  }, []);

  // Nikt tu nic nie napisze - jedna linia zamiast dwóch pustych zakładek.
  if (!canPost && !canPostThread) {
    return (
      <p className={cn(HUB_SURFACE, "px-4 py-3 text-sm text-muted-foreground", className)}>
        {t(closedKey(whoCanPost))}
      </p>
    );
  }

  const expand = (): void => {
    flushSync(() => {
      setMounted(true);
      setOpen(true);
    });
    // Ukryta zakładka wpisu też trzyma pole, ale nie przyjmie fokusu - wtedy
    // pierwszą kontrolką jest wybór celu dyskusji.
    fieldRef.current?.focus();
    if (document.activeElement !== fieldRef.current) targetRef.current?.focus();
  };

  const collapse = (): void => {
    // Fokus wraca na linię, gdy był w chowanym formularzu albo gdy nie ma go
    // nikt: przeglądarka zdejmuje go z „Opublikuj" na czas wysyłki. Z innego
    // miejsca publikacja w tle go nie wyrywa, a strony nie przewija.
    const active = document.activeElement;
    const reclaim =
      active === null || active === document.body || formRef.current?.contains(active) === true;
    flushSync(() => setOpen(false));
    if (reclaim) openerRef.current?.focus({ preventScroll: true });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    // `defaultPrevented` = klawisz zjadła lista wzmianek albo lista celów.
    if (event.key !== "Escape" || event.defaultPrevented || dirtyRef.current) return;
    event.preventDefault();
    collapse();
  };

  return (
    <section className={className} data-testid="club-create-panel">
      <button
        ref={openerRef}
        type="button"
        hidden={open}
        aria-expanded={open}
        aria-controls={formId}
        onClick={expand}
        className={cn(
          HUB_SURFACE,
          "flex min-h-10 w-full items-center gap-2 px-3 py-1 text-left text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground pointer-coarse:min-h-11",
        )}
      >
        <PenLine className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="min-w-0 truncate">{t("club.hub.composer.placeholder")}</span>
      </button>
      <div
        ref={formRef}
        id={formId}
        hidden={!open}
        onKeyDown={onKeyDown}
        className={cn(HUB_SURFACE, "p-3.5 sm:p-4")}
      >
        {mounted ? (
          <ClubCreateForm
            {...props}
            regionId={formId}
            fieldRef={fieldRef}
            targetRef={targetRef}
            onCollapse={collapse}
            onDirtyChange={handleDirty}
          />
        ) : null}
      </div>
    </section>
  );
}

function ClubCreateForm({
  clubSlug,
  clubId,
  groupId,
  groups,
  threads,
  canPost,
  canPostThread,
  whoCanPost,
  preModerated = false,
  regionId,
  fieldRef,
  targetRef,
  onCollapse,
  onDirtyChange,
}: ClubCreatePanelProps & {
  regionId: string;
  fieldRef: MutableRefObject<HTMLTextAreaElement | null>;
  targetRef: MutableRefObject<HTMLButtonElement | null>;
  onCollapse: () => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const [tab, setTab] = useState<CreateTab>(canPost ? "post" : "thread");
  const [kind, setKind] = useState<ClubThreadKind>("discussion");
  // `null` = autor celu nie wskazał, więc cel idzie za działem, który akurat
  // czyta. Formularz zostaje zamontowany, a dział nad nim się zmienia.
  const [picked, setPicked] = useState<string | null>(null);
  const target = picked ?? (groupId === null ? NEW_THREAD : `${GROUP_PREFIX}${groupId}`);

  const postableGroups = useMemo(() => groups.filter((g) => g.can_post_thread), [groups]);
  const selectedThread = target.startsWith(THREAD_PREFIX)
    ? (threads.find((thread) => thread.slug === target.slice(THREAD_PREFIX.length)) ?? null)
    : null;
  const selectedGroupId = target.startsWith(GROUP_PREFIX)
    ? target.slice(GROUP_PREFIX.length)
    : null;

  const activeTab: CreateTab = tab === "post" && !canPost ? "thread" : tab;

  return (
    <>
      <div className="mb-3 flex items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label={t("club.hub.create.modeLabel")}
          className="inline-flex rounded-lg border border-border/70 p-0.5"
        >
          {(["post", "thread"] as const).map((value) => {
            const disabled = value === "post" ? !canPost : !canPostThread;
            const selected = activeTab === value;
            return (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={selected}
                disabled={disabled}
                onClick={() => setTab(value)}
                className={cn(
                  "rounded-md px-3 py-1.5 text-xs font-semibold transition-colors",
                  selected
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground",
                  disabled && "cursor-not-allowed opacity-50",
                )}
              >
                {t(`club.hub.create.tabs.${value}`)}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          aria-expanded="true"
          aria-controls={regionId}
          onClick={onCollapse}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground pointer-coarse:min-h-11"
        >
          <ChevronUp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {t("club.hub.create.collapse")}
        </button>
      </div>

      {preModerated ? (
        <p className="mb-3 rounded-lg border border-brand/40 bg-brand/10 px-3 py-2 text-sm text-brand-ink dark:text-brand">
          {t("club.reason.pre_moderation")}
        </p>
      ) : null}

      {/* Wpis CHOWA SIĘ przy zmianie zakładki, nie znika: odmontowany kompozytor
          gubił tekst i pliki. Zakładka dyskusji nie ma czego zgubić - jej wybór
          trzyma ten formularz. */}
      {canPost ? (
        <div hidden={activeTab !== "post"}>
          <ClubPostComposer
            clubId={clubId}
            groupId={groupId}
            groups={groups}
            canPost={canPost}
            chromeless
            textareaRef={fieldRef}
            onDirtyChange={onDirtyChange}
            onPublished={onCollapse}
          />
        </div>
      ) : null}

      {activeTab === "post" ? null : !canPostThread ? (
        <p className="text-sm text-muted-foreground">{t(closedKey(whoCanPost))}</p>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-muted-foreground">
              {t("club.hub.create.targetLabel")}
            </span>
            <Select value={target} onValueChange={setPicked}>
              <SelectTrigger
                ref={targetRef}
                aria-label={t("club.hub.create.targetLabel")}
                className="h-9 rounded-lg text-sm"
              >
                <SelectValue placeholder={t("club.hub.create.targetPlaceholder")} />
              </SelectTrigger>
              <SelectContent className="max-h-80">
                <SelectItem value={NEW_THREAD}>{t("club.hub.create.newThread")}</SelectItem>
                {postableGroups.length > 0 ? (
                  <div
                    className="px-2 pb-1 pt-2 text-[12px] font-semibold uppercase tracking-wide text-muted-foreground"
                    aria-hidden="true"
                  >
                    {t("club.hub.create.groupsHeading")}
                  </div>
                ) : null}
                {postableGroups.map((group) => (
                  <SelectItem key={group.id} value={`${GROUP_PREFIX}${group.id}`}>
                    {clubGroupName(group, lang)}
                  </SelectItem>
                ))}
                {threads.length > 0 ? (
                  <div
                    className="px-2 pb-1 pt-2 text-[12px] font-semibold uppercase tracking-wide text-muted-foreground"
                    aria-hidden="true"
                  >
                    {t("club.hub.create.threadsHeading")}
                  </div>
                ) : null}
                {threads.slice(0, 30).map((thread) => (
                  <SelectItem key={thread.id} value={`${THREAD_PREFIX}${thread.slug}`}>
                    {thread.title}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Rodzaj dotyczy WYŁĄCZNIE nowego wątku: dopisanie się do istniejącej
              rozmowy jest odpowiedzią, a odpowiedź nie ma rodzaju. */}
          {selectedThread === null ? (
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-muted-foreground">
                {t("club.hub.create.kindLabel")}
              </span>
              <div className="flex flex-wrap gap-1.5">
                {KINDS.map(({ kind: value, icon: Icon }) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={kind === value}
                    onClick={() => setKind(value)}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors",
                      kind === value
                        ? "border-primary/50 bg-primary/10 text-foreground"
                        : "border-border/60 text-muted-foreground hover:border-primary/40 hover:text-foreground",
                    )}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    {t(`club.kind.${value}`)}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {selectedThread !== null ? (
            <Link
              to="/club/$clubSlug/t/$threadSlug"
              params={{ clubSlug, threadSlug: selectedThread.slug }}
              className="inline-flex w-fit items-center gap-2 rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90"
            >
              <PenLine className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {t("club.hub.create.continueThread")}
            </Link>
          ) : (
            <Link
              to="/club/$clubSlug/new"
              params={{ clubSlug }}
              search={selectedGroupId === null ? { kind } : { kind, groupId: selectedGroupId }}
              className="inline-flex w-fit items-center gap-2 rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90"
            >
              <PenLine className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {t("club.hub.create.start")}
            </Link>
          )}
        </div>
      )}
    </>
  );
}
