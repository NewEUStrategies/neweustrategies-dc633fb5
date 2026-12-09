// Publiczna strona kariery (/careers - "Dołącz do zespołu").
// Trasa statyczna wygrywa z resolverem CMS ($.tsx). Cała treść jest
// dwujęzyczna (i18n `careers.*`), a formularz aplikacyjny korzysta z tej samej
// utwardzonej funkcji serwerowej co formularz kontaktowy.
import { useCallback, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { errorMessageOf } from "@/lib/errors/errorMessage";

import {
  staticPageSeoQueryOptions,
  pickStaticSeo,
  LEGAL_SSR_BUDGET_MS,
  NO_STATIC_SEO,
} from "@/lib/queries/staticPageSeo";
import { loadResilient } from "@/lib/ssr/resilientLoad";
import { setCacheControlHeader } from "@/lib/http/responseHeaders";
import { staticFallbackCacheControl } from "@/lib/http/cachePolicy";
import { activeLang } from "@/lib/seo/head";
import { getRequestUrl } from "@/lib/seo/request";
import { ensureI18n as ensureCareersI18n } from "@/lib/i18n-careers";
import type { CareerDepartmentId } from "@/lib/careers/roles";
import { CareersHero } from "@/components/careers/organisms/CareersHero";
import { CareersValues } from "@/components/careers/organisms/CareersValues";
import { CareersRoles } from "@/components/careers/organisms/CareersRoles";
import { CareersProcess } from "@/components/careers/organisms/CareersProcess";
import { CareersApplyForm } from "@/components/careers/organisms/CareersApplyForm";
import { CareersClosing } from "@/components/careers/organisms/CareersClosing";

const ROLES_ID = "careers-open-roles";
const FORM_ID = "careers-application";

export const Route = createFileRoute("/zatrudniamy")({
  component: CareersPage,
  loader: async ({ context }) => {
    // Krótki termin (F10): to wyłącznie nadpisania SEO z /admin/pages - treść
    // strony żyje w kodzie, więc brak wiersza nie jest warunkiem renderu.
    const seo = await loadResilient(
      context.queryClient,
      staticPageSeoQueryOptions("zatrudniamy"),
      NO_STATIC_SEO,
      { deadlineAt: Date.now() + LEGAL_SSR_BUDGET_MS, label: "legal-seo:zatrudniamy" },
    );
    // Brak nadpisań SEO daje dokument KOMPLETNY dla czytelnika, tylko
    // niekanoniczny dla brzegu - stąd krótka świeżość z rewalidacją zamiast
    // `no-store` (różnica wobec `resilientCacheControl`: docblock helpera).
    if (import.meta.env.SSR || import.meta.env.DEV)
      setCacheControlHeader(staticFallbackCacheControl(seo.degraded));
    return { seo: seo.data };
  },
  head: ({ loaderData }) => {
    const lang = activeLang(getRequestUrl() || "/zatrudniamy");
    const isEn = lang === "en";
    const seo = pickStaticSeo(loaderData?.seo ?? null, lang, {
      title: isEn
        ? "Careers - join the New European Strategies team"
        : "Kariera - dołącz do zespołu New European Strategies",
      description: isEn
        ? "Open roles at New European Strategies: research, public policy, advisory, marketing and editorial. Apply online in 3 minutes."
        : "Otwarte role w New European Strategies: analizy, polityka publiczna, doradztwo, marketing i redakcja. Aplikuj online w 3 minuty.",
    });
    const meta: Array<Record<string, string>> = [
      { title: seo.title },
      { name: "description", content: seo.description },
      { property: "og:title", content: seo.title },
      { property: "og:description", content: seo.description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ];
    if (seo.image) {
      meta.push({ property: "og:image", content: seo.image });
      meta.push({ name: "twitter:image", content: seo.image });
    }
    if (seo.noindex) meta.push({ name: "robots", content: "noindex,nofollow" });
    return { meta, links: seo.canonical ? [{ rel: "canonical", href: seo.canonical }] : [] };
  },
  errorComponent: ({ error }) => (
    <div role="alert" className="container mx-auto max-w-3xl px-4 py-16 text-sm text-destructive">
      {errorMessageOf(error)}
    </div>
  ),
});

function CareersPage() {
  ensureCareersI18n();
  const lang = activeLang(
    typeof window === "undefined" ? getRequestUrl() || "/zatrudniamy" : window.location.pathname,
  );
  const [selectedRoleId, setSelectedRoleId] = useState<string | null>(null);
  // Filtr działu żyje w trasie: ustawiają go chipsy nad listą ról.
  const [department, setDepartment] = useState<CareerDepartmentId | "all">("all");
  // Licznik intencji aplikowania - rośnie przy KAŻDYM CTA prowadzącym do
  // formularza, żeby kreator wrócił po panelu potwierdzenia również wtedy,
  // gdy wybrana rola się nie zmienia (patrz CareersApplyForm.applySignal).
  const [applySignal, setApplySignal] = useState(0);

  const scrollTo = useCallback((id: string) => {
    if (typeof document === "undefined") return;
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  const handleApply = useCallback(
    (roleId: string) => {
      setSelectedRoleId(roleId);
      setApplySignal((s) => s + 1);
      scrollTo(FORM_ID);
    },
    [scrollTo],
  );

  const openApplication = useCallback(() => {
    setSelectedRoleId(null);
    setApplySignal((s) => s + 1);
    scrollTo(FORM_ID);
  }, [scrollTo]);

  return (
    <div className="container mx-auto max-w-page-[72rem] px-4 py-10 md:py-14 xl:max-w-page-[88rem]">
      <CareersHero onSeeRoles={() => scrollTo(ROLES_ID)} onOpenApplication={openApplication} />
      <CareersValues />
      <CareersRoles
        id={ROLES_ID}
        department={department}
        onDepartmentChange={setDepartment}
        selectedRoleId={selectedRoleId}
        onApply={handleApply}
      />
      <CareersProcess />
      <CareersApplyForm
        id={FORM_ID}
        lang={lang === "en" ? "en" : "pl"}
        selectedRoleId={selectedRoleId}
        onRoleChange={setSelectedRoleId}
        applySignal={applySignal}
      />
      <CareersClosing onOpenApplication={openApplication} />
    </div>
  );
}
