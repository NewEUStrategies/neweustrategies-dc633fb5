// Pytania, oczekiwana odpowiedź i linki z zapytania do eksperta. Ta sama treść
// w skrzynce zapytań i na karcie w wątku, w którym ekspert odpowiada.
import { useTranslation } from "react-i18next";
import { ExternalLink } from "lucide-react";
import { filledQuestions, safeLinks } from "@/lib/chat/expertRequestInbox";
import type { ExpertRequestRow } from "@/lib/chat/useExpertRequests";

const SECTION = "text-[11px] font-semibold uppercase tracking-wider text-muted-foreground";

export function RequestDetails({ row }: { row: ExpertRequestRow }) {
  const { t } = useTranslation();
  const questions = filledQuestions(row);
  const links = safeLinks(row);
  return (
    <>
      {questions.length > 0 && (
        <div>
          <p className={SECTION}>{t("expertRequest.inbox.questions")}</p>
          <ol className="mt-1 list-decimal pl-5 text-[13px] text-foreground">
            {questions.map((question, index) => (
              <li key={`${index}-${question}`} className="break-words py-0.5">
                {question}
              </li>
            ))}
          </ol>
        </div>
      )}
      {row.expected_answers && (
        <div>
          <p className={SECTION}>{t("expertRequest.fields.expectedAnswers")}</p>
          <p className="mt-1 whitespace-pre-line break-words text-[13px] text-foreground">
            {row.expected_answers}
          </p>
        </div>
      )}
      {links.length > 0 && (
        <div>
          <p className={SECTION}>{t("expertRequest.inbox.links")}</p>
          <ul className="mt-1 flex flex-col">
            {links.map(({ href, host }, index) => (
              <li key={`${index}-${href}`}>
                <a
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="inline-flex min-h-6 items-start gap-1.5 py-1 text-[13px] text-primary underline-offset-2 hover:underline pointer-coarse:min-h-11"
                >
                  <ExternalLink className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                  <span className="min-w-0">
                    <span className="font-semibold">{host}</span>
                    <span className="block break-all text-[11px] text-muted-foreground">
                      {href}
                    </span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
