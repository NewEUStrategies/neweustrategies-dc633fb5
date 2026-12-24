// Pole wyszukiwania nad listą rozmów. Escape najpierw czyści frazę, a dopiero
// drugi raz trafia wyżej i zamyka szufladę.
import type { KeyboardEvent } from "react";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { Search, X } from "lucide-react";
import { TOUCH_BOX } from "@/lib/ui/touchScreen";
import { cn } from "@/lib/utils";
import "@/lib/i18n-chat";

export interface ConversationSearchFieldProps {
  value: string;
  onChange: (value: string) => void;
  className?: string;
}

export function ConversationSearchField({
  value,
  onChange,
  className,
}: ConversationSearchFieldProps) {
  const { t } = useTranslation();
  const inputRef = useRef<HTMLInputElement>(null);
  const label = t("chat.searchConversations");

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Escape" || value === "") return;
    event.preventDefault();
    onChange("");
  };

  return (
    <div className={cn("relative", className)}>
      <Search
        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden
      />
      <input
        ref={inputRef}
        type="text"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={onKeyDown}
        placeholder={label}
        aria-label={label}
        className="h-9 w-full rounded-[6px] border border-input bg-background !pl-9 !pr-9 text-sm shadow-sm transition-shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11"
      />
      {value !== "" && (
        <button
          type="button"
          onClick={() => {
            onChange("");
            inputRef.current?.focus();
          }}
          aria-label={t("chat.inbox.clearSearch")}
          className={cn(
            TOUCH_BOX,
            "!absolute right-1.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-[6px] text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          )}
        >
          <X className="h-3.5 w-3.5" aria-hidden />
        </button>
      )}
    </div>
  );
}
