// Organizm: normy i strategia według etapu lejka oraz co robić, gdy wynik jest
// dobry albo słaby. Liczby pochodzą z `norms.ts` - przewodnik nie może rozejść
// się z tym, co silnik naprawdę mierzy.
import { useTranslation } from "react-i18next";
import { TermHelp } from "@/components/admin/seo/atoms/TermHelp";
import { ExpandableCard } from "@/components/admin/seo/atoms/Expandable";
import { Accordion } from "@/components/ui/accordion";
import {
  CHECK_GROUPS,
  FUNNEL_STAGES,
  READABILITY_NORMS,
  STAGE_KPIS,
  STAGE_WEIGHTS,
  type FunnelStage,
} from "@/lib/seo/contentAnalysis";

function Steps({ titleKey, stepsKey }: { titleKey: string; stepsKey: string }) {
  const { t } = useTranslation();
  const steps = t(stepsKey, { returnObjects: true }) as string[];
  return (
    <section>
      <h4 className="m-0 text-sm font-semibold">{t(titleKey)}</h4>
      <ol className="m-0 mt-2 list-decimal space-y-1.5 pl-5 text-sm">
        {steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
    </section>
  );
}

function Term({ name }: { name: "kpis" | "weights" | "readability" }) {
  const { t } = useTranslation();
  const title = t(`adminContentAnalysis.guide.${name}`);
  return (
    <dt className="flex items-center gap-1 font-semibold">
      {title}
      <TermHelp term={title} text={t(`adminContentAnalysis.help.${name}`)} />
    </dt>
  );
}

const STAGE_FIELDS = ["reader", "goal", "rules", "react"] as const;

function StageCard({ stage, current }: { stage: FunnelStage; current: boolean }) {
  const { t } = useTranslation();
  const norms = READABILITY_NORMS[stage];
  return (
    <ExpandableCard
      value={stage}
      header={
        <span className="flex min-w-0 flex-1 flex-wrap items-center gap-2 text-sm font-medium">
          {t(`adminContentAnalysis.stages.${stage}.title`)}
          {current && (
            <span className="inline-flex items-center rounded-[6px] bg-muted px-2 py-0.5 text-[11px] font-normal">
              {t("adminContentAnalysis.guide.current")}
            </span>
          )}
        </span>
      }
    >
      <dl className="m-0 space-y-2.5">
        {STAGE_FIELDS.map((field) => (
          <div key={field}>
            <dt className="font-semibold">{t(`adminContentAnalysis.guide.${field}`)}</dt>
            <dd className="m-0">{t(`adminContentAnalysis.stages.${stage}.${field}`)}</dd>
          </div>
        ))}
        <div>
          <Term name="kpis" />
          <dd className="m-0">
            {STAGE_KPIS[stage].map((kpi) => t(`adminContentAnalysis.kpis.${kpi}`)).join(", ")}
          </dd>
        </div>
        <div>
          <Term name="weights" />
          <dd className="m-0 tabular-nums">
            {CHECK_GROUPS.map(
              (group) =>
                `${t(`adminContentAnalysis.groups.${group}.title`)} ${STAGE_WEIGHTS[stage][group]}%`,
            ).join(" · ")}
          </dd>
        </div>
        <div>
          <Term name="readability" />
          <dd className="m-0">
            {t("adminContentAnalysis.guide.readabilityValue", {
              fog: norms.fogMax,
              flesch: norms.fleschMin,
            })}
          </dd>
        </div>
      </dl>
    </ExpandableCard>
  );
}

export function StrategyGuide({ stage }: { stage: FunnelStage }) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <p className="m-0 text-sm">{t("adminContentAnalysis.guide.intro")}</p>
        <Accordion
          key={stage}
          type="multiple"
          defaultValue={[stage]}
          className="flex flex-col gap-2"
        >
          {FUNNEL_STAGES.map((item) => (
            <StageCard key={item} stage={item} current={item === stage} />
          ))}
        </Accordion>
      </div>
      <div className="grid gap-6 md:grid-cols-2">
        <Steps
          titleKey="adminContentAnalysis.guide.goodTitle"
          stepsKey="adminContentAnalysis.guide.good"
        />
        <Steps
          titleKey="adminContentAnalysis.guide.poorTitle"
          stepsKey="adminContentAnalysis.guide.poor"
        />
      </div>
      <section className="rounded-[6px] bg-muted/50 p-3 text-xs leading-relaxed">
        <h4 className="m-0 font-semibold">{t("adminContentAnalysis.guide.limitsTitle")}</h4>
        <p className="m-0 mt-1">{t("adminContentAnalysis.guide.limits")}</p>
      </section>
    </div>
  );
}
