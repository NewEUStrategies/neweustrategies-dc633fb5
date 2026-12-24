// Molekuła: wyszukiwarka + wybór członka tenanta (odbiorca odznaki itp.).
// Zastępuje wklejanie surowego UUID. Odpytuje public.profiles po nazwie
// (fallback: wklejony UUID trafia w .eq("id")); RLS ogranicza wynik do profili
// tenanta wołającego staffu, więc izolacja tenanta jest egzekwowana w bazie.
// Stringi UI podajemy propsem `labels`, żeby rodzic panował nad i18n spójnie z
// resztą ekranu (tu: dwujęzyczne etykiety inline w /admin/community/badges).
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ChatAvatar } from "@/components/chat/ChatAvatar";
import { cn } from "@/lib/utils";
import { ensureI18n as ensureAdminCommunityI18n } from "@/lib/i18n-admin-community";
import { likeLiteral } from "@/lib/supabase/postgrestFilterValue";
import {
  isUuid,
  mapMemberRow,
  shouldQueryMembers,
  type MemberOption,
} from "@/lib/admin/memberSearch";

export interface MemberPickerLabels {
  placeholder: string;
  search: string;
  hint: string;
  loading: string;
  empty: string;
  clear: string;
}

interface MemberPickerProps {
  /** Wybrane user_id ("" = brak). Reset do "" czyści etykietę triggera. */
  value: string;
  onChange: (userId: string) => void;
  labels: MemberPickerLabels;
  disabled?: boolean;
}

export function MemberPicker({ value, onChange, labels, disabled }: MemberPickerProps) {
  ensureAdminCommunityI18n();
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [term, setTerm] = useState("");
  const [selected, setSelected] = useState<MemberOption | null>(null);

  // Rodzic wyzerował wartość (np. po przyznaniu) → zdejmij etykietę.
  useEffect(() => {
    if (!value) setSelected(null);
  }, [value]);

  // Debounce frazy - spójnie z wyszukiwaniem w /network i pickerach buildera.
  useEffect(() => {
    const handle = setTimeout(() => setTerm(input.trim()), 250);
    return () => clearTimeout(handle);
  }, [input]);

  const ready = shouldQueryMembers(term);
  const q = useQuery({
    queryKey: ["admin-member-search", term] as const,
    enabled: open && ready,
    staleTime: 30_000,
    queryFn: async (): Promise<MemberOption[]> => {
      const base = supabase
        .from("profiles")
        .select("id, display_name, avatar_url, slug, verified_at");
      const query = isUuid(term)
        ? base.eq("id", term)
        : base
            .ilike("display_name", `%${likeLiteral(term)}%`)
            .order("display_name", { ascending: true });
      const { data, error } = await query.limit(10);
      if (error) throw error;
      return (data ?? []).map(mapMemberRow);
    },
  });

  const pick = (member: MemberOption) => {
    setSelected(member);
    onChange(member.id);
    setOpen(false);
    setInput("");
    setTerm("");
  };

  const clear = () => {
    setSelected(null);
    onChange("");
  };

  const results = q.data ?? [];

  return (
    <Popover open={open} onOpenChange={setOpen}>
      {/* Krzyżyk stoi OBOK wyzwalacza: przycisk w przycisku znika czytnikowi. */}
      <div className="relative">
        <PopoverTrigger asChild>
          <button
            type="button"
            disabled={disabled}
            className={cn(
              "flex h-8 pointer-coarse:min-h-11 w-full items-center justify-between gap-2 rounded-[6px] border border-border bg-background px-3 text-sm shadow-sm transition-colors hover:border-brand/60 data-[state=open]:border-brand disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40",
              selected && "pr-10",
            )}
            aria-label={
              selected ? `${labels.placeholder}: ${selected.displayName}` : labels.placeholder
            }
          >
            {selected ? (
              <span className="flex min-w-0 items-center gap-2">
                <ChatAvatar name={selected.displayName} avatarUrl={selected.avatarUrl} size="xs" />
                <span className="truncate">{selected.displayName}</span>
              </span>
            ) : (
              <>
                <span className="truncate text-muted-foreground">{labels.placeholder}</span>
                <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
              </>
            )}
          </button>
        </PopoverTrigger>
        {selected && !disabled ? (
          <button
            type="button"
            aria-label={labels.clear}
            onClick={clear}
            className="absolute right-1.5 top-1/2 inline-flex size-7 -translate-y-1/2 items-center justify-center rounded text-muted-foreground hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        ) : null}
      </div>
      <PopoverContent className="w-[min(24rem,90vw)] rounded-[6px] p-2" align="start">
        <Input
          autoFocus
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={labels.search}
          className="mb-2 h-8 text-sm"
          aria-label={labels.search}
        />
        <div className="max-h-64 overflow-y-auto">
          {!ready ? (
            <p className="p-2 text-xs text-muted-foreground">{labels.hint}</p>
          ) : q.isLoading ? (
            <p className="p-2 text-xs text-muted-foreground">{labels.loading}</p>
          ) : q.isError ? (
            <p role="alert" className="p-2 text-xs text-destructive">
              {t("adminCommunity.memberPicker.loadFailed")}
            </p>
          ) : results.length === 0 ? (
            <p className="p-2 text-xs text-muted-foreground">{labels.empty}</p>
          ) : (
            <ul className="space-y-0.5">
              {results.map((m) => (
                <li key={m.id}>
                  <button
                    type="button"
                    onClick={() => pick(m)}
                    className={cn(
                      "flex w-full items-center gap-2 rounded-[4px] px-2 py-1.5 text-left text-sm hover:bg-muted/60",
                      value === m.id && "bg-accent",
                    )}
                  >
                    <ChatAvatar name={m.displayName} avatarUrl={m.avatarUrl} size="xs" />
                    <span className="min-w-0 flex-1 truncate">{m.displayName}</span>
                    {m.slug && (
                      <span className="shrink-0 truncate text-[11px] text-muted-foreground">
                        @{m.slug}
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
