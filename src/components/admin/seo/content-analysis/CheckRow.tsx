// Molekuła: jedna reguła - stan, zdanie o pomiarze, a po rozwinięciu powód,
// instrukcja, miejsca w tekście i źródło.
import { useTranslation } from "react-i18next";
import { ExpandableCard } from "@/components/admin/seo/atoms/Expandable";
import { HintText } from "@/components/admin/seo/atoms/HintText";
import { AlertTriangle, Check, ExternalLink, XCircle } from "@/lib/lucide-shim";
import {
  ANALYSIS_SOURCES,
  CHECKS,
  type AnalysisCheck,
  type CheckStatus,
} from "@/lib/seo/contentAnalysis";
import { checkKey, checkMessageKey, checkParams } from "./checkText";

type ShownStatus = Exclude<CheckStatus, "na">;

const STATUS: Record<ShownStatus, { icon: typeof Check; className: string }> = {
  ok: { icon: Check, className: "text-emerald-600 dark:text-emerald-400" },
  warn: { icon: AlertTriangle, className: "text-brand-ink dark:text-brand" },
  todo: { icon: XCircle, className: "text-destructive" },
};

export function CheckRow({ check }: { check: AnalysisCheck }) {
  const { t, i18n } = useTranslation();
  if (check.status === "na") return null;
  const { icon: Icon, className } = STATUS[check.status];
  const source = ANALYSIS_SOURCES[CHECKS[check.id].source];
  const params = checkParams(check, i18n.language);
  return (
    <li>
      <ExpandableCard
        value={check.id}
        header={
          <>
            <span className={`shrink-0 ${className}`}>
              <Icon className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="sr-only">
                {t(`adminContentAnalysis.ui.status.${check.status}`)}:{" "}
              </span>
              <span className="text-sm font-medium">{t(checkKey(check, "title"))}</span>
              <span className="block text-xs leading-snug text-muted-foreground">
                {t(checkMessageKey(check), params)}
              </span>
            </span>
          </>
        }
      >
        <dl className="m-0 space-y-2.5">
          {check.status !== "ok" && (
            <div>
              <dt className="font-semibold">{t("adminContentAnalysis.ui.how")}</dt>
              <dd className="m-0">{t(checkKey(check, "fix"), params)}</dd>
            </div>
          )}
          {check.snippets && check.snippets.length > 0 && (
            <div>
              <dt className="font-semibold">{t("adminContentAnalysis.ui.where")}</dt>
              {check.snippets.map((snippet, index) => (
                <dd
                  key={`${index}-${snippet}`}
                  className="m-0 mt-1 break-words rounded-[6px] bg-muted/60 px-2 py-1"
                >
                  {snippet}
                </dd>
              ))}
            </div>
          )}
          <div>
            <dt className="font-semibold">{t("adminContentAnalysis.ui.why")}</dt>
            <dd className="m-0 text-muted-foreground">{t(checkKey(check, "why"), params)}</dd>
          </div>
          <div className="text-muted-foreground">
            <dt className="inline font-semibold">{t("adminContentAnalysis.ui.source")}: </dt>
            <dd className="m-0 inline">
              <HintText
                text={t(`adminContentAnalysis.evidence.${check.evidence}.label`)}
                hint={t(`adminContentAnalysis.evidence.${check.evidence}.hint`)}
              />
              {", "}
              <a
                href={source.url}
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-2 hover:text-foreground"
              >
                {source.label}
                <ExternalLink className="ml-1 inline h-3 w-3" aria-hidden="true" />
              </a>
            </dd>
          </div>
        </dl>
      </ExpandableCard>
    </li>
  );
}
