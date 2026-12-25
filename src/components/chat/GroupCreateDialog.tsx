// Nowy krąg: nazwa i osoby. Kogo wolno dodać, rozstrzyga baza; okno mówi, kogo
// pominęła (skład kręgu i tak to pokazuje), ale nigdy dlaczego.
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { UsersRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  GROUP_MEMBER_LIMIT,
  GROUP_TITLE,
  isGroupTitleValid,
  toastGroupError,
  toastSkipped,
} from "@/lib/chat/groupRules";
import { useChatAccess } from "@/lib/chat/useChatAccess";
import { useCreateGroup } from "@/lib/chat/useGroups";
import { useSelectedPeople } from "@/lib/chat/useSelectedPeople";
import { ChatPlanNotice } from "./ChatPlanNotice";
import { CountedField } from "./CountedField";
import { GroupMemberPicker } from "./GroupMemberPicker";

// Krąg może startować z wątku klubu (nazwa i podpowiedź z zewnątrz), ale
// celowo NIE MA propa na osoby wybrane z góry: podpowiedź „ci brali udział”
// ujawniałaby skład rozmowy prowadzonej anonimowo albo pod Chatham House.
export interface GroupCreateDialogProps {
  open: boolean;
  onClose: () => void;
  onCreated: (conversationId: string) => void;
  /** Nazwa wpisana na start; użytkownik może ją zmienić. */
  initialTitle?: string;
  /** Zdania pod polem nazwy, każde w swoim wierszu - kontekst miejsca, z którego krąg powstaje. */
  hint?: string;
}

export function GroupCreateDialog({ open, onClose, ...form }: GroupCreateDialogProps) {
  const { t } = useTranslation();
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="flex max-h-[90dvh] max-w-md flex-col gap-0 p-0">
        <DialogHeader className="border-b border-border/60 py-3 pl-4 pr-12 text-left">
          {/* `min-h-6`: środek tytułu w jednej linii ze środkiem krzyżyka okna. */}
          <DialogTitle className="flex min-h-6 items-center gap-2 text-sm">
            <UsersRound className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
            {t("chat.group.createTitle")}
          </DialogTitle>
          <DialogDescription className="text-[12px]">
            {t("chat.group.createHint")}
          </DialogDescription>
        </DialogHeader>
        {/* Formularz żyje razem z oknem, więc zamknięcie go czyści. */}
        <CreateBody onClose={onClose} {...form} />
      </DialogContent>
    </Dialog>
  );
}

type CreateFormProps = Omit<GroupCreateDialogProps, "open">;

/** Bez prawa do zakładania kręgów informacja o planie stoi zamiast formularza. */
function CreateBody(form: CreateFormProps) {
  const access = useChatAccess();
  return access.canStart ? (
    <CreateForm {...form} />
  ) : (
    <div className="min-h-0 overflow-y-auto">
      <ChatPlanNotice onNavigate={form.onClose} />
    </div>
  );
}

function CreateForm({ onClose, onCreated, initialTitle = "", hint }: CreateFormProps) {
  const { t } = useTranslation();
  const missingId = useId();
  const [title, setTitle] = useState(initialTitle);
  const { selected, toggle } = useSelectedPeople();
  const createGroup = useCreateGroup();

  const trimmed = title.trim();
  // Za krótka nazwa to jeszcze pisanie, za długa to błąd do poprawienia.
  const titleTooLong = trimmed.length > GROUP_TITLE.min && !isGroupTitleValid(trimmed);
  const valid = isGroupTitleValid(trimmed) && selected.size > 0;

  const submit = async () => {
    try {
      // `mutateAsync`: krąg ma się otworzyć także wtedy, gdy ktoś zamknie okno
      // w trakcie zapisu - bo i tak już powstał.
      const created = await createGroup.mutateAsync({
        title: trimmed,
        memberIds: [...selected.keys()],
      });
      toastSkipped(t, created.skipped, selected);
      onClose();
      onCreated(created.conversationId);
    } catch (error) {
      toastGroupError(t, error, "chat.group.createError");
    }
  };

  return (
    <>
      {/* Przewija się tylko środek: na niskim ekranie „Utwórz krąg” zostaje widoczny.
          `min-w-0`: długie nazwisko na liście rozpychało okno poza ekran telefonu. */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain p-4 pb-3">
        <CountedField
          label={t("chat.group.titleLabel")}
          placeholder={t("chat.group.titlePlaceholder")}
          value={title}
          max={GROUP_TITLE.max}
          hint={hint}
          error={titleTooLong ? t("chat.group.titleInvalid") : undefined}
          onChange={setTitle}
        />
        <div>
          <span className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            {t("chat.group.membersLabel")}
          </span>
          <GroupMemberPicker
            selected={selected}
            onToggle={toggle}
            // Jedno miejsce zajmuje zakładający krąg.
            capacity={GROUP_MEMBER_LIMIT - 1}
            onNavigate={onClose}
          />
        </div>
      </div>
      <div className="border-t border-border/60 p-4">
        {!valid && (
          <p id={missingId} className="mb-2 text-[11px] text-muted-foreground">
            {t("chat.group.missing")}
          </p>
        )}
        <Button
          type="button"
          disabled={!valid || createGroup.isPending}
          aria-describedby={valid ? undefined : missingId}
          onClick={() => void submit()}
          className="h-9 w-full rounded-[6px] pointer-coarse:min-h-11"
        >
          {t("chat.group.create")}
        </Button>
      </div>
    </>
  );
}
