// /admin/tracker-guide - dokumentacja panelu Trackera UE.
//
// Cała treść (kroki konfiguracji + opis zachowania systemu) mieszka w słowniku
// `i18n-admin-tracker-guide.ts`. Wcześniej trasa niosła dwie tablice kroków
// wybierane ternarem po języku i lokalny bliźniak `L(pl, en)` - czyli
// dokumentację, której nie widziała ani bramka parytetu PL/EN, ani tłumacz.
import { createFileRoute, Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { ArrowLeft, BookOpen } from "lucide-react";
import { AdminPageHeader } from "@/components/admin/shell/AdminPageHeader";
import { adminPageHead } from "@/lib/adminPageHead";
import { ensureI18n as ensureAdminTrackerGuideI18n } from "@/lib/i18n-admin-tracker-guide";

export const Route = createFileRoute("/admin/tracker-guide")({
  head: () =>
    adminPageHead(
      "Tracker UE - jak to działa",
      "Dodawanie dossier, aktualizacje, stanowiska państw i powiadomienia dla obserwujących.",
    ),
  component: TrackerGuidePage,
});

interface Step {
  readonly title: string;
  readonly body: string;
}

/** Zawężenie tego, co `returnObjects: true` oddaje jako `unknown`. */
function isStep(value: unknown): value is Step {
  if (value === null || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return typeof row.title === "string" && typeof row.body === "string";
}

function TrackerGuidePage() {
  // Rejestracja słownika w chunku KOMPONENTU trasy (nie w entry) - patrz
  // komentarz przy ensureI18n w lib/i18n-admin-tracker-guide.ts.
  ensureAdminTrackerGuideI18n();
  const { t } = useTranslation();
  const steps = t("adminTrackerGuide.steps", { returnObjects: true });

  return (
    <div className="max-w-4xl space-y-4">
      <AdminPageHeader
        className="mb-0"
        icon={BookOpen}
        title={t("adminTrackerGuide.title")}
        description={t("adminTrackerGuide.subtitle")}
        back={
          <Link
            to="/admin/tracker"
            className="inline-flex items-center gap-1 hover:text-foreground"
          >
            <ArrowLeft className="size-3.5 shrink-0" aria-hidden="true" />
            {t("adminTrackerGuide.backToPanel")}
          </Link>
        }
      />

      <section className="rounded-lg border border-border bg-card">
        <h2 className="mb-3 mt-0">{t("adminTrackerGuide.stepsTitle")}</h2>
        <div className="space-y-4">
          {(Array.isArray(steps) ? steps : []).filter(isStep).map((s) => (
            <div key={s.title}>
              <h3 className="m-0">{s.title}</h3>
              <p className="m-0 mt-0.5 max-w-[72ch] text-muted-foreground">{s.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-lg border border-border bg-card">
        <h2 className="mb-3 mt-0">{t("adminTrackerGuide.behaviorTitle")}</h2>
        <ul className="m-0 max-w-[72ch] list-disc space-y-1.5 pl-5 text-muted-foreground">
          <li>{t("adminTrackerGuide.behavior.statuses")}</li>
          <li>{t("adminTrackerGuide.behavior.trigger")}</li>
          <li>{t("adminTrackerGuide.behavior.tick")}</li>
          <li>{t("adminTrackerGuide.behavior.stats")}</li>
        </ul>
      </section>
    </div>
  );
}
