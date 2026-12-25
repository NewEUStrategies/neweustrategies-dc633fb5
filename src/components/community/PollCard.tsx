// Karta ankiety Community - wspólny komponent strony /polls i bloku "poll"
// w treści wpisu (międzymodułowość: jedna implementacja głosowania, słupków
// i anti-anchoringu zamiast dwóch rozjeżdżających się kopii).
//
// Anti-anchoring: dopóki użytkownik nie zagłosuje (a ankieta jest otwarta
// i nie jest się staffem), serwer zwraca visible=false i nie ma liczb -
// rozkład głosów nie może zakotwiczać wyboru. Całość egzekwuje RPC vote_poll.
//
// WYBÓR JEDNOKROTNY MA SEMANTYKĘ GRUPY RADIOWEJ, nie zbioru przełączników.
// Wcześniej opcje były listą `<button aria-pressed>`: czytnik ekranu ogłaszał
// trzy NIEZALEŻNE przyciski, bez informacji, że są alternatywami, bez nazwy
// grupy (a nazwą jest samo pytanie ankiety, stojące w nagłówku obok) i bez
// pozycji „1 z 3". Teraz `<ul>` jest `role="radiogroup"` powiązanym z nagłówkiem
// przez `aria-labelledby`, a każda opcja jest `role="radio"` z `aria-checked`.
// `<li role="none">` zdejmuje z pozycji listy rolę `listitem`, która wewnątrz
// grupy radiowej jest niedozwolonym dzieckiem - warstwa CSS zostaje bez zmian,
// bo rola nie rusza układu.
import { useEffect, useId, useRef } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { EyeOff, Vote } from "lucide-react";
import { votePoll, type PublicPoll, type PollResults } from "@/lib/community/publicQueries";
import "@/lib/i18n-community";

export interface PollCardProps {
  poll: PublicPoll;
  results: PollResults | undefined;
  lang: "pl" | "en";
  userId: string | null;
  /** Dlaczego zalogowana osoba nie może tu głosować; podany powód wyłącza opcje. */
  deniedNote?: string;
}

export function PollCard({ poll, results, lang, userId, deniedNote }: PollCardProps) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const questionId = useId();
  const closed = poll.status === "closed";
  const visible = results?.visible === true;
  const total = visible ? (results?.total ?? 0) : 0;
  const myChoice = results?.my_vote ?? null;
  const canVote = !!userId && !closed && !deniedNote;
  const question =
    lang === "en" ? poll.question_en || poll.question_pl : poll.question_pl || poll.question_en;

  const voteM = useMutation({
    mutationFn: (optionIdx: number) => votePoll(poll.id, optionIdx),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["public-poll-results"] }),
    onError: () => toast.error(t("community.polls.voteError")),
  });

  return (
    <article className="rounded-lg border border-border bg-card p-6">
      <div className="mb-4 flex items-start justify-between gap-3">
        <h2 id={questionId} className="text-lg font-semibold leading-snug">
          {question}
        </h2>
        {closed && (
          <span className="shrink-0 rounded-[6px] bg-muted px-2 py-0.5 text-xs text-muted-foreground">
            {t("community.polls.closed")}
          </span>
        )}
      </div>

      <ul className="space-y-2" role="radiogroup" aria-labelledby={questionId}>
        {poll.options.map((opt, idx) => {
          const label = lang === "en" ? opt.en || opt.pl : opt.pl || opt.en;
          const n = visible ? (results?.counts[idx] ?? 0) : 0;
          const pct = visible && total > 0 ? Math.round((n / total) * 100) : 0;
          const mine = myChoice === idx;
          return (
            <li key={idx} role="none">
              <button
                type="button"
                onClick={() => canVote && voteM.mutate(idx)}
                disabled={!canVote || voteM.isPending}
                className={`relative w-full overflow-hidden rounded-[6px] border px-4 py-3 text-left text-sm transition-colors ${
                  mine
                    ? "border-primary bg-primary/10"
                    : canVote
                      ? "border-border hover:border-primary/50"
                      : "border-border"
                } ${canVote ? "cursor-pointer" : "cursor-default"}`}
                role="radio"
                aria-checked={mine}
              >
                <span
                  aria-hidden="true"
                  className={`absolute inset-y-0 left-0 transition-[width] duration-700 ease-out ${
                    mine ? "bg-primary/20" : "bg-primary/10"
                  }`}
                  style={{ width: `${pct}%` }}
                />
                <span className="relative flex items-center justify-between gap-3">
                  <span className="inline-flex items-center gap-2">
                    {mine && <Vote className="h-4 w-4 text-primary" aria-hidden="true" />}
                    {label}
                  </span>
                  <AnimatedCount value={visible ? `${pct}% · ${n}` : null} />
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-muted-foreground">
        {visible ? (
          <span>{t("community.polls.totalVotes", { count: total })}</span>
        ) : (
          // Osobie bez prawa głosu nie obiecujemy wyników „po oddaniu głosu".
          !closed &&
          !deniedNote && (
            <span className="inline-flex items-center gap-1">
              <EyeOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {t("community.polls.resultsHidden")}
            </span>
          )
        )}
        {!closed && !canVote && (
          <span>{userId ? deniedNote : t("community.polls.signInHint")}</span>
        )}
        {poll.ends_at && !closed && (
          <span>
            {t("community.polls.endsIn", {
              when: new Date(poll.ends_at).toLocaleDateString(lang === "en" ? "en-GB" : "pl-PL"),
            })}
          </span>
        )}
      </div>
    </article>
  );
}

/**
 * Liczby wariantu; `null` = jeszcze ukryte. Zostaje zamontowany także wtedy, bo
 * odsłonięcie wyników po głosie to zmiana wartości i dostaje krótkie wejście.
 */
function AnimatedCount({ value }: { value: string | null }) {
  const prev = useRef(value);
  const changed = prev.current !== value;
  useEffect(() => {
    prev.current = value;
  }, [value]);
  if (value === null) return null;
  return (
    <span
      key={value}
      className={`shrink-0 text-xs tabular-nums text-muted-foreground ${changed ? "animate-fade-in" : ""}`}
    >
      {value}
    </span>
  );
}
