// Wybór wielu osób do kręgu. Ostatnie słowo ma baza (blokady, prywatność,
// plan) - ta lista jest wygodą, nie bramką.
import { useTranslation } from "react-i18next";
import { Check } from "lucide-react";
import { useChatAccess } from "@/lib/chat/useChatAccess";
import { cn } from "@/lib/utils";
import { ContactSearch } from "./ContactSearch";

export interface GroupMemberPickerProps {
  selected: ReadonlyMap<string, string>;
  onToggle: (id: string, displayName: string) => void;
  /** Ile osób można jeszcze dodać; po wyczerpaniu miejsc wybór się zatrzymuje. */
  capacity: number;
  /** Osoby, które już są w kręgu. */
  excludeIds?: ReadonlySet<string>;
  onNavigate?: () => void;
}

export function GroupMemberPicker({
  selected,
  onToggle,
  capacity,
  excludeIds,
  onNavigate,
}: GroupMemberPickerProps) {
  const { t } = useTranslation();
  const access = useChatAccess();
  const full = selected.size >= capacity;

  return (
    <div className="flex min-w-0 flex-col">
      {!access.canReachGated && (
        <p className="mb-2 text-[11px] text-muted-foreground">{t("chat.group.gatedHint")}</p>
      )}
      <ContactSearch
        excludeIds={excludeIds}
        onNavigate={onNavigate}
        resultsClassName="max-h-[220px] overflow-y-auto overscroll-contain rounded-[6px] border border-border/60"
        renderPerson={(person, content) => {
          const checked = selected.has(person.id);
          const blocked = full && !checked;
          return (
            <button
              type="button"
              role="checkbox"
              aria-checked={checked}
              aria-disabled={blocked || undefined}
              onClick={() => {
                if (!blocked) onToggle(person.id, person.display_name);
              }}
              className={cn(
                "flex w-full items-center gap-2.5 rounded-[6px] px-2 py-1.5 text-left transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11",
                checked && "bg-muted/60",
                blocked && "cursor-not-allowed opacity-50",
              )}
            >
              {content}
              <span
                className={cn(
                  "flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-[4px] border",
                  checked
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-muted-foreground/70",
                )}
                aria-hidden
              >
                {checked && <Check className="h-3 w-3" />}
              </span>
            </button>
          );
        }}
      />
      <p
        role="status"
        className="text-[11px] text-muted-foreground [&:not(:empty)]:mt-1.5 [&>span]:break-words"
      >
        {selected.size > 0 && (
          <>
            {t("chat.group.selected", { count: selected.size })}
            {": "}
            <span className="text-foreground">{[...selected.values()].join(", ")}</span>
          </>
        )}
        {full && <span className="block">{t("chat.group.tooMany")}</span>}
      </p>
    </div>
  );
}
