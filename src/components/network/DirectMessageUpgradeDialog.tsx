// Zachęta do planu z czatem - otwiera ją wyłącznie odmowa serwera, nigdy sam
// klik: rozmowa zaczęta w poprzednim planie nadal się otwiera.
import { useTranslation } from "react-i18next";
import { Link } from "@tanstack/react-router";
import { Check, MessageCircleMore } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const BENEFITS = ["benefit1", "benefit2", "benefit3"] as const;

export function DirectMessageUpgradeDialog({
  open,
  onOpenChange,
  name,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  name: string;
}) {
  const { t } = useTranslation();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <MessageCircleMore className="h-5 w-5 shrink-0 text-brand" aria-hidden />
            {t("directMessage.upgrade.title")}
          </DialogTitle>
          <DialogDescription>{t("directMessage.upgrade.description", { name })}</DialogDescription>
        </DialogHeader>
        <div className="mt-1 rounded-[6px] border border-border/60 bg-muted/30 p-3">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            {t("directMessage.upgrade.benefitsHeading")}
          </p>
          <ul className="space-y-2 text-sm">
            {BENEFITS.map((benefit) => (
              <li key={benefit} className="flex items-start gap-2">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden />
                <span>{t(`directMessage.upgrade.${benefit}`)}</span>
              </li>
            ))}
          </ul>
        </div>
        <DialogFooter className="gap-2 sm:gap-2">
          <Button
            type="button"
            variant="ghost"
            className="pointer-coarse:min-h-11"
            onClick={() => onOpenChange(false)}
          >
            {t("directMessage.upgrade.cancel")}
          </Button>
          <Button asChild className="pointer-coarse:min-h-11">
            <Link to="/pricing" onClick={() => onOpenChange(false)}>
              {t("directMessage.upgrade.cta")}
            </Link>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
