// Skrzynka zapytań („otrzymane" albo „wysłane") z decyzjami. Jedna lista dla
// profilu i dla czatu: te same dane, te same przyciski, te same komunikaty.
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { MessagesSquare } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { expertRequestErrorI18nKey } from "@/lib/chat/expertRequestErrors";
import { sortExpertRequests } from "@/lib/chat/expertRequestInbox";
import {
  EXPERT_REQUEST_BOX_LIMIT,
  useMyExpertRequests,
  useResolveExpertRequest,
  type ExpertRequestBox,
  type ExpertRequestDecision,
  type ExpertRequestRow,
} from "@/lib/chat/useExpertRequests";
import { ensureI18n as ensureExpertRequestI18n } from "@/lib/i18n-expert-request";
import { ExpertRequestCancelDialog } from "./ExpertRequestCancelDialog";
import { ExpertRequestCard } from "./ExpertRequestCard";
import { ExpertRequestDeclineDialog } from "./ExpertRequestDeclineDialog";

export interface ExpertRequestListProps {
  box: ExpertRequestBox;
  /** Zapytanie wskazane w powiadomieniu. */
  highlightId?: string;
  onOpenConversation: (conversationId: string) => void;
}

export function ExpertRequestList({
  box,
  highlightId,
  onOpenConversation,
}: ExpertRequestListProps) {
  ensureExpertRequestI18n();
  const { t } = useTranslation();
  const q = useMyExpertRequests(box);
  const resolve = useResolveExpertRequest();
  const highlightRef = useRef<HTMLLIElement>(null);
  // Decyzje nieodwracalne pytają o potwierdzenie; przyjęcie działa od razu.
  const [asking, setAsking] = useState<{
    row: ExpertRequestRow;
    decision: "decline" | "cancel";
  } | null>(null);

  const rows = useMemo(() => sortExpertRequests(q.data ?? [], box), [q.data, box]);
  const hasHighlight = rows.some((row) => row.id === highlightId);

  // `center`, nie domyślne „start": wiersz chowałby się pod nagłówkiem profilu.
  useEffect(() => {
    if (hasHighlight) highlightRef.current?.scrollIntoView({ block: "center" });
  }, [hasHighlight, highlightId]);

  function decide(row: ExpertRequestRow, action: ExpertRequestDecision, note?: string) {
    resolve.mutate(
      { requestId: row.id, action, ...(note ? { note } : {}) },
      {
        onSuccess: (result) => {
          setAsking(null);
          if (action === "cancel") toast.success(t("expertRequest.confirmCancel.doneToast"));
          else if (action === "decline") toast.success(t("expertRequest.confirmDecline.doneToast"));
          else {
            toast.success(t("expertRequest.inbox.openedToast"));
            if (result?.conversation_id) onOpenConversation(result.conversation_id);
          }
        },
        onError: (error) => {
          toast.error(t(expertRequestErrorI18nKey(error)));
        },
      },
    );
  }

  if (q.isPending) {
    return (
      <div role="status" className="flex flex-col gap-2">
        <span className="sr-only">{t("expertRequest.box.loading")}</span>
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="h-24 animate-pulse rounded-[6px] bg-muted/50 motion-reduce:animate-none"
          />
        ))}
      </div>
    );
  }

  if (q.isError && rows.length === 0) {
    return (
      <div
        role="alert"
        className="flex flex-col items-center gap-3 rounded-[6px] border border-dashed border-border p-6 text-center text-sm text-muted-foreground"
      >
        {t("expertRequest.box.loadError")}
        <Button
          size="sm"
          variant="outline"
          className="rounded-[6px] pointer-coarse:min-h-11"
          onClick={() => void q.refetch()}
        >
          {t("expertRequest.box.retry")}
        </Button>
      </div>
    );
  }

  if (rows.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 rounded-[6px] border border-dashed border-border p-6 text-center">
        <MessagesSquare className="h-6 w-6 text-muted-foreground/60" aria-hidden />
        <p className="max-w-sm text-sm text-muted-foreground">
          {t(
            box === "received" ? "expertRequest.box.emptyReceived" : "expertRequest.box.emptySent",
          )}
        </p>
      </div>
    );
  }

  return (
    <>
      <ul className="flex flex-col gap-2">
        {rows.map((row) => (
          <ExpertRequestCard
            key={row.id}
            ref={row.id === highlightId ? highlightRef : undefined}
            row={row}
            box={box}
            highlighted={row.id === highlightId}
            busy={resolve.isPending}
            onDecide={(target, decision) => {
              if (decision === "approve") decide(target, decision);
              else setAsking({ row: target, decision });
            }}
            onOpenConversation={onOpenConversation}
          />
        ))}
      </ul>
      {rows.length >= EXPERT_REQUEST_BOX_LIMIT && (
        <p className="mt-3 text-center text-xs text-muted-foreground">
          {t("expertRequest.box.limited")}
        </p>
      )}
      <ExpertRequestCancelDialog
        subject={asking?.decision === "cancel" ? asking.row.subject : null}
        busy={resolve.isPending}
        onOpenChange={(open) => {
          if (!open) setAsking(null);
        }}
        onConfirm={() => {
          if (asking) decide(asking.row, "cancel");
        }}
      />
      {asking?.decision === "decline" && (
        <ExpertRequestDeclineDialog
          subject={asking.row.subject}
          busy={resolve.isPending}
          onClose={() => setAsking(null)}
          onConfirm={(reason) => decide(asking.row, "decline", reason.trim())}
        />
      )}
    </>
  );
}
