// Mail „wydarzenie odwołane" do osób zapisanych formularzem bez konta.
//
// KOMU PISZEMY. Baza w chwili odwołania dzwoni do wszystkich kont, a osoby bez
// konta wpisuje do dziennika doręczeń (`event_message_deliveries`, rodzaj
// `event_cancelled`). `_event_cancelled_notices_claim` wydaje porcję tych wierszy
// i sama zamyka te, których nie wolno już wysłać (wydarzenie przywrócone, po
// terminie, wypis z maili). Tu zostaje treść, wysyłka i rozliczenie porcji.
//
// WŁASNA TREŚĆ NA WSPÓLNYM SZABLONIE. Rejestr typów (`tx-copy`) nie ma odwołania
// wydarzenia, a najbliższy typ mówi „organizator nie przyjął zgłoszenia" - co tu
// jest nieprawdą. Bierzemy więc jego układ i stopkę, a temat, nagłówek i akapity
// podajemy sami przez `enqueueRawEmail` (ta sama kolejka, lista wykluczeń i log).
//
// ETYKIETA = TYP Z REJESTRU. Dren poczty liczy kategorię ponownie z samej etykiety;
// nieznana etykieta to `bulk`, czyli wypis z newslettera zatrzymałby wiadomość
// o odwołanym wydarzeniu.
//
// Moduł server-only (klient service_role), ładowany leniwie z zadania w tle.
import type { SupabaseClient } from "@supabase/supabase-js";
import * as React from "react";

import type { Database, Json } from "@/integrations/supabase/types";
import type { EmailLang } from "@/lib/email-templates/nes-layout";
import type { TxDetail } from "@/lib/email-templates/transactional";
import { txCopy, type TxEmailType } from "@/lib/email-templates/tx-copy";
import { formatEventMoment } from "@/lib/events/registrationNotify.server";
import { EMPTY_JOB_RESULT, type ParticipantJobResult } from "@/lib/events/jobs/types";
import type { RpcCallable } from "@/lib/revenue/rpcCallable";
import { isMigrationPending } from "@/lib/supabase/migrationPending";

/** Typ rejestru, z którego bierzemy układ, etykiety i kategorię wysyłki. */
const BASE_TYPE: TxEmailType = "event_registration_rejected";
const SITE_NAME = "New European Strategies";

const COPY = {
  pl: {
    subject: (title: string) => `Wydarzenie odwołane${title && ` - ${title}`} | ${SITE_NAME}`,
    preview: "Organizator odwołał wydarzenie, na które masz zgłoszenie.",
    heading: "Wydarzenie odwołane",
    intro:
      "Organizator odwołał wydarzenie, na które mamy Twoje zgłoszenie. Nie musisz nic robić - zgłoszenie i bilet, jeśli go masz, straciły ważność.",
    cta: "Strona wydarzenia",
    note: "Jeśli za udział zapłacono, sprawą zwrotu zajmuje się organizator. Pytania kieruj do organizatora - dane kontaktowe są na stronie wydarzenia.",
  },
  en: {
    subject: (title: string) => `Event cancelled${title && ` - ${title}`} | ${SITE_NAME}`,
    preview: "The organiser has cancelled an event you registered for.",
    heading: "Event cancelled",
    intro:
      "The organiser has cancelled the event you registered for. You do not need to do anything - your registration, and your ticket if you have one, are no longer valid.",
    cta: "Event page",
    note: "If the place was paid for, the organiser is handling the refund. Please send questions to the organiser - the contact details are on the event page.",
  },
} as const;

export interface EventCancelledNotice {
  deliveryId: string;
  tenantId: string;
  to: string;
  lang: EmailLang;
  firstName: string | null;
  subject: string;
  details: TxDetail[];
  ctaPath: string;
  idempotencyKey: string;
}

type Outcome = { id: string; status: "sent" | "skipped" | "failed"; detail?: string };

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Wiersz porcji -> treść maila albo `null`, gdy nie da się go wysłać. */
export function buildEventCancelledNotice(
  row: Record<string, unknown>,
): EventCancelledNotice | null {
  const deliveryId = text(row.delivery_id);
  const tenantId = text(row.tenant_id);
  const to = text(row.email);
  const slug = text(row.event_slug);
  const dedupeKey = text(row.dedupe_key);
  if (!deliveryId || !tenantId || !to || !slug || !dedupeKey) return null;

  const lang: EmailLang = row.lang === "en" ? "en" : "pl";
  const labels = txCopy(BASE_TYPE, lang).labels;
  const titlePl = text(row.event_title_pl);
  const titleEn = text(row.event_title_en);
  const title = (lang === "en" ? (titleEn ?? titlePl) : (titlePl ?? titleEn)) ?? "";
  const when = formatEventMoment(text(row.event_starts_at), text(row.event_timezone), lang);
  const details: TxDetail[] = [];
  if (title !== "") details.push({ label: labels.event, value: title });
  if (when !== "") details.push({ label: labels.date, value: when });

  return {
    deliveryId,
    tenantId,
    to,
    lang,
    firstName: text(row.first_name),
    subject: COPY[lang].subject(title),
    details,
    ctaPath: `/events/${encodeURIComponent(slug)}`,
    idempotencyKey: `event-cancelled:${dedupeKey}`,
  };
}

async function deliver(notice: EventCancelledNotice): Promise<Outcome> {
  const id = notice.deliveryId;
  try {
    const [{ render }, { TxEmail }, { enqueueRawEmail }, { tenantPublicUrl, tenantPublicOrigin }] =
      await Promise.all([
        import("@react-email/render"),
        import("@/lib/email-templates/transactional"),
        import("@/lib/email/transactional.server"),
        import("@/lib/events/tenantPublicOrigin.server"),
      ]);
    const copy = COPY[notice.lang];
    const element = React.createElement(TxEmail, {
      type: BASE_TYPE,
      lang: notice.lang,
      siteUrl: await tenantPublicOrigin(notice.tenantId),
      ctaUrl: await tenantPublicUrl(notice.tenantId, notice.ctaPath, notice.lang),
      ctaLabel: copy.cta,
      firstName: notice.firstName,
      details: notice.details,
      preview: copy.preview,
      heading: copy.heading,
      intro: copy.intro,
      note: copy.note,
    });
    const result = await enqueueRawEmail({
      to: notice.to,
      subject: notice.subject,
      html: await render(element),
      text: await render(element, { plainText: true }),
      label: BASE_TYPE,
      category: "transactional",
      tenantId: notice.tenantId,
      idempotencyKey: notice.idempotencyKey,
    });
    // Pominięcie sprawdzamy PRZED `ok` - lista wykluczeń oddaje `ok: false`.
    if (result.skipped === "duplicate") return { id, status: "sent", detail: "duplicate" };
    if (result.skipped !== undefined) return { id, status: "skipped", detail: result.skipped };
    if (result.ok) return { id, status: "sent" };
    return { id, status: "failed", detail: "email_send_failed" };
  } catch (err) {
    console.error(
      "[events] cancellation notice failed",
      id,
      err instanceof Error ? err.message : String(err),
    );
    return { id, status: "failed", detail: "exception" };
  }
}

/** Jedna porcja maili o odwołaniu. Rzuca tylko, gdy bazy nie da się o nią zapytać. */
export async function runEventCancelledNotices(
  admin: SupabaseClient<Database>,
  limit: number,
  deadlineAt: number,
): Promise<ParticipantJobResult> {
  const result: ParticipantJobResult = { ...EMPTY_JOB_RESULT };
  if (Date.now() >= deadlineAt) return result;
  const { data, error } = await (admin as unknown as RpcCallable).rpc(
    "_event_cancelled_notices_claim",
    { p_limit: limit },
  );
  if (error) {
    // Kod przed migracją: bez niej nie ma też czego wysyłać.
    if (isMigrationPending(error)) return result;
    throw new Error(error.message);
  }

  const outcomes: Outcome[] = [];
  for (const row of Array.isArray(data) ? data.filter(isRecord) : []) {
    const id = text(row.delivery_id);
    if (id === null) continue;
    result.claimed += 1;
    // Po terminie oddajemy wiersze od razu, nie po wygaśnięciu dzierżawy.
    const notice = buildEventCancelledNotice(row);
    const outcome: Outcome =
      notice === null
        ? { id, status: "skipped", detail: "invalid_row" }
        : Date.now() >= deadlineAt
          ? { id, status: "failed", detail: "deadline" }
          : await deliver(notice);
    outcomes.push(outcome);
    if (outcome.status === "sent") result.sent += 1;
    else if (outcome.status === "skipped") result.skipped += 1;
    else result.failed += 1;
  }

  if (outcomes.length > 0) {
    // Nieudane rozliczenie wygaśnie z dzierżawą, a klucz idempotencji poczty
    // nie wyśle tej samej wiadomości drugi raz.
    const items: Json = outcomes.map(({ id, status, detail }) =>
      detail === undefined ? { id, status } : { id, status, detail },
    );
    const settled = await admin.rpc("_event_delivery_confirm_many", { p_items: items });
    if (settled.error) {
      console.warn("[events] cancellation notices not settled", settled.error.message);
    }
  }
  return result;
}
