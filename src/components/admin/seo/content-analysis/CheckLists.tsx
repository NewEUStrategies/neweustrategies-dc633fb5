// Dwa widoki tych samych reguł: kolejka pracy i pełna lista według grup.
import { useTranslation } from "react-i18next";
import { ExpandableNote } from "@/components/admin/seo/atoms/Expandable";
import { Accordion } from "@/components/ui/accordion";
import {
  CHECK_GROUPS,
  prioritize,
  type AnalysisCheck,
  type CheckStatus,
  type ContentAnalysis,
} from "@/lib/seo/contentAnalysis";
import { checkKey } from "./checkText";
import { CheckRow } from "./CheckRow";

const ORDER: Record<CheckStatus, number> = { todo: 0, warn: 1, ok: 2, na: 3 };
const byStatus = (a: AnalysisCheck, b: AnalysisCheck) => ORDER[a.status] - ORDER[b.status];

export function FixFirstList({ analysis }: { analysis: ContentAnalysis }) {
  const { t } = useTranslation();
  const first = prioritize(analysis);
  if (first.length === 0) {
    return <p className="m-0 text-sm">{t("adminContentAnalysis.ui.nothingToFix")}</p>;
  }
  return (
    <section>
      <h4 className="m-0 text-sm font-semibold">{t("adminContentAnalysis.ui.fixFirst")}</h4>
      <p className="m-0 mt-0.5 text-xs text-muted-foreground">
        {t("adminContentAnalysis.ui.fixFirstHint")}
      </p>
      <Accordion type="multiple" asChild>
        <ol className="m-0 mt-3 list-none space-y-2 p-0">
          {first.map((check) => (
            <CheckRow key={check.id} check={check} />
          ))}
        </ol>
      </Accordion>
    </section>
  );
}

export function AllChecks({ analysis }: { analysis: ContentAnalysis }) {
  const { t } = useTranslation();
  const skipped = analysis.checks.filter((c) => c.status === "na");
  return (
    <div className="flex flex-col gap-6">
      {CHECK_GROUPS.map((group) => {
        const checks = analysis.checks.filter((c) => c.group === group && c.status !== "na");
        if (checks.length === 0) return null;
        return (
          <section key={group}>
            <h4 className="m-0 text-sm font-semibold">
              {t(`adminContentAnalysis.groups.${group}.title`)}
            </h4>
            <p className="m-0 mt-0.5 text-xs text-muted-foreground">
              {t(`adminContentAnalysis.groups.${group}.hint`)}
            </p>
            <Accordion type="multiple" asChild>
              <ul className="m-0 mt-3 list-none space-y-2 p-0">
                {checks.sort(byStatus).map((check) => (
                  <CheckRow key={check.id} check={check} />
                ))}
              </ul>
            </Accordion>
          </section>
        );
      })}
      {skipped.length > 0 && (
        <ExpandableNote label={t("adminContentAnalysis.ui.notApplicable", { n: skipped.length })}>
          <p className="m-0">{t("adminContentAnalysis.ui.notApplicableHint")}</p>
          <p className="m-0 mt-1">{skipped.map((c) => t(checkKey(c, "title"))).join(", ")}</p>
        </ExpandableNote>
      )}
    </div>
  );
}
