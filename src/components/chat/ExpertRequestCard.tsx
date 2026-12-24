// Jedno zapytanie w skrzynce: kto pisze do kogo, w jakiej sprawie i co można
// z tym zrobić. Ta sama karta w profilu i w skrzynce czatu.
import { useId, useState, type Ref } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "@tanstack/react-router";
import {
  Check,
  ChevronDown,
  CircleSlash,
  Clock,
  ExternalLink,
  Undo2,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { filledQuestions, hasMoreToShow, safeLinks } from "@/lib/chat/expertRequestInbox";
import { relTime } from "@/lib/chat/time";
import type {
  ExpertRequestBox,
  ExpertRequestDecision,
  ExpertRequestRow,
} from "@/lib/chat/useExpertRequests";
import { cn } from "@/lib/utils";
import { ChatAvatar } from "./ChatAvatar";

export interface ExpertRequestCardProps {
  row: ExpertRequestRow;
  box: ExpertRequestBox;
  /** Wskazane w powiadomieniu: podświetlone i od razu rozwinięte. */
  highlighted: boolean;
  /** Trwa decyzja - blokuje przyciski, więc drugi klik nie wysyła drugiej. */
  busy: boolean;
  onDecide: (row: ExpertRequestRow, decision: ExpertRequestDecision) => void;
  onOpenConversation: (conversationId: string) => void;
  ref?: Ref<HTMLLIElement>;
}

const POSITIVE = "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300";
const CLOSED = "border-border bg-muted/60 text-muted-foreground";
const STATUS: Record<string, { tone: string; icon: LucideIcon }> = {
  pending: { tone: "border-brand/40 bg-brand/10 text-brand-ink dark:text-brand", icon: Clock },
  approved: { tone: POSITIVE, icon: Check },
  answered: { tone: POSITIVE, icon: Check },
  declined: { tone: CLOSED, icon: CircleSlash },
  cancelled: { tone: CLOSED, icon: Undo2 },
};

const ACTION = "h-8 rounded-[6px] pointer-coarse:min-h-11";

export function ExpertRequestStatusBadge({ status }: { status: string }) {
  const { t } = useTranslation();
  const { tone, icon: Icon } = STATUS[status] ?? STATUS.declined;
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-[6px] border px-2 py-0.5 text-[11px] font-semibold",
        tone,
      )}
    >
      <Icon className="h-3 w-3" aria-hidden />
      {t(`expertRequest.status.${status}`)}
    </span>
  );
}

export function ExpertRequestCard({
  row,
  box,
  highlighted,
  busy,
  onDecide,
  onOpenConversation,
  ref,
}: ExpertRequestCardProps) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language === "en" ? "en" : "pl";
  const detailsId = useId();
  // Dopóki użytkownik nie zdecyduje sam, rozwinięte jest zapytanie z powiadomienia.
  const [toggled, setToggled] = useState<boolean | null>(null);
  const open = toggled ?? highlighted;
  const conversationId = row.converted_conversation_id;
  const profileTo = row.counterpart_slug ? `/people/${row.counterpart_slug}` : undefined;
  const name = row.counterpart_name ?? t("expertRequest.unknownPerson");
  const role = [row.counterpart_title, row.counterpart_company].filter(Boolean).join(", ");

  return (
    <li
      ref={ref}
      className={cn(
        "rounded-[6px] border bg-card p-3 transition-colors",
        highlighted ? "border-[var(--brand)] ring-1 ring-[var(--brand)]/40" : "border-border",
      )}
    >
      <div className="flex items-start gap-2.5">
        <ChatAvatar name={name} avatarUrl={row.counterpart_avatar} size="sm" />
        <div className="min-w-0 flex-1">
          <p className="break-words text-xs text-muted-foreground">
            {t(box === "received" ? "expertRequest.inbox.from" : "expertRequest.inbox.to")}{" "}
            {profileTo ? (
              <Link
                to={profileTo}
                className="inline-flex items-center font-semibold text-foreground underline-offset-2 hover:underline pointer-coarse:min-h-6"
              >
                {name}
              </Link>
            ) : (
              <span className="font-semibold text-foreground">{name}</span>
            )}
          </p>
          {role && <p className="break-words text-[11px] text-muted-foreground">{role}</p>}
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <ExpertRequestStatusBadge status={row.status} />
          <time
            dateTime={row.created_at}
            title={new Date(row.created_at).toLocaleString(lang === "en" ? "en-GB" : "pl-PL")}
            className="text-[11px] text-muted-foreground"
          >
            {relTime(row.created_at, lang)}
          </time>
        </div>
      </div>

      <p className="mt-2 break-words text-sm font-semibold text-foreground">{row.subject}</p>
      <p
        className={cn(
          "mt-1 whitespace-pre-line break-words text-[13px] text-foreground/85",
          !open && "line-clamp-2",
        )}
      >
        {row.reason}
      </p>
      <Details id={detailsId} row={row} hidden={!open} />
      {row.status === "declined" && (
        <p className="mt-2 whitespace-pre-line break-words rounded-[6px] bg-muted/50 px-2.5 py-2 text-xs text-foreground">
          {row.decline_reason ? (
            <>
              <span className="font-semibold">{t("expertRequest.inbox.declineReason")}: </span>
              {row.decline_reason}
            </>
          ) : (
            t("expertRequest.inbox.noDeclineReason")
          )}
        </p>
      )}

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        {hasMoreToShow(row) && (
          <button
            type="button"
            onClick={() => setToggled(!open)}
            aria-expanded={open}
            aria-controls={detailsId}
            className="-ml-1.5 inline-flex min-h-8 items-center gap-1 rounded-[6px] px-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11"
          >
            <ChevronDown
              className={cn(
                "h-3.5 w-3.5 transition-transform motion-reduce:transition-none",
                open && "rotate-180",
              )}
              aria-hidden
            />
            {open ? t("expertRequest.inbox.less") : t("expertRequest.inbox.more")}
          </button>
        )}
        <div className="ml-auto flex flex-wrap justify-end gap-2">
          {row.status === "pending" && box === "sent" && (
            <Button
              size="sm"
              variant="outline"
              className={ACTION}
              disabled={busy}
              onClick={() => onDecide(row, "cancel")}
            >
              {t("expertRequest.actions.cancel")}
            </Button>
          )}
          {row.status === "pending" && box === "received" && (
            <>
              <Button
                size="sm"
                variant="outline"
                className={ACTION}
                disabled={busy}
                onClick={() => onDecide(row, "decline")}
              >
                {t("expertRequest.actions.decline")}
              </Button>
              <Button
                size="sm"
                className={ACTION}
                disabled={busy}
                onClick={() => onDecide(row, "approve")}
              >
                {t("expertRequest.actions.approve")}
              </Button>
            </>
          )}
          {conversationId && (
            <Button
              size="sm"
              variant="outline"
              className={ACTION}
              onClick={() => onOpenConversation(conversationId)}
            >
              {t("expertRequest.actions.openConversation")}
            </Button>
          )}
        </div>
      </div>
    </li>
  );
}

const SECTION = "text-[11px] font-semibold uppercase tracking-wider text-muted-foreground";

function Details({ id, row, hidden }: { id: string; row: ExpertRequestRow; hidden: boolean }) {
  const { t } = useTranslation();
  const questions = filledQuestions(row);
  const links = safeLinks(row);
  const empty = questions.length === 0 && !row.expected_answers && links.length === 0;
  return (
    <div
      id={id}
      hidden={hidden}
      className={cn(
        !hidden && !empty && "mt-2.5 flex flex-col gap-2.5 border-t border-border/60 pt-2.5",
      )}
    >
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
    </div>
  );
}
