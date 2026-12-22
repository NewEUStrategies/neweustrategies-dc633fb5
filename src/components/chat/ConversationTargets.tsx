// Molekuły list, w których dotknięcie wiersza od razu wysyła („Przekaż dalej”
// i wątek z klubu): wiersz odbiorcy oraz jedno miejsce na błąd, wczytywanie
// i pustą listę.
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { ChatAvatar } from "./ChatAvatar";

export function TargetRow({
  name,
  avatarUrl,
  detail = "",
  disabled,
  onSelect,
}: {
  name: string;
  avatarUrl: string | null;
  detail?: string;
  disabled: boolean;
  onSelect: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        // `aria-disabled`, bo `disabled` gubi fokus: po odmowie klawiatura
        // i czytnik ekranu wypadałyby z listy. Drugi klik odbija wywołujący.
        aria-disabled={disabled}
        onClick={onSelect}
        className="flex w-full items-center gap-2.5 rounded-[6px] px-2 py-2 text-left transition-colors hover:bg-muted/60 aria-disabled:opacity-50"
      >
        <ChatAvatar name={name} avatarUrl={avatarUrl} size="sm" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{name}</span>
          {detail !== "" ? (
            <span className="block truncate text-xs text-muted-foreground">{detail}</span>
          ) : null}
        </span>
      </button>
    </li>
  );
}

export function TargetsStatus({
  queries,
  message,
}: {
  queries: ReadonlyArray<{ isLoadingError: boolean; refetch: () => unknown }>;
  /** Zdanie zamiast listy; `null`, gdy lista stoi. */
  message: string | null;
}) {
  const { t } = useTranslation();
  // Błąd tylko wtedy, gdy nie ma czego pokazać - nieudane odświeżenie w tle
  // zostawia na ekranie poprzednią listę.
  const failed = queries.filter((query) => query.isLoadingError);
  return (
    <div role="status" className="text-center text-xs text-muted-foreground">
      {failed.length > 0 ? (
        <div className="flex flex-col items-center gap-2 p-4">
          <p>{t("chat.threadShare.loadError")}</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => failed.forEach((query) => void query.refetch())}
          >
            {t("people.retry")}
          </Button>
        </div>
      ) : message !== null ? (
        <p className="p-4">{message}</p>
      ) : null}
    </div>
  );
}
