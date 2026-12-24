// Licznik nieprzeczytanych na zminimalizowanej rozmowie z krótkim pierścieniem,
// gdy przyjdzie nowa wiadomość. Pierwszy odczyt po wejściu na stronę nie miga.
import { useState } from "react";
import { cn } from "@/lib/utils";

/** Ile razy wartość urosła od pierwszego znanego odczytu. */
function useRises(value: number | null): number {
  const [seen, setSeen] = useState({ value, rises: 0 });
  if (seen.value !== value) {
    const rose = seen.value !== null && value !== null && value > seen.value;
    setSeen({ value, rises: seen.rises + (rose ? 1 : 0) });
  }
  return seen.rises;
}

export function UnreadPulse({ count, className }: { count: number | null; className?: string }) {
  const rises = useRises(count);
  return (
    <>
      {rises > 0 ? (
        <span
          key={rises}
          data-unread-pulse
          aria-hidden
          className="pointer-events-none absolute inset-0 rounded-[6px] ring-2 ring-primary animate-out fade-out-0 zoom-out-125 fill-mode-forwards duration-700 ease-out motion-reduce:hidden"
        />
      ) : null}
      {count !== null && count > 0 ? (
        <span
          data-minimized-chat-unread
          aria-hidden
          className={cn(
            "inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-[6px] bg-primary px-1 text-[10px] font-semibold leading-none text-primary-foreground",
            className,
          )}
        >
          {count > 99 ? "99+" : count}
        </span>
      ) : null}
    </>
  );
}
