// Pole wyboru rekordu serwisu (wydarzenie, wpis, profil osoby): pisanie szuka
// w bazie, strzałki i Enter wybierają, Escape zamyka.
//
// Wybrany rekord jest dociągany osobno po id, więc stoi w polu także wtedy, gdy
// jest stary, usunięty albo listy nie dało się wczytać.
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import "@/lib/i18n-builder";

const SEARCH_DELAY_MS = 250;

export interface RecordSource<T extends { id: string }> {
  /** Początek kluczy zapytań. */
  key: string;
  /** Pusta fraza = pierwsze pozycje bez filtra. */
  search: (phrase: string) => Promise<T[]>;
  fetchOne: (id: string) => Promise<T | null>;
}

interface Props<T extends { id: string }> {
  source: RecordSource<T>;
  value: string;
  onPick: (record: T) => void;
  /** Bez niej pole służy tylko do dodawania i zaraz po wyborze jest puste. */
  onClear?: () => void;
  labelOf: (record: T) => string;
  /** Uwaga pod polem o wybranym rekordzie, np. że strona go nie pokaże. */
  warning?: (record: T) => string | null;
  /** Ozdoba wiersza na liście, np. zdjęcie osoby. */
  leading?: (record: T) => ReactNode;
  placeholder: string;
  clearLabel?: string;
}

export function RecordPicker<T extends { id: string }>({
  source,
  value,
  onPick,
  onClear,
  labelOf,
  warning,
  leading,
  placeholder,
  clearLabel,
}: Props<T>) {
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
    queryKey: [`${source.key}-bound`, value],
    enabled: value !== "",
    staleTime: 60_000,
    queryFn: () => source.fetchOne(value),
  });
  const listQ = useQuery({
    queryKey: [source.key, phrase],
    enabled: open,
    staleTime: 60_000,
    placeholderData: keepPreviousData,
    queryFn: () => source.search(phrase),
  });
  const hits = listQ.data ?? [];

  const boundLabel = boundQ.data
    ? labelOf(boundQ.data)
    : value && boundQ.isSuccess
      ? t("builder.picker.missing")
      : "";

  const problem =
    value && boundQ.isError && !boundQ.data
      ? t("builder.picker.boundFailed")
      : boundQ.data
        ? warning?.(boundQ.data)
        : null;

  const close = () => {
    setOpen(false);
    setSearch("");
    setActive(-1);
  };
  const pick = (record: T) => {
    onPick(record);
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
    else if (hits[active]) pick(hits[active]);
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
          placeholder={placeholder}
          className={cn("h-8 text-xs", value && onClear && "pr-8")}
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
        />
        {value && onClear ? (
          <button
            type="button"
            onClick={() => {
              onClear();
              close();
            }}
            className="absolute right-1 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-[6px] text-muted-foreground hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={clearLabel}
            title={clearLabel}
          >
            <X aria-hidden className="h-3.5 w-3.5" />
          </button>
        ) : null}
      </div>
      {problem ? (
        <p role="alert" className="text-[11px] text-destructive">
          {problem}
        </p>
      ) : null}
      {open ? (
        <div className="rounded border border-border bg-popover p-1 text-popover-foreground shadow-md">
          {listQ.isError ? (
            <div className="flex items-center justify-between gap-2 px-2 py-1 text-[11px]">
              <span role="alert" className="text-destructive">
                {t("builder.picker.loadFailed")}
              </span>
              <button
                type="button"
                onClick={() => void listQ.refetch()}
                className="rounded-[6px] border border-border px-2 py-0.5 hover:bg-muted"
              >
                {t("builder.picker.retry")}
              </button>
            </div>
          ) : (
            <ul id={listId} role="listbox" className="max-h-56 space-y-0.5 overflow-y-auto">
              {hits.map((record, i) => (
                <li
                  key={record.id}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={record.id === value}
                  onClick={() => pick(record)}
                  onMouseEnter={() => setActive(i)}
                  className={cn(
                    "flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-xs",
                    i === active && "bg-muted",
                    record.id === value && "font-semibold",
                  )}
                >
                  {leading?.(record)}
                  <span className="truncate">{labelOf(record)}</span>
                </li>
              ))}
            </ul>
          )}
          {listQ.isSuccess && hits.length === 0 ? (
            <p className="px-2 py-1 text-[11px] text-muted-foreground">
              {t("builder.picker.noResults")}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
