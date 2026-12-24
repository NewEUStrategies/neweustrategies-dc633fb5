// Moduł czatu wyłączony przez administratora: jasny komunikat zamiast cichego
// przeniesienia na inny widok.
import { useTranslation } from "react-i18next";
import { MessageCircleOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import "@/lib/i18n-chat";

export function ChatModuleOff({ onOpenNotifications }: { onOpenNotifications: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="flex h-full w-full flex-col items-center justify-center gap-3 p-6 text-center">
      <MessageCircleOff className="h-8 w-8 text-muted-foreground/60" aria-hidden />
      <h1 className="text-lg font-bold tracking-tight">{t("chat.moduleDisabled")}</h1>
      <p className="max-w-[360px] text-sm text-muted-foreground">{t("chat.inbox.moduleOffBody")}</p>
      <Button type="button" onClick={onOpenNotifications}>
        {t("chat.inbox.moduleOffCta")}
      </Button>
    </div>
  );
}
