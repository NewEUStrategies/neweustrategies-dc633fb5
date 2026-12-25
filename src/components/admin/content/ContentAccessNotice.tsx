// Zdanie, dlaczego na ekranie treści brakuje akcji: rola może tylko przeglądać
// albo zmieniać wyłącznie swoje pozycje.
import { useTranslation } from "react-i18next";
import { ensureI18n } from "@/lib/i18n-admin-content-access";

export type ContentAccessReason =
  "editor" | "admin" | "ownPodcasts" | "storyDelete" | "foreignPost" | "pageAccess";

export function ContentAccessNotice({ reason }: { reason: ContentAccessReason }) {
  ensureI18n();
  const { t } = useTranslation();
  return (
    <p role="status" className="text-sm text-muted-foreground">
      {t(`adminContentAccess.readOnly.${reason}`)}
    </p>
  );
}
