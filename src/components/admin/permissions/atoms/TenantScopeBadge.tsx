// Atom: jak bramka odnosi się do obszaru roboczego (tenanta).
//
// Izolacja tenantów jest w tym systemie warunkiem podstawowym: dane jednej firmy
// nie mogą być czytane z obszaru innej. `current_tenant_id()` to jedyne wiązanie
// z tenantem DOMOWYM wołającego; samo porównanie kolumn `tenant_id` daje spójność
// wiersz-wiersz, a brak jednego i drugiego to pozycja do przeglądu. Wartość jest
// odtwarzana ze SQL-a, więc badge nie jest opinią, tylko odczytem.
import { Building2, ShieldQuestion, Users } from "lucide-react";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";
import type { TenantRef } from "@/lib/authz/authzSnapshotTypes";

const STYLE: Readonly<Record<TenantRef, string>> = {
  caller:
    "border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-900 dark:bg-sky-950/50 dark:text-sky-300",
  row: "border-border bg-muted/50 text-muted-foreground",
  none: "border-brand/25 bg-brand/10 text-brand-ink dark:border-brand/50 dark:bg-brand/50 dark:text-brand",
};

const ICON: Readonly<Record<TenantRef, typeof Building2>> = {
  caller: Building2,
  row: Users,
  none: ShieldQuestion,
};

export interface TenantScopeBadgeProps {
  tenantRef: TenantRef;
  className?: string;
}

export function TenantScopeBadge({ tenantRef, className }: TenantScopeBadgeProps) {
  const { t } = useTranslation();
  const Icon = ICON[tenantRef];
  return (
    <span
      className={cn(
        "inline-flex h-5 items-center gap-1 rounded-md border px-1.5 text-[11px] font-medium leading-none",
        STYLE[tenantRef],
        className,
      )}
      title={t(`adminPermissions.tenant.${tenantRef}Hint`)}
    >
      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      {t(`adminPermissions.tenant.${tenantRef}`)}
    </span>
  );
}
