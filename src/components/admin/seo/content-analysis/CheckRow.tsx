// Molekuła: jedna reguła - stan, zdanie o pomiarze, a po rozwinięciu powód,
// instrukcja, miejsca w tekście i źródło.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ExpandableCard } from "@/components/admin/seo/atoms/Expandable";
import { HintText } from "@/components/admin/seo/atoms/HintText";
import { Button } from "@/components/ui/button";
import { AlertTriangle, Check, XCircle } from "@/lib/lucide-shim";
import {
  ANALYSIS_SOURCES,
  CHECKS,
  TEXT_CHECKS,
  type AnalysisCheck,
  type CheckStatus,
} from "@/lib/seo/contentAnalysis";
import { checkKey, checkMessageKey, checkParams } from "./checkText";
import { FixTextSuggest } from "./fixText";
import { ShowTextButton } from "./showText";

type ShownStatus = Exclude<CheckStatus, "na">;

const STATUS: Record<ShownStatus, { icon: typeof Check; className: string }> = {
  ok: { icon: Check, className: "text-emerald-600 dark:text-emerald-400" },
  warn: { icon: AlertTriangle, className: "text-brand-ink dark:text-brand" },
  todo: { icon: XCircle, className: "text-destructive" },
};

const SNIPPETS_SHOWN = 3;

function Snippets({ check, snippets }: { check: AnalysisCheck; snippets: readonly string[] }) {
  const { t } = useTranslation();
  const [all, setAll] = useState(false);
  const shown = all ? snippets : snippets.slice(0, SNIPPETS_SHOWN);
  return (
    <div>
      <dt className="font-semibold">{t("adminContentAnalysis.ui.where")}</dt>
      {shown.map((snippet) => {
        // Reguła o tekstach linków dopisuje po strzałce adres, którego nie widać na stronie.
        const inText = check.id === "anchorText" ? snippet.split(" → ")[0] : snippet;
        return (
          <dd key={snippet} className="m-0 mt-1">
            <div className="flex items-center gap-2 rounded-[6px] bg-muted/60 px-2 py-1">
              <span className="line-clamp-2 min-w-0 flex-1 break-words" title={snippet}>
                {snippet}
              </span>
              {TEXT_CHECKS.has(check.id) && <ShowTextButton text={inText} />}
            </div>
            <FixTextSuggest check={check.id} snippet={snippet} />
          </dd>
        );
      })}
      {snippets.length > shown.length && (
        <dd className="m-0 mt-1">
          <Button type="button" size="sm" variant="ghost" onClick={() => setAll(true)}>
            {t("adminContentAnalysis.ui.showAll", { n: snippets.length })}
          </Button>
        </dd>
      )}
    </div>
  );
}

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
            <Snippets check={check} snippets={check.snippets} />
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
              </a>
            </dd>
          </div>
        </dl>
      </ExpandableCard>
    </li>
  );
}
