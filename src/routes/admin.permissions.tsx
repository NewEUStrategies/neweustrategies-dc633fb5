// /admin/permissions - macierz uprawnień.
//
// CO SIĘ ZMIENIŁO WOBEC AUDYTU: strona była referencyjną tabelką wpisaną z ręki -
// nie wynikała z kodu ani z bazy, więc mogła rozjechać się z rzeczywistością bez
// żadnego sygnału (i rozjechała się: obiecywała subskrybentów "free/basic/premium/
// enterprise", których w katalogu warstw nigdy nie było). Teraz:
//
//   - kolumny ról      <- enum public.app_role + snapshot bramek SQL,
//   - kolumny warstw   <- membership_tiers BIEŻĄCEGO obszaru roboczego (tenant_id),
//   - poziomy w komórkach <- role wymienione przez bramkę / flagi features warstwy,
//   - "Egzekwowana / Dekoracyjna" <- czy jakakolwiek bramka czyta daną flagę.
//
// Rozjazd snapshotu z migracjami wywala test parytetu (CI), więc strona nie może
// po cichu skłamać. Odświeżenie snapshotu: `bun run generate:authz-snapshot`.
import { createFileRoute } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Layers, ShieldCheck, ShieldQuestion, Info, ListChecks } from "lucide-react";
import { AUTHZ_SNAPSHOT } from "@/lib/authz/authzSnapshot.generated";
import {
  EMPTY_MATRIX_FILTER,
  buildPermissionMatrix,
  filterMatrix,
  groupRows,
  rowLabel,
  type MatrixFilter,
} from "@/lib/authz/permissionMatrix";
import { PERMISSION_GROUPS } from "@/lib/authz/permissionRows";
import { permissionMatrixKeys, useTenantMembershipTiers } from "@/lib/authz/permissionMatrixQuery";
import { AdminLoadError } from "@/components/admin/molecules/AdminLoadError";
import { AdminMetricTile } from "@/components/admin/molecules/AdminMetricTile";
import {
  PermissionMatrixLegend,
  PermissionMatrixToolbar,
} from "@/components/admin/permissions/molecules";
import {
  PermissionActorGrid,
  PermissionMatrixTable,
  PermissionSourceNotice,
} from "@/components/admin/permissions/organisms";
import { AdminPageHeader } from "@/components/admin/shell/AdminPageHeader";
import { adminPageHead } from "@/lib/adminPageHead";
import { useLang } from "@/lib/i18n/useLang";
import { ensureI18n as ensureAdminPermissionsI18n } from "@/lib/i18n-admin-permissions";

export const Route = createFileRoute("/admin/permissions")({
  component: PermissionsMatrixPage,
  head: () =>
    adminPageHead(
      "Macierz uprawnień",
      "Co wolno rolom systemowym i warstwom członkostwa - odczytane z bramek w bazie.",
    ),
});

function PermissionsMatrixPage() {
  ensureAdminPermissionsI18n();
  const { t } = useTranslation();
  const lang = useLang();
  const queryClient = useQueryClient();
  const { tiers, isLoading, error } = useTenantMembershipTiers();
  const [filter, setFilter] = useState<MatrixFilter>(EMPTY_MATRIX_FILTER);

  // Macierz przelicza się wyłącznie po zmianie warstw tenanta - snapshot bramek
  // jest stały w runtime (pochodzi z migracji, nie z sieci).
  const matrix = useMemo(() => buildPermissionMatrix({ tiers }), [tiers]);

  // `t` zmienia tożsamość przy zmianie języka, więc filtrowanie po etykiecie
  // automatycznie przelicza się dla PL i EN - bez ręcznego zależenia od `lang`.
  const { actors, rows } = useMemo(
    () => filterMatrix(matrix, filter, (row) => rowLabel(row, (key) => t(key))),
    [matrix, filter, t],
  );
  const sections = useMemo(() => groupRows(rows, PERMISSION_GROUPS), [rows]);

  const canReset =
    filter.query !== "" ||
    filter.actorKind !== "all" ||
    filter.onlyEnforced ||
    filter.group !== "all";

  return (
    <>
      <AdminPageHeader
        title={t("adminPermissions.title")}
        description={t("adminPermissions.subtitle")}
      />

      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">
          <AdminMetricTile
            icon={ListChecks}
            label={t("adminPermissions.kpi.rows")}
            value={matrix.summary.rows}
          />
          <AdminMetricTile
            icon={ShieldCheck}
            label={t("adminPermissions.kpi.enforced")}
            value={matrix.summary.enforcedRows}
          />
          <AdminMetricTile
            icon={Info}
            label={t("adminPermissions.kpi.decorative")}
            value={matrix.summary.decorativeRows}
          />
          {/* Bez odczytu warstw „0" byłoby twierdzeniem o danych, których nie ma. */}
          <AdminMetricTile
            icon={Layers}
            label={t("adminPermissions.kpi.tiers")}
            value={error !== null || isLoading ? null : matrix.summary.tiers}
          />
          <AdminMetricTile
            icon={ShieldQuestion}
            tone={matrix.summary.gatesWithoutCallerTenant > 0 ? "warn" : "neutral"}
            label={t("adminPermissions.kpi.gatesWithoutCallerTenant")}
            value={matrix.summary.gatesWithoutCallerTenant}
          />
        </div>

        {error !== null && (
          <AdminLoadError
            className="rounded-lg border border-border bg-card p-4 text-sm"
            message={t("adminPermissions.empty.error")}
            onRetry={() =>
              void queryClient.invalidateQueries({ queryKey: permissionMatrixKeys.all() })
            }
          />
        )}
        {error === null && isLoading && (
          <p className="m-0 text-xs text-muted-foreground">{t("adminPermissions.empty.loading")}</p>
        )}
        {error === null && !isLoading && tiers.length === 0 && (
          <p className="m-0 rounded-[6px] border border-border/70 bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
            {t("adminPermissions.empty.tiers")}
          </p>
        )}

        <div className="space-y-3">
          <PermissionMatrixToolbar
            filter={filter}
            onChange={setFilter}
            resultCount={rows.length}
            canReset={canReset}
          />
          <PermissionMatrixLegend />
          <PermissionMatrixTable actors={actors} sections={sections} lang={lang} />
        </div>

        <PermissionActorGrid matrix={matrix} actors={actors} lang={lang} />

        <PermissionSourceNotice stats={AUTHZ_SNAPSHOT.stats} />
      </div>
    </>
  );
}
