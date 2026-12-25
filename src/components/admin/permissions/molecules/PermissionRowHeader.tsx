// Molekuła: pierwsza (przyklejona) kolumna wiersza macierzy.
//
// Zawiera wszystko, co pozwala ZWERYFIKOWAĆ twierdzenie wiersza bez pytania
// nikogo: etykietę w języku UI, klucz flagi (gdy to flaga warstwy), badge
// egzekwowania, nazwy bramek SQL i sposób wiązania z tenantem.
import { useTranslation } from "react-i18next";
import { EnforcementBadge, GateChip, GateProvenanceChip, TenantScopeBadge } from "../atoms";
import type { MatrixRow } from "@/lib/authz/permissionMatrix";

export interface PermissionRowHeaderProps {
  row: MatrixRow;
  label: string;
}

export function PermissionRowHeader({ row, label }: PermissionRowHeaderProps) {
  const { t } = useTranslation();
  const gate = row.gate;

  return (
    <div className="flex min-w-0 flex-col gap-1">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-sm font-medium leading-tight">{label}</span>
        <EnforcementBadge enforced={row.enforced} />
      </div>
      <div className="flex flex-wrap items-center gap-1">
        {row.capability !== null && (
          <span
            className="inline-flex h-5 items-center rounded-md border border-border/70 bg-muted/40 px-1.5 font-mono text-[11px] leading-none text-muted-foreground"
            title={t("adminPermissions.table.flagColumn")}
          >
            {row.capability}
          </span>
        )}
        {gate === null ? (
          <span className="text-[11px] text-muted-foreground">
            {t("adminPermissions.gate.none")}
          </span>
        ) : (
          <>
            {gate.objects.map((object, index) => (
              <GateChip
                key={gate.refs[index]}
                object={object}
                kind={gate.kinds[index]}
                securityDefiner={gate.securityDefiner}
              />
            ))}
            <TenantScopeBadge tenantRef={gate.tenantRef} />
            {/* Provenance: jedna migracja = jeden chip (kilka bramek wiersza może
                pochodzić z tej samej). Na najwęższych ekranach schodzi z widoku -
                to informacja audytowa, nie treść wiersza. */}
            {[...new Set(gate.files)].map((file) => (
              <GateProvenanceChip key={file} file={file} className="hidden sm:inline-flex" />
            ))}
            {gate.mode !== "any" && gate.mode !== "none" && (
              <span
                className="inline-flex h-5 items-center rounded-md border border-border px-1.5 text-[11px] leading-none text-muted-foreground"
                title={t(`adminPermissions.gateMode.${gate.mode}Hint`)}
              >
                {t(`adminPermissions.gateMode.${gate.mode}`)}
              </span>
            )}
          </>
        )}
      </div>
    </div>
  );
}
