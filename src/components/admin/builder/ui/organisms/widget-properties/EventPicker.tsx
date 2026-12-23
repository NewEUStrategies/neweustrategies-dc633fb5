// Wybor wydarzenia z modulu events - wspolny dla edytorow widgetow
// (prelegenci, odliczanie, spotkania, karta promocyjna). W panelu RLS "events
// staff read" pokazuje takze szkice, wiec redaktor moze podpiac widget przed
// publikacja wydarzenia.
//
// Szukanie idzie do bazy (sama lista konczyla sie na setnym wydarzeniu),
// a wybrane wydarzenie jest dociagane osobno po id: stoi w polu takze wtedy,
// gdy jest stare, usuniete albo listy nie dalo sie wczytac.
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { escapeLike } from "@/lib/admin/listFilters";
import { formatEventDateTime } from "@/lib/events/timezone";
import { Input } from "@/components/ui/input";
import "@/lib/i18n-builder";

interface EventOption {
  id: string;
  slug: string;
  title_pl: string | null;
  title_en: string | null;
  starts_at: string;
  timezone: string | null;
  status: string;
}

const COLUMNS = "id, slug, title_pl, title_en, starts_at, timezone, status";
const PAGE = 20;
const SEARCH_DELAY_MS = 250;

interface Props {
  value: string;
  onChange: (eventId: string) => void;
  lang: "pl" | "en";
}

async function searchEvents(phrase: string): Promise<EventOption[]> {
  // Fraza trafia do filtra `.or()` PostgREST-a - osłona wspólna dla panelu.
  const q = escapeLike(phrase);
  let query = supabase.from("events").select(COLUMNS);
  if (q) query = query.or(`title_pl.ilike.%${q}%,title_en.ilike.%${q}%,slug.ilike.%${q}%`);
  const { data, error } = await query.order("starts_at", { ascending: false }).limit(PAGE);
  if (error) throw error;
  return (data ?? []) as EventOption[];
}

async function fetchEvent(id: string): Promise<EventOption | null> {
  const { data, error } = await supabase.from("events").select(COLUMNS).eq("id", id).maybeSingle();
  if (error) throw error;
  return data as EventOption | null;
}

export function EventPicker({ value, onChange, lang }: Props) {
  const { t } = useTranslation();
  const listId = useId();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [phrase, setPhrase] = useState("");
  const [active, setActive] = useState(-1);

  // Pytamy po pauzie w pisaniu, nie po każdej literze.
  useEffect(() => {
    const timer = window.setTimeout(() => setPhrase(search.trim()), search ? SEARCH_DELAY_MS : 0);
    return () => window.clearTimeout(timer);
  }, [search]);

  const boundQ = useQuery({
    queryKey: ["builder-event-picker-bound", value] as const,
    enabled: value !== "",
    staleTime: 60_000,
    queryFn: () => fetchEvent(value),
  });
  const listQ = useQuery({
    queryKey: ["builder-event-picker", phrase] as const,
    enabled: open,
    staleTime: 60_000,
    placeholderData: keepPreviousData,
    queryFn: () => searchEvents(phrase),
  });
  const hits = listQ.data ?? [];

  const labelOf = (e: EventOption): string => {
    const title = (lang === "pl" ? e.title_pl || e.title_en : e.title_en || e.title_pl) || e.slug;
    const date = formatEventDateTime(e.starts_at, e.timezone, lang, {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
    const status =
      e.status === "published"
        ? ""
        : ` [${t(`builder.eventPicker.status.${e.status === "cancelled" ? "cancelled" : "draft"}`)}]`;
    return `${title}${date ? ` (${date})` : ""}${status}`;
  };

  const boundLabel = !value
    ? ""
    : boundQ.data
      ? labelOf(boundQ.data)
      : boundQ.isSuccess
        ? t("builder.eventPicker.missing")
        : "";

  const close = () => {
    setOpen(false);
    setSearch("");
    setActive(-1);
  };
  const pick = (id: string) => {
    onChange(id);
    close();
  };

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) close();
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [open]);

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Tab") return close();
    if (!["ArrowDown", "ArrowUp", "Enter", "Escape"].includes(e.key)) return;
    e.preventDefault();
    if (e.key === "Escape") return close();
    if (!open) return setOpen(true);
    if (e.key === "ArrowDown") setActive((i) => Math.min(i + 1, hits.length - 1));
    else if (e.key === "ArrowUp") setActive((i) => Math.max(i - 1, 0));
    else if (hits[active]) pick(hits[active].id);
  };

  return (
    <div ref={rootRef} className="space-y-1">
      <div className="relative">
        <Input
          role="combobox"
          value={open ? search : boundLabel}
          onChange={(e) => {
            setSearch(e.target.value);
            setActive(-1);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onKeyDown={onKeyDown}
          placeholder={t("builder.eventPicker.search")}
          className="h-8 pr-8 text-xs"
          aria-label={t("builder.eventPicker.search")}
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
        />
        {value ? (
          <button
            type="button"
            onClick={() => pick("")}
            className="absolute right-1 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
            aria-label={t("builder.eventPicker.clear")}
          >
            <X aria-hidden className="h-3.5 w-3.5" />
          </button>
        ) : null}
      </div>
      {value && boundQ.isError && !boundQ.data ? (
        <p role="alert" className="text-[11px] text-destructive">
          {t("builder.eventPicker.boundFailed")}
        </p>
      ) : null}
      {open ? (
        <div className="rounded border border-border bg-popover p-1 text-popover-foreground shadow-md">
          {listQ.isError ? (
            <div className="flex items-center justify-between gap-2 px-2 py-1 text-[11px]">
              <span role="alert" className="text-destructive">
                {t("builder.eventPicker.loadFailed")}
              </span>
              <button
                type="button"
                onClick={() => void listQ.refetch()}
                className="rounded border border-border px-2 py-0.5 hover:bg-muted"
              >
                {t("builder.eventPicker.retry")}
              </button>
            </div>
          ) : (
            <ul id={listId} role="listbox" className="max-h-56 space-y-0.5 overflow-y-auto">
              {hits.map((e, i) => (
                <li
                  key={e.id}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={e.id === value}
                  onClick={() => pick(e.id)}
                  onMouseEnter={() => setActive(i)}
                  className={`cursor-pointer truncate rounded px-2 py-1.5 text-xs ${
                    i === active ? "bg-muted" : ""
                  } ${e.id === value ? "font-semibold" : ""}`}
                >
                  {labelOf(e)}
                </li>
              ))}
            </ul>
          )}
          {listQ.isSuccess && hits.length === 0 ? (
            <p className="px-2 py-1 text-[11px] text-muted-foreground">
              {t("builder.eventPicker.noResults")}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
