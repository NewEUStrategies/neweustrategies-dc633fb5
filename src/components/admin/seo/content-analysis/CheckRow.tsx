// Molekuła: jedna reguła - stan, zdanie o pomiarze, a po rozwinięciu powód,
// instrukcja, miejsca w tekście i źródło.
import { useTranslation } from "react-i18next";
import { AlertTriangle, Check, ChevronDown, ExternalLink, XCircle } from "@/lib/lucide-shim";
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
  const { t } = useTranslation();
  if (check.status === "na") return null;
  const { icon: Icon, className } = STATUS[check.status];
  const source = ANALYSIS_SOURCES[CHECKS[check.id].source];
  const params = checkParams(check);
  return (
    <li>
      <details className="group/check rounded-[6px] border border-border bg-card transition-colors hover:border-foreground/30">
        <summary className="flex cursor-pointer list-none items-center gap-2.5 px-3 py-2.5 text-sm [&::-webkit-details-marker]:hidden">
          <Icon className={`h-4 w-4 shrink-0 ${className}`} aria-hidden="true" />
          <span className="sr-only">{t(`adminContentAnalysis.ui.status.${check.status}`)}: </span>
          <span className="min-w-0 flex-1">
            <span className="font-medium">{t(checkKey(check, "title"))}</span>
            <span className="block text-xs leading-snug text-muted-foreground">
              {t(checkMessageKey(check), params)}
            </span>
          </span>
          <ChevronDown
            className="h-4 w-4 shrink-0 text-muted-foreground motion-safe:transition-transform group-open/check:rotate-180"
            aria-hidden="true"
          />
        </summary>
        <dl className="motion-safe:group-open/check:animate-in fade-in-0 slide-in-from-top-1 m-0 space-y-2.5 border-t border-border px-3 py-3 text-xs leading-relaxed">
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
              <span title={t(`adminContentAnalysis.evidence.${check.evidence}.hint`)}>
                {t(`adminContentAnalysis.evidence.${check.evidence}.label`)}
              </span>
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
      </details>
    </li>
  );
}
