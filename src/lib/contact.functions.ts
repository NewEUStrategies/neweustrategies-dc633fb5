// Server function: persists contact-form submission, sends auto-reply +
// admin notification, and (when newsletterOptIn) starts a double opt-in flow
// for the newsletter subscriber. Emails are sent through the Resend connector
// gateway. If Resend or LOVABLE_API_KEY are missing, email steps degrade
// silently - the message is still stored so the form never breaks.
import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { rateLimitIpSubject } from "@/lib/http/rateLimit";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import {
  PUBLIC_LEAD_FRESH_WINDOW_MS,
  planPublicLeadSync,
  publicLeadEmailNorm,
  publicLeadPhoneNorm,
} from "@/lib/crm/publicFormLead";
import {
  CONTACT_FIELD_LIMITS,
  CONTACT_OPTIONAL_FIELDS,
  contactTextSchema,
} from "@/lib/forms/contactLimits";
import { REBUILD_WAITLIST_FORM_ID, rebuildWaitlistPayload } from "@/lib/forms/rebuildWaitlist";
import { hasMeasurementDeclaration, sanitizeConsentEntries } from "@/lib/newsletter/consentText";
import { CONSENT_ENTRIES_MAX } from "@/lib/newsletter/consentLimits";
import { withDoiMeasurementSecret } from "@/lib/newsletter/confirmMeasurement";
import {
  EMAIL_MEASUREMENT_DECLARED_KEY,
  MEASUREMENT_DOI_MAIL_NOTE,
  normalizeConsentKey,
} from "@/lib/newsletter/measurementConsentText";

// Celowo `recruitmentShared`, nie `recruitmentLayer`: ten moduł importuje
// pięć publicznych powierzchni formularzy, więc pełna warstwa (parsowanie
// skrzynki, etapy pipeline'u) jechałaby w chunku rozliczanym do PUBLIC -
// patrz granica powierzchni w recruitmentShared.ts i kronika bramki budżetu.
import {
  CAREERS_FORM_ID,
  isCareerCvPath,
  isCareerCvPathOfTenant,
  normalizeCvUrl,
} from "@/lib/careers/recruitmentShared";

// SECURITY: `recipient` is intentionally NOT part of the public input.
// The admin notification address must come from the trusted server-side
// contact_form_settings.default_recipient - never from user input - otherwise
// this endpoint can be abused as an open email relay.
const ConsentEntry = z.object({
  key: z.string().trim().min(1).max(64),
  text: z.string().trim().min(1).max(2000),
  version: z.string().trim().max(32).optional(),
  given: z.boolean().optional(),
  lang: z.string().trim().max(8).optional(),
});

const ContactInput = contactTextSchema
  .extend({
    // Puste wartości przechodzą tylko po deklaracji w `optionalFields` (niżej).
    name: z.string().trim().max(CONTACT_FIELD_LIMITS.name),
    message: z.string().trim().max(CONTACT_FIELD_LIMITS.message),
    optionalFields: z.array(z.enum(CONTACT_OPTIONAL_FIELDS)).max(10).optional(),
    firstName: z.string().trim().max(CONTACT_FIELD_LIMITS.firstName).optional(),
    lastName: z.string().trim().max(CONTACT_FIELD_LIMITS.lastName).optional(),
    phone: z.string().trim().max(CONTACT_FIELD_LIMITS.phone).optional(),
    company: z.string().trim().max(CONTACT_FIELD_LIMITS.company).optional(),
    consent: z.boolean(),
    newsletterOptIn: z.boolean().optional(),
    lang: z.enum(["pl", "en"]),
    source: z.string().trim().max(500).optional(),
    formId: z.string().trim().max(120).optional(),
    formName: z.string().trim().max(200).optional(),
    pageUrl: z.string().trim().max(2000).optional(),
    referer: z.string().trim().max(2000).optional(),
    // Wspólny limit klienta i serwera (`consentLimits.ts`, I9d-Y2b).
    consents: z.array(ConsentEntry).max(CONSENT_ENTRIES_MAX).optional(),
    // Widget-declared "wymagane" set. Server merges with tenant policy floor
    // via public.enforce_form_field_policy - client tampering cannot loosen
    // rules below what the tenant admin configured in form_field_policies.
    requiredFields: z.array(z.string().trim().max(64)).max(20).optional(),
    // Widget-defined "custom" hybrid fields → forwarded to CRM under
    // aliases.custom.<id> via crm_upsert_from_form(_custom).
    custom: z.record(z.string().max(64), z.string().max(CONTACT_FIELD_LIMITS.custom)).optional(),
  })
  .superRefine((data, ctx) => {
    for (const key of ["name", "message"] as const) {
      if (data[key] || data.optionalFields?.includes(key)) continue;
      ctx.addIssue({ code: "custom", path: [key], message: "required" });
    }
  });

type ContactPayload = z.infer<typeof ContactInput>;

const GATEWAY_URL = "https://connector-gateway.lovable.dev/resend";
const DOI_TTL_MS = 1000 * 60 * 60 * 48; // 48h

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
      console.error("[contact] resend error", res.status, body.slice(0, 500));
      return { ok: false, status: res.status, error: body.slice(0, 500) };
    }
    return { ok: true };
  } catch (err) {
    console.error("[contact] email send failed", err);
    return { ok: false, error: String(err) };
  }
}

function esc(v: string): string {
  return v.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c,
  );
}

// SECURITY: ignore X-Forwarded-* headers - an attacker can set them on the
// incoming request to make the confirmation link point at a phishing domain
// and steal the DOI token. Prefer a hard-coded PUBLIC_SITE_URL env var; fall
// back to the request URL's own origin (never the forwarded host).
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

function hexToken(bytes = 32): string {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Powitanie w mailu; formularz bez pola imienia dostaje samo „Cześć,". */
function greeting(p: ContactPayload): string {
  const hello = p.lang === "pl" ? "Cześć" : "Hi";
  return p.name ? `${hello} ${esc(p.name)},` : `${hello},`;
}

function buildAutoReply(
  p: ContactPayload,
  settings: Record<string, unknown> | null,
): { subject: string; html: string } {
  const lang = p.lang;
  const subject = String(
    settings?.[`auto_reply_subject_${lang}`] ??
      (lang === "pl" ? "Dziękujemy za wiadomość" : "Thanks for reaching out"),
  );
  const body = String(
    settings?.[`auto_reply_body_${lang}`] ??
      (lang === "pl"
        ? "Dziękujemy za kontakt - odpowiemy najszybciej jak to możliwe."
        : "Thanks for reaching out - we will reply as soon as possible."),
  );
  const hi = greeting(p);
  const yourMsg = lang === "pl" ? "Twoja wiadomość" : "Your message";
  // Formularz bez pola wiadomości: pusty cytat byłby tylko resztką szablonu.
  const quote = p.message
    ? `
      <hr style="border:none;border-top:1px solid #eee;margin:16px 0" />
      <p style="color:#666;font-size:13px">${yourMsg}:</p>
      <blockquote style="margin:8px 0;padding:8px 12px;border-left:3px solid #ccc;color:#444;font-size:13px;white-space:pre-wrap">${esc(p.message)}</blockquote>`
    : "";
  const html = `
    <div style="font-family:'Red Hat Display',Arial,Helvetica,sans-serif;line-height:1.5;color:#111;max-width:560px">
      <p>${hi}</p>
      <p>${esc(body)}</p>${quote}
    </div>`;
  return { subject, html };
}

function buildAdminNotice(p: ContactPayload): { subject: string; html: string } {
  const subject = `[Contact] ${p.subject || (p.lang === "pl" ? "Nowa wiadomość" : "New message")}`;
  const rows: Array<[string, string]> = [
    ...(p.name ? [["Name", p.name] as [string, string]] : []),
    ["Email", p.email],
    ...(p.phone ? [["Phone", p.phone] as [string, string]] : []),
    ...(p.company ? [["Company", p.company] as [string, string]] : []),
    ...(p.subject ? [["Subject", p.subject] as [string, string]] : []),
    ...(p.source ? [["Page", p.source] as [string, string]] : []),
    ["Lang", p.lang],
    ["Consent", p.consent ? "yes" : "no"],
    ...(p.newsletterOptIn ? [["Newsletter opt-in", "yes"] as [string, string]] : []),
  ];
  const html = `
    <div style="font-family:'Red Hat Display',Arial,Helvetica,sans-serif;line-height:1.5;color:#111;max-width:640px">
      <h2 style="margin:0 0 12px">${esc(subject)}</h2>
      <table style="border-collapse:collapse;font-size:14px">
        ${rows.map(([k, v]) => `<tr><td style="padding:4px 12px 4px 0;color:#666">${k}</td><td style="padding:4px 0">${esc(v)}</td></tr>`).join("")}
      </table>
      <hr style="border:none;border-top:1px solid #eee;margin:16px 0" />
      <pre style="white-space:pre-wrap;font-family:inherit;font-size:14px">${esc(p.message)}</pre>
    </div>`;
  return { subject, html };
}

function buildDoiEmail(
  p: ContactPayload,
  confirmUrl: string,
  measurement = false,
): { subject: string; html: string } {
  const pl = p.lang === "pl";
  const subject = pl ? "Potwierdź zapis do newslettera" : "Confirm your newsletter subscription";
  const hi = greeting(p);
  const intro = pl
    ? "Dziękujemy za chęć zapisu do naszego newslettera. Aby dokończyć rejestrację, potwierdź swój adres e-mail klikając poniższy przycisk:"
    : "Thanks for signing up to our newsletter. To complete your subscription please confirm your email by clicking the button below:";
  // Zaznaczone osobne pole pomiaru (I9d-Y2b) - ta sama notka co w zapisie na
  // newsletter (`newsletter.functions.ts`); bez zaznaczenia mail jak dotąd.
  const measurementNote = measurement
    ? `<p style="color:#555;font-size:13px">${esc(MEASUREMENT_DOI_MAIL_NOTE[p.lang])}</p>`
    : "";
  const cta = pl ? "Potwierdź zapis" : "Confirm subscription";
  const note = pl
    ? "Link wygasa za 48 godzin. Jeśli to nie Ty - zignoruj tę wiadomość, nic się nie stanie."
    : "This link expires in 48 hours. If this wasn't you, just ignore this message - nothing will happen.";
  const fallback = pl
    ? "Jeśli przycisk nie działa, skopiuj ten adres do przeglądarki:"
    : "If the button doesn't work, copy this URL into your browser:";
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
    </div>`;
  return { subject, html };
}

/**
 * Zgłoszenie bez imienia nie może skasować nazwiska z karty kontaktu.
 *
 * Wyzwalacz `contact_messages_to_lead` wylicza nazwisko z `name`, a z pustego
 * wychodzi pusty tekst, który nadpisuje nazwisko kontaktu o tym samym adresie
 * albo telefonie. Zapamiętujemy je przed zapisem i przywracamy tylko wtedy, gdy
 * naprawdę zniknęło.
 */
async function rememberLeadLastName(
  admin: SupabaseClient<Database>,
  tenantId: string,
  email: string,
  phone: string | undefined,
): Promise<() => Promise<void>> {
  const lookups: Array<["email_norm" | "phone_norm", string]> = [
    ["email_norm", publicLeadEmailNorm(email)],
  ];
  const phoneNorm = publicLeadPhoneNorm(phone ?? "");
  if (phoneNorm) lookups.push(["phone_norm", phoneNorm]);
  const known = new Map<string, string>();
  for (const [column, value] of lookups) {
    const { data } = await admin
      .from("crm_leads")
      .select("id, last_name")
      .eq("tenant_id", tenantId)
      .eq(column, value)
      .not("last_name", "is", null)
      .limit(5);
    for (const lead of data ?? []) if (lead.last_name) known.set(lead.id, lead.last_name);
  }
  return async () => {
    for (const [id, lastName] of known) {
      const { error } = await admin
        .from("crm_leads")
        .update({ last_name: lastName })
        .eq("id", id)
        .eq("tenant_id", tenantId)
        .eq("last_name", "");
      if (error) console.error("[contact] crm last name restore failed", error);
    }
  };
}

export const submitContactMessage = createServerFn({ method: "POST" })
  .validator((data) => ContactInput.parse(data))
  .handler(async ({ data }) => {
    const isRebuildWaitlist = data.formId === REBUILD_WAITLIST_FORM_ID;
    if (isRebuildWaitlist) {
      if (!data.consent) throw new Error("relaunch consent required");
      Object.assign(
        data,
        rebuildWaitlistPayload({ email: data.email, consent: true, lang: data.lang }),
      );
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Service-role INSERT bypasses RLS and its column DEFAULT resolves to the
    // DEFAULT tenant (no request headers on the admin client), so the message
    // - sender PII included - must be pinned explicitly to the tenant owning
    // the browsed host or it lands in another tenant's inbox.
    const [{ resolveTenantIdForHost }, { currentTenantHost }] = await Promise.all([
      import("@/lib/server/tenant.server"),
      import("@/lib/http/requestHost"),
    ]);
    const hostTenantId = await resolveTenantIdForHost(await currentTenantHost());
    if (!hostTenantId) throw new Error("tenant unresolved");

    // ---- Server-side "wymagane" enforcement ----------------------------------
    // 1) Widget-declared required list is trusted only as an addendum; the
    //    tenant policy in form_field_policies is authoritative and cannot be
    //    loosened by the client. 2) enforce_form_field_policy() checks the
    //    tenant floor; then we re-check any widget-declared keys locally.
    // Formularz rekrutacyjny (/zatrudniamy) nie stoi na zgodzie: bieżący proces
    // to art. 6 ust. 1 lit. b/c RODO (docs/RODO_REKRUTACJA_KANDYDACI_2026-11.md,
    // L3), a kandydat dostaje klauzulę informacyjną zamiast pola wyboru.
    // Wymóg `consent` z polityki pól `contact_form` dotyczy formularza
    // kontaktowego, więc dla rekrutacji jest spełniony z mocy podstawy prawnej -
    // ale w wierszu wiadomości `consent` zostaje FALSE, żeby wyzwalacz
    // `contact_messages_to_lead` nie dopisał do rejestru ogólnej „zgody RODO",
    // której kandydat nie udzielał.
    const isCareersForm = data.formId === CAREERS_FORM_ID;
    const policyPayload: Record<string, string> = {
      firstName: data.firstName ?? "",
      lastName: data.lastName ?? "",
      email: data.email,
      phone: data.phone ?? "",
      company: data.company ?? "",
      subject: data.subject ?? "",
      message: data.message,
      consent: isCareersForm || data.consent ? "1" : "",
    };
    const { data: policyErrors, error: policyErr } = await supabaseAdmin.rpc(
      "enforce_form_field_policy",
      {
        _tenant: hostTenantId,
        _form_type: "contact_form",
        _payload: policyPayload,
      },
    );
    if (policyErr) {
      console.error("[contact] policy check failed", policyErr);
    }
    // Domyślna polityka najemcy wymaga wiadomości i zgody od KAŻDEGO formularza,
    // także takiego, w którym redaktor tych pól nie pokazał. Formularz deklaruje
    // je wtedy jako nieobowiązkowe i odpada wyłącznie wymóg wypełnienia: długość,
    // format i pozostałe pola polityki obowiązują dalej, a brak zgody zapisuje
    // się jako brak zgody. Listę zamyka schemat (`CONTACT_OPTIONAL_FIELDS`).
    const waived = new Set((data.optionalFields ?? []).map((key) => `required:${key}`));
    const violations: string[] = Array.isArray(policyErrors)
      ? policyErrors.filter((entry: string) => !waived.has(entry))
      : [];
    if (Array.isArray(data.requiredFields)) {
      for (const key of data.requiredFields) {
        const v = (policyPayload[key] ?? "").trim();
        if (!v) violations.push(`required:${key}`);
      }
    }
    if (violations.length) {
      throw new Error(`policy_violation:${Array.from(new Set(violations)).join(",")}`);
    }

    // ---- Custom (hybrid) fields --------------------------------------------
    // Sanitised once and reused for the contact_messages row and the CRM upsert,
    // so the inbox and the CRM never disagree about what the candidate sent.
    const customFields: Record<string, string> = { ...(data.custom ?? {}) };
    if (customFields.cv_path !== undefined) {
      // SECURITY: `cv_path` is caller-supplied and the admin panel signs it
      // blindly (`signCvUrl`). Only a path inside THIS host tenant's folder
      // (`<hostTenantId>/uploads/...`, exactly what `uploadCv` produces) is
      // kept. A well-formed path of ANOTHER tenant used to pass the shape check
      // and land in this tenant's inbox, which opened the other tenant's CV to
      // this tenant's staff. The DB enforces the same rule
      // (`career_cv_path_guard`); dropping here keeps the submission alive.
      const cvPath = customFields.cv_path.trim();
      if (isCareerCvPathOfTenant(cvPath, hostTenantId)) {
        customFields.cv_path = cvPath;
      } else {
        // A link-only application sends an empty path - not worth a warning.
        if (cvPath !== "") {
          console.warn(
            isCareerCvPath(cvPath)
              ? "[contact] rejected cv_path outside host tenant"
              : "[contact] rejected cv_path shape",
          );
        }
        delete customFields.cv_path;
        delete customFields.cv_file_name;
      }
    }
    if (customFields.cv_url !== undefined) {
      // Schemeless input ("linkedin.com/in/x") passes the form's URL check but
      // renders as a RELATIVE href in the panel. Store it normalised.
      const normalized = normalizeCvUrl(customFields.cv_url);
      if (normalized) customFields.cv_url = normalized;
      else delete customFields.cv_url;
    }

    // Extract client IP + UA from request headers (defensive: proxy chains vary)
    let clientIp: string | null = null;
    let userAgent: string | null = null;
    try {
      const req = getRequest();
      // Jedna definicja „kto dzwoni" na całe repo (`@/lib/http/rateLimit`):
      // `cf-connecting-ip` -> `x-real-ip` -> OSTATNI wpis `x-forwarded-for`.
      // Pierwszy wpis XFF dopisuje klient, więc kubełek po nim kluczowany
      // rotował się jednym nagłówkiem.
      const subject = rateLimitIpSubject(req.headers);
      clientIp = subject === "unknown" ? null : subject;

      userAgent = req.headers.get("user-agent");
    } catch {
      // request context unavailable (e.g. non-HTTP invocation) - fine
    }

    // Abuse guard: this public endpoint sends an auto-reply (and, on opt-in, a
    // DOI confirmation) to the caller-supplied address, so it can be used to
    // bomb inboxes / burn the Resend quota. Cap submissions per client IP. Fail
    // open when the IP is unknown (rare) rather than blocking legitimate users.
    {
      const { rateLimit } = await import("@/lib/server/rate-limit.server");
      // Per-IP cap. Fail CLOSED on unknown IP (shared bucket) so stripping or
      // rotating the x-forwarded-for header cannot bypass the limit.
      const ipOk = await rateLimit({
        scope: "contact.submit",
        subjectId: clientIp ?? "unknown-ip",
        max: 5,
        windowMinutes: 10,
      });
      if (!ipOk) throw new Error("rate_limited");
      // Per-RECIPIENT cap: the auto-reply / DOI is sent to the submitted
      // address, so this is the real inbox-bomb guard - it holds even when the
      // attacker rotates IPs or strips the forwarded-for header.
      const recipientOk = await rateLimit({
        scope: "contact.recipient",
        subjectId: data.email.trim().toLowerCase(),
        max: 3,
        windowMinutes: 60,
      });
      if (!recipientOk) throw new Error("rate_limited");
    }

    // Ładunek zgód -> pozycje do zapisu (I9d-Y2b, `sanitizeConsentEntries`):
    // pozycja `email_measurement` z formularza znika ZAWSZE (zgodę na pomiar
    // zapisuje wyłącznie baza po decyzji właściciela skrzynki), deklaracja
    // osobnego pola przechodzi tylko z treścią i wersją z rejestru i obok
    // zgody na newsletter, a wersja z rejestru zostaje wyłącznie przy treści
    // tej wersji. Zgody na newsletter idą do subskrybenta niżej (wyzwalacz
    // rejestru loguje DOKŁADNIE tę treść zamiast tekstu zastępczego).
    //
    // Rekrutacja ma własny rejestr treści (`recruitmentConsent.ts`): zostają
    // wyłącznie zgody na przyszłe rekrutacje i na dane ponad art. 22¹ KP,
    // z treścią KANONICZNĄ wersji - tekst z przeglądarki nie trafia do dowodu.
    // Newsletter i marketing z tego formularza odpadają: dane kandydata nie
    // mogą zasilić komunikacji marketingowej (art. 5 ust. 1 lit. b RODO).
    // Rejestr treści zgód rekrutacyjnych ładowany wyłącznie dla formularza
    // kariery: ten moduł importują publiczne formularze, a pełne treści PL/EN
    // nie mają jechać w ich chunkach (granica budżetu PUBLIC).
    const recruitment = isCareersForm ? await import("@/lib/careers/recruitmentConsent") : null;
    const normalizedConsents: Array<{
      key: string;
      text: string;
      version?: string;
      given?: boolean;
      lang?: string;
    }> = recruitment
      ? recruitment.canonicalizeRecruitmentConsents(data.consents ?? [], data.lang)
      : sanitizeConsentEntries(data.consents ?? []);
    const newsletterOptIn = isCareersForm ? false : (data.newsletterOptIn ?? false);
    const isDeclaration = (entry: { key: string }) =>
      normalizeConsentKey(entry.key) === EMAIL_MEASUREMENT_DECLARED_KEY;
    // Deklaracja pola pomiaru należy WYŁĄCZNIE do subskrybenta (stan oferty
    // w SQL czyta `newsletter_subscribers.consents`); w `contact_messages`
    // wyzwalacz kontaktu zalogowałby ją jako „zgodę".
    const messageConsents = normalizedConsents.filter((entry) => !isDeclaration(entry));
    const receivedAt = new Date().toISOString();
    const newsletterConsents = normalizedConsents
      .filter(
        (entry) =>
          (/^(newsletter|marketing)/.test(entry.key) && entry.given !== false) ||
          isDeclaration(entry),
      )
      .map((entry) => ({ ...entry, received_at: receivedAt }));
    const measurementDeclared = hasMeasurementDeclaration(newsletterConsents);

    // Czy kontakt istniał PRZED tym zgłoszeniem. Odczyt musi stać przed zapisem
    // wiadomości: wyzwalacz `contact_messages_to_lead` zakłada kartę w tej samej
    // transakcji, więc pytanie zadane później zawsze widziało „istniejący"
    // kontakt i LinkedIn czy stanowisko nie trafiały na nową kartę. Błąd odczytu
    // znaczy „istnieje" - publiczny formularz nie uzupełnia cudzej karty.
    let leadExisted = true;
    try {
      const existingLead = await supabaseAdmin
        .from("crm_leads")
        .select("id")
        .eq("tenant_id", hostTenantId)
        .eq("email_norm", publicLeadEmailNorm(data.email))
        .limit(1)
        .maybeSingle();
      leadExisted = existingLead.error !== null || existingLead.data !== null;
    } catch (e) {
      console.error("[contact] crm lookup threw", e);
    }
    const keepLastName = data.name
      ? null
      : await rememberLeadLastName(supabaseAdmin, hostTenantId, data.email, data.phone);

    const { data: inserted, error } = await supabaseAdmin
      .from("contact_messages")
      .insert({
        tenant_id: hostTenantId,
        name: data.name,
        first_name: data.firstName ?? null,
        last_name: data.lastName ?? null,
        email: data.email,
        phone: data.phone ?? null,
        company: data.company ?? null,
        subject: data.subject ?? null,
        message: data.message,
        consent: isCareersForm ? false : data.consent,
        lang: data.lang,
        recipient: null,
        newsletter_opt_in: newsletterOptIn,
        source: data.source ?? null,
        form_id: data.formId ?? null,
        form_name: data.formName ?? null,
        page_url: data.pageUrl ?? null,
        referer: data.referer ?? null,
        ip: clientIp,
        user_agent: userAgent,
        consents: messageConsents,
        custom: Object.keys(customFields).length ? customFields : {},
        status: "new",
      })
      .select("id, tenant_id")
      .single();
    if (error || !inserted) throw new Error(error?.message ?? "insert failed");
    await keepLastName?.();

    if (isRebuildWaitlist) {
      const { notifyOwner } = await import("@lovable.dev/email-js");
      const result = await notifyOwner(
        {
          subject: "New European Strategies - zapis na listę oczekujących",
          text: `E-mail: ${data.email}\nJęzyk: ${data.lang}\n\n${data.message}`,
          replyTo: data.email,
        },
        {
          apiKey: process.env["LOVABLE_API_KEY"],
          idempotencyKey: `rebuild-waitlist-${inserted.id}`,
        },
      );
      console.log("owner notification", JSON.stringify(result));
    }

    // Push contact into CRM (append-only aliases so history is preserved).
    try {
      // Hybrid "custom" fields are the only place widgets can declare a
      // LinkedIn / position / country (the recruitment form on /zatrudniamy
      // sends `custom.linkedin`). Forward them into the matching first-class
      // lead columns - previously they were hard-coded to "" here, so the CRM
      // contact card showed no LinkedIn even though the candidate gave one and
      // the value sat in aliases.custom, unread by any screen.
      const pickCustom = (key: string): string => (customFields[key] ?? "").trim();

      // Formularz jest publiczny, więc nie wolno mu uzupełniać cudzej karty:
      // istniejący kontakt dostaje tylko historię, a nowy nie jest dopasowywany
      // po samym imieniu i nazwisku (reguła w `publicFormLead.ts`).
      const leadPlan = planPublicLeadSync(leadExisted, {
        firstName: data.firstName?.trim() ?? "",
        lastName: data.lastName?.trim() ?? "",
        phone: data.phone?.trim() ?? "",
        company: data.company?.trim() ?? "",
        position: pickCustom("position"),
        linkedin: pickCustom("linkedin"),
        country: pickCustom("country"),
      });

      const { data: leadId, error: crmErr } = await supabaseAdmin.rpc("crm_upsert_from_form", {
        _tenant: inserted.tenant_id,
        _email: data.email,
        _first_name: leadPlan.rpcFields.firstName,
        _last_name: leadPlan.rpcFields.lastName,
        _phone: leadPlan.rpcFields.phone,
        _company: leadPlan.rpcFields.company,
        _position: leadPlan.rpcFields.position,
        _linkedin: leadPlan.rpcFields.linkedin,
        _country: leadPlan.rpcFields.country,
        _source: `contact-form${data.source ? `:${data.source}` : ""}`,
        _custom: Object.keys(customFields).length ? customFields : {},
      });
      if (crmErr) console.error("[contact] crm sync failed", crmErr);

      // Mark job applicants so they are distinguishable in the CRM (the RPC
      // leaves source_type at its 'manual' default, which reads as "typed in by
      // hand"). Guarded by `.in(...)`: a paying subscriber or club member who
      // applies for a job keeps the stronger classification, and the whole
      // decision is one atomic UPDATE rather than a read-then-write race.
      // Tylko kontakt założony tym zgłoszeniem: formularz jest publiczny, więc
      // cudzy adres nie może przestawić klasyfikacji istniejącej karty.
      if (isCareersForm && !leadExisted && typeof leadId === "string") {
        const { error: stampErr } = await supabaseAdmin
          .from("crm_leads")
          .update({ source_type: "careers" })
          .eq("id", leadId)
          .in("source_type", ["manual", "contact_form", "newsletter"]);
        if (stampErr) console.error("[contact] careers source_type stamp failed", stampErr);
      }

      // Imię i nazwisko nowego kontaktu: tylko wiersz utworzony przed chwilą
      // i wciąż bez nazwiska, więc zapis nie sięgnie starszej karty.
      if (leadPlan.nameBackfill && typeof leadId === "string") {
        const { error: nameErr } = await supabaseAdmin
          .from("crm_leads")
          .update(leadPlan.nameBackfill)
          .eq("id", leadId)
          .eq("tenant_id", inserted.tenant_id)
          .is("first_name", null)
          .is("last_name", null)
          .gte("created_at", new Date(Date.now() - PUBLIC_LEAD_FRESH_WINDOW_MS).toISOString());
        if (nameErr) console.error("[contact] crm name backfill failed", nameErr);
      }
    } catch (e) {
      console.error("[contact] crm sync threw", e);
    }

    const { data: cfs } = await supabaseAdmin
      .from("contact_form_settings")
      .select("*")
      .eq("tenant_id", inserted.tenant_id)
      .maybeSingle();
    const settings = cfs as Record<string, unknown> | null;

    const fromAddress =
      settings?.from_address && settings?.from_name
        ? `${settings.from_name as string} <${settings.from_address as string}>`
        : (settings?.from_address as string | undefined);

    // Rekrutacja: potwierdzenie E0 (informacja o retencji i zgodach) zamiast
    // ogólnej autoodpowiedzi oraz powiadomienie personelu BEZ danych osobowych
    // (docs/RODO_REKRUTACJA_KANDYDACI_2026-11.md, D.6 i L9). E0 wychodzi także
    // przy wyłączonej autoodpowiedzi formularza kontaktowego - to wiadomość
    // organizacyjna o przetwarzaniu danych, nie grzecznościowa.
    const careerMail = recruitment
      ? await (async () => {
          const [
            { buildApplicationReceivedEmail, buildApplicationAdminNotice },
            { publicFacingOrigin },
          ] = await Promise.all([
            import("@/lib/careers/recruitmentEmails"),
            import("@/lib/http/host"),
          ]);
          // Ten sam kanoniczny adres co E1-E5: host podglądu albo hostingu
          // (`*.lovable.app`) nigdy nie trafia do linków w poczcie.
          let origin = "";
          try {
            origin = publicFacingOrigin(new URL(getRequest().url).host);
          } catch {
            origin = publicFacingOrigin(null);
          }
          const roleLabel = (customFields.role_label ?? "").trim() || (data.subject ?? "").trim();
          const futureConsent = normalizedConsents.some(
            (c) => c.key === recruitment.RECRUITMENT_FUTURE_KEY,
          );
          // Proces zakłada wyzwalacz przy INSERT, więc nonce i termin zgody już
          // są. Awaria odczytu = wiadomość z terminem liczonym od wpływu
          // i adresem e-mail zamiast linku - nigdy brak potwierdzenia. Okres
          // przechowywania jest stały (CHECK 365 dni), więc E0 bierze go ze
          // stałej, bez zapytania o ustawienia najemcy.
          const appRead = await supabaseAdmin
            .from("career_applications")
            .select("id, consent_nonce, future_consent_until")
            .eq("message_id", inserted.id)
            .eq("tenant_id", inserted.tenant_id)
            .maybeSingle();
          const app = appRead.error ? null : appRead.data;
          const futureConsentUntil = app?.future_consent_until
            ? new Date(app.future_consent_until)
            : null;
          // Link wycofania (art. 7 ust. 3 RODO: wycofanie tak łatwe jak udzielenie).
          let withdrawUrl: string | null = null;
          if (futureConsent && app?.id && app.consent_nonce && futureConsentUntil) {
            try {
              const [{ signCareerConsentToken }, { careerConsentUrl }] = await Promise.all([
                import("@/lib/careers/futureConsentToken.server"),
                import("@/lib/careers/futureConsentLink"),
              ]);
              withdrawUrl = careerConsentUrl(
                origin,
                signCareerConsentToken({
                  applicationId: app.id,
                  nonce: app.consent_nonce,
                  expiresAt: futureConsentUntil,
                }),
                data.lang,
                "withdraw",
              );
            } catch (err) {
              console.error(
                "[contact] career withdraw link skipped",
                err instanceof Error ? err.message : err,
              );
            }
          }
          return {
            reply: buildApplicationReceivedEmail({
              withdrawUrl,
              lang: data.lang,
              firstName: data.firstName ?? "",
              roleLabel,
              futureConsent,
              extraDataConsent: normalizedConsents.some(
                (c) => c.key === recruitment.RECRUITMENT_EXTRA_KEY,
              ),
              receivedAt: new Date(receivedAt),
              futureConsentUntil,
              noticeUrl: `${origin}${recruitment.recruitmentNoticeHref(data.lang)}`,
            }),
            notice: buildApplicationAdminNotice({
              roleLabel,
              department: customFields.department ?? "",
              lang: data.lang,
              futureConsent,
              panelUrl: `${origin}/admin/careers`,
            }),
          };
        })()
      : null;

    // 1) Auto-reply to sender
    let autoReplyResult: { ok: boolean; error?: string } = { ok: false, error: "skipped" };
    if (careerMail) {
      autoReplyResult = await sendEmail({
        to: data.email,
        subject: careerMail.reply.subject,
        html: careerMail.reply.html,
        from: fromAddress,
      });
    } else if (!isRebuildWaitlist && settings?.auto_reply_enabled !== false) {
      const reply = buildAutoReply(data, settings);
      autoReplyResult = await sendEmail({
        to: data.email,
        subject: reply.subject,
        html: reply.html,
        from: fromAddress,
      });
    }

    // 2) Admin notification
    const adminTo = (settings?.default_recipient as string | null) || null;
    let adminResult: { ok: boolean; error?: string } = { ok: false, error: "no_recipient" };
    if (!isRebuildWaitlist && settings?.notify_admin_enabled !== false && adminTo) {
      const notice = careerMail ? careerMail.notice : buildAdminNotice(data);
      adminResult = await sendEmail({
        to: adminTo,
        subject: notice.subject,
        html: notice.html,
        from: fromAddress,
      });
    }

    if (autoReplyResult.ok || adminResult.ok) {
      await supabaseAdmin
        .from("contact_messages")
        .update({ confirmation_sent_at: new Date().toISOString() })
        .eq("id", inserted.id);
    }

    // 3) Newsletter opt-in with double opt-in
    let doiResult: {
      ok: boolean;
      status?: "pending" | "subscribed" | "exists";
      error?: string;
    } | null = null;
    if (newsletterOptIn) {
      // Key the subscriber on the lowercased email, matching every other write
      // path (newsletter.functions.ts, newsletter-admin). The DB's
      // (tenant_id, lower(email)) unique index otherwise rejects a mixed-case
      // opt-in as a duplicate and the raw Postgres error surfaced to the user.
      const subscriberEmail = data.email.toLowerCase();
      const { data: nls } = await supabaseAdmin
        .from("newsletter_settings")
        .select("double_opt_in, enabled")
        .eq("tenant_id", inserted.tenant_id)
        .maybeSingle();

      const doiConfigured =
        (nls?.double_opt_in ?? true) !== false &&
        (settings?.newsletter_double_optin ?? true) !== false;

      // Check existing subscriber to avoid resetting an already-confirmed one.
      const { data: existing } = await supabaseAdmin
        .from("newsletter_subscribers")
        .select("id, status, consents")
        .eq("tenant_id", inserted.tenant_id)
        .eq("email", subscriberEmail)
        .maybeSingle();

      if (existing?.status === "subscribed") {
        // Zapisany adres zaznaczył osobne pole pomiaru (I9d-Y2b) - jak gałąź
        // `exists` zapisu na newsletter: deklaracja do `consents` i prośba do
        // właściciela skrzynki; wynik formularza bez zmian.
        const declaration = newsletterConsents.find(isDeclaration);
        if (declaration) {
          const { declareMeasurementForExisting } =
            await import("@/lib/newsletter/measurementSignup.server");
          await declareMeasurementForExisting(
            supabaseAdmin,
            { id: existing.id, tenantId: inserted.tenant_id, consents: existing.consents },
            declaration,
            "contact",
          );
        }
        // Wynik jak dla nowego adresu - formularz nie zdradza, kto jest na liście.
        doiResult = { ok: true, status: doiConfigured ? "pending" : "subscribed" };
      } else if (doiConfigured || existing) {
        // Adres JUŻ ZNANY (oczekujący albo wypisany) wraca na listę wyłącznie
        // po kliknięciu linku z e-maila, także przy wyłączonym double opt-in,
        // i dostaje tylko nowy cykl potwierdzenia ze zgodami tego żądania:
        // formularz jest publiczny, więc obcy nie nadpisze jego danych.
        const token = hexToken(32);
        const expires = new Date(Date.now() + DOI_TTL_MS).toISOString();
        const { data: pending, error: upErr } = existing
          ? await supabaseAdmin
              .from("newsletter_subscribers")
              .update({
                status: "pending",
                confirmed_at: null,
                confirmation_token: token,
                confirmation_expires_at: expires,
                consents: newsletterConsents,
              })
              .eq("id", existing.id)
              .eq("tenant_id", inserted.tenant_id)
              .select("id")
              .single()
          : await supabaseAdmin
              .from("newsletter_subscribers")
              .upsert(
                {
                  email: subscriberEmail,
                  display_name: data.name,
                  tenant_id: inserted.tenant_id,
                  language: data.lang,
                  status: "pending",
                  source: "contact-form",
                  confirmation_token: token,
                  confirmation_expires_at: expires,
                  consents: newsletterConsents,
                },
                { onConflict: "tenant_id,email" },
              )
              .select("id")
              .single();

        if (upErr) {
          doiResult = { ok: false, error: upErr.message };
        } else {
          // Zaznaczone osobne pole pomiaru (I9d-Y2b R1): link niesie sekret
          // skrzynki `m` (podpis HMAC: subskrybent, adres, wersja treści,
          // termin) - tylko z nim strona potwierdzenia pokaże kartę zgody;
          // sam token DOI widział personel. Brak id = mail bez karty i notki.
          let measurementSecret: string | null = null;
          if (measurementDeclared) {
            const { doiMeasurementTokenFor } =
              await import("@/lib/privacy/measurementToken.server");
            measurementSecret = doiMeasurementTokenFor(pending?.id, subscriberEmail);
            if (!measurementSecret) {
              console.error("[contact] measurement secret skipped: subscriber id missing");
            }
          }
          const origin = originFromRequest();
          const confirmUrl = withDoiMeasurementSecret(
            `${origin}/api/public/newsletter/confirm?token=${encodeURIComponent(token)}`,
            measurementSecret,
          );
          const doiMail = buildDoiEmail(data, confirmUrl, measurementSecret !== null);
          const send = await sendEmail({
            to: data.email,
            subject: doiMail.subject,
            html: doiMail.html,
            from: fromAddress,
          });
          doiResult = send.ok
            ? { ok: true, status: "pending" }
            : { ok: false, status: "pending", error: send.error };
        }
      } else {
        // Single opt-in path
        const { data: saved, error: upErr } = await supabaseAdmin
          .from("newsletter_subscribers")
          .upsert(
            {
              email: subscriberEmail,
              display_name: data.name,
              tenant_id: inserted.tenant_id,
              language: data.lang,
              status: "subscribed",
              confirmed_at: new Date().toISOString(),
              source: "contact-form",
              consents: newsletterConsents,
            },
            { onConflict: "tenant_id,email" },
          )
          .select("id")
          .single();
        // Zaznaczone pole pomiaru bez double opt-in -> prośba do właściciela
        // skrzynki (I9d-Y2b); błąd nie psuje zgłoszenia.
        if (!upErr && measurementDeclared) {
          const { requestMeasurementAfterSignup } =
            await import("@/lib/newsletter/measurementSignup.server");
          await requestMeasurementAfterSignup(supabaseAdmin, saved?.id, "contact");
        }
        doiResult = upErr
          ? { ok: false, error: upErr.message }
          : { ok: true, status: "subscribed" };
      }
    }

    return {
      ok: true as const,
      id: inserted.id,
      emails: {
        autoReply: autoReplyResult.ok,
        admin: adminResult.ok,
        newsletter: doiResult,
      },
    };
  });
