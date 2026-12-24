// Plan bez prawa do rozpoczynania rozmów: informacja przed wypełnieniem
// formularza, nie odmowa po nim.
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { MessagesSquare } from "lucide-react";
import { Button } from "@/components/ui/button";
import "@/lib/i18n-chat";

/** `onNavigate` zamyka okno, w którym informacja stoi, przed przejściem do cennika. */
export function ChatPlanNotice({ onNavigate }: { onNavigate?: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col items-center gap-2.5 px-5 py-8 text-center">
      <MessagesSquare className="h-6 w-6 text-muted-foreground/60" aria-hidden />
      <h2 className="text-sm font-semibold">{t("chat.planGate.title")}</h2>
      <p className="text-sm text-muted-foreground">{t("chat.planGate.body")}</p>
      <p className="text-xs text-muted-foreground">{t("chat.planGate.existing")}</p>
      <Button asChild className="mt-1">
        <Link to="/pricing" onClick={onNavigate}>
          {t("chat.planGate.cta")}
        </Link>
      </Button>
    </div>
  );
}
