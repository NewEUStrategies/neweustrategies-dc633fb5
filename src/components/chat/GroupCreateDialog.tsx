// Create a circle ("krąg"): title + multi-select members. The RPC filters
// candidates server-side (tenant, blocks, allow_messages_from) and returns
// the new conversation id, which we open immediately.
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { UsersRound } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { expertRequestErrorMessage } from "@/lib/chat/expertRequestErrors";
import { toastChatTierUpsell } from "@/lib/chat/tierUpsellToast";
import { useCreateGroup } from "@/lib/chat/useGroups";
import { GroupMemberPicker } from "./GroupMemberPicker";

// Krąg może startować z wątku klubu (nazwa i podpowiedź z zewnątrz), ale
// celowo NIE MA propa na osoby wybrane z góry: podpowiedź „ci brali udział”
// ujawniałaby skład rozmowy prowadzonej anonimowo albo pod Chatham House.
export function GroupCreateDialog({
  open,
  onClose,
  onCreated,
  initialTitle = "",
  hint,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (conversationId: string) => void;
  /** Nazwa wpisana na start; użytkownik może ją zmienić. */
  initialTitle?: string;
  /** Zdania pod polem nazwy, każde w swoim wierszu - kontekst miejsca, z którego krąg powstaje. */
  hint?: string;
}) {
  const { t } = useTranslation();
  const hintId = useId();
  const [title, setTitle] = useState(initialTitle);
  const [selected, setSelected] = useState<ReadonlyMap<string, string>>(new Map());
  const createGroup = useCreateGroup();

  const reset = () => {
    setTitle(initialTitle);
    setSelected(new Map());
  };

  const toggle = (id: string, name: string) => {
    setSelected((prev) => {
      const next = new Map(prev);
      if (next.has(id)) next.delete(id);
      else next.set(id, name);
      return next;
    });
  };

  const trimmed = title.trim();
  const valid = trimmed.length >= 2 && trimmed.length <= 80 && selected.size > 0;

  const submit = () => {
    if (trimmed.length < 2 || trimmed.length > 80) {
      toast.error(t("chat.group.titleInvalid"));
      return;
    }
    if (selected.size === 0) {
      toast.error(t("chat.group.membersRequired"));
      return;
    }
    createGroup.mutate(
      { title: trimmed, memberIds: [...selected.keys()] },
      {
        onSuccess: (conversationId) => {
          reset();
          onClose();
          onCreated(conversationId);
        },
        onError: (err) => {
          // Klient Supabase oddaje zwykły obiekt, nie `Error` - sprawdzanie
          // instancji gubiło powód odmowy i zawsze zostawał ogólny komunikat.
          const msg = expertRequestErrorMessage(err);
          // Czat grupowy (kręgi) też wymaga progu Plus - Essential dostaje
          // upsell do /pricing zamiast nagiego błędu (spójnie z DM).
          if (msg.includes("chat: tier disabled")) {
            toastChatTierUpsell(t);
            return;
          }
          if (msg.includes("invalid group title")) toast.error(t("chat.group.titleInvalid"));
          else if (msg.includes("no eligible members")) toast.error(t("chat.group.noEligible"));
          else if (msg.includes("too many members")) toast.error(t("chat.group.tooMany"));
          else toast.error(t("chat.group.createError"));
        },
      },
    );
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          reset();
          onClose();
        }
      }}
    >
      {/* Przewija się tylko środek: na niskim ekranie okno wychodziło poza górną
          i dolną krawędź razem z zamknięciem i przyciskiem „Utwórz krąg”. */}
      <DialogContent className="flex max-h-[90dvh] max-w-md flex-col gap-0 p-0">
        <DialogHeader className="border-b border-border/60 px-4 py-3">
          <DialogTitle className="flex items-center gap-2 text-sm">
            <UsersRound className="h-4 w-4 text-muted-foreground" aria-hidden />
            {t("chat.group.createTitle")}
          </DialogTitle>
          <DialogDescription className="text-[12px]">
            {t("chat.group.createHint")}
          </DialogDescription>
        </DialogHeader>
        {/* `min-w-0`: długie nazwisko na liście rozpychało okno poza ekran telefonu. */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 overflow-y-auto p-4 pb-3">
          <label className="block">
            <span className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              {t("chat.group.titleLabel")}
            </span>
            <input
              type="text"
              value={title}
              autoFocus
              maxLength={80}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t("chat.group.titlePlaceholder")}
              aria-label={t("chat.group.titleLabel")}
              aria-describedby={hint ? hintId : undefined}
              className="h-9 pointer-coarse:min-h-11 w-full rounded-[6px] border border-input bg-muted/40 px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </label>
          {hint ? (
            <p id={hintId} className="whitespace-pre-line text-xs text-muted-foreground">
              {hint}
            </p>
          ) : null}
          <div>
            <span className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              {t("chat.group.membersLabel")}
            </span>
            <GroupMemberPicker selected={selected} onToggle={toggle} />
          </div>
        </div>
        <div className="px-4 pb-4">
          <button
            type="button"
            disabled={!valid || createGroup.isPending}
            onClick={submit}
            className="h-9 pointer-coarse:min-h-11 w-full rounded-[6px] bg-primary px-4 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {t("chat.group.create")}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
