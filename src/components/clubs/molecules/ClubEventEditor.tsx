// Molekuła: formularz spotkania z odczytem agendy i zapisem. Jedno miejsce dla
// kalendarza, szyny huba i strony spotkania (`ClubEventEditorLazy`).
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ClubEventForm,
  type ClubEventFormInitial,
} from "@/components/clubs/molecules/ClubEventForm";
import { fetchClubEventAgenda } from "@/lib/clubs/agendaApi";
import { clubKeys } from "@/lib/clubs/queryKeys";
import { useUpsertClubEvent } from "@/lib/clubs/useClubWorkspace";

export function ClubEventEditor({
  clubId,
  initial,
  focusAgenda,
  onClose,
}: {
  clubId: string;
  /** `null` = nowe wydarzenie. */
  initial: ClubEventFormInitial | null;
  /** Okno otwarte z sekcji agendy: ma się na niej ustawić, nie na tytule. */
  focusAgenda?: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const upsert = useUpsertClubEvent(clubId);
  const slug = initial?.slug ?? "";
  // Zawsze świeży odczyt: szkic startuje z tej listy, a z pamięci wróciłaby
  // agenda sprzed ostatniego zapisu i następny zapis by ją przywrócił.
  const agendaQ = useQuery({
    queryKey: clubKeys.eventAgenda(clubId, slug),
    queryFn: () => fetchClubEventAgenda(clubId, slug),
    gcTime: 0,
  });

  return (
    <ClubEventForm
      open
      initial={initial}
      agenda={agendaQ.data}
      onAgendaRetry={agendaQ.isError ? () => void agendaQ.refetch() : undefined}
      focusAgenda={focusAgenda}
      pending={upsert.isPending}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      onSubmit={(input) =>
        upsert.mutate(input, {
          onSuccess: () => {
            onClose();
            toast.success(t("club.eventForm.saved"));
          },
          onError: () => toast.error(t("club.eventForm.failed")),
        })
      }
    />
  );
}
