// Molekuła: fraza, synonimy, etap lejka i zamiar - punkt odniesienia dla reguł.
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  defaultStage,
  FUNNEL_STAGES,
  inferIntent,
  SEARCH_INTENTS,
  type AnalysisEntityKind,
  type AnalysisLang,
} from "@/lib/seo/contentAnalysis";
import {
  KEYPHRASE_MAX_CHARS,
  parseSynonyms,
  SYNONYMS_MAX,
} from "@/lib/seo/contentAnalysis/targets";
import type { ContentTargetsApi } from "./useContentTargets";

const AUTO = "auto";

export function TargetsForm({
  api,
  kind,
  lang,
}: {
  api: ContentTargetsApi;
  kind: AnalysisEntityKind;
  lang: AnalysisLang;
}) {
  const { t } = useTranslation();
  const id = useId();
  const { targets, state, change, retry } = api;
  const synonyms = targets.synonyms[lang];
  // Surowy tekst pola: przecinek i spacja w trakcie pisania nie mogą znikać.
  const [draft, setDraft] = useState<{ lang: AnalysisLang; text: string } | null>(null);
  const synonymsText =
    draft?.lang === lang && parseSynonyms(draft.text).join() === synonyms.join()
      ? draft.text
      : synonyms.join(", ");
  const keyphrase = targets.keyphrase[lang];
  const detected = inferIntent(keyphrase);
  const disabled = state === "loading" || state === "loadError";

  return (
    <fieldset className="m-0 min-w-0 flex flex-col gap-3 border-0 p-0" disabled={disabled}>
      <legend className="p-0 text-sm font-semibold">
        {t("adminContentAnalysis.targets.title")}
      </legend>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <p className="m-0 text-xs text-muted-foreground">
          {t("adminContentAnalysis.targets.hint")}
        </p>
        <div className="flex flex-wrap items-center gap-2 text-xs" aria-live="polite">
          {(state === "saving" || state === "saved") && (
            <span className="text-muted-foreground">
              {t(`adminContentAnalysis.targets.${state}`)}
            </span>
          )}
          {state === "unavailable" && (
            <span className="text-muted-foreground">
              {t("adminContentAnalysis.targets.unavailable")}
            </span>
          )}
          {(state === "loadError" || state === "saveError") && (
            <>
              <span className="text-destructive">
                {t(`adminContentAnalysis.targets.${state === "loadError" ? "loadError" : "error"}`)}
              </span>
              <Button type="button" size="sm" variant="outline" onClick={retry}>
                {t("common.retry")}
              </Button>
            </>
          )}
        </div>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-phrase`}>{t("adminContentAnalysis.targets.keyphrase")}</Label>
          <Input
            id={`${id}-phrase`}
            value={keyphrase}
            maxLength={KEYPHRASE_MAX_CHARS}
            placeholder={t("adminContentAnalysis.targets.keyphrasePlaceholder")}
            onChange={(e) =>
              change({ keyphrase: { ...targets.keyphrase, [lang]: e.target.value } })
            }
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-synonyms`}>{t("adminContentAnalysis.targets.synonyms")}</Label>
          <Input
            id={`${id}-synonyms`}
            value={synonymsText}
            placeholder={t("adminContentAnalysis.targets.synonymsPlaceholder")}
            aria-describedby={`${id}-synonyms-hint`}
            onChange={(e) => {
              setDraft({ lang, text: e.target.value });
              change({ synonyms: { ...targets.synonyms, [lang]: parseSynonyms(e.target.value) } });
            }}
          />
          <p id={`${id}-synonyms-hint`} className="m-0 text-xs text-muted-foreground">
            {t("adminContentAnalysis.targets.synonymsHint", { max: SYNONYMS_MAX })}
          </p>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-stage`}>{t("adminContentAnalysis.targets.stage")}</Label>
          <Select
            value={targets.stage ?? AUTO}
            disabled={disabled}
            onValueChange={(v) => change({ stage: FUNNEL_STAGES.find((s) => s === v) ?? null })}
          >
            <SelectTrigger id={`${id}-stage`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={AUTO}>
                {t("adminContentAnalysis.targets.stageAuto", {
                  stage: t(`adminContentAnalysis.stages.${defaultStage(kind)}.title`),
                })}
              </SelectItem>
              {FUNNEL_STAGES.map((stage) => (
                <SelectItem key={stage} value={stage}>
                  {t(`adminContentAnalysis.stages.${stage}.title`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="m-0 text-xs text-muted-foreground">
            {t(`adminContentAnalysis.stages.${targets.stage ?? defaultStage(kind)}.reader`)}
          </p>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-intent`}>{t("adminContentAnalysis.targets.intent")}</Label>
          <Select
            value={targets.intent ?? AUTO}
            disabled={disabled}
            onValueChange={(v) => change({ intent: SEARCH_INTENTS.find((s) => s === v) ?? null })}
          >
            <SelectTrigger id={`${id}-intent`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={AUTO}>
                {detected
                  ? t("adminContentAnalysis.targets.intentAuto", {
                      intent: t(`adminContentAnalysis.intents.${detected}.title`),
                    })
                  : t("adminContentAnalysis.targets.intentUnknown")}
              </SelectItem>
              {SEARCH_INTENTS.map((intent) => (
                <SelectItem key={intent} value={intent}>
                  {t(`adminContentAnalysis.intents.${intent}.title`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {(targets.intent ?? detected) && (
            <p className="m-0 text-xs text-muted-foreground">
              {t(`adminContentAnalysis.intents.${targets.intent ?? detected}.hint`)}
            </p>
          )}
        </div>
      </div>
    </fieldset>
  );
}
