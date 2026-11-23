import * as React from "react";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

// F04 (2026-09-20): `@react-email/render` i szablon `TxEmail` (przez
// `nes-layout` ciągnie `@react-email/components`) były importowane STATYCZNIE.
// Ten moduł ma ~15 importerów w grafie serwera (webhooki płatności, funkcje
// serwerowe klubów i wydarzeń, dren kolejki), więc Rollup hoistował React Email
// do ich wspólnego przodka i KAŻDY izolat Workera ewaluował go przy starcie -
// również obsługując żądanie, które żadnego maila nie wysyła. Renderowanie
// dzieje się w JEDNYM miejscu (`sendTxEmail`) i tam obie krawędzie są teraz
// dynamiczne. `enqueueRawEmail` dostaje gotowy HTML, więc React Email nie jest
// mu potrzebny w ogóle.
import type { TxDetail } from "@/lib/email-templates/transactional";
import { txSubject, type TxEmailType } from "@/lib/email-templates/tx-copy";
import type { EmailLang } from "@/lib/email-templates/nes-layout";
// `uiLocale` to jedyne miejsce, w ktorym jezyk zamienia sie na znacznik BCP-47.
// Maile mialy wlasna kopie tej decyzji - ta sama para "pl-PL"/"en-GB", ale
// osobna, wiec zmiana konwencji (np. na en-IE) rozjechalaby maile ze stroną.
// Modul `lib/i18n/format` jest czysty (samo `Intl`), wiec wolno go uzyc na serwerze.
import { uiLocale } from "@/lib/i18n/format";
import { resolveRecipientName } from "@/lib/email/recipient-name.server";
import { txBody, type TxBodyVars } from "@/lib/email-templates/tx-body";
import { loadTxOverrideFor } from "@/lib/email/txOverrides.server";
import { ensureUnsubscribeToken } from "@/lib/email/unsubscribeToken.server";
import { resolvedField } from "@/lib/email/txOverrides";
import { checkSendAllowed } from "@/lib/email/suppression.server";
import { deterministicMessageId } from "@/lib/email/messageId";
import {
  emailCategoryForLabel,
  suppressionSkipReason,
  txEmailCategory,
  type EmailCategory,
} from "@/lib/email/suppressionPolicy";

const SITE_NAME = "New European Strategies";
const SITE_URL = "https://neweuropeanstrategies.com";
const SENDER_DOMAIN = "notify.mail.neweuropeanstrategies.com";
// Domena widoczna w polu From. MUSI należeć do zweryfikowanej strefy poczty
// (`mail.neweuropeanstrategies.com` jest delegowana), inaczej dostawca odrzuca
// wysyłkę: "domain is not verified". Root `neweuropeanstrategies.com` nie jest
// zweryfikowany jako nadawca - taka wartość wrzucała każdy mail aplikacji do DLQ.
const FROM_DOMAIN = SENDER_DOMAIN;
const QUEUE = "transactional_emails";

/**
 * Nazwa kolumny najemcy podana jako `string`, a nie literał.
 *
 * PO CO W OGÓLE ZAPISUJEMY NAJEMCĘ. Raport poczty systemowej filtruje dziennik
 * RÓWNOŚCIOWO po `tenant_id` (`fetchSystemEmailReport`), a wiersz bez najemcy
 * nie należy do nikogo - jest niewidoczny dla operatora KAŻDEJ organizacji.
 * Gdyby producenci nadal wstawiali wiersze bez tej kolumny, panel pokazywałby
 * wyłącznie zamrożoną historię sprzed migracji 20260913101000: pending, sent,
 * failed i suppressed powstałe po wdrożeniu znikałyby po cichu. Diagnostyka
 * poczty zniknęłaby dokładnie w dniu, w którym zaczyna być potrzebna.
 *
 * KTÓREGO NAJEMCĘ. Tego, w którego kontekście podjęto decyzję o wysyłce -
 * `gate.tenantId` z bramy listy wykluczeń. To ten sam najemca, który jedzie
 * w ładunku kolejki (`tenant_id`) i w tagu u dostawcy (`tags.tenant`), więc
 * wiersz dziennika, wiadomość w kolejce i zdarzenie zwrotne od dostawcy opisują
 * JEDNĄ organizację. Wybranie tu czegokolwiek innego rozjechałoby te trzy ślady.
 *
 * DLACZEGO `string`, A NIE LITERAŁ. Kolumna wchodzi migracją 20260913101000,
 * a `src/integrations/supabase/types.ts` jest GENEROWANY z bazy - do najbliższej
 * regeneracji jej tam nie ma. Stała typu `string` wystarcza dla `.eq()`, które
 * i tak przyjmuje nazwę kolumny jako tekst (tak używa jej `system-log.server.ts`).
 *
 * W ŁADUNKU `insert` TO NIE WYSTARCZA i trzeba `as never`: klucz wyliczany nie
 * omija kontroli nadmiarowych właściwości, bo `insert` sprawdza CAŁY kształt
 * obiektu wobec wygenerowanego typu wiersza. `as never` jest tu idiomem repo
 * (ten sam zapis w `newsletter-admin.functions.ts`), a `check:stale-never-casts`
 * dopilnuje, żeby rzutowanie zniknęło: bramka zapala się, gdy rzutowana nazwa
 * JEST już w wygenerowanych typach, czyli przy pierwszej regeneracji po tej
 * migracji. Stała i rzutowania znikają wtedy razem.
 */
const TENANT_COLUMN: string = "tenant_id";

export interface TxSendInput {
  type: TxEmailType;
  to: string;
  lang?: EmailLang;
  /** Nazwa planu / tytuł wydarzenia - trafia do tematu wiadomości. */
  subjectName?: string | null;
  details?: TxDetail[];
  ctaPath?: string;
  /**
   * Bezwzględny adres CTA (np. jednorazowy link do portalu operatora płatności).
   * Ma pierwszeństwo przed `ctaPath`, bo prowadzi poza domenę serwisu.
   */
  ctaUrl?: string;
  ctaLabel?: string;
  extra?: string | null;
  /**
   * Akapit wstępu narzucony przez wywołującego - używany, gdy treść zależy od
   * kontekstu odbiorcy (np. zakres dostępu w zaproszeniu). Ustawienia z panelu
   * (`overrides`) mają pierwszeństwo, słownik `tx-body` jest ostatnią deską.
   */
  intro?: string | null;
  /**
   * Zmienne personalizacji treści (plan, kwota, daty, prorata, karencja).
   * Na ich podstawie `tx-body` buduje akapity odmienione przez rodzaj
   * gramatyczny odbiorcy - bez nich mail wraca do treści ogólnej.
   */
  bodyVars?: TxBodyVars;
  /** Imię z metadanych (gdy znane) - inaczej rozwiązywane ze słownika. */
  metaName?: string | null;
  /** Klucz idempotencji - ten sam klucz nie wyśle maila dwa razy. */
  idempotencyKey: string;
  /**
   * Tenant odbiorcy, gdy wywołujący go zna (webhook płatności, panel). Bez
   * niego jest rozwiązywany z adresu - lista wykluczeń jest tenant-scoped,
   * a ta ścieżka biegnie na service_role, bez sesji i bez nagłówka hosta.
   *
   * Tylko ON wybiera redakcję treści edytowalnych w panelu (`EDITABLE_TX_TYPES`):
   * rozstrzygnięcie z adresu nie dowodzi przynależności do organizacji, więc
   * nadawca takiego typu bez tego pola wysyła treść domyślną.
   */
  tenantId?: string | null;
}

export interface TxSendResult {
  ok: boolean;
  skipped?: "duplicate" | "suppressed" | "no_recipient";
  /** Powód blokady, gdy wysyłka została pominięta (np. "suppressed:complaint"). */
  reason?: string;
  error?: string;
}

/** Klient zbudowany dla tej pary (adres, klucz) - jeden na izolat. */
let serviceClientMemo: { url: string; key: string; client: SupabaseClient<Database> } | null = null;

/**
 * Klient service-role otypowany schematem (`Database`). Typ jest tu istotny, a
 * nie kosmetyczny: bez niego brama listy wykluczeń musiałaby przyjmować klienta
 * przez rzutowanie, a wtedy literówka w nazwie tabeli logu przeszłaby kompilację.
 *
 * JEDEN KLIENT NA IZOLAT. Każde `sendTxEmail`/`enqueueRawEmail` woła tę funkcję,
 * a digest powiadomień (`processDigests`) robi to raz na odbiorcę - wcześniej
 * każdy tick budował dziesiątki klientów (auth, realtime, postgrest), a każdy
 * z domyślnym `autoRefreshToken` zostawiał poza przeglądarką własny,
 * nigdy niezatrzymany `setInterval` auth-js. Pamięć jest kluczowana parą
 * (adres, klucz), więc zmiana środowiska buduje klienta od nowa.
 *
 * KOLEJNOŚĆ JEST CZĘŚCIĄ KONTRAKTU:
 *  - środowisko czytane PRZY KAŻDYM wywołaniu i PRZED pamięcią - brak zmiennej
 *    daje `null` (wywołujący zwraca `supabase_unavailable`) także wtedy, gdy
 *    klient jest już w pamięci,
 *  - `null` nigdy nie trafia do pamięci: pierwsze wywołanie bez konfiguracji
 *    nie może wyłączyć poczty na cały czas życia izolatu,
 *  - pamięć ustawiana dopiero po udanym `createClient` - wyjątek też się nie
 *    zapamiętuje,
 *  - funkcja jest synchroniczna, więc równoległe wywołania (`DIGEST_CONCURRENCY`)
 *    nie zbudują dwóch klientów.
 *
 * Dlaczego nie `supabaseAdmin`: przy braku zmiennych rzuca (a tu brak
 * konfiguracji ma degradować się do `null`) i nigdy nie czyta środowiska
 * ponownie.
 *
 * Klient jest WSPÓŁDZIELONY między żądaniami, więc wolno go używać wyłącznie do
 * `.from()`/`.rpc()`. Metoda `.auth.*` ustawiająca sesję albo
 * `.functions.setAuth` podmieniłaby tożsamość wszystkich kolejnych wysyłek.
 */
function serviceClient(): SupabaseClient<Database> | null {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  if (serviceClientMemo?.url === url && serviceClientMemo.key === key) {
    return serviceClientMemo.client;
  }
  const client = createClient<Database>(url, key, {
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
  });
  serviceClientMemo = { url, key, client };
  return client;
}

/** Tylko testy: kolejne wywołanie zbuduje klienta od nowa (świeża atrapa `createClient`). */
export function __resetServiceClientForTests(): void {
  serviceClientMemo = null;
}

/**
 * Brama listy wykluczeń dla poczty 1:1 - wspólna dla `sendTxEmail` i
 * `enqueueRawEmail`.
 *
 * PRZYCZYNA ŹRÓDŁOWA: wcześniej ten kod czytał listę wykluczeń, a potem
 * respektował ją WYŁĄCZNIE dla jednego z 19 typów maila
 * (`input.type === "newsletter_confirmed"`). Pozostałe 18 typów wychodziło na
 * adresy po twardym odbiciu i po skardze na spam - najdroższy możliwy błąd,
 * bo reputacja domeny nadawczej jest wspólna dla całej poczty, także tej,
 * której nie wolno stracić.
 *
 * Decyzję podejmuje teraz macierz POWÓD x KATEGORIA (suppressionPolicy):
 * skarga i twarde odbicie zatrzymują wszystko, wypis z newslettera zatrzymuje
 * tylko wysyłkę za zgodą, a potwierdzenie płatności dostarczamy dalej.
 *
 * Pominięcie ZAWSZE zostawia ślad w `email_send_log` ze statusem 'suppressed' -
 * cisza w skrzynce odbiorcy musi być widoczna w panelu, inaczej nie da się
 * odróżnić „nie wysłaliśmy świadomie" od „potok się zepsuł".
 */
async function suppressionGate(
  supabase: SupabaseClient<Database>,
  args: {
    to: string;
    label: string;
    category: EmailCategory;
    /**
     * Identyfikator wiadomości. WYMAGANY, nie opcjonalny: raport poczty
     * systemowej deduplikuje wiersze po `message_id` i POMIJA te bez niego
     * (`fetchSystemEmailReport` → `dedupe`), więc wpis bez identyfikatora byłby
     * dokładnie tą niewidzialnością, którą ta bramka ma usunąć. Wyliczony z
     * klucza idempotencji, więc powtórzona próba nie zawyża licznika pominięć.
     */
    messageId: string;
    tenantId?: string | null;
  },
): Promise<{ allowed: boolean; reason?: string; tenantId: string | null }> {
  const gate = await checkSendAllowed(supabase, {
    email: args.to,
    category: args.category,
    tenantId: args.tenantId ?? null,
  });
  if (gate.allowed) return { allowed: true, tenantId: gate.tenantId };

  const reason = gate.hit ? suppressionSkipReason(gate.hit.reason) : "suppressed";
  await supabase.from("email_send_log").insert({
    message_id: args.messageId,
    template_name: args.label,
    recipient_email: args.to,
    status: "suppressed",
    error_message: reason,
    [TENANT_COLUMN]: gate.tenantId,
  } as never);
  return { allowed: false, reason, tenantId: gate.tenantId };
}

/**
 * Czy ta wiadomość jest już w obiegu albo dostarczona.
 *
 * Liczą się WYŁĄCZNIE statusy 'pending' i 'sent'. Dwie rzeczy zależą od tej
 * precyzji:
 *
 *  - wiersz 'suppressed' NIE może zamykać sprawy na zawsze. Bramka listy
 *    wykluczeń zapisuje go przy każdym świadomym pominięciu; gdyby liczył się
 *    jako „już obsłużone", zdjęcie blokady nie odblokowałoby wysyłki - mail o
 *    nieudanej płatności zostałby uziemiony na stałe. Przy ponowieniu bramka i
 *    tak sprawdzi listę od nowa i zablokuje ponownie, jeśli powód nadal trwa.
 *  - wiersze 'failed' też się nie liczą - ponowienie po błędzie dostawcy jest
 *    dokładnie tym, czego chcemy (budżet ponowień pilnuje dren kolejki).
 *
 * Zapytanie zwraca listę z LIMIT 1, a nie `maybeSingle()`: log ma z natury
 * WIELE wierszy na `message_id` (pending -> sent, kolejne próby), a
 * `maybeSingle()` traktuje to jako błąd i po cichu degraduje do „nie ma".
 */
async function alreadyHandled(
  supabase: SupabaseClient<Database>,
  messageId: string,
): Promise<boolean> {
  const { data } = await supabase
    .from("email_send_log")
    .select("id")
    .eq("message_id", messageId)
    .in("status", ["pending", "sent"])
    .limit(1);
  return Array.isArray(data) && data.length > 0;
}

/** Kwota w groszach/centach -> czytelny zapis w języku odbiorcy. */
export function formatMoney(amountCents: number, currency: string, lang: EmailLang): string {
  return new Intl.NumberFormat(uiLocale(lang), {
    style: "currency",
    currency: currency.toUpperCase(),
    maximumFractionDigits: 2,
  }).format(amountCents / 100);
}

/** Data ISO -> czytelny zapis w języku odbiorcy. */
export function formatDate(iso: string, lang: EmailLang, withTime = false): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat(uiLocale(lang), {
    day: "2-digit",
    month: "long",
    year: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
  }).format(d);
}

/**
 * Wysyła mail transakcyjny w standardzie NES (kolejka `transactional_emails`,
 * ten sam dispatcher co maile autoryzacyjne).
 *
 * - idempotencja: `email_send_log.message_id` z deterministycznego klucza,
 * - fail-soft: błąd wysyłki nigdy nie może wywrócić webhooka płatności.
 */
export async function sendTxEmail(input: TxSendInput): Promise<TxSendResult> {
  const to = input.to?.trim().toLowerCase();
  if (!to) return { ok: false, skipped: "no_recipient" };

  const supabase = serviceClient();
  if (!supabase) return { ok: false, error: "supabase_unavailable" };

  const lang: EmailLang = input.lang === "en" ? "en" : "pl";

  try {
    const messageId = await deterministicMessageId(input.idempotencyKey);

    // Higiena listy dla KAŻDEGO z 19 typów - patrz suppressionGate.
    const gate = await suppressionGate(supabase, {
      to,
      label: input.type,
      category: txEmailCategory(input.type),
      messageId,
      tenantId: input.tenantId,
    });
    if (!gate.allowed) {
      return { ok: false, skipped: "suppressed", reason: gate.reason };
    }

    if (await alreadyHandled(supabase, messageId)) return { ok: true, skipped: "duplicate" };

    const name = await resolveRecipientName(supabase, to, input.metaName ?? null);

    const body = txBody(input.type, lang, name.gender, input.bodyVars ?? {});

    // Treści edytowalne w panelu (karencja / koniec dostępu zespołowego) -
    // WYŁĄCZNIE najemcy, którego nadawca wziął z wiersza domenowego
    // (organizacja, miejsce), nigdy rozstrzygniętego z adresu. Bez
    // `input.tenantId` `gate.tenantId` pochodzi z
    // `email_resolve_tenant_for_address`, a ta stawia subskrypcję newslettera
    // przed kontem i dla adresu nieznanego albo obecnego u kilku najemców
    // oddaje najemcę DOMYŚLNEGO, nie NULL. Do wyboru listy wykluczeń to
    // wystarcza, do wyboru, czyja redakcja podpisze mail - nie: osoba z
    // organizacji A dostawała temat i treść redakcji najemcy domyślnego.
    // Klient jest service_role (ponad RLS), więc ten zakres jest jedyną
    // granicą. Bez najemcy nadawcy wychodzi treść domyślna - poprawna dla
    // każdego odbiorcy, w przeciwieństwie do cudzej.
    const override = await loadTxOverrideFor(supabase, input.tenantId ?? null, input.type, lang);
    const tokens = {
      planName: input.bodyVars?.planName ?? null,
      orgName: input.bodyVars?.orgName ?? null,
      accessUntil: input.bodyVars?.accessUntil ?? null,
      daysLeft: input.bodyVars?.daysLeft ?? null,
      subject: input.subjectName ?? null,
      firstName: name.firstName ?? null,
    };
    const ov = (key: Parameters<typeof resolvedField>[1]) => resolvedField(override, key, tokens);

    // Dopiero tutaj - po bramie wykluczeń i kontroli duplikatu, czyli na
    // ścieżce, która NAPRAWDĘ wysyła maila.
    const [{ render }, { TxEmail }] = await Promise.all([
      import("@react-email/render"),
      import("@/lib/email-templates/transactional"),
    ]);
    const element = React.createElement(TxEmail, {
      type: input.type,
      lang,
      siteUrl: SITE_URL,
      ctaUrl: input.ctaUrl ?? (input.ctaPath ? `${SITE_URL}${input.ctaPath}` : undefined),
      details: input.details ?? [],
      extra: ov("extra") ?? input.extra ?? body.extra ?? null,
      intro: ov("intro") ?? input.intro ?? body.intro ?? null,
      note: ov("note") ?? body.note ?? null,
      preview: ov("preview"),
      eyebrow: ov("eyebrow"),
      heading: ov("heading"),
      ctaLabel: ov("cta") ?? input.ctaLabel,
      firstName: name.firstName,
      gender: name.gender,
      vocativePl: name.vocativePl,
    });
    const html = await render(element);
    const text = await render(element, { plainText: true });
    const subject =
      ov("subject") ?? txSubject(input.type, lang, { subject: input.subjectName ?? null });

    await supabase.from("email_send_log").insert({
      message_id: messageId,
      template_name: input.type,
      recipient_email: to,
      status: "pending",
      [TENANT_COLUMN]: gate.tenantId,
    } as never);

    const { error } = await supabase.rpc("enqueue_email", {
      queue_name: QUEUE,
      payload: {
        // Bez `run_id`: to pole identyfikuje PRZEBIEG po stronie dostawcy
        // platformy. Losowy UUID nie istnieje w jego rejestrze i wysyłka
        // kończyła się 404 "Run not found or expired".
        message_id: messageId,
        // Wymóg dostawcy: poczta transakcyjna bez tokenu wypisu jest odrzucana
        // (400 `missing_unsubscribe`) - stopkę wypisu dokleja platforma.
        unsubscribe_token: await ensureUnsubscribeToken(supabase, to),
        to,
        from: `${SITE_NAME} <noreply@${FROM_DOMAIN}>`,
        sender_domain: SENDER_DOMAIN,
        subject,
        html,
        text,
        purpose: "transactional",
        label: input.type,
        idempotency_key: input.idempotencyKey,
        // Tenant w ładunku: dren sprawdza listę wykluczeń PONOWNIE w chwili
        // wysyłki (adres mógł w tym czasie odbić), a mając tenanta robi to bez
        // dodatkowego zapytania rozwiązującego.
        tenant_id: gate.tenantId,
        queued_at: new Date().toISOString(),
      },
    });

    if (error) {
      await supabase.from("email_send_log").insert({
        message_id: messageId,
        template_name: input.type,
        recipient_email: to,
        status: "failed",
        error_message: error.message,
        [TENANT_COLUMN]: gate.tenantId,
      } as never);
      return { ok: false, error: error.message };
    }

    return { ok: true };
  } catch (err) {
    console.error("[tx-email] send failed", input.type, err);
    return { ok: false, error: String(err) };
  }
}

export interface RawEmailInput {
  to: string;
  subject: string;
  html: string;
  text?: string;
  /** Etykieta w logu dostarczalności (np. "digest_daily"). */
  label: string;
  /** Klucz idempotencji - ten sam klucz nie wyśle maila dwa razy. */
  idempotencyKey: string;
  /**
   * Kategoria dla listy wykluczeń. Domyślnie wyprowadzana z etykiety
   * (`emailCategoryForLabel`), z fail-safe na `bulk`: nieznany kanał ma być
   * traktowany ostrożniej, nie luźniej.
   */
  category?: EmailCategory;
  /** Tenant odbiorcy, gdy znany - inaczej rozwiązywany z adresu. */
  tenantId?: string | null;
  /** Adres wypisu -> nagłówki RFC 8058 dla wysyłki masowej. */
  unsubscribeUrl?: string | null;
  /**
   * Nazwa nadawcy (ścieżki komunikacji, S5: `journey_settings.sender_name`
   * z panelu). Domena nadawcza zostaje zweryfikowana - zmienia się tylko
   * wyświetlana nazwa; znaki łamiące nagłówek From są odrzucane.
   */
  fromName?: string | null;
  /** Adres odpowiedzi (`journey_settings.reply_to`); `null` = bez Reply-To. */
  replyTo?: string | null;
}

/** Nazwa nadawcy bezpieczna dla nagłówka From (bez `<>"` i nowych linii). */
export function senderDisplayName(name: string | null | undefined): string {
  const trimmed = (name ?? "").trim();
  return trimmed && !/[<>"\r\n]/.test(trimmed) ? trimmed : SITE_NAME;
}

/**
 * Wysyła gotowy HTML tą samą kolejką co maile transakcyjne/autoryzacyjne
 * (`transactional_emails` + `email_send_log`). Używane przez kanały, które
 * budują własny szablon (digest powiadomień) - dzięki temu KAŻDY mail systemu
 * ma jeden nadawca, jedną listę wykluczeń i jeden log dostarczalności.
 */
export async function enqueueRawEmail(input: RawEmailInput): Promise<TxSendResult> {
  const to = input.to?.trim().toLowerCase();
  if (!to) return { ok: false, skipped: "no_recipient" };

  const supabase = serviceClient();
  if (!supabase) return { ok: false, error: "supabase_unavailable" };

  try {
    const messageId = await deterministicMessageId(input.idempotencyKey);

    const gate = await suppressionGate(supabase, {
      to,
      label: input.label,
      category: input.category ?? emailCategoryForLabel(input.label),
      messageId,
      tenantId: input.tenantId,
    });
    if (!gate.allowed) return { ok: false, skipped: "suppressed", reason: gate.reason };

    if (await alreadyHandled(supabase, messageId)) return { ok: true, skipped: "duplicate" };

    await supabase.from("email_send_log").insert({
      message_id: messageId,
      template_name: input.label,
      recipient_email: to,
      status: "pending",
      [TENANT_COLUMN]: gate.tenantId,
    } as never);

    const { error } = await supabase.rpc("enqueue_email", {
      queue_name: QUEUE,
      payload: {
        // Bez `run_id`: to pole identyfikuje PRZEBIEG po stronie dostawcy
        // platformy. Losowy UUID nie istnieje w jego rejestrze i wysyłka
        // kończyła się 404 "Run not found or expired".
        message_id: messageId,
        // Wymóg dostawcy: poczta transakcyjna bez tokenu wypisu jest odrzucana
        // (400 `missing_unsubscribe`) - stopkę wypisu dokleja platforma.
        unsubscribe_token: await ensureUnsubscribeToken(supabase, to),
        to,
        from: `${senderDisplayName(input.fromName)} <noreply@${FROM_DOMAIN}>`,
        sender_domain: SENDER_DOMAIN,
        subject: input.subject,
        html: input.html,
        text: input.text ?? "",
        purpose: "transactional",
        label: input.label,
        idempotency_key: input.idempotencyKey,
        tenant_id: gate.tenantId,
        unsubscribe_url: input.unsubscribeUrl ?? null,
        reply_to: input.replyTo ?? null,
        queued_at: new Date().toISOString(),
      },
    });

    if (error) {
      // Własny ślad 'pending' przechodzi w 'failed' (jeden wiersz na próbę):
      // wiadomość NIE trafiła do kolejki, więc ponowienie z tym samym kluczem
      // idempotencji (np. zwolniona pozycja kolejki wiadomości do kandydatów)
      // nie może zostać uznane za duplikat przez `alreadyHandled`.
      await supabase
        .from("email_send_log")
        .update({ status: "failed", error_message: error.message } as never)
        .eq("message_id", messageId)
        .eq("status", "pending");
      return { ok: false, error: error.message };
    }
    return { ok: true };
  } catch (err) {
    console.error("[tx-email] raw enqueue failed", input.label, err);
    return { ok: false, error: String(err) };
  }
}
