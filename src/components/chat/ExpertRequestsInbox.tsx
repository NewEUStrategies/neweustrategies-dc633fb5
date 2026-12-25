// Zapytania otrzymane wewnątrz czatu: ta sama lista co w profilu, w przewijanym
// panelu skrzynki. Przyjęcie zapytania otwiera rozmowę obok.
import { cn } from "@/lib/utils";
import { ExpertRequestList } from "./ExpertRequestList";

export interface ExpertRequestsInboxProps {
  /** Otwiera rozmowę w panelu skrzynki (przełącza widok na czat). */
  onOpenConversation: (conversationId: string) => void;
  className?: string;
}

export function ExpertRequestsInbox({ onOpenConversation, className }: ExpertRequestsInboxProps) {
  return (
    <div className={cn("min-h-0 overflow-y-auto p-3", className)}>
      <ExpertRequestList box="received" onOpenConversation={onOpenConversation} />
    </div>
  );
}
