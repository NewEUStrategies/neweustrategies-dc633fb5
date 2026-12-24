// Formularz „Zapytania do eksperta": przewijana treść i przyciski, które zawsze
// zostają w zasięgu - także na telefonie z otwartą klawiaturą.
import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  EXPERT_REQUEST_LIMITS as LIMITS,
  expertRequestContent,
  validateExpertRequest,
  type ExpertRequestContent,
  type ExpertRequestFormErrors,
} from "@/lib/chat/expertRequestForm";
import { CountedField } from "./CountedField";

export interface ExpertRequestFormProps {
  initialSubject: string;
  /** Odbiorca i stan puli - przewijają się razem z polami. */
  intro: ReactNode;
  /** Odesłanie do cennika pod polami. */
  outro?: ReactNode;
  busy: boolean;
  /** Odmowa serwera; treść zostaje w polach. */
  failure: string | null;
  onSubmit: (content: ExpertRequestContent) => void;
  onCancel: () => void;
}

const FOOTER_BUTTON =
  "h-10 flex-1 rounded-[6px] pointer-coarse:min-h-11 sm:h-9 sm:flex-none sm:px-5";

export function ExpertRequestForm({
  initialSubject,
  intro,
  outro,
  busy,
  failure,
  onSubmit,
  onCancel,
}: ExpertRequestFormProps) {
  const { t } = useTranslation();
  const formRef = useRef<HTMLFormElement>(null);
  const [subject, setSubject] = useState(initialSubject);
  const [reason, setReason] = useState("");
  const [questions, setQuestions] = useState([""]);
  const [expectedAnswers, setExpectedAnswers] = useState("");
  const [links, setLinks] = useState<string[]>([]);
  // Błędy pokazujemy po pierwszej próbie wysłania, a potem na bieżąco - znikają
  // w chwili poprawienia pola, bez kolejnego kliknięcia.
  const [submitted, setSubmitted] = useState(false);

  const draft = { subject, reason, questions, expectedAnswers, links };
  const errors: ExpertRequestFormErrors = submitted ? validateExpertRequest(draft) : {};
  const errorText = (field: string) =>
    errors[field] ? t(`expertRequest.validation.${errors[field]}`) : undefined;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const found = Object.keys(validateExpertRequest(draft));
    setSubmitted(true);
    if (found.length === 0) {
      onSubmit(expertRequestContent(draft));
      return;
    }
    const invalid = [...(formRef.current?.elements ?? [])].find(
      (element): element is HTMLElement =>
        element instanceof HTMLElement && found.includes(element.getAttribute("name") ?? ""),
    );
    invalid?.focus();
  }

  const alert = Object.keys(errors).length > 0 ? t("expertRequest.validation.summary") : failure;

  return (
    // `noValidate`: dymek przeglądarki jest w jej języku i nie mówi, co poprawić.
    <form
      ref={formRef}
      noValidate
      onSubmit={submit}
      className="flex min-h-0 flex-1 flex-col"
      aria-busy={busy}
    >
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6">
        {intro}
        <CountedField
          name="subject"
          label={t("expertRequest.fields.subject")}
          hint={t("expertRequest.fields.subjectHint")}
          value={subject}
          max={LIMITS.subject.max}
          onChange={setSubject}
          error={errorText("subject")}
          required
        />
        <CountedField
          name="reason"
          label={t("expertRequest.fields.reason")}
          hint={t("expertRequest.fields.reasonHint")}
          value={reason}
          max={LIMITS.reason.max}
          onChange={setReason}
          error={errorText("reason")}
          rows={5}
          required
        />
        <RepeatedFields
          name="questions"
          title={t("expertRequest.fields.questions")}
          items={questions}
          onChange={setQuestions}
          limit={LIMITS.questions}
          keepOne
          addLabel={t("expertRequest.fields.addQuestion")}
          removeLabel={(n) => t("expertRequest.fields.removeQuestion", { n })}
          renderField={(value, index, onChange) => (
            <CountedField
              name={`questions.${index}`}
              label={t("expertRequest.fields.questionPlaceholder", { n: index + 1 })}
              value={value}
              max={LIMITS.question.max}
              onChange={onChange}
              error={errorText(`questions.${index}`)}
            />
          )}
        />
        <CountedField
          name="expectedAnswers"
          label={t("expertRequest.fields.expectedAnswers")}
          hint={t("expertRequest.fields.expectedAnswersHint")}
          value={expectedAnswers}
          max={LIMITS.expectedAnswers}
          onChange={setExpectedAnswers}
          error={errorText("expectedAnswers")}
          rows={3}
        />
        <RepeatedFields
          name="links"
          title={t("expertRequest.fields.links")}
          items={links}
          onChange={setLinks}
          limit={LIMITS.links}
          addLabel={t("expertRequest.fields.addLink")}
          removeLabel={(n) => t("expertRequest.fields.removeLink", { n })}
          renderField={(value, index, onChange) => (
            <CountedField
              name={`links.${index}`}
              label={t("expertRequest.fields.linkPlaceholder", { n: index + 1 })}
              placeholder={t("expertRequest.fields.linkExample")}
              inputMode="url"
              value={value}
              max={LIMITS.link}
              onChange={onChange}
              error={errorText(`links.${index}`)}
            />
          )}
        />
        {outro}
      </div>

      <div className="border-t border-border/60 px-4 py-3 sm:px-6">
        <p role="alert" className="text-xs text-destructive empty:hidden [&:not(:empty)]:mb-2">
          {alert}
        </p>
        <div className="flex gap-2 sm:justify-end">
          <Button type="button" variant="outline" className={FOOTER_BUTTON} onClick={onCancel}>
            {t("expertRequest.cancel")}
          </Button>
          <Button type="submit" disabled={busy} className={FOOTER_BUTTON}>
            {busy ? t("expertRequest.sending") : t("expertRequest.submit")}
          </Button>
        </div>
      </div>
    </form>
  );
}

interface RepeatedFieldsProps {
  name: string;
  title: string;
  items: string[];
  onChange: (items: string[]) => void;
  limit: number;
  /** Zawsze zostaje jedno pole (pytania); linki można usunąć wszystkie. */
  keepOne?: boolean;
  addLabel: string;
  removeLabel: (position: number) => string;
  renderField: (value: string, index: number, onChange: (value: string) => void) => ReactNode;
}

function RepeatedFields({
  name,
  title,
  items,
  onChange,
  limit,
  keepOne = false,
  addLabel,
  removeLabel,
  renderField,
}: RepeatedFieldsProps) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-3">
      <legend className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        {title}
      </legend>
      {items.map((item, index) => (
        // Pola nie mają własnej tożsamości poza miejscem na liście.
        <div key={`${name}-${index}`} className="flex items-start gap-1">
          <div className="min-w-0 flex-1">
            {renderField(item, index, (value) =>
              onChange(items.map((current, i) => (i === index ? value : current))),
            )}
          </div>
          {(!keepOne || items.length > 1) && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="mt-1 h-9 w-9 shrink-0 pointer-coarse:h-11 pointer-coarse:w-11"
              aria-label={removeLabel(index + 1)}
              onClick={() => onChange(items.filter((_, i) => i !== index))}
            >
              <X className="h-4 w-4" aria-hidden />
            </Button>
          )}
        </div>
      ))}
      {items.length < limit && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="gap-1 self-start rounded-[6px] pointer-coarse:min-h-11"
          onClick={() => onChange([...items, ""])}
        >
          <Plus className="h-3.5 w-3.5" aria-hidden />
          {addLabel}
        </Button>
      )}
    </fieldset>
  );
}
