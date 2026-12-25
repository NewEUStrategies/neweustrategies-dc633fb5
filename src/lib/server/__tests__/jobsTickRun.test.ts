// DYSPOZYTOR ZADAŃ TŁA: `runJobsTick` + `runJobStep` z `jobsTick.server.ts`.
//
// PO CO TEN PLIK ISTNIEJE. `runJobsTick` jest JEDYNYM miejscem, w którym
// spotyka się cała praca wychodząca aplikacji: kampanie newslettera, dren
// kolejek pocztowych (pgmq), push, digesty dzienne i tygodniowe, przypomnienia
// o wydarzeniach i zadaniach CRM, skaner martwych linków, dostawy webhooków,
// trzy kolejki embeddingów i harmonogram Discussion Club. Woła go pg_cron
// (co minutę, przez POST /api/public/jobs-tick), siatka bezpieczeństwa repo
// i panel admina. Do 04.09.2026 sam dyspozytor miał 2/19 funkcji pokrycia
// (7/49 linii, 3/38 gałęzi) - bo WSZYSCY jego konsumenci go atrapują:
// `-jobs-tick.test.ts` dowodzi warstwy HTTP z atrapą `runJobsTick`, a dwa
// istniejące pliki obok dotykają tylko `secretsEqual` i `everyNthMinute`.
// Skutek: każda z poniższych zmian przechodziła przez CI bez śladu.
//   * przestawienie KOLEJNOŚCI jobów - kosztowne sieciowo wchodzą przed
//     wysyłki, więc przy wyczerpaniu budżetu pomijane są maile i push,
//     a nie skaner linków (dokładnie odwrotnie niż mówi komentarz :157-159),
//   * zdjęcie własnego, krótszego deadline'u drenu poczty - jedna duża kolejka
//     po awarii dostawcy zjada cały budżet ticku i zagładza przypomnienia,
//   * zamiana `skipped_duty_cycle` / `skipped_time_budget` na zwykły błąd -
//     scheduler alarmuje przy KAŻDYM ticku, więc operator uczy się ignorować
//     alarm i przestaje widzieć realną awarię,
//   * ucieczka wyjątku z jednego joba - jeden padnięty kanał zabiera szesnaście
//     pozostałych, choć komentarz :7 obiecuje niezależność,
//   * brak wpisu heartbeatu albo wpis z `ok:true` przy awarii - pg_net jest
//     fire-and-forget, więc `public.job_runner_runs` to JEDYNY sposób, żeby
//     odróżnić „kolejka pusta" od „nikt nie woła dyspozytora".
//
// CO JEST PRZEDMIOTEM DOWODU. Dyspozytor sam nie wysyła ani jednego maila -
// jego treścią jest KOLEJNOŚĆ, BRAMKOWANIE, BUDŻET i RAPORT. Dowodzimy więc
// dokładnie tego:
//   1. że joby biegną w jednej, przypiętej kolejności, w której wszystkie
//      wysyłki i przypomnienia wyprzedzają joby kosztowne sieciowo,
//   2. że cykl pracy (5 / 15 / 60 minut zegara UTC) wpuszcza i pomija
//      dokładnie te joby, które ma - i że pominięcie NIE jest awarią,
//   3. że po wyczerpaniu budżetu 25 s KOLEJNE joby są POMIJANE, a nie
//      wykonywane (asercja na tym, czego atrapa NIE zobaczyła),
//   4. że dren poczty dostaje własny, o 15 s wcześniejszy deadline,
//   5. że awaria jednego joba nie zabiera pozostałych, a jej przyczyna
//      dojeżdża do logu przebiegów sklejona przez `"; "`,
//   6. że KAŻDY tick - czysty i z awarią - zostawia wpis heartbeatu z klientem
//      service role podanym z zewnątrz (`recordJobRun` nie tworzy własnego).
//
// JAK ASERTUJEMY. Przez SKUTEK, nie przez zwrócony obiekt. Kształt
// `{ error: "skipped_time_budget" }` w wyniku jest zgodny również ze światem,
// w którym job SIĘ WYKONAŁ, a ktoś tylko nadpisał pole - dlatego każdy dowód
// o pomijaniu patrzy na to, czy atrapa joba została W OGÓLE zawołana
// (`jobs.steps()`), a nie tylko na treść wyniku. Kolejność mierzymy w JEDNEJ
// liście wywołań, bo kolejność jest tu treścią, nie kosmetyką.
//
// GRANICE, KTÓRE ATRAPUJEMY, I DLACZEGO (granica atrapy = moduł z własnym
// dowodem). Dwanaście modułów - cztery z importów GÓRNYCH i osiem wciąganych
// `await import(...)` w środku ticku:
//   * `@/lib/newsletter-campaigns.functions`, `@/lib/email/queueDrain.server`,
//     `@/lib/notifications/dispatch.server` - realna poczta, Resend i VAPID;
//   * `@/lib/server/linkCheck.server`, `@/lib/integrations/dispatch.functions`,
//     `@/lib/server/embeddings.server` - realna sieć wychodząca i model
//     embeddingów (każdy ma własny plik testowy obok);
//   * `@/lib/billing/webhookReplay.server` - zamiatarka dziennika płatności
//     (klucz serwisowy, dyspozytor zdarzeń operatora; własny test obok),
//   * `@/lib/events/ticketCodeNotify.server` - bilety z kodem QR: klucz
//     serwisowy i poczta (własny test w `lib/events/__tests__`);
//   * `@/lib/events/jobs/{reminderJob,ticketLifecycleJob,followUpJob}.server`
//     - zadania uczestnika F1-F5 (spec B.10), każde z własnym testem w torze;
//   * `@/lib/server/jobScheduler.server` - log przebiegów; atrapa jest tu
//     INSTRUMENTEM POMIAROWYM, bo dowodzimy TREŚCI raportu i TOŻSAMOŚCI
//     przekazanego klienta, czego z prawdziwym RPC nie dałoby się odczytać.
// PRAWDZIWE zostają: `runJobsTick`, `runJobStep`, `everyNthMinute`, oba
// budżety czasu, składanie `JobsTickResult` oraz `@/lib/jobs/scheduler`
// (moduł BEZ ani jednego importu - `countTickFailures`,
// `normalizeSchedulerSource`). To one są przedmiotem dowodu, więc atrapowanie
// ich zamieniłoby ten plik w test atrapy - i to jest ta sama reguła, która
// zostawiła dyspozytor bez pokrycia na trzy miesiące.
//
// GRANICE DOWODU - CZEGO TEN PLIK NIE UDAJE.
//   * Nie dowodzi, że dren poczty HONORUJE podany deadline - dowodzi, że go
//     DOSTAJE. Honorowanie jest zachowaniem `drainEmailQueues` i mieszka
//     w jego własnym teście; tu byłoby dowodem na atrapie.
//   * Nie dowodzi idempotencji ani braku dublowania pracy przy nakładających
//     się tickach - jedynym mechanizmem jest `FOR UPDATE SKIP LOCKED`
//     w Postgresie, a jego dowód należy do pgTAP.
//   * Nie mierzy czasu rzeczywistego. Zegar jest ZAMROŻONY (`vi.useFakeTimers`)
//     i przesuwany z testu przez zaczep `beforeStep` - dokładnie w chwili,
//     w której dany job zaczyna pracę. Zaczep jest polem rejestru, a nie
//     bezpośrednim wywołaniem `vi.setSystemTime`, bo fabryka `vi.hoisted` jest
//     wynoszona nad importy i nie wolno w niej sięgać po zaimportowane
//     referencje (ten sam wzorzec co w `-community-cron.test.ts`).
//
// Regresje: jeden zegar ticku oraz odporność wyniku na błąd zapisu logu.
// BEZ SIECI, BEZ POCZTY, BEZ SEKRETÓW. Wszystkie granice wychodzące są
// atrapami, żaden test nie tworzy klienta Supabase ani nie czyta env.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { advanceClock } from "@/test/time";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import type { JobRunReport } from "@/lib/server/jobScheduler.server";
import type { SupabaseFromStub, SupabaseResult, SupabaseRpcStub } from "@/test/supabase";

// --- wartości zwracane przez atrapy -----------------------------------------
// Muszą powstać w `vi.hoisted`, bo fabryki `vi.mock` są wynoszone NAD zwykłe
// deklaracje `const` - inaczej pierwszy tick czytałby je przed inicjalizacją.
// Każda ma inną, rozpoznawalną treść: to dzięki temu asercja „wynik joba X
// wylądował w polu X" jest dowodem, a nie zgadywaniem po kształcie.
const fixtures = vi.hoisted(() => ({
  newsletter: { fired: 1, continued: 2, sent: 3 },
  eventParticipantReminders: { claimed: 3, sent: 2, skipped: 1, failed: 0, note: "a" },
  eventTicketLifecycle: { claimed: 4, sent: 3, skipped: 0, failed: 1, note: "b" },
  eventFollowUp: { claimed: 5, sent: 5, skipped: 0, failed: 0, note: "c" },
  // Wynik runnera ścieżek: typ jawny, bo testy wyłącznika i okna wdrożenia
  // podmieniają go na `{ error: "disabled" }` / pole `skipped`.
  journeys: {
    ingested: 6,
    enrolled: 4,
    advanced: 5,
    emailsQueued: 3,
    deferred: 1,
    failed: 0,
    journeysTouched: 2,
  } as import("@/lib/server/journeysRunner.server").JourneysTickResult,
  drain: { sent: 11, failed: 1, suppressed: 2, dlq: 0, duplicates: 3, stopped: null },
  push: { claimed: 9, sent: 8 },
  digestDaily: { claimed: 4, sent: 4 },
  digestWeekly: { claimed: 2, sent: 2 },
  eventReminders: 7,
  crmTaskReminders: 5,
  eventTicketCodes: { registrations: 4, sent: 3, deferred: 0 },
  eventTicketRevocations: { notices: 3, sent: 2, failed: 1, deferred: 0 },
  // Typ jawny: przypadek „padnięty odczyt kandydatów" dokłada pole `error`.
  webhookSweep: {
    scanned: 4,
    due: 3,
    processed: 2,
    skipped: 0,
    failed: 1,
    busy: 0,
    errors: 0,
    deferred: 0,
    timedOut: 0,
  } as import("@/lib/billing/webhookReplay.server").WebhookSweepResult,
  walletPassRevocations: {
    claimed: 4,
    revoked: 3,
    failed: 1,
    deferred: 0,
    gaveUp: 0,
    closed: 2,
    reactivated: 0,
  },
  linkCheck: { postsScanned: 6, linksChecked: 41, broken: 2, archived: 1, alerted: 1 },
  contentScan: { scanned: 15, due: 40 },
  seoDigest: { claimed: 3, sent: 2, empty: 1, failed: 0 },
  integrations: { claimed: 7, delivered: 6, failed: 1 },
  semanticIndex: { scanned: 24, embedded: 20 },
  profileIndex: { scanned: 16, embedded: 12, pruned: 5 },
  clubThreadIndex: { scanned: 16, embedded: 9, pruned: 2 },
  newsletterSunset: {
    claimed: 6,
    queued: 3,
    duplicate: 1,
    suppressed: 1,
    failed: 1,
    deferred: 0,
    gone: 0,
  },
  newsletterMeasurement: {
    claimed: 4,
    queued: 2,
    duplicate: 0,
    suppressed: 1,
    failed: 1,
    deferred: 0,
    gone: 0,
  },
}));

/**
 * Rejestr jobów. JEDNA funkcja `run` obsługuje wszystkie granice wychodzące,
 * więc kolejność wywołań jest mierzalna w JEDNEJ liście - a kolejność jest
 * treścią tego modułu, nie kosmetyką.
 *
 * `note` jest wejściem dla jobów, które nie mają własnej granicy modułowej:
 * harmonogram klubów woła `admin.rpc("club_scheduler_tick")` wprost, więc
 * ląduje w tej samej liście przez odpowiedź atrapy RPC. Bez tego kolejność
 * dałoby się przypiąć tylko dla szesnastu z siedemnastu jobów.
 */
const jobs = vi.hoisted(() => {
  const state = {
    calls: [] as { step: string; args: readonly unknown[] }[],
    /** Joby, które mają rzucić `Error`: nazwa kroku -> komunikat. */
    failures: new Map<string, string>(),
    /** Joby rzucające czymś, co NIE jest `Error` (napis, obiekt). */
    rawFailures: new Map<string, unknown>(),
    /** Zaczep budżetu czasu: odpalany w chwili startu pracy danego joba. */
    beforeStep: null as ((step: string) => void) | null,
    note(step: string, args: readonly unknown[]): void {
      state.beforeStep?.(step);
      state.calls.push({ step, args });
    },
    run(step: string, args: readonly unknown[], value: unknown): Promise<unknown> {
      state.note(step, args);
      if (state.rawFailures.has(step)) return Promise.reject(state.rawFailures.get(step));
      const failure = state.failures.get(step);
      if (failure !== undefined) return Promise.reject(new Error(failure));
      return Promise.resolve(value);
    },
    steps(): string[] {
      return state.calls.map((c) => c.step);
    },
    /** Argumenty PIERWSZEGO wywołania joba (undefined, gdy go nie było). */
    argsOf(step: string): readonly unknown[] | undefined {
      return state.calls.find((c) => c.step === step)?.args;
    },
    reset(): void {
      state.calls.length = 0;
      state.failures.clear();
      state.rawFailures.clear();
      state.beforeStep = null;
    },
  };
  return state;
});

/** Log przebiegów - jedyne wyjście heartbeatu, więc jedyne miejsce asercji. */
const scheduler = vi.hoisted(() => ({
  runs: [] as JobRunReport[],
  /** Drugi argument `recordJobRun` - dowód, że klient przychodzi z zewnątrz. */
  clients: [] as unknown[],
  /** Komunikat, którym zapis heartbeatu ma odmówić (defekt D2). */
  failure: null as string | null,
}));

// --- atrapy granic: cztery importy GÓRNE ------------------------------------

vi.mock("@/lib/newsletter-campaigns.functions", () => ({
  tickNewsletterCampaigns: (admin: unknown, opts: unknown) =>
    jobs.run("newsletter", [admin, opts], fixtures.newsletter),
}));

vi.mock("@/lib/email/queueDrain.server", () => ({
  drainEmailQueues: (admin: unknown, opts: unknown) =>
    jobs.run("emailQueue", [admin, opts], fixtures.drain),
}));

vi.mock("@/lib/notifications/dispatch.server", () => ({
  processPushJobs: (limit: number) => jobs.run("push", [limit], fixtures.push),
  // Nazwa kroku idzie po POLU WYNIKU, nie po częstotliwości, żeby lista
  // kolejności czytała się tak samo jak `JobsTickResult`. Sama częstotliwość
  // jest zapisana w argumentach, więc „daily trafił do digestDaily" pozostaje
  // sprawdzalne osobno.
  processDigests: (frequency: string, limit: number) =>
    frequency === "weekly"
      ? jobs.run("digestWeekly", [frequency, limit], fixtures.digestWeekly)
      : jobs.run("digestDaily", [frequency, limit], fixtures.digestDaily),
  runEventReminders: () => jobs.run("eventReminders", [], fixtures.eventReminders),
  runCrmTaskReminders: () => jobs.run("crmTaskReminders", [], fixtures.crmTaskReminders),
}));

vi.mock("@/lib/server/jobScheduler.server", () => ({
  recordJobRun: (report: JobRunReport, client?: unknown): Promise<void> => {
    scheduler.runs.push(report);
    scheduler.clients.push(client);
    return scheduler.failure === null
      ? Promise.resolve()
      : Promise.reject(new Error(scheduler.failure));
  },
}));

// --- atrapy granic: siedem importów DYNAMICZNYCH ----------------------------
// `vi.mock` podstawia moduł niezależnie od tego, czy wchodzi górnym importem,
// czy `await import(...)` w środku funkcji - te siedem jest wciąganych dopiero
// w ticku, żeby nie weszły do bundla trasy.

vi.mock("@/lib/server/linkCheck.server", () => ({
  runLinkCheckBatch: (admin: unknown, postsLimit: number) =>
    jobs.run("linkCheck", [admin, postsLimit], fixtures.linkCheck),
}));

vi.mock("@/lib/seo/contentScan.server", () => ({
  runContentScan: (admin: unknown, options: { tenantId: string | null; limit: number }) =>
    jobs.run("contentScan", [admin, options], fixtures.contentScan),
}));

vi.mock("@/lib/seo/seoDigest.server", () => ({
  runSeoDigests: (admin: unknown, deadlineAt: number) =>
    jobs.run("seoDigest", [admin, deadlineAt], fixtures.seoDigest),
}));

vi.mock("@/lib/integrations/dispatch.functions", () => ({
  runIntegrationDispatch: (limit: number) =>
    jobs.run("integrations", [limit], fixtures.integrations),
}));

vi.mock("@/lib/events/ticketCodeNotify.server", () => ({
  runPendingTicketCodes: (limit: number, deadlineAt: number) =>
    jobs.run("eventTicketCodes", [limit, deadlineAt], fixtures.eventTicketCodes),
}));
vi.mock("@/lib/events/ticketRevokedNotify.server", () => ({
  runPendingTicketRevocations: (limit: number, deadlineAt: number) =>
    jobs.run("eventTicketRevocations", [limit, deadlineAt], fixtures.eventTicketRevocations),
}));
vi.mock("@/lib/events/wallet/walletRevocationJob.server", () => ({
  runWalletPassRevocations: (admin: unknown, opts: unknown) =>
    jobs.run("walletPassRevocations", [admin, opts], fixtures.walletPassRevocations),
}));

// Zamiatarka dziennika płatności - własny dowód w
// `lib/billing/__tests__/webhookReplay.server.test.ts`; tu wyłącznie miejsce
// w kolejności, cykl pracy i termin.
vi.mock("@/lib/billing/webhookReplay.server", () => ({
  sweepWebhookEvents: (opts: unknown) => jobs.run("webhookSweep", [opts], fixtures.webhookSweep),
}));

// Zadania funkcji uczestnika F1-F5 (spec B.10) - też `await import(...)`.
// Każde ma własny test w swoim torze (A/B/C); tu dowodzimy wyłącznie tego,
// że dyspozytor woła je w swoim miejscu, z klientem i wspólnym deadline'em.
vi.mock("@/lib/events/jobs/reminderJob.server", () => ({
  runEventParticipantReminders: (admin: unknown, opts: unknown) =>
    jobs.run("eventParticipantReminders", [admin, opts], fixtures.eventParticipantReminders),
}));
vi.mock("@/lib/events/jobs/ticketLifecycleJob.server", () => ({
  runEventTicketLifecycle: (admin: unknown, opts: unknown) =>
    jobs.run("eventTicketLifecycle", [admin, opts], fixtures.eventTicketLifecycle),
}));
vi.mock("@/lib/events/jobs/followUpJob.server", () => ({
  runEventFollowUp: (admin: unknown, opts: unknown) =>
    jobs.run("eventFollowUp", [admin, opts], fixtures.eventFollowUp),
}));

// Runner ścieżek (S5, Z-S5-03) - własny dowód w
// `server/__tests__/journeysRunner.server.test.ts`; tu wyłącznie miejsce
// w kolejności (przed drenem poczty), termin 3 s, limity i mapowanie
// wyłącznika awaryjnego. Stała terminu wchodzi tym samym leniwym importem.
vi.mock("@/lib/server/journeysRunner.server", () => ({
  JOURNEYS_DEADLINE_MS: 3_000,
  runJourneysTick: (admin: unknown, opts: unknown) =>
    jobs.run("journeys", [admin, opts], fixtures.journeys),
}));

vi.mock("@/lib/privacy/newsletterSunsetMail.server", () => ({
  runNewsletterSunsetMail: (admin: unknown, opts: unknown) =>
    jobs.run("newsletterSunset", [admin, opts], fixtures.newsletterSunset),
}));

vi.mock("@/lib/privacy/measurementReconfirmMail.server", () => ({
  runNewsletterMeasurementMail: (admin: unknown, opts: unknown) =>
    jobs.run("newsletterMeasurement", [admin, opts], fixtures.newsletterMeasurement),
}));

vi.mock("@/lib/server/embeddings.server", () => ({
  runSemanticIndexBatch: (admin: unknown, batch: number) =>
    jobs.run("semanticIndex", [admin, batch], fixtures.semanticIndex),
  runProfileSemanticIndexBatch: (admin: unknown, batch: number, options: unknown) =>
    jobs.run("profileIndex", [admin, batch, options], fixtures.profileIndex),
  runClubThreadIndexBatch: (admin: unknown, batch: number, options: unknown) =>
    jobs.run("clubThreadIndex", [admin, batch, options], fixtures.clubThreadIndex),
}));

import { fail, ok, supabaseFromStub, supabaseRpcStub } from "@/test/supabase";
import { DATA_RETENTION_EXISTING } from "@/lib/privacy/dataRetention";
import {
  JOURNEYS_PURGE_AT_UTC,
  JOURNEYS_ROLLUP_MINUTE,
  JOURNEY_INBOX_RETENTION,
  PARTICIPANT_JOBS_DEADLINE_MS,
  isDataRetentionWindow,
  isJourneysPurgeMinute,
  isJourneysRollupMinute,
  runJobsTick,
  type JobsTickMeta,
  type JobsTickResult,
} from "../jobsTick.server";

// --- atrapa klienta service role --------------------------------------------

/** Powierzchnia klienta, której dotyka dyspozytor: `rpc` oraz - biernie - `from`. */
interface AdminSurface {
  from: (table: string) => unknown;
  rpc: (name: string, args?: Record<string, unknown>) => Promise<SupabaseResult>;
}

/**
 * STRAŻNIK, nie rzutowanie: samo `as unknown as SupabaseClient` przepuściłoby
 * atrapę bez ogniwa `rpc`, czyli test „zdałby" tam, gdzie harmonogram klubów
 * nie miałby czym wykonać wywołania - i pominięcie wyglądałoby jak sukces.
 */
function isDbClient(candidate: AdminSurface): candidate is AdminSurface & SupabaseClient<Database> {
  return typeof candidate.from === "function" && typeof candidate.rpc === "function";
}

function adminClient(from: SupabaseFromStub, rpc: SupabaseRpcStub): SupabaseClient<Database> {
  const candidate: AdminSurface = { from: from.from, rpc: rpc.rpc };
  if (!isDbClient(candidate)) throw new Error("test: atrapa nie niesie ogniw from()/rpc()");
  return candidate;
}

// --- stałe scenariusza ------------------------------------------------------

/**
 * Pełna, przypięta kolejność jobów jednego ticku. Kolejność jest KONTRAKTEM
 * (komentarz :157-159): tanie DB-only najpierw, kosztowne sieciowo na końcu,
 * bo to one mają być pomijane pierwsze przy wyczerpaniu budżetu.
 */
const FULL_ORDER = [
  "newsletter",
  // Zadania uczestnika F1-F5 PRZED drenem poczty: kolejkują maile, które dren
  // wysyła w tym samym ticku (spec B.10).
  "eventParticipantReminders",
  "eventTicketLifecycle",
  "eventFollowUp",
  // Silnik ścieżek (S5, SPEC §4.6): po zadaniach uczestnika, PRZED drenem -
  // maile ścieżek wychodzą w tym samym ticku.
  "journeys",
  "emailQueue",
  "push",
  "digestDaily",
  "digestWeekly",
  "eventReminders",
  "crmTaskReminders",
  "eventTicketCodes",
  "eventTicketRevocations",
  // Zamiatarka dziennika płatności: po wysyłkach 1:1, przed jobami sieciowymi.
  "webhookSweep",
  // Skanery S2 (co 5 minut): czysto bazowe, przed jobami sieciowymi.
  "revenueLifecycle",
  "retentionFlow",
  "walletPassRevocations",
  "linkCheck",
  "contentScan",
  "seoDigest",
  "integrations",
  "semanticIndex",
  "profileIndex",
  "clubThreadIndex",
  "clubScheduler",
] as const;

/** Joby, które MUSZĄ się wykonać, dopóki tick ma budżet: poczta i przypomnienia. */
const CRITICAL_SENDS = [
  "newsletter",
  "eventParticipantReminders",
  "eventTicketLifecycle",
  "eventFollowUp",
  "journeys",
  "emailQueue",
  "push",
  "digestDaily",
  "digestWeekly",
  "eventReminders",
  "crmTaskReminders",
  "eventTicketCodes",
  "eventTicketRevocations",
] as const;

/** Joby kosztowne sieciowo - kandydaci do pominięcia jako PIERWSI. */
const NETWORK_COSTLY = [
  // Google Wallet API (OPS-14) - za wysyłkami, przed skanem linków.
  "walletPassRevocations",
  "linkCheck",
  "contentScan",
  "seoDigest",
  "integrations",
  "semanticIndex",
  "profileIndex",
  "clubThreadIndex",
] as const;

/** Joby bramkowane co 5 minut (`everyNthMinute(5)`). */
const FIVE_MINUTE_JOBS = [
  "digestDaily",
  "digestWeekly",
  "webhookSweep",
  "revenueLifecycle",
  "retentionFlow",
  "contentScan",
  "seoDigest",
  "semanticIndex",
  "clubScheduler",
] as const;
/** Joby bramkowane co 15 minut (`everyNthMinute(15)`). */
const FIFTEEN_MINUTE_JOBS = ["linkCheck", "profileIndex", "clubThreadIndex"] as const;
/** Joby biegnące w KAŻDYM ticku - bez bramki cyklu pracy. */
const EVERY_MINUTE_JOBS = [
  "newsletter",
  "eventParticipantReminders",
  "eventTicketLifecycle",
  "eventFollowUp",
  "journeys",
  "emailQueue",
  "push",
  "eventReminders",
  "crmTaskReminders",
  "eventTicketCodes",
  "eventTicketRevocations",
  "walletPassRevocations",
  "integrations",
] as const;

/** Wiersze skanerów S2 (`run_revenue_lifecycle_scanner`, `run_retention_flow_scanner`). */
const LIFECYCLE_ROW = { trial_ending: 2, expired: 1, dunning_lost: 3, snapshots: 4 } as const;
const RETENTION_ROW = { abandoned: 5 } as const;

/** Kompletny wiersz z `club_scheduler_tick` - wszystkie sześć liczników. */
const CLUB_ROW = {
  groups_opened: 2,
  groups_closed: 1,
  roles_expired: 3,
  invitations_expired: 4,
  threads_dormant: 5,
  hotness_refreshed: 6,
} as const;

// --- harness -----------------------------------------------------------------

let from: SupabaseFromStub;
let rpc: SupabaseRpcStub;
let admin: SupabaseClient<Database>;
/** Odpowiedź `club_scheduler_tick`; podmieniana w testach normalizacji. */
let clubTick: SupabaseResult = ok(CLUB_ROW);
/**
 * Odpowiedzi kroków czysto bazowych huba (skanery S2, rollup i sprzątanie
 * ścieżek) - po nazwie RPC; podmieniane w testach normalizacji i błędów.
 */
let sqlReplies: Record<string, SupabaseResult> = {};

/**
 * Zamrożone „teraz" w UTC. Minuta jest JEDYNYM wejściem bramki cyklu pracy,
 * więc każdy test podaje ją wprost - to czyni bramkowanie sprawdzalnym bez
 * czekania na zegar i bez zależności od strefy maszyny CI.
 */
function at(minute: number, second = 0, ms = 0): Date {
  return new Date(Date.UTC(2026, 8, 4, 10, minute, second, ms));
}

function tickAt(minute: number, meta?: JobsTickMeta): Promise<JobsTickResult> {
  vi.setSystemTime(at(minute));
  // Wywołanie JEDNOARGUMENTOWE, gdy testu nie interesuje meta - żeby domyślna
  // wartość parametru (`meta = {}`, źródło `external`) była realnie wykonywana,
  // a nie obchodzona przez jawne `{}` z testu.
  return meta === undefined ? runJobsTick(admin) : runJobsTick(admin, meta);
}

/** Job „trwa" `ms`: przesuwa zamrożony zegar w chwili startu swojej pracy. */
function slowJob(step: string, ms: number): void {
  jobs.beforeStep = (current) => {
    if (current === step) advanceClock(ms);
  };
}

/**
 * Komunikat błędu joba albo `null`, gdy job zwrócił dane. Pozwala pisać
 * asercje o pomijaniu bez rzutowania unii `T | { error: string }`.
 */
function jobError(value: unknown): string | null {
  if (value === null || typeof value !== "object" || !("error" in value)) return null;
  const error = (value as { error: unknown }).error;
  return typeof error === "string" ? error : null;
}

/** Wynik joba po nazwie pola - wspólne wejście dla asercji tabelarycznych. */
function slot(result: JobsTickResult, key: string): unknown {
  return (result as unknown as Record<string, unknown>)[key];
}

/** Joby po `push` w pełnej kolejności - te, które pomija budżet wyczerpany na push. */
const AFTER_PUSH = FULL_ORDER.slice(FULL_ORDER.indexOf("push") + 1);
/** Joby do `push` włącznie - te, które zdążą przed wyczerpaniem budżetu na push. */
const UP_TO_PUSH = FULL_ORDER.slice(0, FULL_ORDER.indexOf("push") + 1);

/** Pozycja joba w liście wywołań (-1, gdy nie był wołany). */
function orderOf(step: string): number {
  return jobs.steps().indexOf(step);
}

/** Wiersz, który poszedł do `public.job_runner_runs`. */
function lastRun(): JobRunReport {
  const run = scheduler.runs.at(-1);
  if (!run) throw new Error("test: żaden przebieg nie trafił do logu");
  return run;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(at(0));
  jobs.reset();
  scheduler.runs.length = 0;
  scheduler.clients.length = 0;
  scheduler.failure = null;
  from = supabaseFromStub();
  rpc = supabaseRpcStub();
  clubTick = ok(CLUB_ROW);
  // Odpowiedź RPC dopisuje harmonogram klubów do TEJ SAMEJ listy wywołań, co
  // pozostałe joby - inaczej kolejność ostatniego joba byłaby niemierzalna,
  // a to właśnie on jest pomijany pierwszy.
  rpc.setResponse("club_scheduler_tick", (call) => {
    jobs.note("clubScheduler", [call.name]);
    return clubTick;
  });
  // Kroki huba wołane literałem RPC - ta sama lista wywołań co reszta (I9).
  sqlReplies = {
    run_revenue_lifecycle_scanner: ok(LIFECYCLE_ROW),
    run_retention_flow_scanner: ok(RETENTION_ROW),
    journey_rollup_daily: ok(42),
    journey_purge: ok({ inbox: 7, errors: 2 }),
  };
  for (const [name, step] of [
    ["run_revenue_lifecycle_scanner", "revenueLifecycle"],
    ["run_retention_flow_scanner", "retentionFlow"],
    ["journey_rollup_daily", "journeysRollup"],
    ["journey_purge", "journeysPurge"],
  ] as const) {
    rpc.setResponse(name, (call) => {
      jobs.note(step, [call.name, call.args]);
      return sqlReplies[name];
    });
  }
  admin = adminClient(from, rpc);
});

afterEach(() => {
  vi.useRealTimers();
});

// ===========================================================================
// KOLEJNOŚĆ JOBÓW
// ===========================================================================
describe("kolejność jobów jest kontraktem, nie kosmetyką", () => {
  it("pełny tick (minuta 0) wykonuje wszystkie joby bramek 1/5/15/60 w przypiętej kolejności", async () => {
    // Minuta 0 otwiera WSZYSTKIE bramki (0 % 5 = 0 % 15 = 0 % 60 = 0), więc
    // to jedyny moment, w którym kolejność da się przypiąć w całości.
    await tickAt(0);

    expect(jobs.steps()).toEqual([...FULL_ORDER]);
  });

  it("wszystkie wysyłki i przypomnienia wyprzedzają joby kosztowne sieciowo", async () => {
    // To jest DLACZEGO tej kolejności, a nie sama lista: przy wyczerpaniu
    // budżetu pomijane są joby z KOŃCA. Gdyby skaner linków albo embeddingi
    // weszły przed dren poczty, tick pod obciążeniem przestałby wysyłać maile,
    // a dalej mieliłby sieć - i lista wyżej przeszłaby po samej permutacji.
    await tickAt(0);

    const lastSend = Math.max(...CRITICAL_SENDS.map(orderOf));
    const firstCostly = Math.min(...NETWORK_COSTLY.map(orderOf));
    expect(lastSend).toBeLessThan(firstCostly);
  });

  it("newsletter, zadania uczestnika, ścieżki i dren poczty są PIERWSZE - link do logowania starzeje się najszybciej", async () => {
    await tickAt(0);

    expect(jobs.steps().slice(0, 7)).toEqual([
      "newsletter",
      "eventParticipantReminders",
      "eventTicketLifecycle",
      "eventFollowUp",
      "journeys",
      "emailQueue",
      "push",
    ]);
  });

  it("zadania uczestnika dostają klienta i WSPÓLNY deadline 6 s od startu ticku", async () => {
    await tickAt(0);

    expect(PARTICIPANT_JOBS_DEADLINE_MS).toBe(6_000);
    for (const step of ["eventParticipantReminders", "eventTicketLifecycle", "eventFollowUp"]) {
      expect(jobs.argsOf(step)).toEqual([admin, { deadlineAt: at(0).getTime() + 6_000 }]);
      expect(jobs.argsOf(step)?.[0]).toBe(admin);
    }
  });

  it("wynik każdego joba ląduje w SWOIM polu wyniku", async () => {
    // Siedemnaście pól i siedemnaście różnych treści: gdyby dwa joby wpisywały się
    // w to samo pole (albo pole zostało przestawione przy dopisywaniu nowego
    // joba), panel admina raportowałby cudzy licznik jako swój.
    const result = await tickAt(0);

    expect(result).toEqual({
      newsletter: fixtures.newsletter,
      eventParticipantReminders: fixtures.eventParticipantReminders,
      eventTicketLifecycle: fixtures.eventTicketLifecycle,
      eventFollowUp: fixtures.eventFollowUp,
      journeys: fixtures.journeys,
      emailQueue: fixtures.drain,
      push: fixtures.push,
      digestDaily: fixtures.digestDaily,
      digestWeekly: fixtures.digestWeekly,
      eventReminders: fixtures.eventReminders,
      crmTaskReminders: fixtures.crmTaskReminders,
      eventTicketCodes: fixtures.eventTicketCodes,
      eventTicketRevocations: fixtures.eventTicketRevocations,
      webhookSweep: fixtures.webhookSweep,
      revenueLifecycle: { trialEnding: 2, expired: 1, dunningLost: 3, snapshots: 4 },
      retentionFlow: { abandoned: 5 },
      walletPassRevocations: fixtures.walletPassRevocations,
      linkCheck: fixtures.linkCheck,
      contentScan: fixtures.contentScan,
      seoDigest: fixtures.seoDigest,
      integrations: fixtures.integrations,
      semanticIndex: fixtures.semanticIndex,
      profileIndex: fixtures.profileIndex,
      clubThreadIndex: fixtures.clubThreadIndex,
      clubScheduler: CLUB_ROW,
      // Prośby wygaszania newslettera tylko w minucie 9 okna dziennego
      // (sekcja na końcu) - tick testu jest o 10:00.
      newsletterSunset: { error: "skipped_duty_cycle" },
      // Prośby o zgodę na pomiar tylko w minucie 4 okna dziennego.
      newsletterMeasurement: { error: "skipped_duty_cycle" },
      // Rollup ścieżek w minucie 13, sprzątanie skrzynki o 03:11 UTC.
      journeysRollup: { error: "skipped_duty_cycle" },
      journeysPurge: { error: "skipped_duty_cycle" },
      // Retencja danych biegnie wyłącznie w oknie nocnym (godzina 2 UTC);
      // tick testu jest o 10:00 - zaplanowane pominięcie (sekcja na końcu).
      dataRetention: { error: "skipped_duty_cycle" },
    });
  });

  it("klient service role dojeżdża do jobów, które go potrzebują - ten sam obiekt", async () => {
    // `toBe`, nie `toEqual`: chodzi o TOŻSAMOŚĆ. Job, który dostałby klienta
    // anonimowego (albo własnego, zbudowanego po drodze), widziałby bazę przez
    // RLS i cicho nic nie robił - a wynik wyglądałby jak „pusta kolejka".
    await tickAt(0);

    for (const step of [
      "newsletter",
      "eventParticipantReminders",
      "eventTicketLifecycle",
      "eventFollowUp",
      "journeys",
      "emailQueue",
      "walletPassRevocations",
      "linkCheck",
      "contentScan",
      "seoDigest",
      "semanticIndex",
      "profileIndex",
      "clubThreadIndex",
    ]) {
      expect(jobs.argsOf(step)?.[0]).toBe(admin);
    }
  });

  it("rozmiary partii są przypięte - to one dzielą budżet jednego ticku", async () => {
    await tickAt(0);

    expect(jobs.argsOf("push")).toEqual([100]);
    expect(jobs.argsOf("digestDaily")).toEqual(["daily", 50]);
    expect(jobs.argsOf("digestWeekly")).toEqual(["weekly", 50]);
    expect(jobs.argsOf("linkCheck")?.[1]).toBe(6);
    // Cron obsługuje wszystkich najemców naraz.
    expect(jobs.argsOf("contentScan")?.[1]).toMatchObject({ tenantId: null, limit: 15 });
    expect(jobs.argsOf("integrations")).toEqual([20]);
    // Bilety: partia 20 co minutę (community-cron bierze 50 co pięć minut).
    expect(jobs.argsOf("eventTicketCodes")?.[0]).toBe(20);
    expect(jobs.argsOf("semanticIndex")?.[1]).toBe(24);
    expect(jobs.argsOf("profileIndex")?.[1]).toBe(16);
    expect(jobs.argsOf("clubThreadIndex")?.[1]).toBe(16);
  });

  it("dyspozytor NIE dotyka tabel wprost - jego baza to wyłącznie RPC literałem", async () => {
    // Gdyby ktoś dołożył tu odczyt tabeli „na skróty", omijałby moduł, który
    // ma własny test i własne zakresowanie po tenancie. Atrapa łańcucha nie ma
    // zaplanowanej ANI JEDNEJ odpowiedzi, więc taki odczyt wróciłby błędem -
    // ale zapaliłby się dopiero tutaj, na pustej liście łańcuchów. Skanery S2
    // to czyste SQL wołane literałem (SPEC K-06) - bez nowych plików TS.
    await tickAt(0);

    expect(from.chains).toEqual([]);
    expect(rpc.names()).toEqual([
      "run_revenue_lifecycle_scanner",
      "run_retention_flow_scanner",
      "club_scheduler_tick",
    ]);
  });
});

// ===========================================================================
// CYKL PRACY (duty cycle)
// ===========================================================================
describe("cykl pracy: 5 / 15 / 60 minut zegara UTC", () => {
  it("minuta 0 otwiera wszystkie bramki", async () => {
    const result = await tickAt(0);

    for (const key of FULL_ORDER) expect(jobError(slot(result, key))).toBeNull();
  });

  it("minuta 5: piątki ruszają, piętnastki dostają `skipped_duty_cycle`", async () => {
    const result = await tickAt(5);

    for (const key of FIVE_MINUTE_JOBS) expect(jobError(slot(result, key))).toBeNull();
    for (const key of FIFTEEN_MINUTE_JOBS) {
      expect(slot(result, key)).toEqual({ error: "skipped_duty_cycle" });
    }
  });

  it("minuta 3: biegną TYLKO joby co-minutowe, reszta jest bramkowana", async () => {
    const result = await tickAt(3);

    // Asercja na liście WYWOŁAŃ, nie na wyniku: pominięty job nie może zostać
    // zawołany „na próbę" i dopiero potem nadpisany kształtem pominięcia -
    // to by kosztowało dokładnie ten ruch HTTP, którego bramka ma oszczędzić.
    expect(jobs.steps()).toEqual([...EVERY_MINUTE_JOBS]);
    for (const key of [...FIVE_MINUTE_JOBS, ...FIFTEEN_MINUTE_JOBS]) {
      expect(slot(result, key)).toEqual({ error: "skipped_duty_cycle" });
    }
  });

  it("minuta 0 pełnej godziny włącza sprzątanie wektorów (`prune: true`)", async () => {
    // `everyNthMinute(60)` jest prawdziwe wyłącznie przy minucie 0, czyli raz
    // na godzinę. Sprzątanie po opt-oucie z katalogu osób jest operacją czysto
    // bazową - tanią, ale nie ma sensu co 15 minut.
    await tickAt(0);

    expect(jobs.argsOf("profileIndex")?.[2]).toEqual({ prune: true });
    expect(jobs.argsOf("clubThreadIndex")?.[2]).toEqual({ prune: true });
  });

  it("minuta 30 indeksuje, ale NIE sprząta (`prune: false`)", async () => {
    // Kontrola dodatnia do testu wyżej: `prune` musi być decyzją bramki
    // 60-minutowej, a nie stałą wartością przypadkiem zgodną z oczekiwaniem.
    await tickAt(30);

    expect(jobs.argsOf("profileIndex")?.[2]).toEqual({ prune: false });
    expect(jobs.argsOf("clubThreadIndex")?.[2]).toEqual({ prune: false });
  });

  it("POMINIĘCIE TO NIE AWARIA - przebieg jest `ok`, log bez przyczyny", async () => {
    // Najważniejsza asercja tej sekcji. Praca jest watermarkowa i claimowana,
    // więc pominięty job wraca w następnym oknie. Gdyby pominięcie liczyło się
    // jako awaria, scheduler alarmowałby przez 4 minuty z 5 - a operator
    // nauczyłby się ignorować alarm i przestał widzieć realną awarię.
    await tickAt(3);

    expect(lastRun()).toMatchObject({ ok: true, error: null });
  });
});

// ===========================================================================
// BUDŻET CZASU (JOBS_TICK_DEADLINE_MS = 25 s)
// ===========================================================================
describe("budżet czasu jednego ticku", () => {
  it("po przekroczeniu budżetu KOLEJNE joby nie są nawet wołane", async () => {
    // Zaczep przesuwa zegar DOKŁADNIE w chwili, w której push zaczyna pracę,
    // więc push się wykonuje (bramka budżetu jest sprawdzana PRZED wywołaniem),
    // a wszystko po nim ma zastać budżet już wyczerpany.
    slowJob("push", 25_001);

    const result = await tickAt(0);

    expect(jobs.steps()).toEqual([...UP_TO_PUSH]);
    for (const key of AFTER_PUSH) {
      expect(slot(result, key)).toEqual({ error: "skipped_time_budget" });
    }
  });

  it("pominięcie z budżetu to NIE pominięcie z cyklu pracy - komunikaty są rozłączne", async () => {
    // Oba kształty są „nie-awarią", ale znaczą co innego: `skipped_duty_cycle`
    // to zaplanowany rytm, `skipped_time_budget` to tick, który nie zmieścił
    // się w minucie. Zlanie ich w jeden komunikat odebrałoby operatorowi
    // jedyny sygnał, że budżet trzeba podnieść albo partie zmniejszyć.
    slowJob("push", 25_001);

    const result = await tickAt(0);

    // Minuta 0 otwiera wszystkie bramki, więc KAŻDE pominięcie tutaj musi być
    // budżetowe - żadne nie może udawać rytmu.
    for (const key of AFTER_PUSH) {
      expect(jobError(slot(result, key))).toBe("skipped_time_budget");
    }
  });

  it("GRANICA: dokładnie 25 000 ms jeszcze mieści się w budżecie", async () => {
    // Warunek jest `>`, nie `>=`. Test pilnuje, żeby przypadkowa zmiana na
    // `>=` nie ucinała jednego joba na każdym ticku, który wyrobi się co do
    // milisekundy - i żeby granica była decyzją, nie skutkiem ubocznym.
    slowJob("push", 25_000);

    const result = await tickAt(0);

    expect(jobs.steps()).toEqual([...FULL_ORDER]);
    expect(jobError(result.digestDaily)).toBeNull();
  });

  it("GRANICA: 25 001 ms już nie mieści się", async () => {
    slowJob("push", 25_001);

    const result = await tickAt(0);

    expect(jobError(result.digestDaily)).toBe("skipped_time_budget");
  });

  it("bilety z kodem QR biegną zaraz po przypomnieniach - i są pomijane po budżecie", async () => {
    // Krok biletów wszedł do minutowego ticku w 20260926100000. Stoi wśród
    // wysyłek, więc przy pełnym budżecie biegnie co minutę, a po jego
    // wyczerpaniu NIE jest wołany - cron społeczności odbierze partię.
    await tickAt(3);
    expect(jobs.steps()).toContain("eventTicketCodes");
    expect(orderOf("eventTicketCodes")).toBe(orderOf("crmTaskReminders") + 1);

    jobs.reset();
    slowJob("crmTaskReminders", 25_001);
    const result = await tickAt(3);
    expect(jobs.steps()).not.toContain("eventTicketCodes");
    expect(result.eventTicketCodes).toEqual({ error: "skipped_time_budget" });
  });

  it("wyczerpanie budżetu na PIERWSZYM jobie pomija szesnaście pozostałych", async () => {
    slowJob("newsletter", 30_000);

    const result = await tickAt(0);

    expect(jobs.steps()).toEqual(["newsletter"]);
    expect(result.newsletter).toEqual(fixtures.newsletter);
    for (const key of FULL_ORDER.slice(1)) {
      expect(slot(result, key)).toEqual({ error: "skipped_time_budget" });
    }
  });

  it("POMINIĘCIE Z BUDŻETU TO NIE AWARIA - log ma `ok:true` i realny czas", async () => {
    slowJob("push", 25_001);

    await tickAt(0);

    expect(lastRun()).toMatchObject({ ok: true, error: null, durationMs: 25_001 });
  });
});

// ===========================================================================
// BILETY Z KODEM QR: WŁASNY TERMIN
// ===========================================================================
describe("bilety z kodem QR mają własny termin (TICKET_CODES_DEADLINE_MS = 18 s)", () => {
  it("dostają termin ABSOLUTNY, 18 s od startu ticku - 7 s zapasu dla jobów po nich", async () => {
    // Jedno zgłoszenie z kolejki bywa grupą do 50 osób. Bez terminu partia po
    // wdrożeniu (zaległe zapisy RSVP, naprawa backfillu 0044) zjadłaby cały
    // budżet 25 s i zagłodziła skan linków, integracje i klub.
    await tickAt(0);

    const deadlineAt = jobs.argsOf("eventTicketCodes")?.[1];
    expect(Number(deadlineAt) - at(0).getTime()).toBe(18_000);
    expect(25_000 - (Number(deadlineAt) - at(0).getTime())).toBe(7_000);
  });
});

// ===========================================================================
// ZAWIADOMIENIA O BILETACH ODWOŁANYCH RAZEM Z GRUPĄ
// ===========================================================================
describe("zawiadomienia o odwołanych biletach (TICKET_REVOCATIONS_DEADLINE_MS = 20 s)", () => {
  it("biegną zaraz po biletach, partia 20, termin ABSOLUTNY 20 s od startu ticku", async () => {
    await tickAt(0);

    expect(orderOf("eventTicketRevocations")).toBe(orderOf("eventTicketCodes") + 1);
    expect(jobs.argsOf("eventTicketRevocations")?.[0]).toBe(20);
    const deadlineAt = jobs.argsOf("eventTicketRevocations")?.[1];
    expect(Number(deadlineAt) - at(0).getTime()).toBe(20_000);
  });

  it("po wyczerpaniu budżetu są pomijane - cron społeczności odbierze partię", async () => {
    slowJob("eventTicketCodes", 25_001);
    const result = await tickAt(3);
    expect(jobs.steps()).not.toContain("eventTicketRevocations");
    expect(result.eventTicketRevocations).toEqual({ error: "skipped_time_budget" });
  });
});

// ===========================================================================
// ZAMIATARKA DZIENNIKA PŁATNOŚCI
// ===========================================================================
describe("zamiatarka dziennika płatności (co 5 minut, termin = okno 8 s, nie dalej niż koniec budżetu ticku minus zapas)", () => {
  it("biegnie PO wysyłkach i PRZED jobami kosztownymi sieciowo", async () => {
    // Zdarzenie, które padło, to klient, który zapłacił i czeka na dostęp -
    // nie może być pomijane jako pierwsze razem ze skanerem linków. Ale mail
    // z linkiem do logowania starzeje się jeszcze szybciej.
    await tickAt(0);

    expect(orderOf("webhookSweep")).toBe(orderOf("eventTicketRevocations") + 1);
    expect(orderOf("webhookSweep")).toBeLessThan(Math.min(...NETWORK_COSTLY.map(orderOf)));
  });

  // KRYTERIUM przeglądu 3.0 i regresji po nim. Termin to chwila, do której
  // zamiatarka ZACZYNA wiersze i na nie czeka: własne okno 8 s od jej startu
  // (zaległość w dzienniku nie zjada czasu jobom sieciowym po niej), ale nie
  // dalej niż koniec budżetu ticku (25 s = timeout pg_net) minus 2 s na zapis
  // przebiegu. Wiersz zaczęty tuż przed terminem dokańcza się „za odpowiedzią"
  // (webhookReplay). Dawny termin „start ticku + 23 s" razem z bramką pełnego
  // budżetu wiersza przepuszczał wiersze tylko w pierwszych ~3 s ticku.
  it("dostaje termin = własne okno 8 s, przycięte do startu ticku + 25 s - 2 s", async () => {
    await tickAt(0);
    expect(jobs.argsOf("webhookSweep")).toEqual([{ deadlineAt: at(0).getTime() + 8_000 }]);

    // Start po 10 s ticku (po zwykłym drenie poczty): okno biegnie od startu
    // zamiatarki - wiersze nadal startują, zamiast czekać na pusty tick.
    jobs.reset();
    slowJob("eventTicketRevocations", 10_000);
    await tickAt(5);
    expect(jobs.argsOf("webhookSweep")).toEqual([{ deadlineAt: at(5).getTime() + 18_000 }]);

    // Start po 20 s ticku: okno przycięte do końca budżetu minus zapas (23 s).
    jobs.reset();
    slowJob("eventTicketRevocations", 20_000);
    await tickAt(10);
    expect(jobs.argsOf("webhookSweep")).toEqual([{ deadlineAt: at(10).getTime() + 23_000 }]);
  });

  it("poza piątą minutą: `skipped_duty_cycle`, bez wywołania", async () => {
    const result = await tickAt(3);

    expect(jobs.steps()).not.toContain("webhookSweep");
    expect(result.webhookSweep).toEqual({ error: "skipped_duty_cycle" });
  });

  it("padnięty odczyt kandydatów (pole `error` w wyniku) jest AWARIĄ w logu przebiegów", async () => {
    // Zamiatarka nie rzuca - zwraca wynik z `error`. Heartbeat ma to policzyć
    // jako awarię, inaczej stojąca zamiatarka wyglądałaby jak pusty dziennik.
    fixtures.webhookSweep.error = "webhook sweep read failed: timeout";
    try {
      await tickAt(0);
      expect(lastRun()).toMatchObject({
        ok: false,
        error: "webhookSweep: webhook sweep read failed: timeout",
      });
    } finally {
      delete fixtures.webhookSweep.error;
    }
  });
});

// ===========================================================================
// PRZEPUSTKI GOOGLE WALLET UNIEWAŻNIONYCH BILETÓW (OPS-14)
// ===========================================================================
describe("dezaktywacja przepustek Google (WALLET_REVOCATIONS_DEADLINE_MS = 22 s)", () => {
  it("biegnie zaraz po zamiatarce dziennika płatności i skanerach S2, z klientem service role, partią 10 i terminem 22 s", async () => {
    await tickAt(0);

    // Między zamiatarką a portfelem stoją tylko skanery S2 (czysto bazowe, I9).
    expect(orderOf("walletPassRevocations")).toBe(orderOf("retentionFlow") + 1);
    expect(orderOf("retentionFlow")).toBe(orderOf("webhookSweep") + 2);
    const [client, options] = jobs.argsOf("walletPassRevocations") ?? [];
    expect(client).toBe(admin);
    expect(options).toEqual({ limit: 10, deadlineAt: at(0).getTime() + 22_000 });
  });

  it("po wyczerpaniu budżetu jest pomijana - kolejka czeka w bazie na następny tick", async () => {
    slowJob("eventTicketCodes", 25_001);
    const result = await tickAt(3);
    expect(jobs.steps()).not.toContain("walletPassRevocations");
    expect(result.walletPassRevocations).toEqual({ error: "skipped_time_budget" });
  });
});

// ===========================================================================
// DREN POCZTY: WŁASNY, KRÓTSZY DEADLINE
// ===========================================================================
describe("dren kolejek pocztowych ma własny budżet (EMAIL_DRAIN_DEADLINE_MS = 10 s)", () => {
  it("dostaje deadline ABSOLUTNY, 10 s od startu ticku, i limit 60 wiadomości", async () => {
    // Bez własnego, wcześniejszego limitu jeden dren po awarii dostawcy
    // (kolejka liczona w tysiącach) zjadłby cały budżet 25 s i zagłodził
    // przypomnienia oraz push - a te są w tym ticku PO nim. Deadline jest
    // absolutny (`startedAt + 10 000`), nie względny, bo dren mierzy go
    // własnym zegarem, nie licznikiem wiadomości.
    await tickAt(0);

    expect(jobs.argsOf("emailQueue")?.[1]).toEqual({
      maxMessages: 60,
      deadlineAt: at(0).getTime() + 10_000,
    });
  });

  it("dren oddaje sterowanie 15 s PRZED końcem budżetu ticku", async () => {
    // Ta asercja nazywa RÓŻNICĘ dwóch stałych, bo to ona jest treścią: 15 s
    // rezerwy zostaje na dziesięć jobów, które idą po drenie. Zrównanie obu
    // deadline'ów (albo podniesienie drenu do 25 s) przeszłoby przez test
    // wyżej, gdyby patrzył tylko na „jakiś" deadline.
    await tickAt(0);

    const opts = jobs.argsOf("emailQueue")?.[1];
    const deadlineAt = (opts as { deadlineAt?: unknown } | undefined)?.deadlineAt;
    expect(typeof deadlineAt).toBe("number");
    // Budżet ticku to 25 000 ms od `startedAt` (dowiedziony w sekcji wyżej
    // przez zachowanie, nie przez odczyt stałej), a dren kończy na 10 000.
    expect(Number(deadlineAt) - at(0).getTime()).toBe(10_000);
    expect(25_000 - (Number(deadlineAt) - at(0).getTime())).toBe(15_000);
  });

  // Spec B.10: zadania uczestnika biegną PRZED drenem i mogą zjeść swoje 6 s.
  // Dren i tak dostaje co najmniej 4 s OD TERAZ - inaczej startowałby
  // z deadline'em w przeszłości i nie wysłał nawet maili, które te zadania
  // właśnie zakolejkowały.
  it("po wolnych zadaniach uczestnika dren dostaje co najmniej 4 s od teraz", async () => {
    slowJob("eventFollowUp", 8_000);

    await tickAt(0);

    expect(jobs.argsOf("emailQueue")?.[1]).toEqual({
      maxMessages: 60,
      deadlineAt: at(0).getTime() + 8_000 + 4_000,
    });
  });

  it("GRANICA: dopóki teraz + 4 s mieści się w 10 s, obowiązuje deadline absolutny", async () => {
    slowJob("eventFollowUp", 6_000);

    await tickAt(0);

    expect(jobs.argsOf("emailQueue")?.[1]).toEqual({
      maxMessages: 60,
      deadlineAt: at(0).getTime() + 10_000,
    });
  });

  it("awaria zadania uczestnika nie zabiera pozostałych ani drenu poczty", async () => {
    jobs.failures.set("eventTicketLifecycle", "lifecycle: brak grantu");

    const result = await tickAt(0);

    expect(result.eventTicketLifecycle).toEqual({ error: "lifecycle: brak grantu" });
    expect(result.eventParticipantReminders).toEqual(fixtures.eventParticipantReminders);
    expect(result.eventFollowUp).toEqual(fixtures.eventFollowUp);
    expect(result.emailQueue).toEqual(fixtures.drain);
    expect(jobs.steps()).toEqual([...FULL_ORDER]);
    expect(lastRun()).toMatchObject({
      ok: false,
      error: "eventTicketLifecycle: lifecycle: brak grantu",
    });
  });

  it("GRANICA DOWODU: honorowanie deadline'u należy do drenu, nie do dyspozytora", async () => {
    // Dyspozytor może wyłącznie PODAĆ budżet - dren jest atrapą, więc nic tu
    // nie dowodzi, że go dotrzyma. Ten test przypina jedyną rzecz, którą
    // dyspozytor kontroluje: że opcje wchodzą razem z klientem, w jednym
    // wywołaniu. Dowód dotrzymania mieszka w teście `drainEmailQueues`.
    await tickAt(0);

    const args = jobs.argsOf("emailQueue");
    expect(args).toHaveLength(2);
    expect(args?.[0]).toBe(admin);
  });
});

// ===========================================================================
// runJobStep: IZOLACJA AWARII
// ===========================================================================
describe("runJobStep: awaria jednego joba nie zabiera pozostałych", () => {
  it("rzut `Error` staje się `{ error: komunikat }`, a tick jedzie dalej", async () => {
    // Obietnica z komentarza :7 („błąd jednego nie blokuje pozostałych") jest
    // tu dowodzona przez LISTĘ WYWOŁAŃ: wszystkie siedemnaście jobów startuje,
    // choć trzeci z nich rzucił.
    jobs.failures.set("push", "web-push: 503 od dostawcy");

    const result = await tickAt(0);

    expect(result.push).toEqual({ error: "web-push: 503 od dostawcy" });
    expect(jobs.steps()).toEqual([...FULL_ORDER]);
    expect(result.emailQueue).toEqual(fixtures.drain);
    expect(result.crmTaskReminders).toBe(fixtures.crmTaskReminders);
    expect(result.clubScheduler).toEqual(CLUB_ROW);
  });

  it("rzut NAPISEM (nie-`Error`) staje się `{ error }` z jego treścią", async () => {
    // `throw "tekst"` w bibliotece zewnętrznej albo w kodzie przepisanym
    // z JS-a nie jest hipotetyczny. Gałąź `String(err)` istnieje właśnie po to,
    // żeby taki rzut nie wyszedł z dyspozytora jako `undefined`.
    jobs.rawFailures.set("eventReminders", "kolejka przypomnień odmówiła");

    const result = await tickAt(0);

    expect(result.eventReminders).toEqual({ error: "kolejka przypomnień odmówiła" });
    expect(jobs.steps()).toEqual([...FULL_ORDER]);
  });

  it("rzut OBIEKTEM daje `[object Object]` - przyczyna ginie i to jest przypięte", async () => {
    // Nie upiększamy tego. `String({})` to jedyna uczciwa rzecz, jaką
    // dyspozytor może zrobić z rzutem, który nie jest `Error`, ale skutek jest
    // taki, że log przebiegów dostaje wpis bez żadnej informacji. Wniosek jest
    // dla MIEJSCA RZUTU (ma rzucać `Error`), nie dla tej gałęzi - a przypięcie
    // sprawia, że ewentualna zmiana na serializację JSON będzie decyzją.
    jobs.rawFailures.set("crmTaskReminders", { code: "42501", table: "crm_tasks" });

    const result = await tickAt(0);

    expect(result.crmTaskReminders).toEqual({ error: "[object Object]" });
    expect(lastRun().error).toBe("crmTaskReminders: [object Object]");
  });

  it('DWIE awarie sklejają się przez `"; "` w kolejności pól wyniku', async () => {
    jobs.failures.set("push", "web-push: 503");
    jobs.rawFailures.set("integrations", "outbox: brak grantu");

    await tickAt(0);

    expect(lastRun()).toMatchObject({
      ok: false,
      error: "push: web-push: 503; integrations: outbox: brak grantu",
    });
  });

  it("pominięcia NIE wchodzą do sklejonej przyczyny", async () => {
    // Minuta 3 pomija siedem jobów z cyklu pracy, a push rzuca. W logu ma być
    // JEDNA przyczyna - inaczej każdy zwykły tick wyglądałby jak katastrofa
    // z siedmioma błędami i nikt by nie odróżnił awarii od rytmu.
    jobs.failures.set("push", "web-push: 503");

    await tickAt(3);

    expect(lastRun()).toMatchObject({ ok: false, error: "push: web-push: 503" });
  });
});

// ===========================================================================
// HARMONOGRAM KLUBÓW: RPC club_scheduler_tick
// ===========================================================================
describe("harmonogram klubów: jeden RPC, sześć liczników", () => {
  it("woła `club_scheduler_tick` BEZ argumentów i przepisuje wszystkie liczniki", async () => {
    // Nazwa funkcji jest kontraktem: pomyłka w niej nie zapala `tsc` w żadnym
    // czytelnym miejscu, a skutkiem jest cicho stojący harmonogram klubów
    // (grupy się nie otwierają, kadencje ról nie wygasają).
    const result = await tickAt(0);

    const call = rpc.lastCall("club_scheduler_tick");
    expect(call?.args).toBeUndefined();
    expect(result.clubScheduler).toEqual(CLUB_ROW);
  });

  it("normalizuje liczniki: napisy, `null` i BRAK klucza dają liczby", async () => {
    // `n()` istnieje, bo `jsonb` z RPC nie gwarantuje typu: PostgREST potrafi
    // oddać `numeric` jako napis, a nowy licznik dołożony w migracji nie
    // istnieje w starszym wierszu. Bez normalizacji panel admina pokazywałby
    // `"3"` obok `3` albo `undefined` w miejscu zera.
    clubTick = ok({
      groups_opened: 2,
      groups_closed: "3",
      roles_expired: null,
      threads_dormant: 5,
      hotness_refreshed: 6,
    });

    const result = await tickAt(0);

    expect(result.clubScheduler).toEqual({
      groups_opened: 2,
      groups_closed: 3,
      roles_expired: 0,
      // Klucza NIE BYŁO w wierszu - `Number(undefined ?? 0)` daje 0, nie NaN.
      invitations_expired: 0,
      threads_dormant: 5,
      hotness_refreshed: 6,
    });
  });

  it("pusty wynik RPC (`data: null`) daje sześć zer, nie `undefined`", async () => {
    // `data ?? {}` jest jedyną rzeczą, która stoi między pustą zwrotką funkcji
    // a szóstką `undefined` w logu przebiegów.
    clubTick = ok(null);

    const result = await tickAt(0);

    expect(result.clubScheduler).toEqual({
      groups_opened: 0,
      groups_closed: 0,
      roles_expired: 0,
      invitations_expired: 0,
      threads_dormant: 0,
      hotness_refreshed: 0,
    });
  });

  it("licznik NIELICZBOWY przechodzi jako NaN - granica normalizacji", async () => {
    // Przypięte, nie naprawiane: `Number("kilka")` to NaN, a NaN w `jsonb`
    // serializuje się do `null`. Źródłem takiego wiersza może być tylko własna
    // funkcja SECURITY DEFINER, więc wniosek jest dla niej - ale gdyby ktoś
    // dołożył tu `Number.isFinite`, ten test się zapali i wymusi rozmowę.
    clubTick = ok({ ...CLUB_ROW, threads_dormant: "kilka" });

    const result = await tickAt(0);

    expect(result.clubScheduler).toEqual({ ...CLUB_ROW, threads_dormant: NaN });
  });

  it("odmowa bazy jest łapana jako `{ error }` i NIE zabija ticku", async () => {
    // `if (error) throw error` rzuca `PostgrestError`, który DZIEDZICZY po
    // `Error`, więc do logu dojeżdża komunikat, a nie `[object Object]`.
    clubTick = fail("permission denied for function club_scheduler_tick", "42501");

    const result = await tickAt(0);

    expect(result.clubScheduler).toEqual({
      error: "permission denied for function club_scheduler_tick",
    });
    expect(result.push).toEqual(fixtures.push);
    expect(lastRun()).toMatchObject({
      ok: false,
      error: "clubScheduler: permission denied for function club_scheduler_tick",
    });
  });

  it("bramka 5 minut jest PRZED wywołaniem RPC - minuta 3 nie rusza bazy", async () => {
    await tickAt(3);

    expect(rpc.names()).toEqual([]);
  });
});

// ===========================================================================
// HEARTBEAT: public.job_runner_runs
// ===========================================================================
describe("heartbeat: każdy tick zostawia wpis w logu przebiegów", () => {
  it('czysty tick: `ok:true`, `error:null`, `job:"all"`, źródło `external`', async () => {
    // `external` jest domyślne, gdy meta jest pusta - dokładnie jak
    // normalizacja w `record_job_run()`. Wywołanie jednoargumentowe, żeby
    // domyślna wartość parametru była naprawdę wykonana.
    await tickAt(0);

    expect(scheduler.runs).toHaveLength(1);
    expect(lastRun()).toMatchObject({
      source: "external",
      job: "all",
      ok: true,
      error: null,
      tenantId: null,
      actorId: null,
    });
  });

  it("wpis niesie DOKŁADNIE ten obiekt wyniku, który dostał wołający", async () => {
    // `toBe`: log i odpowiedź HTTP muszą być tą samą prawdą. Kopia „prawie
    // taka sama" (np. bez pól pominiętych) sprawiłaby, że panel admina
    // pokazuje coś innego niż zwróciła trasa - i nie dałoby się tego wykryć.
    const result = await tickAt(0);

    expect(lastRun().result).toBe(result);
  });

  it("`recordJobRun` dostaje klienta Z ZEWNĄTRZ - nie tworzy własnego", async () => {
    // Drugi argument jest tu jedyną obroną przed sytuacją, w której log
    // przebiegów montuje sobie osobnego klienta (własne env, własny pool,
    // własny tryb awarii) w kodzie wołanym co minutę.
    await tickAt(0);

    expect(scheduler.clients).toHaveLength(1);
    expect(scheduler.clients[0]).toBe(admin);
  });

  it("źródło i ślad audytowy ręcznego ticku przechodzą z meta bez zmian", async () => {
    // Tick z panelu admina musi być odróżnialny od crona bazy, bo inaczej
    // panel „widzi żywy harmonogram" po tym, że operator sam kliknął przycisk.
    await tickAt(0, {
      source: "admin",
      tenantId: "11111111-1111-4111-8111-111111111111",
      actorId: "22222222-2222-4222-8222-222222222222",
    });

    expect(lastRun()).toMatchObject({
      source: "admin",
      job: "all",
      tenantId: "11111111-1111-4111-8111-111111111111",
      actorId: "22222222-2222-4222-8222-222222222222",
    });
  });

  it("meta bez źródła spada do `external`, a `null`-e w meta nie znikają", async () => {
    await tickAt(0, { tenantId: null, actorId: null });

    expect(lastRun()).toMatchObject({ source: "external", tenantId: null, actorId: null });
  });

  it("tick z awarią też trafia do logu - z `ok:false` i przyczyną", async () => {
    // To jest cel całego heartbeatu: pg_net jest fire-and-forget, więc bez
    // tego wpisu awaria jednego kanału jest niewidzialna, a awaria całego
    // harmonogramu wygląda identycznie jak pusta kolejka.
    jobs.failures.set("semanticIndex", "embeddings: 429 rate limit");

    await tickAt(0);

    expect(scheduler.runs).toHaveLength(1);
    expect(lastRun()).toMatchObject({
      ok: false,
      error: "semanticIndex: embeddings: 429 rate limit",
    });
  });

  it("awaria joba NIE przerywa ticku ani nie wycieka do wołającego", async () => {
    // `runJobsTick` nigdy nie rzuca: trasa publiczna ma oddać 200 z wynikiem
    // per job, a nie 500, przez które cron uznałby całą minutę za straconą.
    jobs.failures.set("newsletter", "resend: 401");
    jobs.rawFailures.set("linkCheck", "fetch failed");

    const result = await tickAt(0);

    expect(jobError(result.newsletter)).toBe("resend: 401");
    expect(jobError(result.linkCheck)).toBe("fetch failed");
    expect(result.emailQueue).toEqual(fixtures.drain);
  });

  it("`durationMs` mierzy czas ticku, a nie sumę deklarowanych budżetów", async () => {
    slowJob("integrations", 1_234);

    await tickAt(0);

    expect(lastRun().durationMs).toBe(1_234);
  });
});

// ===========================================================================
// ZAREJESTROWANE DEFEKTY
// ===========================================================================
describe("D1: bramki cyklu pracy używają czasu rozpoczęcia ticku", () => {
  it("kontrola dodatnia: bez przesunięcia zegara cała czwórka 5-minutowa decyduje ZGODNIE", () => {
    return tickAt(5).then((result) => {
      const skips = FIVE_MINUTE_JOBS.filter(
        (key) => jobError(slot(result, key)) === "skipped_duty_cycle",
      );
      expect(skips).toEqual([]);
    });
  });

  it("tick przekraczający minutę zachowuje wspólne okno", async () => {
    vi.setSystemTime(at(5, 59, 500));
    slowJob("digestDaily", 1_000);

    const result = await runJobsTick(admin);

    const skips = FIVE_MINUTE_JOBS.filter(
      (key) => jobError(slot(result, key)) === "skipped_duty_cycle",
    );
    expect(skips.length === 0 || skips.length === FIVE_MINUTE_JOBS.length).toBe(true);
  });

  it("digesty, indeks i kluby nie tracą okna przy przekroczeniu minuty", async () => {
    vi.setSystemTime(at(5, 59, 500));
    slowJob("digestDaily", 1_000);

    const result = await runJobsTick(admin);

    expect(jobError(result.digestDaily)).toBeNull();
    expect(jobError(result.digestWeekly)).toBeNull();
    expect(jobError(result.semanticIndex)).toBeNull();
    expect(jobError(result.clubScheduler)).toBeNull();
  });
});

describe("D2: błąd zapisu heartbeatu nie unieważnia wykonanej pracy", () => {
  it("kontrola dodatnia: przy sprawnym zapisie tick zwraca wynik", async () => {
    const result = await tickAt(0);

    expect(result.push).toEqual(fixtures.push);
  });

  it("rzut z recordJobRun zachowuje wynik wykonanej pracy", async () => {
    scheduler.failure = "record_job_run: connection reset";

    await expect(tickAt(0)).resolves.toMatchObject({ push: fixtures.push });
  });

  it("mimo błędu logu wszystkie zadania mają wynik", async () => {
    scheduler.failure = "record_job_run: connection reset";

    await expect(tickAt(0)).resolves.toMatchObject({ push: fixtures.push });
    expect(jobs.steps()).toEqual([...FULL_ORDER]);
  });
});

// ===========================================================================
// RETENCJA DANYCH (I9c-X2): jedno zadanie dzienne w oknie nocnym
// ===========================================================================
describe("retencja danych: okno nocne 02:07-02:57 UTC co 10 minut", () => {
  /** Chwila w oknie nocnym (godzina 2 UTC) - inne bramki jak w minucie `minute`. */
  function nightAt(minute: number): Date {
    return new Date(Date.UTC(2026, 8, 4, 2, minute, 0, 0));
  }

  it("bramka: tylko godzina 2 UTC i minuty 7, 17 … 57", () => {
    expect(isDataRetentionWindow(nightAt(7))).toBe(true);
    expect(isDataRetentionWindow(nightAt(57))).toBe(true);
    expect(isDataRetentionWindow(nightAt(0))).toBe(false);
    expect(isDataRetentionWindow(nightAt(8))).toBe(false);
    expect(isDataRetentionWindow(at(7))).toBe(false);
  });

  it("poza oknem: RPC nie jest wołane, wynik to zaplanowane pominięcie (nie awaria)", async () => {
    const result = await tickAt(7);

    expect(rpc.callsFor("data_retention_run")).toHaveLength(0);
    expect(result.dataRetention).toEqual({ error: "skipped_duty_cycle" });
    expect(lastRun()).toMatchObject({ ok: true, error: null });
  });

  it("w oknie: jedno wywołanie z partią z katalogu, OSTATNIE w ticku, wynik znormalizowany", async () => {
    rpc.setData("data_retention_run", { tenants: 3, more: true, batch_limit: 5000 });
    vi.setSystemTime(nightAt(7));

    const result = await runJobsTick(admin);

    expect(rpc.callsFor("data_retention_run")).toHaveLength(1);
    expect(rpc.lastCall("data_retention_run")?.args).toEqual({ p_limit: 5000 });
    expect(rpc.names().at(-1)).toBe("data_retention_run");
    expect(result.dataRetention).toEqual({ tenants: 3, more: true });
  });

  it("baza bez migracji (PGRST202): `migration_pending`, nie błąd przebiegu", async () => {
    rpc.setError("data_retention_run", "Could not find the function", "PGRST202");
    vi.setSystemTime(nightAt(17));

    const result = await runJobsTick(admin);

    expect(result.dataRetention).toEqual({ tenants: 0, more: false, skipped: "migration_pending" });
    expect(lastRun()).toMatchObject({ ok: true });
  });

  it("inny błąd bazy: wynik `{ error }` i przebieg zgłoszony jako awaria", async () => {
    rpc.setError("data_retention_run", "statement timeout", "57014");
    vi.setSystemTime(nightAt(27));

    const result = await runJobsTick(admin);

    expect(jobError(result.dataRetention)).toBe("statement timeout");
    expect(lastRun().ok).toBe(false);
  });
});

// ===========================================================================
// WYGASZANIE NEWSLETTERA (I9d-Y1): prośby o potwierdzenie w oknie dziennym
// ===========================================================================
describe("wygaszanie newslettera: prośby w oknie dziennym (minuta 9)", () => {
  it("poza minutą 9: krok nie rusza, wynik to zaplanowane pominięcie", async () => {
    const result = await tickAt(7);

    expect(jobs.steps()).not.toContain("newsletterSunset");
    expect(result.newsletterSunset).toEqual({ error: "skipped_duty_cycle" });
  });

  it("w oknie (10:09 UTC = 12:09 w Polsce): ten sam klient, termin 4 s, ZA jobami sieciowymi", async () => {
    const result = await tickAt(9);

    expect(result.newsletterSunset).toEqual(fixtures.newsletterSunset);
    const [client, options] = jobs.argsOf("newsletterSunset") ?? [];
    expect(client).toBe(admin);
    expect(options).toEqual({ deadlineAt: at(9).getTime() + 4_000 });
    expect(jobs.steps().at(-1)).toBe("newsletterSunset");
    expect(lastRun()).toMatchObject({ ok: true, error: null });
  });

  it("noc (22:09 UTC): poza oknem dziennym czasu polskiego", async () => {
    vi.setSystemTime(new Date(Date.UTC(2026, 8, 4, 22, 9, 0, 0)));

    const result = await runJobsTick(admin);

    expect(result.newsletterSunset).toEqual({ error: "skipped_duty_cycle" });
  });

  it("błąd kroku: `{ error }` i przebieg zgłoszony jako awaria", async () => {
    jobs.failures.set("newsletterSunset", "newsletter sunset claim: [0].lang - oczekiwano pl|en");

    const result = await tickAt(9);

    expect(jobError(result.newsletterSunset)).toContain("newsletter sunset claim");
    expect(lastRun().ok).toBe(false);
  });
});

// ===========================================================================
// PROŚBY O ZGODĘ NA POMIAR (I9d-Y2): jednorazowy mail z panelu newslettera;
// I9d-Y2b: prośba po zapisie bez double opt-in (`origin: "signup"`) - bez
// okna dziennego, więc poza oknem krok rusza WYŁĄCZNIE dla takich próśb.
// ===========================================================================
describe("prośby o zgodę na pomiar: okno dzienne (minuta 4)", () => {
  it("poza minutą 4: krok nie rusza, wynik to zaplanowane pominięcie", async () => {
    const result = await tickAt(7);

    expect(jobs.steps()).not.toContain("newsletterMeasurement");
    expect(result.newsletterMeasurement).toEqual({ error: "skipped_duty_cycle" });
  });

  it("w oknie (10:04 UTC = 12:04 w Polsce): ten sam klient, termin 4 s, ZA jobami sieciowymi", async () => {
    const result = await tickAt(4);

    expect(result.newsletterMeasurement).toEqual(fixtures.newsletterMeasurement);
    const [client, options] = jobs.argsOf("newsletterMeasurement") ?? [];
    expect(client).toBe(admin);
    expect(options).toEqual({ deadlineAt: at(4).getTime() + 4_000 });
    expect(jobs.steps().at(-1)).toBe("newsletterMeasurement");
    // Inna minuta niż prośby wygaszania - oba kroki nigdy w jednym ticku.
    expect(jobs.steps()).not.toContain("newsletterSunset");
    expect(lastRun()).toMatchObject({ ok: true, error: null });
  });

  it("minuta 9 (prośby wygaszania): krok pomiaru nie rusza", async () => {
    const result = await tickAt(9);

    expect(jobs.steps()).not.toContain("newsletterMeasurement");
    expect(result.newsletterMeasurement).toEqual({ error: "skipped_duty_cycle" });
  });

  it("noc (22:04 UTC): poza oknem dziennym - WYŁĄCZNIE prośby po zapisie (`origin: signup`)", async () => {
    const night = new Date(Date.UTC(2026, 8, 4, 22, 4, 0, 0));
    vi.setSystemTime(night);

    const result = await runJobsTick(admin);

    expect(result.newsletterMeasurement).toEqual(fixtures.newsletterMeasurement);
    const [client, options] = jobs.argsOf("newsletterMeasurement") ?? [];
    expect(client).toBe(admin);
    expect(options).toEqual({ origin: "signup", deadlineAt: night.getTime() + 4_000 });
  });

  it("noc poza minutą 4 (22:07 UTC): krok nie rusza", async () => {
    vi.setSystemTime(new Date(Date.UTC(2026, 8, 4, 22, 7, 0, 0)));

    const result = await runJobsTick(admin);

    expect(jobs.steps()).not.toContain("newsletterMeasurement");
    expect(result.newsletterMeasurement).toEqual({ error: "skipped_duty_cycle" });
  });

  it("błąd kroku: `{ error }` i przebieg zgłoszony jako awaria", async () => {
    jobs.failures.set(
      "newsletterMeasurement",
      "newsletter measurement claim: [0].lang - oczekiwano pl|en",
    );

    const result = await tickAt(4);

    expect(jobError(result.newsletterMeasurement)).toContain("newsletter measurement claim");
    expect(lastRun().ok).toBe(false);
  });
});

// ===========================================================================
// SILNIK ŚCIEŻEK (S5, Z-S5-03): co tick, przed drenem poczty, termin 3 s
// ===========================================================================
describe("silnik ścieżek: krok `journeys` przed drenem poczty (SPEC §4.6)", () => {
  const ENGINE_COUNTS = fixtures.journeys;

  afterEach(() => {
    fixtures.journeys = ENGINE_COUNTS;
  });

  it("biegnie zaraz po zadaniach uczestnika i tuż PRZED drenem - także w minucie bez bramek", async () => {
    // Maile, które runner zakolejkuje, dren ma wysłać w TYM SAMYM ticku -
    // krok po drenie przesuwałby każdy mail ścieżki o minutę.
    await tickAt(3);

    expect(orderOf("journeys")).toBe(orderOf("eventFollowUp") + 1);
    expect(orderOf("emailQueue")).toBe(orderOf("journeys") + 1);
  });

  it("dostaje klienta service role, termin 3 s od startu KROKU i limity 200/50", async () => {
    await tickAt(0);

    expect(jobs.argsOf("journeys")).toEqual([
      admin,
      { deadlineAt: at(0).getTime() + 3_000, ingestLimit: 200, claimLimit: 50 },
    ]);
    expect(jobs.argsOf("journeys")?.[0]).toBe(admin);

    // Po wolnych zadaniach uczestnika termin liczy się od startu kroku, nie
    // od startu ticku - inaczej runner startowałby z terminem w przeszłości.
    jobs.reset();
    slowJob("eventFollowUp", 8_000);
    await tickAt(0);
    expect(jobs.argsOf("journeys")?.[1]).toMatchObject({
      deadlineAt: at(0).getTime() + 8_000 + 3_000,
    });
  });

  it("wolny krok ścieżek nie zabiera drenowi minimum 4 s od teraz", async () => {
    slowJob("journeys", 7_000);

    await tickAt(0);

    expect(jobs.argsOf("emailQueue")?.[1]).toEqual({
      maxMessages: 60,
      deadlineAt: at(0).getTime() + 7_000 + 4_000,
    });
  });

  it("wyłącznik awaryjny (`disabled`) to zaplanowane pominięcie `kill_switch`, nie awaria", async () => {
    // Bez mapowania wyłącznik zapalałby `ok:false` co minutę i serię porażek
    // w panelu - operator uczyłby się ignorować alarm w trakcie incydentu.
    fixtures.journeys = { error: "disabled" };

    const result = await tickAt(3);

    expect(result.journeys).toEqual({ skipped: "kill_switch" });
    expect(result.emailQueue).toEqual(fixtures.drain);
    expect(lastRun()).toMatchObject({ ok: true, error: null });
  });

  it("baza bez migracji silnika: `migration_pending` z runnera przechodzi bez zmian i nie jest awarią", async () => {
    fixtures.journeys = { ...ENGINE_COUNTS, skipped: "migration_pending" } as never;

    const result = await tickAt(3);

    expect(result.journeys).toMatchObject({ skipped: "migration_pending" });
    expect(lastRun()).toMatchObject({ ok: true });
  });

  it("rzut z runnera (render, kolejka) jest `{ error }`, a dren i reszta ticku jadą dalej", async () => {
    jobs.failures.set("journeys", "journeys: render crashed");

    const result = await tickAt(0);

    expect(result.journeys).toEqual({ error: "journeys: render crashed" });
    expect(result.emailQueue).toEqual(fixtures.drain);
    expect(jobs.steps()).toEqual([...FULL_ORDER]);
    expect(lastRun()).toMatchObject({ ok: false, error: "journeys: journeys: render crashed" });
  });

  it("budżet wyczerpany przed krokiem: runner nie jest wołany", async () => {
    slowJob("eventFollowUp", 25_001);

    const result = await tickAt(3);

    expect(jobs.steps()).not.toContain("journeys");
    expect(result.journeys).toEqual({ error: "skipped_time_budget" });
  });
});

// ===========================================================================
// SKANERY S2: cykl życia przychodu i przepływ anulowania (co 5 minut)
// ===========================================================================
describe("skanery S2: literał RPC co 5 minut, przed jobami sieciowymi", () => {
  it("minuta 0: oba skanery BEZ argumentów, zaraz po zamiatarce płatności, liczniki znormalizowane", async () => {
    sqlReplies.run_revenue_lifecycle_scanner = ok({
      trial_ending: "2",
      expired: null,
      dunning_lost: 3,
    });

    const result = await tickAt(0);

    expect(rpc.lastCall("run_revenue_lifecycle_scanner")?.args).toBeUndefined();
    expect(rpc.lastCall("run_retention_flow_scanner")?.args).toBeUndefined();
    expect(orderOf("revenueLifecycle")).toBe(orderOf("webhookSweep") + 1);
    expect(orderOf("retentionFlow")).toBe(orderOf("revenueLifecycle") + 1);
    expect(orderOf("retentionFlow")).toBeLessThan(Math.min(...NETWORK_COSTLY.map(orderOf)));
    // Napis, `null` i BRAK klucza dają liczby - log przebiegów bez `undefined`.
    expect(result.revenueLifecycle).toEqual({
      trialEnding: 2,
      expired: 0,
      dunningLost: 3,
      snapshots: 0,
    });
    expect(result.retentionFlow).toEqual({ abandoned: 5 });
  });

  it("minuta 3: bramka PRZED wywołaniem - baza nietknięta, wynik to zaplanowane pominięcie", async () => {
    const result = await tickAt(3);

    expect(rpc.callsFor("run_revenue_lifecycle_scanner")).toHaveLength(0);
    expect(rpc.callsFor("run_retention_flow_scanner")).toHaveLength(0);
    expect(result.revenueLifecycle).toEqual({ error: "skipped_duty_cycle" });
    expect(result.retentionFlow).toEqual({ error: "skipped_duty_cycle" });
  });

  it("baza bez migracji S2 (PGRST202 / 42883): `migration_pending` z zerami, przebieg `ok`", async () => {
    sqlReplies.run_revenue_lifecycle_scanner = fail("Could not find the function", "PGRST202");
    sqlReplies.run_retention_flow_scanner = fail("function does not exist", "42883");

    const result = await tickAt(5);

    expect(result.revenueLifecycle).toEqual({
      trialEnding: 0,
      expired: 0,
      dunningLost: 0,
      snapshots: 0,
      skipped: "migration_pending",
    });
    expect(result.retentionFlow).toEqual({ abandoned: 0, skipped: "migration_pending" });
    expect(lastRun()).toMatchObject({ ok: true, error: null });
  });

  it("inny błąd bazy: `{ error }`, awaria w logu - i drugi skaner biegnie mimo to", async () => {
    sqlReplies.run_revenue_lifecycle_scanner = fail("permission denied", "42501");

    const result = await tickAt(5);

    expect(result.revenueLifecycle).toEqual({ error: "permission denied" });
    expect(result.retentionFlow).toEqual({ abandoned: 5 });
    expect(lastRun()).toMatchObject({ ok: false, error: "revenueLifecycle: permission denied" });
  });
});

// ===========================================================================
// ROLLUP STATYSTYK ŚCIEŻEK: co godzinę w wolnej minucie
// ===========================================================================
describe("rollup statystyk ścieżek: co godzinę w minucie 13", () => {
  it("bramka: wolny pas - nie wielokrotność 5 i nie minuta okien newslettera/retencji", () => {
    expect(JOURNEYS_ROLLUP_MINUTE).toBe(13);
    expect(JOURNEYS_ROLLUP_MINUTE % 5).not.toBe(0);
    expect([4, 7, 9]).not.toContain(JOURNEYS_ROLLUP_MINUTE % 10);
    expect(isJourneysRollupMinute(at(13))).toBe(true);
    expect(isJourneysRollupMinute(new Date(Date.UTC(2026, 8, 4, 23, 13)))).toBe(true);
    expect(isJourneysRollupMinute(at(0))).toBe(false);
    expect(isJourneysRollupMinute(at(14))).toBe(false);
  });

  it("minuta 13: jedno wywołanie BEZ argumentów, ostatni krok ticku, wynik = wiersze upsertu", async () => {
    const result = await tickAt(13);

    expect(rpc.callsFor("journey_rollup_daily")).toHaveLength(1);
    expect(rpc.lastCall("journey_rollup_daily")?.args).toBeUndefined();
    expect(jobs.steps().at(-1)).toBe("journeysRollup");
    expect(result.journeysRollup).toEqual({ rows: 42 });
    expect(result.journeysPurge).toEqual({ error: "skipped_duty_cycle" });
    expect(lastRun()).toMatchObject({ ok: true, error: null });
  });

  it("minuta 0 (tłok wszystkich bramek): rollup nie rusza", async () => {
    const result = await tickAt(0);

    expect(rpc.callsFor("journey_rollup_daily")).toHaveLength(0);
    expect(result.journeysRollup).toEqual({ error: "skipped_duty_cycle" });
  });

  it("baza bez funkcji: `migration_pending`; timeout: awaria w logu", async () => {
    sqlReplies.journey_rollup_daily = fail("Could not find the function", "PGRST202");
    const pending = await tickAt(13);
    expect(pending.journeysRollup).toEqual({ rows: 0, skipped: "migration_pending" });
    expect(lastRun().ok).toBe(true);

    sqlReplies.journey_rollup_daily = fail("canceling statement due to statement timeout", "57014");
    const failed = await tickAt(13);
    expect(jobError(failed.journeysRollup)).toBe("canceling statement due to statement timeout");
    expect(lastRun().ok).toBe(false);
  });
});

// ===========================================================================
// SPRZĄTANIE SKRZYNKI ZDARZEŃ ŚCIEŻEK: raz na dobę, 03:11 UTC, 30 dni
// ===========================================================================
describe("sprzątanie skrzynki ścieżek: raz na dobę o 03:11 UTC", () => {
  function purgeAt(hour: number, minute: number): Date {
    return new Date(Date.UTC(2026, 8, 4, hour, minute, 0, 0));
  }

  it("bramka: JEDNA minuta na dobę, po retencji (2 UTC) i przed czyszczeniami pg_cron (03:20+)", () => {
    expect(JOURNEYS_PURGE_AT_UTC).toEqual({ hour: 3, minute: 11 });
    expect(isJourneysPurgeMinute(purgeAt(3, 11))).toBe(true);
    expect(isJourneysPurgeMinute(purgeAt(3, 12))).toBe(false);
    expect(isJourneysPurgeMinute(purgeAt(10, 11))).toBe(false);
    expect(isJourneysPurgeMinute(purgeAt(2, 11))).toBe(false);
    let perDay = 0;
    for (let minute = 0; minute < 24 * 60; minute += 1) {
      if (isJourneysPurgeMinute(purgeAt(Math.floor(minute / 60), minute % 60))) perDay += 1;
    }
    expect(perDay).toBe(1);
  });

  it("okres = literał karty retencji i rejestru czynności (30 dni), harmonogram karty = jobs-tick", () => {
    const item = DATA_RETENTION_EXISTING.find((entry) => entry.key === "journey_inbox");
    expect(item?.mechanism).toBe("journey_purge");
    expect(item?.periodLiteral).toBe(`interval '${JOURNEY_INBOX_RETENTION}'`);
    // Karta „Retencja danych" przestaje pokazywać „Harmonogram w przygotowaniu".
    expect(item?.schedule).toBe("jobs_tick");
  });

  it("03:11 UTC: `journey_purge` z `p_older_than: '30 days'`, ostatni krok, liczniki znormalizowane", async () => {
    sqlReplies.journey_purge = ok({ inbox: "7" });
    vi.setSystemTime(purgeAt(3, 11));

    const result = await runJobsTick(admin);

    expect(rpc.callsFor("journey_purge")).toHaveLength(1);
    expect(rpc.lastCall("journey_purge")?.args).toEqual({ p_older_than: "30 days" });
    expect(jobs.steps().at(-1)).toBe("journeysPurge");
    expect(result.journeysPurge).toEqual({ inbox: 7, errors: 0 });
    expect(result.journeysRollup).toEqual({ error: "skipped_duty_cycle" });
  });

  it("poza 03:11: nie rusza; błąd bazy w oknie = awaria w logu", async () => {
    const outside = await tickAt(11);
    expect(rpc.callsFor("journey_purge")).toHaveLength(0);
    expect(outside.journeysPurge).toEqual({ error: "skipped_duty_cycle" });

    sqlReplies.journey_purge = fail("permission denied for function journey_purge", "42501");
    vi.setSystemTime(purgeAt(3, 11));
    const failed = await runJobsTick(admin);
    expect(jobError(failed.journeysPurge)).toBe("permission denied for function journey_purge");
    expect(lastRun()).toMatchObject({
      ok: false,
      error: "journeysPurge: permission denied for function journey_purge",
    });
  });
});
