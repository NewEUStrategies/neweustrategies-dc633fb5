// Karta „Widoczność sekcji" panelu /admin/transparency (decyzja właściciela
// 2026-11-26): finansowanie, raporty roczne, polityka korekt i zasady
// wydawnicze są PRYWATNE, dopóki administrator nie przełączy ich na publiczne.
//
// Zapis idzie do `site_settings["transparency_visibility"]` wspólnym hookiem
// ustawień (`useSettings`), a baza wpuszcza go WYŁĄCZNIE administratorowi
// (polityki „site_settings admin insert/update"). Ten sam przełącznik czytają
// trasy (404), nawigacja, mapa strony, JSON-LD i polityki RLS danych
// (`transparency_section_is_public`), więc jedno kliknięcie otwiera albo
// zamyka sekcję wszędzie naraz. Redaktor widzi stan, ale go nie zmienia.
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "@tanstack/react-router";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/hooks/useAuth";
import { useSettings } from "@/lib/admin/useSettings";
import {
  ALL_SECTIONS_PRIVATE,
  TRANSPARENCY_SECTIONS,
  TRANSPARENCY_SECTION_PATHS,
  TRANSPARENCY_VISIBILITY_KEY,
  resolveTransparencyVisibilityValue,
  type TransparencySection,
} from "@/lib/transparency/visibilityModel";

type VisibilityRecord = Record<TransparencySection, boolean>;

function SectionRow({
  section,
  isPublic,
  canEdit,
  busy,
  onChange,
}: {
  section: TransparencySection;
  isPublic: boolean;
  canEdit: boolean;
  busy: boolean;
  onChange: (next: boolean) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const path = TRANSPARENCY_SECTION_PATHS[section];
  return (
    <li className="flex items-start justify-between gap-4 py-3">
      <div className="min-w-0 space-y-0.5">
        <Label htmlFor={id} className="text-sm font-medium">
          {t(`adminTransparency.visibility.sections.${section}`)}
        </Label>
        <p className="text-xs text-muted-foreground">
          {isPublic
            ? t("adminTransparency.visibility.publicState")
            : t("adminTransparency.visibility.privateState")}{" "}
          {isPublic ? (
            <Link to={path} className="text-brand-ink underline underline-offset-2">
              {path}
            </Link>
          ) : (
            <span className="tabular-nums">{path}</span>
          )}
        </p>
      </div>
      <Switch
        id={id}
        checked={isPublic}
        disabled={!canEdit || busy}
        onCheckedChange={(checked) => onChange(checked === true)}
      />
    </li>
  );
}

export function VisibilityCard() {
  const { t } = useTranslation();
  const { isAdmin } = useAuth();
  const { query, save } = useSettings<VisibilityRecord>(TRANSPARENCY_VISIBILITY_KEY, {
    ...ALL_SECTIONS_PRIVATE,
  });
  // Ta sama reguła co trasy i baza: publiczna jest wyłącznie wartość `true`.
  const visibility = resolveTransparencyVisibilityValue(query.data);

  const toggle = (section: TransparencySection, next: boolean) =>
    save.mutate({ ...visibility, [section]: next });

  return (
    <section
      aria-labelledby="transparency-visibility"
      className="space-y-2 rounded-lg border border-border bg-card p-4"
    >
      <h2 id="transparency-visibility" className="font-display text-base">
        {t("adminTransparency.visibility.title")}
      </h2>
      <p className="text-xs text-muted-foreground">{t("adminTransparency.visibility.hint")}</p>
      {!isAdmin && (
        <p className="text-xs text-muted-foreground">
          {t("adminTransparency.visibility.adminOnly")}
        </p>
      )}
      <ul className="divide-y divide-border">
        {TRANSPARENCY_SECTIONS.map((section) => (
          <SectionRow
            key={section}
            section={section}
            isPublic={visibility[section]}
            canEdit={isAdmin && !query.isPending}
            busy={save.isPending}
            onChange={(next) => toggle(section, next)}
          />
        ))}
      </ul>
    </section>
  );
}
