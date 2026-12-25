// Atom: "Egzekwowana" vs "Dekoracyjna".
//
// To najważniejszy sygnał całej macierzy: pokazuje, czy pozycja ma realną bramkę
// w bazie, czy jest wyłącznie obietnicą na karcie planu. Wartość pochodzi ze
// snapshotu bramek (generowanego ze SQL-a), więc nie da się jej "poprawić"
// ręcznie w UI - trzeba dopiąć bramkę.
import { Info, ShieldCheck } from "lucide-react";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";

export interface EnforcementBadgeProps {
  enforced: boolean;
  className?: string;
}

export function EnforcementBadge({ enforced, className }: EnforcementBadgeProps) {
  const { t } = useTranslation();
  const Icon = enforced ? ShieldCheck : Info;
  return (
    <span
      className={cn(
        "inline-flex h-5 items-center gap-1 rounded-md border px-1.5 text-[11px] font-medium leading-none",
        enforced
          ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300"
          : "border-border bg-muted text-muted-foreground",
        className,
      )}
      title={t(
        enforced
          ? "adminPermissions.enforcement.enforcedHint"
          : "adminPermissions.enforcement.decorativeHint",
      )}
    >
      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      {t(
        enforced
          ? "adminPermissions.enforcement.enforced"
          : "adminPermissions.enforcement.decorative",
      )}
    </span>
  );
}
