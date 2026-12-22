// Przyciski okładki klubu: zmiana zdjęcia i kadru.
//
// Osobny moduł, bo `ClubHubIdentity` dociąga go dopiero prowadzeniu klubu.
// Czytelnik nie pobiera wysyłki plików ani okna kadrowania.
import type { RefObject } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ClubCoverEditor } from "@/components/clubs/molecules/ClubCoverEditor";
import { ClubCoverPositionEditor } from "@/components/clubs/molecules/ClubCoverPositionEditor";
import { clubKeys } from "@/lib/clubs/queryKeys";

export function ClubCoverTools({
  clubId,
  coverImageUrl,
  positionY,
  frameRef,
}: {
  clubId: string;
  coverImageUrl: string | null;
  positionY: number;
  frameRef: RefObject<HTMLElement | null>;
}) {
  const queryClient = useQueryClient();
  const refresh = () => void queryClient.invalidateQueries({ queryKey: clubKeys.all });

  return (
    <div className="absolute right-2 top-2 flex flex-col items-end gap-1.5 sm:right-3 sm:top-3">
      <ClubCoverEditor clubId={clubId} hasCover={coverImageUrl !== null} onChanged={refresh} />
      <ClubCoverPositionEditor
        clubId={clubId}
        coverImageUrl={coverImageUrl}
        positionY={positionY}
        frameRef={frameRef}
        canEdit
        onChanged={refresh}
      />
    </div>
  );
}
