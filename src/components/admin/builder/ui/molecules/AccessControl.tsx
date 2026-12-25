// Molecule: configures auth/role-based visibility for a widget, column, or section.
// Mirrors the structure used by VisibilityControl so the Advanced tab feels coherent.
import type {
  AdvancedSettings,
  AccessAuthMode,
  AccessRole,
  AccessRolesMode,
} from "@/lib/builder/types";
import { Lock, Globe, Users, ShieldCheck } from "@/lib/lucide-shim";
import { useTranslation } from "react-i18next";
import "@/lib/i18n-builder";

interface Props {
  value: AdvancedSettings | undefined;
  onChange: (mut: (a: AdvancedSettings) => void) => void;
}

const ROLE_OPTIONS: Array<[AccessRole, string]> = [
  ["admin", "Admin"],
  ["editor", "Editor"],
  ["author", "Author"],
];

export function AccessControl({ value, onChange }: Props) {
  const { t } = useTranslation();
  const AUTH_OPTIONS: Array<
    [AccessAuthMode, React.ComponentType<{ className?: string }>, string, string]
  > = [
    ["any", Users, t("builder.access.authAll"), t("builder.access.authAllHint")],
    ["guest", Globe, t("builder.access.authGuest"), t("builder.access.authGuestHint")],
    ["user", Lock, t("builder.access.authUser"), t("builder.access.authUserHint")],
  ];
  const access = value?.access;
  const authMode: AccessAuthMode = access?.auth ?? "any";
  const roles = access?.roles ?? [];
  const rolesMode: AccessRolesMode = access?.rolesMode ?? "any";
  const rolesDisabled = authMode === "guest";

  const setAuth = (mode: AccessAuthMode) => {
    onChange((a) => {
      const prev = a.access ?? {};
      const next = { ...prev, auth: mode };
      if (mode === "guest") {
        next.roles = undefined;
        next.rolesMode = undefined;
      }
      a.access = normalize(next);
    });
  };

  const toggleRole = (r: AccessRole) => {
    onChange((a) => {
      const prev = a.access ?? {};
      const set = new Set(prev.roles ?? []);
      if (set.has(r)) set.delete(r);
      else set.add(r);
      a.access = normalize({ ...prev, roles: Array.from(set) });
    });
  };

  const setRolesMode = (m: AccessRolesMode) => {
    onChange((a) => {
      const prev = a.access ?? {};
      a.access = normalize({ ...prev, rolesMode: m });
    });
  };

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-3 gap-1.5">
        {AUTH_OPTIONS.map(([mode, Icon, label, hint]) => {
          const active = authMode === mode;
          return (
            <button
              key={mode}
              type="button"
              aria-pressed={active}
              onClick={() => setAuth(mode)}
              title={hint}
              className={`flex flex-col items-center gap-1 px-2 py-1.5 rounded-[6px] border text-[10px] transition ${
                active
                  ? "bg-brand/10 border-brand text-foreground"
                  : "bg-muted/30 border-border hover:bg-muted text-muted-foreground"
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      <div className={`space-y-1.5 ${rolesDisabled ? "opacity-40 pointer-events-none" : ""}`}>
        <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-muted-foreground">
          <ShieldCheck className="w-3 h-3" />
          <span>{t("builder.access.requiredRoles")}</span>
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {ROLE_OPTIONS.map(([r, label]) => {
            const checked = roles.includes(r);
            return (
              <button
                key={r}
                type="button"
                aria-pressed={checked}
                onClick={() => toggleRole(r)}
                className={`px-2 py-1 rounded-[6px] border text-[10px] transition ${
                  checked
                    ? "bg-brand/10 border-brand text-foreground"
                    : "bg-muted/30 border-border hover:bg-muted text-muted-foreground"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
        {roles.length > 1 && (
          <div className="flex items-center gap-1.5 text-[10px]">
            <span className="text-muted-foreground">{t("builder.access.requirement")}</span>
            <button
              type="button"
              aria-pressed={rolesMode === "any"}
              onClick={() => setRolesMode("any")}
              className={`px-2 py-0.5 rounded-[6px] border ${rolesMode === "any" ? "bg-brand/10 border-brand" : "bg-muted/30 border-border"}`}
            >
              {t("builder.access.any")}
            </button>
            <button
              type="button"
              aria-pressed={rolesMode === "all"}
              onClick={() => setRolesMode("all")}
              className={`px-2 py-0.5 rounded-[6px] border ${rolesMode === "all" ? "bg-brand/10 border-brand" : "bg-muted/30 border-border"}`}
            >
              {t("builder.access.all")}
            </button>
          </div>
        )}
      </div>
      <p className="text-[10px] text-muted-foreground">{t("builder.access.note")}</p>
    </div>
  );
}

function normalize(a: NonNullable<AdvancedSettings["access"]>): AdvancedSettings["access"] {
  const next: NonNullable<AdvancedSettings["access"]> = {};
  if (a.auth && a.auth !== "any") next.auth = a.auth;
  if (a.roles && a.roles.length > 0) {
    next.roles = a.roles;
    if (a.rolesMode === "all") next.rolesMode = "all";
  }
  if (!next.auth && !next.roles) return undefined;
  return next;
}
