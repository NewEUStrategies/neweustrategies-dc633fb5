// Server-side newsletter subscription with double opt-in (DOI).
//
// Why server-side: the public signup forms must NOT mint the confirmation token
// or write the subscriber row themselves. A client-known token lets anyone call
// the public confirm endpoint and flip an arbitrary address to "subscribed"
// without proving control of the mailbox (consent forgery). This function mints
// the token server-side, upserts the pending subscriber via service_role and
// sends the confirm e-mail through the Resend connector gateway - mirroring the
// contact-form DOI flow (contact.functions.ts). Email steps degrade silently
// when Resend / LOVABLE_API_KEY are missing, but the pending row is still
// written so the address can be confirmed once mail is configured.
import { createServerFn } from "@tanstack/react-start";
import { whereEmail } from "@/lib/crm/emailMatch";
import { publicLeadEmailNorm } from "@/lib/crm/publicFormLead";
import { getRequest } from "@tanstack/react-start/server";
import { rateLimitIpSubject } from "@/lib/http/rateLimit";
import { newsletterUnsubscribeUrl } from "@/lib/newsletter/unsubscribeUrl";
import { hasMeasurementDeclaration, sanitizeConsentEntries } from "@/lib/newsletter/consentText";
import { CONSENT_ENTRIES_MAX } from "@/lib/newsletter/consentLimits";
import { withDoiMeasurementSecret } from "@/lib/newsletter/confirmMeasurement";
import {
  EMAIL_MEASUREMENT_DECLARED_KEY,
  MEASUREMENT_DOI_MAIL_NOTE,
  normalizeConsentKey,
} from "@/lib/newsletter/measurementConsentText";
import { z } from "zod";

const GATEWAY_URL = "https://connector-gateway.lovable.dev/resend";
const DOI_TTL_MS = 1000 * 60 * 60 * 48; // 48h

const ConsentEntry = z.object({
  key: z.string().trim().min(1).max(64),
  text: z.string().trim().min(1).max(2000),
  version: z.string().trim().max(32).optional(),
  // Client-reported interaction time. The server adds its own receipt time.
  timestamp: z.string().datetime().optional(),
  given: z.boolean().optional(),
  lang: z.string().trim().max(8).optional(),
});

const NewsletterInput = z.object({
  email: z.string().trim().email().max(254),
  name: z.string().trim().max(160).optional(),
  firstName: z.string().trim().max(100).optional(),
  lastName: z.string().trim().max(100).optional(),
  language: z.enum(["pl", "en"]).default("pl"),
  source: z.string().trim().max(120).optional(),
  formId: z.string().trim().max(120).optional(),
  formName: z.string().trim().max(200).optional(),
  // Wspólny limit klienta i serwera (`consentLimits.ts`): dokument z wieloma
  // polami zgody + zgoda na newsletter + deklaracja osobnego pola pomiaru.
  consents: z.array(ConsentEntry).max(CONSENT_ENTRIES_MAX).optional(),
  // Popup "extended fields" (job, company, linkedin, phone, mailing_list, ...)
  // are persisted verbatim in newsletter_subscribers.meta; keys/values capped.
  meta: z.record(z.string().max(64), z.string().max(500)).optional(),
  // Widget-defined "custom" hybrid fields → forwarded to CRM under
  // aliases.custom.<id> via crm_upsert_from_form(_custom).
  custom: z.record(z.string().max(64), z.string().max(500)).optional(),
  // "Wymagane" pola zadeklarowane przez widget; server merguje z tenant
  // policy floor (form_field_policies) i weryfikuje przed zapisem.
  requiredFields: z.array(z.string().trim().max(64)).max(20).optional(),
  // Preferencje subskrybenta - jedno wejście dla WSZYSTKICH formularzy.
  // Trafiają do meta.interests / meta.mailing_lists (profil) oraz do CRM.
  topics: z.array(z.string().trim().min(1).max(120)).max(60).optional(),
  mailingLists: z.array(z.string().trim().min(1).max(120)).max(30).optional(),
  formType: z.enum(["newsletter", "join_us"]).default("newsletter"),
});

export type NewsletterSubscribeResult =
  | { ok: true; status: "pending" | "subscribed" | "exists"; emailSent?: boolean }
  | { ok: false; error: string };

function esc(v: string): string {
  return v.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c,
  );
}

function hexToken(bytes = 32): string {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => b.toString(16).padStart(2, "0")).join("");
}

// SECURITY: ignore X-Forwarded-* headers - an attacker can set them on the
// incoming request to point the DOI confirmation link at a phishing domain and
// steal the token. Prefer a hard-coded PUBLIC_SITE_URL; fall back to the
// request URL's own origin (never the forwarded host). Mirrors
// contact.functions.ts originFromRequest.
function originFromRequest(): string {
  const envUrl = process.env.PUBLIC_SITE_URL ?? process.env.SITE_URL ?? process.env.URL;
  if (envUrl) return envUrl.replace(/\/+$/, "");
  try {
    const req = getRequest();
    return new URL(req.url).origin;
  } catch {
    return "";
  }
}

async function sendEmail(opts: {
  to: string;
  subject: string;
  html: string;
  from?: string;
}): Promise<{ ok: boolean; status?: number; error?: string }> {
  const LOVABLE_API_KEY = process.env.LOVABLE_API_KEY;
  const RESEND_API_KEY = process.env.RESEND_API_KEY;
  if (!LOVABLE_API_KEY || !RESEND_API_KEY) {
    return { ok: false, error: "email_not_configured" };
  }
  try {
    const res = await fetch(`${GATEWAY_URL}/emails`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "X-Connection-Api-Key": RESEND_API_KEY,
      },
      body: JSON.stringify({
        from: opts.from || "New European Strategies <onboarding@resend.dev>",
        to: [opts.to],
        subject: opts.subject,
        html: opts.html,
      }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      console.error("[newsletter] resend error", res.status, body.slice(0, 500));
      return { ok: false, status: res.status, error: body.slice(0, 500) };
    }
    return { ok: true };
  } catch (err) {
    console.error("[newsletter] email send failed", err);
    return { ok: false, error: String(err) };
  }
}

function buildDoiEmail(
  name: string | null,
  lang: "pl" | "en",
  confirmUrl: string,
  unsubscribeUrl: string | null,
  options: { measurement?: boolean } = {},
): { subject: string; html: string } {
  const pl = lang === "pl";
  const subject = pl ? "Potwierdź zapis do newslettera" : "Confirm your newsletter subscription";
  const hi = name ? (pl ? `Cześć ${esc(name)},` : `Hi ${esc(name)},`) : pl ? "Cześć," : "Hi,";
  const intro = pl
    ? "Dziękujemy za chęć zapisu do naszego newslettera. Aby dokończyć rejestrację, potwierdź swój adres e-mail klikając poniższy przycisk:"
    : "Thanks for signing up to our newsletter. To complete your subscription please confirm your email by clicking the button below:";
  // Zaznaczone osobne pole pomiaru (I9d-Y2b): mail mówi, że o zgodę zapytamy
  // na stronie potwierdzenia i że bez kliknięcia pomiar się nie włączy.
  // Bez zaznaczenia - mail jak dotąd (żadnej wzmianki o pomiarze).
  const measurementNote = options.measurement
    ? `<p style="color:#555;font-size:13px">${esc(MEASUREMENT_DOI_MAIL_NOTE[lang])}</p>`
    : "";
  const cta = pl ? "Potwierdź zapis" : "Confirm subscription";
  const note = pl
    ? "Link wygasa za 48 godzin. Jeśli to nie Ty - zignoruj tę wiadomość, nic się nie stanie."
    : "This link expires in 48 hours. If this wasn't you, just ignore this message - nothing will happen.";
  const fallback = pl
    ? "Jeśli przycisk nie działa, skopiuj ten adres do przeglądarki:"
    : "If the button doesn't work, copy this URL into your browser:";
  const unsubLine = unsubscribeUrl
    ? pl
      ? `Nie chcesz otrzymywać tych wiadomości? <a href="${esc(unsubscribeUrl)}" style="color:#888">Wypisz się jednym kliknięciem</a>.`
      : `No longer want these emails? <a href="${esc(unsubscribeUrl)}" style="color:#888">Unsubscribe with one click</a>.`
    : "";
  const html = `
    <div style="font-family:'Red Hat Display',Arial,Helvetica,sans-serif;line-height:1.55;color:#111;max-width:560px">
      <p>${hi}</p>
      <p>${intro}</p>
      ${measurementNote}
      <p style="margin:24px 0">
        <a href="${esc(confirmUrl)}"
           style="display:inline-block;background:#FA9346;color:#fff;text-decoration:none;
                  padding:12px 22px;border-radius:6px;font-weight:600">${cta}</a>
      </p>
      <p style="color:#555;font-size:13px">${note}</p>
      <hr style="border:none;border-top:1px solid #eee;margin:16px 0" />
      <p style="color:#888;font-size:12px">${fallback}<br>
        <span style="word-break:break-all">${esc(confirmUrl)}</span></p>
      ${unsubLine ? `<p style="color:#888;font-size:12px;margin-top:12px">${unsubLine}</p>` : ""}
    </div>`;
  return { subject, html };
}

/**
 * Subscribe an address to the newsletter. Public (no auth): callable from the
 * on-site signup forms. Idempotent - an already-confirmed address returns
 * "exists" without resetting it, and repeat DOI attempts refresh the token and
 * resend the confirm mail. The response never distinguishes "new" from
 * "already knew you" beyond the coarse status, so it does not leak whether an
 * address is on the list.
 */
export const subscribeToNewsletter = createServerFn({ method: "POST" })
  .validator((data: unknown) => NewsletterInput.parse(data))
  .handler(async ({ data }): Promise<NewsletterSubscribeResult> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const email = data.email.toLowerCase();

    // Service-role read bypasses RLS, so the settings lookup MUST be pinned to
    // the tenant owning the request host - an unfiltered maybeSingle() breaks
    // the moment a second tenant configures its newsletter, and would attribute
    // the signup to whichever tenant's row happened to match.
    const [{ resolveTenantIdForHost }, { currentTenantHost }] = await Promise.all([
      import("@/lib/server/tenant.server"),
      import("@/lib/http/requestHost"),
    ]);
    const hostTenantId = await resolveTenantIdForHost(await currentTenantHost());
    if (!hostTenantId) return { ok: false, error: "not_configured" };

    const { data: settings } = await supabaseAdmin
      .from("newsletter_settings")
      .select("tenant_id, enabled, double_opt_in, sender_name, sender_email")
      .eq("tenant_id", hostTenantId)
      .maybeSingle();
    if (!settings?.tenant_id) return { ok: false, error: "not_configured" };
    if (settings.enabled === false) return { ok: false, error: "disabled" };

    const tenantId = settings.tenant_id;
    const doi = settings.double_opt_in === true;
    const displayName = data.name?.trim() || null;
    const meta = data.meta && Object.keys(data.meta).length ? data.meta : null;
    // Ładunek zgód -> pozycje do zapisu (I9d-Y2b, `sanitizeConsentEntries`):
    // pozycja `email_measurement` z formularza znika ZAWSZE (zgodę na pomiar
    // zapisuje wyłącznie baza po decyzji właściciela skrzynki), deklaracja
    // osobnego pola przechodzi tylko z treścią i wersją z rejestru i obok
    // zgody na newsletter, a wersja z rejestru zostaje wyłącznie przy treści
    // tej wersji (klient nie nada sobie wersji samą etykietą).
    const receivedAt = new Date().toISOString();
    const consents = sanitizeConsentEntries(data.consents ?? []).map((entry) => ({
      ...entry,
      received_at: receivedAt,
    }));
    const measurementDeclared = hasMeasurementDeclaration(consents);

    // ---- Server-side "wymagane" enforcement --------------------------------
    // Tenant policy (form_field_policies) is authoritative; widget-declared
    // requiredFields extends it but can never loosen it.
    const policyPayload: Record<string, string> = {
      email,
      firstName: data.firstName ?? "",
      lastName: data.lastName ?? "",
      position: meta?.position ?? "",
      linkedin: meta?.linkedin ?? "",
      phone: meta?.phone ?? "",
      company: meta?.company ?? "",
      country: meta?.country ?? "",
    };
    const { data: policyErrors, error: policyErr } = await supabaseAdmin.rpc(
      "enforce_form_field_policy",
      {
        _tenant: tenantId,
        _form_type: data.formType,
        _payload: policyPayload,
      },
    );
    if (policyErr) console.error("[newsletter] policy check failed", policyErr);
    const violations: string[] = Array.isArray(policyErrors) ? [...policyErrors] : [];
    if (Array.isArray(data.requiredFields)) {
      for (const key of data.requiredFields) {
        const v = (policyPayload[key] ?? "").trim();
        if (!v) violations.push(`required:${key}`);
      }
    }
    if (violations.length) {
      return {
        ok: false,
        error: `policy_violation:${Array.from(new Set(violations)).join(",")}`,
      };
    }

    // Limity nadużyć PRZED odczytem istniejącego adresu (przegląd R1 PR 533,
    // regresje-r1-3): gałąź „już zapisany" też pisze do bazy (znacznik
    // zaangażowania, deklaracja pola pomiaru, prośba), więc nie może omijać
    // limitów. Ten sam kubełek dla każdej gałęzi - odpowiedź `rate_limited`
    // nie zdradza, czy adres jest na liście.
    // Extract client IP + UA (best-effort; used for consent audit trail)
    let clientIp: string | null = null;
    let userAgent: string | null = null;
    try {
      const req = getRequest();
      // Jedna definicja „kto dzwoni" na całe repo: `cf-connecting-ip` ->
      // `x-real-ip` -> OSTATNI wpis `x-forwarded-for`. Pierwszy wpis XFF jest
      // deklaracją klienta, więc kubełek po nim kluczowany rotował się jednym
      // nagłówkiem. Brak adresu zostaje `null`, żeby kolejny krok mógł go
      // odróżnić od adresu rozpoznanego.
      const subject = rateLimitIpSubject(req.headers);
      clientIp = subject === "unknown" ? null : subject;
      userAgent = req.headers.get("user-agent");
    } catch {
      // request context unavailable - fine
    }

    // Abuse guard: this public, unauthenticated endpoint sends a double-opt-in
    // email to a caller-supplied address, so it can be used to bomb inboxes /
    // burn the Resend quota (mirrors contact.functions.ts). Cap per client IP;
    // fail open when the IP is unknown rather than blocking legitimate users.
    {
      const { rateLimit } = await import("@/lib/server/rate-limit.server");
      // Per-IP cap. Fail CLOSED on unknown IP (shared bucket) so stripping or
      // rotating the x-forwarded-for header cannot bypass the limit.
      const ipOk = await rateLimit({
        scope: "newsletter.subscribe",
        subjectId: clientIp ?? "unknown-ip",
        max: 5,
        windowMinutes: 10,
      });
      if (!ipOk) return { ok: false, error: "rate_limited" };
      // Per-RECIPIENT cap: the DOI email is sent to the submitted address, so
      // this is the real inbox-bomb guard - it holds even across rotated IPs.
      const recipientOk = await rateLimit({
        scope: "newsletter.recipient",
        subjectId: email.trim().toLowerCase(),
        max: 3,
        windowMinutes: 60,
      });
      if (!recipientOk) return { ok: false, error: "rate_limited" };
    }

    // Never reset an already-confirmed subscriber.
    const { data: existing } = await supabaseAdmin
      .from("newsletter_subscribers")
      .select("id, status, meta, user_id, consents")
      .eq("tenant_id", tenantId)
      .eq("email", email)
      .maybeSingle();
    if (existing?.status === "subscribed") {
      // Wygaszanie nieaktywnych subskrybentów (I9d-Y1, Z-I9c-08): ponowny zapis
      // istniejącego adresu przez formularz to zaangażowanie („formularz") -
      // licznik nieaktywności biegnie od nowa. Bez tego wywołania ten zapis nie
      // zostawiał w bazie żadnego śladu. Najemca z hosta (jak wyżej), odpowiedź
      // bez zmian (nie ujawnia obecności na liście), a błąd znacznika nie może
      // zepsuć formularza - zaangażowanie z dokładnością do doby wystarcza.
      try {
        const { error: touchError } = await (
          supabaseAdmin as unknown as {
            rpc: (
              fn: string,
              args: Record<string, unknown>,
            ) => PromiseLike<{ error: { message: string } | null }>;
          }
        ).rpc("newsletter_engagement_touch", { p_tenant: tenantId, p_email: email });
        if (touchError) console.error("[newsletter] engagement touch failed", touchError.message);
      } catch (err) {
        console.error("[newsletter] engagement touch failed", err);
      }
      // Zapisany adres zaznaczył osobne pole pomiaru (I9d-Y2b): deklaracja
      // trafia do `consents`, a baza zakłada prośbę do właściciela skrzynki
      // (decyzję i tak podejmuje on - klik w mailu). Bez tego pole w formularzu
      // byłoby martwe dla aktywnych subskrybentów, także tych, którzy wcześniej
      // odmówili. Odpowiedź bez zmian (nie ujawnia obecności na liście), błąd
      // nie psuje formularza.
      const declaration = consents.find(
        (entry) => normalizeConsentKey(entry.key) === EMAIL_MEASUREMENT_DECLARED_KEY,
      );
      if (declaration) {
        const { declareMeasurementForExisting } =
          await import("@/lib/newsletter/measurementSignup.server");
        await declareMeasurementForExisting(
          supabaseAdmin,
          { id: existing.id, tenantId, consents: existing.consents },
          declaration,
          "newsletter",
        );
      }
      return { ok: true, status: "exists" };
    }

    // Adres JUŻ ZNANY (oczekujący albo wypisany) wraca na listę wyłącznie po
    // kliknięciu linku z e-maila - także gdy najemca wyłączył double opt-in.
    // Bez tego publiczny formularz pozwalał obcej osobie ponownie zapisać
    // cudzy, wypisany adres i nadpisać jego dane jednym żądaniem.
    const confirmByMailbox = doi || Boolean(existing);

    // Lista wykluczeń obowiązuje TAKŻE tutaj: e-mail potwierdzający zapis to
    // pełnoprawna wysyłka na adres, który wcześniej twardo odbił albo zgłosił
    // nas jako spam. Adres na trwałej blokadzie nie dostaje ani wiadomości,
    // ani wiersza `pending` - inaczej formularz na stronie byłby obejściem
    // całej higieny listy (i kanałem do odbudowy złej reputacji domeny).
    // Blokady CZASOWE (soft bounce, wygasają w 1-8 dni) nie blokują zapisu:
    // problem był chwilowy, a nowy zapis jest świeżym dowodem zgody. Wypis
    // (`unsubscribe`) ustępuje nowemu zapisowi tylko przez double opt-in -
    // patrz suppressionBlocksSignup.
    {
      const [{ fetchSuppressedEmails }, { suppressionBlocksSignup }] = await Promise.all([
        import("@/lib/email/suppression.server"),
        import("@/lib/email/suppressionPolicy"),
      ]);
      const hits = await fetchSuppressedEmails(supabaseAdmin, tenantId, [email]);
      const hit = hits.get(email);
      if (
        hit &&
        suppressionBlocksSignup({
          reason: hit.reason,
          scope: hit.scope,
          doubleOptIn: confirmByMailbox,
        })
      ) {
        return { ok: false, error: "suppressed" };
      }
    }

    // Preferencje (tematy + listy) sprowadzamy do JEDNEGO kształtu i dokładamy
    // do już zapisanych - dzięki temu profil użytkownika i CRM widzą komplet
    // niezależnie od tego, który formularz/widget wysłał zgłoszenie.
    const { applyPreferences, readPreferences, crmCustomFromPreferences } =
      await import("@/lib/newsletter/preferences");
    const mergedMeta = applyPreferences(
      (existing?.meta ?? null) as Record<string, unknown> | null,
      meta,
      { topics: data.topics ?? [], mailingLists: data.mailingLists ?? [] },
    );
    const prefs = readPreferences(mergedMeta);

    // Powiązanie z kontem: jeśli adres należy do zarejestrowanego użytkownika
    // tego tenanta, subskrypcja jest widoczna w jego profilu (user_id).
    let userId: string | null = existing?.user_id ?? null;
    if (!userId) {
      const { data: profile } = await whereEmail(
        supabaseAdmin.from("profiles").select("id").eq("tenant_id", tenantId),
        email,
      ).maybeSingle();
      userId = profile?.id ?? null;
    }

    // Czy karta CRM istniała PRZED tym zapisem - wyzwalacz subskrybenta zakłada
    // ją w tej samej transakcji, więc później odpowiedź zawsze brzmi „tak".
    const cardExisted = await crmCardExists(tenantId, email);

    const base = {
      tenant_id: tenantId,
      email,
      display_name: displayName,
      first_name: data.firstName ?? null,
      last_name: data.lastName ?? null,
      language: data.language,
      source: data.source ?? "newsletter-form",
      source_form_id: data.formId ?? null,
      source_form_name: data.formName ?? null,
      ip: clientIp,
      user_agent: userAgent,
      // Pozycje po sanitizerze (wyżej). Bez wersji baza zapisze skrót treści.
      consents,
      ...(userId ? { user_id: userId } : {}),
      ...(Object.keys(mergedMeta).length > 0 ? { meta: mergedMeta } : {}),
    };
    const crmCustom = { ...(data.custom ?? {}), ...crmCustomFromPreferences(prefs) };

    if (!confirmByMailbox) {
      const { data: saved, error } = await supabaseAdmin
        .from("newsletter_subscribers")
        .upsert(
          {
            ...base,
            status: "subscribed",
            confirmed_at: new Date().toISOString(),
            confirmation_token: null,
            confirmation_expires_at: null,
          },
          { onConflict: "tenant_id,email" },
        )
        .select("id")
        .single();
      if (error) return { ok: false, error: error.message };
      // Bez double opt-in zaznaczone pole pomiaru daje prośbę do właściciela
      // skrzynki (I9d-Y2b, `origin = 'signup'`, stała treść): pomiar zadziała
      // dopiero po jego kliknięciu w mailu. Błąd nie psuje zapisu.
      if (measurementDeclared) {
        const { requestMeasurementAfterSignup } =
          await import("@/lib/newsletter/measurementSignup.server");
        await requestMeasurementAfterSignup(supabaseAdmin, saved?.id, "newsletter");
      }
      await syncToCrm(tenantId, email, cardExisted, data, mergedMeta, crmCustom, prefs);
      // Potwierdzenie zapisu w standardzie NES (kolejka transakcyjna).
      const { sendTxEmail } = await import("@/lib/email/transactional.server");
      await sendTxEmail({
        type: "newsletter_confirmed",
        to: email,
        lang: data.language,
        metaName: data.firstName ?? displayName,
        ctaPath: data.language === "en" ? "/en/analyses" : "/analizy",
        idempotencyKey: `newsletter_confirmed:${tenantId}:${email}`,
        // Tenant znany z zapisu - brama listy wykluczeń nie musi go zgadywać.
        tenantId,
      });
      return { ok: true, status: "subscribed" };
    }

    const token = hexToken(32);
    const { error } = await supabaseAdmin.from("newsletter_subscribers").upsert(
      {
        ...base,
        status: "pending",
        confirmed_at: null,
        confirmation_token: token,
        confirmation_expires_at: new Date(Date.now() + DOI_TTL_MS).toISOString(),
      },
      { onConflict: "tenant_id,email" },
    );
    if (error) return { ok: false, error: error.message };

    // Long-lived unsubscribe token — auto-generated by BEFORE INSERT trigger on
    // newsletter_subscribers; fetch it back so every outgoing mail carries the
    // one-click unsubscribe footer required by CAN-SPAM / RFC 8058. The row id
    // binds the measurement mailbox secret below.
    const { data: subRow } = await supabaseAdmin
      .from("newsletter_subscribers")
      .select("id, unsubscribe_token")
      .eq("tenant_id", tenantId)
      .eq("email", email)
      .maybeSingle();
    // Zaznaczone osobne pole pomiaru (I9d-Y2b R1): link niesie SEKRET
    // SKRZYNKI `m` (podpis HMAC: subskrybent, adres, wersja treści pola,
    // termin 60 dni) - tylko z nim strona potwierdzenia pokaże kartę zgody.
    // Token DOI nie wystarcza: personel najemcy go widział. Brak id = mail bez
    // karty i bez notki (fail-closed), zapis bez zmian.
    let measurementSecret: string | null = null;
    if (measurementDeclared) {
      const { doiMeasurementTokenFor } = await import("@/lib/privacy/measurementToken.server");
      measurementSecret = doiMeasurementTokenFor(subRow?.id, email);
      if (!measurementSecret)
        console.error("[newsletter] measurement secret skipped: subscriber id missing");
    }
    // Link z maila prowadzi na stronę wyniku (nie na API): człowiek widzi
    // zlokalizowany komunikat, a strona woła endpoint JSON w tle.
    const confirmUrl = withDoiMeasurementSecret(
      `${originFromRequest()}/newsletter/confirm?token=${encodeURIComponent(token)}`,
      measurementSecret,
    );
    // Ten sam adres co w kampaniach (endpoint, nie strona) - patrz
    // `@/lib/newsletter/unsubscribeUrl`.
    const unsubscribeUrl = subRow?.unsubscribe_token
      ? newsletterUnsubscribeUrl(originFromRequest(), subRow.unsubscribe_token)
      : null;
    // Z double opt-in o zgodę na pomiar pytamy na stronie potwierdzenia
    // (karta z przyciskami) - mail tylko o tym uprzedza (I9d-Y2b).
    const mail = buildDoiEmail(displayName, data.language, confirmUrl, unsubscribeUrl, {
      measurement: measurementSecret !== null,
    });
    // Use the tenant's configured sender when set; otherwise sendEmail() falls
    // back to the shared Resend onboarding address.
    const senderEmail = settings.sender_email?.trim();
    const from = senderEmail
      ? `${settings.sender_name?.trim() || "New European Strategies"} <${senderEmail}>`
      : undefined;
    const send = await sendEmail({ to: email, subject: mail.subject, html: mail.html, from });
    await syncToCrm(tenantId, email, cardExisted, data, mergedMeta, crmCustom, prefs);
    return { ok: true, status: "pending", emailSent: send.ok };
  });

// --- CRM sync -------------------------------------------------------------
// Creates or updates the CRM contact + company for every successful signup.
// A contact that existed before this signup keeps its card untouched: anybody
// can type somebody else's address into a public form, so only history (source,
// counter, aliases.custom.<id>) is appended. Rule: `crm/publicFormLead.ts`.

/** Read failure counts as "exists" - the public form then fills nothing in. */
async function crmCardExists(tenantId: string, email: string): Promise<boolean> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin
      .from("crm_leads")
      .select("id")
      .eq("tenant_id", tenantId)
      .eq("email_norm", publicLeadEmailNorm(email))
      .limit(1)
      .maybeSingle();
    return Boolean(error) || Boolean(data);
  } catch (err) {
    console.error("[newsletter] crm lookup threw", err);
    return true;
  }
}

async function syncToCrm(
  tenantId: string,
  email: string,
  cardExisted: boolean,
  data: {
    firstName?: string;
    lastName?: string;
    source?: string;
  },
  meta: Record<string, string> | null,
  custom: Record<string, string> | null,
  prefs?: { topics: string[]; mailingLists: string[] },
): Promise<void> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const fromForm = (value: string | undefined) => (cardExisted ? "" : (value?.trim() ?? ""));
    const { error } = await supabaseAdmin.rpc("crm_upsert_from_form", {
      _tenant: tenantId,
      _email: email,
      _first_name: fromForm(data.firstName),
      _last_name: fromForm(data.lastName),
      _phone: fromForm(meta?.phone),
      _company: fromForm(meta?.company),
      _position: fromForm(meta?.position),
      _linkedin: fromForm(meta?.linkedin),
      _country: fromForm(meta?.country),
      _source: data.source?.trim() ?? "newsletter",
      _custom: custom && Object.keys(custom).length ? custom : {},
    });

    if (error) console.error("[newsletter] crm sync failed", error);
    if (!error && prefs) await tagCrmLead(tenantId, email, prefs);
  } catch (err) {
    console.error("[newsletter] crm sync threw", err);
  }
}

// Tematy i listy trafiają też do tagów leada, żeby dało się po nich filtrować
// i budować segmenty w CRM. Tagi tylko DOKŁADAMY - nic nie kasujemy.
async function tagCrmLead(
  tenantId: string,
  email: string,
  prefs: { topics: string[]; mailingLists: string[] },
): Promise<void> {
  try {
    const [{ supabaseAdmin }, { crmTagsFromPreferences, mergeLists }] = await Promise.all([
      import("@/integrations/supabase/client.server"),
      import("@/lib/newsletter/preferences"),
    ]);
    const incoming = crmTagsFromPreferences(prefs);
    if (incoming.length === 0) return;
    const { data: lead } = await supabaseAdmin
      .from("crm_leads")
      .select("id, tags")
      .eq("tenant_id", tenantId)
      .eq("email_norm", publicLeadEmailNorm(email))
      .maybeSingle();
    if (!lead) return;
    const current = Array.isArray(lead.tags)
      ? lead.tags.filter((t): t is string => typeof t === "string")
      : [];
    const next = mergeLists(current, incoming);
    if (next.length === current.length) return;
    await supabaseAdmin.from("crm_leads").update({ tags: next }).eq("id", lead.id);
  } catch (err) {
    console.error("[newsletter] crm tag sync threw", err);
  }
}
