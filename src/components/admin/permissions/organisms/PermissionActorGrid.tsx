// Organizm: siatka kart kolumn (role + warstwy obszaru roboczego).
//
// Karty objaśniają kolumny tabeli stojącej wyżej: kim są aktorzy i - dla warstw -
// ile z ich włączonych flag ma realną bramkę.
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { PermissionActorCard } from "../molecules";
import type { AppLang } from "@/lib/i18n/localePath";
import {
  tierEnforcementCount,
  type MatrixActor,
  type PermissionMatrix,
} from "@/lib/authz/permissionMatrix";

export interface PermissionActorGridProps {
  matrix: PermissionMatrix;
  actors: readonly MatrixActor[];
  lang: AppLang;
  className?: string;
}

export function PermissionActorGrid({ matrix, actors, lang, className }: PermissionActorGridProps) {
  const { t } = useTranslation();
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className={className}>
      <h2 id={headingId} className="m-0 mb-2 text-sm font-semibold">
        {t("adminPermissions.table.actors")}
      </h2>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {actors.map((actor) => (
          <PermissionActorCard
            key={actor.id}
            actor={actor}
            lang={lang}
            enforcedFlags={
              actor.kind === "tier" ? tierEnforcementCount(matrix, actor.id) : undefined
            }
          />
        ))}
      </div>
    </section>
  );
}
