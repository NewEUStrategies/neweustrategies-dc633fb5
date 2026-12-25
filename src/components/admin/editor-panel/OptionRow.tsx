// Ustawienia JEDNEJ rzeczy w jednym zwijanym wierszu (pole formularza, sieć
// społecznościowa): nazwa, przełącznik i szczegóły po rozwinięciu.
//
// Wyłączona rzecz nie ma szczegółów do ustawienia, więc wiersz się nie rozwija.
import { useId, type ReactNode } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { setPanelSectionOpen, usePanelSectionOpen } from "./panelSections";

interface Props {
  /** Stały klucz wiersza - po nim panel pamięta, czy jest rozwinięty. */
  id: string;
  title: string;
  /** Dopisek widoczny bez rozwijania, np. „wymagane" albo wpisany adres. */
  note?: string;
  /** Bez niego rzecz jest zawsze włączona i wiersz nie ma przełącznika. */
  toggle?: { on: boolean; onChange: (on: boolean) => void };
  children: ReactNode;
}

export function OptionRow({ id, title, note, toggle, children }: Props) {
  const open = usePanelSectionOpen(id, false);
  const bodyId = useId();
  const on = toggle?.on ?? true;
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <div data-option-row={id} className="rounded-md border border-border bg-background">
      <div className="flex min-h-9 items-center gap-2 pr-2">
        {on ? (
          <button
            type="button"
            aria-expanded={open}
            aria-controls={open ? bodyId : undefined}
            onClick={() => setPanelSectionOpen(id, !open)}
            className="flex min-h-9 min-w-0 flex-1 items-center gap-1.5 rounded-[6px] pl-1.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          >
            <Chevron aria-hidden className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            <span className="max-w-[70%] shrink-0 truncate text-[12px]">{title}</span>
            {note ? (
              <span className="min-w-0 truncate text-[11px] text-muted-foreground">{note}</span>
            ) : null}
          </button>
        ) : (
          <span className="min-w-0 flex-1 truncate pl-[26px] text-[12px] text-muted-foreground">
            {title}
          </span>
        )}
        {toggle ? (
          <Switch aria-label={title} checked={on} onCheckedChange={toggle.onChange} />
        ) : null}
      </div>
      {on && open ? (
        <div id={bodyId} className="space-y-3 border-t border-border p-2.5">
          {children}
        </div>
      ) : null}
    </div>
  );
}
