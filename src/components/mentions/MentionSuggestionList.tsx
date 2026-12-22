// Atom prezentacyjny: lista podpowiedzi @wzmianek (role="listbox").
//
// Wydzielona z `MentionTextarea`, żeby komentarze i pola "wiadomość"
// w widgetach formularzy renderowały DOKŁADNIE tę samą listę.
//
// RODZAJ CELU JEST OGŁASZANY. Czytnik ekranu słyszy „Jan Kowalski, Osoba"
// albo „ACME, Firma". Wcześniej ta etykieta siedziała WEWNĄTRZ awatara
// z `aria-hidden`, czyli była ukryta razem z nim - osoba i firma o tej samej
// nazwie brzmiały identycznie.
//
// JEDEN ZNAK ZASTĘPCZY W AWATARZE. Osoba bez zdjęcia dostaje ikonę - tak jak
// wzmianka w biegu tekstu (`MentionAvatar`), bo litery tuż obok pełnego
// nazwiska czytają się jak literówka. Wcześniej wchodziła ikona I dwie
// pierwsze litery naraz. Inicjały (prawdziwe, z `nameInitials`) zostają
// w podglądzie celu, gdzie awatar stoi osobno.
//
// KIERUNEK. Pole czatu stoi na dole okna, więc tam lista otwiera się w górę
// (`placement="top"`) i sama mierzy, ile ma miejsca. Pole w treści strony
// (`placement="auto"`) bywa wszędzie: lista staje po tej stronie, po której się
// mieści.
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Building2, UserRound } from "lucide-react";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";
import { nameInitials } from "@/lib/mentions/directory";
import { useMentionProfile, type MentionProfilePreview } from "@/lib/mentions/useMentionProfile";
import type { MentionSuggestion } from "@/lib/mentions/useMentionSuggestions";
import { useRoomAbove } from "@/lib/react/useRoomAbove";
import { ensureI18n } from "@/lib/i18n-mentions";
import { uiLang } from "@/lib/i18n/format";
import { cn } from "@/lib/utils";

ensureI18n();

/** Najmniejsza widoczna pozycja (px): tyle, żeby dało się przeczytać nazwę. */
const ONE_OPTION = 36;

export interface MentionSuggestionListProps {
  listId: string;
  suggestions: MentionSuggestion[];
  isFetching: boolean;
  highlight: number;
  onHighlight: (index: number) => void;
  onChoose: (s: MentionSuggestion) => void;
  /** Strona pola, po której stoi lista (domyślnie pod nim). */
  placement?: "bottom" | "top" | "auto";
  /** Nad polem nie ma miejsca nawet na jedną pozycję: Enter wybierałby w ciemno. */
  onNoRoom?: () => void;
  /** Nazwa listy dla czytnika ekranu; domyślna mówi o osobach i firmach. */
  label?: string;
}

/**
 * Wizytówka z danych SAMEJ podpowiedzi - gdy pełny profil nie przychodzi.
 *
 * DLACZEGO. Członkowie klubu przychodzą z `club_mention_members` (za bramką
 * `can_see_members`), a pełna wizytówka (`get_mention_target`) rozwiązuje
 * wyłącznie osoby redakcji. Bez tego zapasu najechanie na zwykłego członka
 * mówiło „nie znaleziono profilu" o osobie, którą lista właśnie podpowiedziała.
 * Zapas niczego nie odsłania: to te same pola, które wiersz już pokazuje.
 */
function previewFromSuggestion(suggestion: MentionSuggestion): MentionProfilePreview {
  return {
    kind: suggestion.kind,
    id: suggestion.slug,
    slug: suggestion.slug,
    name: suggestion.name,
    avatarUrl: suggestion.avatarUrl,
    logoUrl: suggestion.logoUrl,
    jobTitle: suggestion.kind === "person" ? suggestion.subtitle : null,
    company: suggestion.kind === "organization" ? suggestion.subtitle : null,
    website: suggestion.website,
    bio: null,
    verified: suggestion.verified,
  };
}

/** Wizytówka celu pod pozycją listy - podgląd PRZED wstawieniem wzmianki. */
function SuggestionPreview({
  suggestion,
  lang,
}: {
  suggestion: MentionSuggestion;
  lang: "pl" | "en";
}) {
  const { t } = useTranslation();
  const { data: fetched, isPending } = useMentionProfile(suggestion.slug, lang, true);
  if (isPending) return <p className="text-xs text-muted-foreground">...</p>;
  // Nierozwiązany profil nie jest „brakiem profilu": podpowiedź przyszła
  // z bramkowanego RPC i ma nazwę, podpis i twarz. Nigdy natomiast nie
  // pokazujemy sluga - przy firmach byłoby to dosłowne `@org-<uuid>`.
  const data = fetched ?? previewFromSuggestion(suggestion);
  const imageUrl = data.kind === "organization" ? data.logoUrl : data.avatarUrl;
  const fallbackIcon =
    data.kind === "organization" ? (
      <Building2 className="h-4 w-4" aria-hidden="true" />
    ) : (
      nameInitials(data.name)
    );
  return (
    <div className="space-y-2">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted text-xs font-semibold text-muted-foreground">
          {imageUrl ? (
            <img src={imageUrl} alt="" className="h-full w-full object-cover" />
          ) : (
            fallbackIcon
          )}
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-foreground">{data.name}</p>
          <p className="truncate text-xs text-muted-foreground">
            {[data.jobTitle, data.company].filter(Boolean).join(" - ") ||
              (data.kind === "organization" ? t("mentions.organization") : t("mentions.person"))}
          </p>
        </div>
      </div>
      {data.bio ? (
        <p className="line-clamp-3 text-xs leading-relaxed text-muted-foreground">{data.bio}</p>
      ) : null}
      {data.website ? (
        <p className="truncate text-xs text-primary">{data.website.replace(/^https?:\/\//, "")}</p>
      ) : null}
    </div>
  );
}

/** Awatar wiersza: zdjęcie osoby albo logo firmy, a bez obrazka - ikona
 *  rodzaju. Dekoracja: rodzaj ogłasza tekst wiersza, nie awatar. */
function SuggestionAvatar({ suggestion }: { suggestion: MentionSuggestion }) {
  const image = suggestion.avatarUrl || suggestion.logoUrl;
  return (
    <span
      aria-hidden="true"
      data-suggestion-avatar=""
      className="flex h-6 w-6 flex-shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted text-[10px] font-medium text-muted-foreground"
    >
      {image ? (
        <img src={image} alt="" className="h-full w-full object-cover" />
      ) : suggestion.kind === "organization" ? (
        <Building2 className="h-3.5 w-3.5" />
      ) : (
        <UserRound className="h-3.5 w-3.5" />
      )}
    </span>
  );
}

export function MentionSuggestionList({
  listId,
  suggestions,
  isFetching,
  highlight,
  onHighlight,
  onChoose,
  placement = "bottom",
  onNoRoom,
  label,
}: MentionSuggestionListProps) {
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const [previewSlug, setPreviewSlug] = useState<string | null>(null);
  const [measureRef, room, roomAbove] = useRoomAbove(placement !== "bottom", placement === "auto");
  const above = placement !== "bottom" && roomAbove;
  const listRef = useRef<HTMLUListElement | null>(null);
  const setList = useCallback(
    (node: HTMLUListElement | null) => {
      listRef.current = node;
      return measureRef(node);
    },
    [measureRef],
  );

  const cramped = room !== null && room < ONE_OPTION;
  useEffect(() => {
    if (cramped) onNoRoom?.();
  }, [cramped, onNoRoom]);

  // Strzałka schodzi poniżej widocznego kawałka listy. Przewijamy samą listę;
  // `scrollIntoView` ruszyłby też stronę pod nią.
  useEffect(() => {
    const list = listRef.current;
    const option = list?.children[highlight];
    if (!list || !(option instanceof HTMLElement)) return;
    const { offsetTop: top, offsetHeight: height } = option;
    if (top < list.scrollTop) list.scrollTop = top;
    else if (top + height > list.scrollTop + list.clientHeight) {
      list.scrollTop = top + height - list.clientHeight;
    }
  }, [highlight, suggestions, room]);

  return (
    <ul
      ref={setList}
      id={listId}
      role="listbox"
      aria-label={label ?? t("mentions.listLabel")}
      // Chwycenie paska przewijania nie może zabrać polu fokusu.
      onMouseDown={(e) => e.preventDefault()}
      style={room === null ? undefined : { maxHeight: `min(16rem, ${room}px)` }}
      className={cn(
        "absolute left-0 right-0 z-50 max-h-64 overflow-auto rounded-[8px] border border-border bg-popover p-1 shadow-lg",
        above ? "bottom-full mb-1" : "mt-1",
      )}
    >
      {isFetching && suggestions.length === 0 ? (
        <li className="px-3 py-2 text-sm text-muted-foreground" aria-disabled>
          {t("mentions.loading")}
        </li>
      ) : (
        suggestions.map((s, i) => (
          <li
            key={s.slug}
            id={`${listId}-opt-${i}`}
            role="option"
            aria-selected={i === highlight}
            // onMouseDown zamiast onClick: wybór PRZED blur textarei.
            onMouseDown={(e) => {
              e.preventDefault();
              onChoose(s);
            }}
            onMouseEnter={() => {
              onHighlight(i);
              setPreviewSlug(s.slug);
            }}
            onMouseLeave={() => setPreviewSlug((cur) => (cur === s.slug ? null : cur))}
            className={cn(
              "flex cursor-pointer items-center gap-2 rounded-[6px] px-2 py-1.5 text-sm pointer-coarse:h-11",
              // Obwódka, bo w ciemnym motywie tło akcentu prawie równa się tłu listy,
              // a z klawiatury trzeba widzieć, kogo wybierze Enter.
              i === highlight ? "bg-accent ring-1 ring-inset ring-foreground/30" : "hover:bg-muted",
            )}
          >
            <HoverCard open={previewSlug === s.slug} openDelay={250}>
              <HoverCardTrigger asChild>
                {/* Wysokość 44 px na dotyku niesie wnętrze: `[role="option"]` ma w
                    arkuszu własne min-height z !important. */}
                <span
                  className={cn(
                    "flex min-w-0 flex-1 items-center gap-2 pointer-coarse:min-h-9",
                    // Na wierszu przegrywa z regułą `[role="option"]:hover` arkusza.
                    i === highlight && "text-accent-foreground",
                  )}
                >
                  <SuggestionAvatar suggestion={s} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{s.name}</span>
                    <span className="sr-only">
                      {", "}
                      {s.kind === "organization"
                        ? t("mentions.organization")
                        : t("mentions.person")}
                    </span>
                    {/* BEZ NICKU. Wcześniej stał tu `@slug` - przy firmach
                        dosłownie `@org-<uuid>`, czyli napis, który nikomu nic
                        nie mówi. Zostaje sam podpis, a gdy go nie ma, wiersz
                        domyka się na samej nazwie. */}
                    {s.subtitle ? (
                      <span
                        className={cn(
                          "block truncate text-xs",
                          // Na tle podświetlenia przygaszony podpis był nieczytelny.
                          i !== highlight && "text-muted-foreground",
                        )}
                      >
                        {s.subtitle}
                      </span>
                    ) : null}
                  </span>
                </span>
              </HoverCardTrigger>
              <HoverCardContent side="right" align="start" className="w-72">
                <SuggestionPreview suggestion={s} lang={lang} />
              </HoverCardContent>
            </HoverCard>
          </li>
        ))
      )}
    </ul>
  );
}
