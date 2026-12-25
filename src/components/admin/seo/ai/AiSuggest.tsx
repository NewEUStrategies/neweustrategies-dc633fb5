// Molekuła: przycisk „Zaproponuj…" i lista wersji napisanych przez AI. Wersja
// trafia do pola albo tekstu dopiero po kliknięciu „Użyj".
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useServerFn } from "@tanstack/react-start";
import { Lightbulb } from "lucide-react";
import { TermHelp } from "@/components/admin/seo/atoms/TermHelp";
import { Button } from "@/components/ui/button";
import { ensureI18n } from "@/lib/i18n-admin-ai-text";
import { Loader2 } from "@/lib/lucide-shim";
import {
  suggestText,
  type AiTextFailure,
  type AiTextRequest,
  type AiTextResult,
} from "@/lib/seo/aiText.functions";
import { serpDescriptionMetric, serpTitleMetric } from "@/lib/seo/serp";

export interface AiSuggestProps {
  kind: AiTextRequest["kind"];
  /** Prośba składana dopiero przy kliknięciu - z tekstem, jaki jest w tej chwili. */
  request: () => AiTextRequest;
  /** `false` = nie dało się wstawić; lista zostaje, żeby można było skopiować. */
  onUse: (text: string) => boolean | void;
}

const cutByGoogle = (kind: AiTextRequest["kind"], text: string): boolean =>
  (kind === "title" && serpTitleMetric(text).grade === "long") ||
  (kind === "description" && serpDescriptionMetric(text).grade === "long");

/** Jedna prośba naraz; odpowiedź po zamknięciu albo zniknięciu pola nic nie zmienia. */
function useAnswer(call: (input: { data: AiTextRequest }) => Promise<AiTextResult>) {
  const [answer, setAnswer] = useState<AiTextResult | "pending" | null>(null);
  const round = useRef(0);
  useEffect(() => () => void round.current++, []);
  const ask = async (request: AiTextRequest) => {
    const own = ++round.current;
    setAnswer("pending");
    const next = await call({ data: request }).catch((): AiTextResult => ({
      ok: false,
      reason: "failed",
    }));
    if (round.current === own) setAnswer(next);
  };
  return { answer, ask, clear: () => setAnswer(null) };
}

export function AiSuggest({ kind, request, onUse }: AiSuggestProps) {
  ensureI18n();
  const { t } = useTranslation();
  const call = useServerFn(suggestText);
  const trigger = useRef<HTMLButtonElement>(null);
  const { answer, ask, clear } = useAnswer(call);
  const pending = answer === "pending";
  const failure: AiTextFailure | null = !answer || pending || answer.ok ? null : answer.reason;
  const options = answer && !pending && answer.ok ? answer.options : [];
  const open = options.length > 0;
  const close = () => {
    clear();
    trigger.current?.focus();
  };

  return (
    <div className="mt-1.5 text-xs">
      <div className="flex items-center gap-1">
        <Button
          ref={trigger}
          type="button"
          size="sm"
          variant="ghost"
          className="-ml-2"
          aria-expanded={open}
          disabled={pending}
          onClick={() => void ask(request())}
        >
          {pending ? (
            <Loader2 className="h-3.5 w-3.5 motion-safe:animate-spin" aria-hidden="true" />
          ) : (
            <Lightbulb className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          {t(
            pending
              ? "adminAiText.working"
              : open
                ? "adminAiText.again"
                : `adminAiText.suggest.${kind}`,
          )}
        </Button>
        <TermHelp term={t("adminAiText.term")} text={t("adminAiText.help")} />
      </div>
      <p role="status" className={failure ? "m-0 text-destructive" : "sr-only"}>
        {failure
          ? t(`adminAiText.failure.${failure}`)
          : open
            ? t("adminAiText.ready", { n: options.length })
            : null}
      </p>
      {open && (
        <div className="mt-1 rounded-[6px] border border-border bg-muted/40 p-2 duration-300 motion-safe:animate-in motion-safe:fade-in-0">
          <ul className="m-0 list-none space-y-2 p-0" aria-label={t("adminAiText.options")}>
            {options.map((text) => (
              <li key={text} className="flex items-center gap-2">
                <span className="min-w-0 flex-1 break-words">
                  {text}
                  {cutByGoogle(kind, text) && (
                    <span className="text-brand-ink dark:text-brand">
                      {" "}
                      ({t("adminAiText.tooLong")})
                    </span>
                  )}
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  aria-label={t("adminAiText.useNamed", { text })}
                  onClick={() => {
                    if (onUse(text) !== false) close();
                  }}
                >
                  {t("adminAiText.use")}
                </Button>
              </li>
            ))}
          </ul>
          <div className="mt-2 flex items-center justify-between gap-2 text-muted-foreground">
            <p className="m-0">{t("adminAiText.note")}</p>
            <Button type="button" size="sm" variant="ghost" onClick={close}>
              {t("adminAiText.close")}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
