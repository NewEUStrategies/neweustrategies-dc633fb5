import { PlatformSelect } from "@/components/ui/platform-select";
// Dynamic, themable contact-form widget with configurable fields,
// columns, button placement, light/dark backgrounds, image background,
// and six subtle animated background variants.
import {
  cloneElement,
  isValidElement,
  useEffect,
  useId,
  useMemo,
  useState,
  type CSSProperties,
  type FormEvent,
  type ReactElement,
  type ReactNode,
} from "react";

import { useServerFn } from "@tanstack/react-start";
import { SubscribeButton } from "@/components/ui/subscribe-button";
import { submitContactMessage } from "@/lib/contact.functions";
import { newsletterConsentPayload, resolveNewsletterConsent } from "@/lib/newsletter/consentText";
import { NewsletterConsentText } from "@/components/newsletter/NewsletterConsentText";
import {
  collectCustomValues,
  parseCustomFields,
  pickLabel,
  pickPlaceholder,
  readI18nOverride,
  validateCustom,
  type CustomField,
} from "@/lib/content-model/formFields";
import { safeImageUrl, hardenStyleCss } from "@/lib/sanitize";
import { floatingPlaceholder } from "@/components/ui/floating-input";
import { Checkbox } from "@/components/ui/checkbox";
import { trackFormConversion } from "@/lib/analytics/conversions";
import { CONTACT_FIELD_LIMITS, type ContactOptionalField } from "@/lib/forms/contactLimits";
import { legibleConsentFontPx } from "@/lib/forms/consentTypography";
import { surfaceInkCss } from "@/lib/theme/ownColor";
import { CharacterCounter } from "@/components/forms/CharacterCounter";

type Lang = "pl" | "en";
type Cfg = Record<string, unknown>;

function s(data: Cfg, key: string, fallback = ""): string {
  const v = data[key];
  return typeof v === "string" ? v : fallback;
}
function bool(data: Cfg, key: string, fallback = false): boolean {
  const v = data[key];
  if (typeof v === "boolean") return v;
  if (typeof v === "string") return v === "1" || v === "true";
  if (typeof v === "number") return v !== 0;
  return fallback;
}
function num(data: Cfg, key: string, fallback: number): number {
  const v = data[key];
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "" && !Number.isNaN(Number(v))) return Number(v);
  return fallback;
}

const T = {
  pl: {
    firstName: "Imię",
    lastName: "Nazwisko",
    email: "E-mail",
    phone: "Telefon",
    company: "Firma",
    subject: "Temat",
    message: "Wiadomość",
    consent: "Wyrażam zgodę na przetwarzanie danych w celu odpowiedzi na zapytanie.",
    required: "Pole wymagane",
    invalidEmail: "Niepoprawny adres e-mail",
    sending: "Wysyłanie...",
    error: "Wystąpił błąd. Spróbuj ponownie.",
    tooLong: "Przekroczono limit znaków",
  },
  en: {
    firstName: "First name",
    lastName: "Last name",
    email: "Email",
    phone: "Phone",
    company: "Company",
    subject: "Subject",
    message: "Message",
    consent: "I agree to processing of my data to receive a reply.",
    required: "Required field",
    invalidEmail: "Invalid email address",
    sending: "Sending...",
    error: "Something went wrong. Please try again.",
    tooLong: "Character limit exceeded",
  },
} as const;

/**
 * Render consent text with inline markdown links: [label](https://url).
 * Only http(s), mailto: and same-site "/..." URLs are allowed; everything
 * else is stripped down to plain text. Returns a JSX fragment.
 */
function renderConsentText(text: string): ReactNode {
  if (!text) return null;
  const re = /\[([^\]]+)\]\(([^)]+)\)/g;
  const out: ReactNode[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const label = m[1];
    const raw = m[2].trim();
    const safe =
      /^https?:\/\//i.test(raw) || /^mailto:/i.test(raw) || raw.startsWith("/") ? raw : "";
    if (safe) {
      const external = /^https?:\/\//i.test(safe);
      out.push(
        <a
          key={`l-${i++}`}
          href={safe}
          className="underline underline-offset-2 hover:opacity-80"
          target={external ? "_blank" : undefined}
          rel={external ? "noopener noreferrer" : undefined}
        >
          {label}
        </a>,
      );
    } else {
      out.push(label);
    }
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return <>{out}</>;
}

export function ContactFormView({
  data,
  lang,
  widgetId,
}: {
  data: Cfg;
  lang: Lang;
  /**
   * Stałe id węzła widgetu, wysyłane jako `form_id`. `useId` zależy od układu
   * strony, więc warunek automatyzacji na konkretny formularz przestawał
   * pasować po jej przebudowie.
   */
  widgetId?: string;
}) {
  const t = T[lang];
  const submit = useServerFn(submitContactMessage);
  // Tylko do identyfikatorów w HTML-u.
  const formId = useId();
  const [status, setStatus] = useState<"idle" | "sending" | "ok" | "err">("idle");
  const [errors, setErrors] = useState<Record<string, string>>({});
  // Pole „newsletter" kontrolowane (I9d-Y2b): od jego stanu zależy osobne
  // pole zgody na pomiar - aktywne tylko przy zaznaczonym newsletterze
  // i czyszczone przy jego odznaczeniu (deklaracja pomiaru bez zgody na
  // newsletter nie ma sensu - serwer i tak by ją usunął).
  const [newsletterOptIn, setNewsletterOptIn] = useState(false);

  const variant = s(data, "variant", "card");
  const title = s(data, `title_${lang}`);
  const subtitle = s(data, `subtitle_${lang}`);
  // Wyczyszczone pole w panelu zapisuje pusty tekst - to też „użyj domyślnego".
  const submitLabel = s(data, `submitLabel_${lang}`).trim() || (lang === "pl" ? "Wyślij" : "Send");
  const successMsg = s(data, `successMsg_${lang}`).trim() || (lang === "pl" ? "Wysłano!" : "Sent!");
  const iconUrl = s(data, "iconUrl");
  // Pole „newsletter" (I9d-Y2b): etykieta pusta albo domyślna (rejestr
  // buildera kopiował ją do treści strony) = pełna treść zgody (b, bez
  // pomiaru - pomiar ma osobne pole) z jednego źródła; etykieta własna - bez
  // zmian i bez wersji.
  const newsletterConsent = resolveNewsletterConsent(s(data, `newsletterLabel_${lang}`), lang);

  // Backward compat: legacy `showName` toggled both name parts together.
  const legacyShowName = data.showName === undefined ? null : bool(data, "showName", true);
  const showFirstName = bool(data, "showFirstName", legacyShowName ?? true);
  const showLastName = bool(data, "showLastName", legacyShowName ?? true);
  const showPhone = bool(data, "showPhone");
  const showCompany = bool(data, "showCompany");
  const showSubject = bool(data, "showSubject", true);
  const showMessage = bool(data, "showMessage", true);
  // per-field "wymagane" (spójne z tabelą form_field_policies). Adres e-mail
  // nie ma przełączników: to jedyny kanał odpowiedzi i serwer zawsze go
  // wymaga, więc dawne `showEmail`/`requireEmail` w treści nic nie znaczą.
  const requireFirstName = bool(data, "requireFirstName", true);
  const requireLastName = bool(data, "requireLastName", false);
  const requirePhone = bool(data, "requirePhone", false);
  const requireCompany = bool(data, "requireCompany", false);
  const requireSubject = bool(data, "requireSubject", false);
  const requireMessage = bool(data, "requireMessage", true);
  const requireConsent = bool(data, "requireConsent", true);
  const showNewsletter = bool(data, "showNewsletterOptIn");
  const consentTextRaw = s(data, `consentText_${lang}`).trim() || t.consent;

  // Per-field label / placeholder overrides (fall back to defaults from `t`).
  const L = {
    firstName: readI18nOverride(data, "firstNameLabel", lang, t.firstName),
    lastName: readI18nOverride(data, "lastNameLabel", lang, t.lastName),
    email: readI18nOverride(data, "emailLabel", lang, t.email),
    phone: readI18nOverride(data, "phoneLabel", lang, t.phone),
    company: readI18nOverride(data, "companyLabel", lang, t.company),
    subject: readI18nOverride(data, "subjectLabel", lang, t.subject),
    message: readI18nOverride(data, "messageLabel", lang, t.message),
  };
  const P = {
    firstName: readI18nOverride(data, "firstNamePlaceholder", lang, lang === "pl" ? "Jan" : "John"),
    lastName: readI18nOverride(
      data,
      "lastNamePlaceholder",
      lang,
      lang === "pl" ? "Kowalski" : "Doe",
    ),
    email: readI18nOverride(data, "emailPlaceholder", lang, "name@example.com"),
    phone: readI18nOverride(data, "phonePlaceholder", lang, ""),
    company: readI18nOverride(data, "companyPlaceholder", lang, ""),
    subject: readI18nOverride(data, "subjectPlaceholder", lang, ""),
    message: readI18nOverride(data, "messagePlaceholder", lang, ""),
  };
  const customFields = useMemo<CustomField[]>(
    () => parseCustomFields(data.customFields),
    [data.customFields],
  );

  const columns = Math.max(1, Math.min(3, num(data, "columns", 2)));
  // `left` to zapis domyślny: przycisk obok zgód, a na telefonie pod nimi.
  const buttonAlign = s(data, "buttonAlign", "left") as
    "left" | "start" | "center" | "right" | "full";
  const buttonPosition = s(data, "buttonPosition", "bottom") as "bottom" | "inline-right";
  const buttonVariant = s(data, "buttonVariant", "solid") as
    "solid" | "outline" | "ghost" | "gradient";
  const buttonSize = s(data, "buttonSize", "md") as "sm" | "md" | "lg";

  const bgLight = s(data, "bgLight");
  const bgDark = s(data, "bgDark");
  const textColor = s(data, "textColor");
  const borderColor = s(data, "borderColor");
  const radiusPx = num(data, "radiusPx", 12);
  const paddingPx = num(data, "paddingPx", 32);
  // Validate as image URLs at the source: rejects javascript:/other schemes and
  // any breakout payload before either the inline style or the mobile <style>.
  const bgImage = safeImageUrl(s(data, "bgImage"));
  const bgImageMobile = safeImageUrl(s(data, "bgImageMobile"));
  const bgOverlay = num(data, "bgOverlay", 0);
  const phoneImageCss = `[data-cf-shell="${formId}"] .cf-bg--image{background-image:url("${bgImageMobile}") !important}`;

  // Font-size overrides (px). 0 = leave default.
  const titleSize = num(data, "titleSize", 0);
  const descriptionSize = num(data, "descriptionSize", 0);
  const labelSize = num(data, "labelSize", 0);
  const placeholderSize = num(data, "placeholderSize", 0);
  const buttonFontSize = num(data, "buttonFontSize", 0);
  // Zgody nie schodzą poniżej progu czytelności (RODO art. 7 ust. 2);
  // 0 / brak = domyślny rozmiar bez reguły.
  const consentSize = legibleConsentFontPx(num(data, "consentSize", 0)) ?? 0;

  const shellStyle = useMemo<CSSProperties>(() => {
    const css: Record<string, string> = {
      "--cf-bg-light": bgLight || "transparent",
      "--cf-bg-dark": bgDark || bgLight || "transparent",
      "--cf-radius": `${radiusPx}px`,
      "--cf-padding": `${paddingPx}px`,
    };
    if (textColor) css["--cf-text"] = css["--own-color"] = textColor;
    if (borderColor) css["--cf-border"] = borderColor;
    return css as CSSProperties;
  }, [bgLight, bgDark, textColor, borderColor, radiusPx, paddingPx]);

  // Scoped CSS for per-instance font sizes. Empty (0) values are skipped so
  // Tailwind defaults still apply.
  const fontSizeCss = useMemo(() => {
    // Powtórzony atrybut: `!important` mają też rozmiary motywu (nagłówki na
    // telefonie, etykiety, pola), więc rozstrzyga waga selektora.
    const scope = `[data-cf-id="${formId}"].cf-inner${"[data-cf-id]".repeat(5)}`;
    const rules: string[] = [];
    // NOTE: `!important` is required so the per-instance font-size wins over
    // the theme `text-*` scale (`[data-theme-typography]` in styles.css) and any
    // Tailwind text-* utility on the element (labels/consent/subtitle).
    if (titleSize > 0)
      rules.push(`${scope} .cf-title{font-size:${titleSize}px !important;line-height:1.2;}`);
    if (descriptionSize > 0)
      rules.push(`${scope} .cf-subtitle{font-size:${descriptionSize}px !important;}`);
    if (labelSize > 0)
      rules.push(`${scope} label:not(.cf-consent){font-size:${labelSize}px !important;}`);
    if (placeholderSize > 0) {
      rules.push(
        `${scope} .cf-input,${scope} .cf-input::placeholder{font-size:${placeholderSize}px !important;}`,
      );
      // iOS przybliża stronę po wejściu w pole z pismem poniżej 16 px.
      if (placeholderSize < 16)
        rules.push(`@media (max-width:767px){${scope} .cf-input{font-size:16px !important;}}`);
    }
    if (buttonFontSize > 0)
      rules.push(`${scope} .cf-submit{font-size:${buttonFontSize}px !important;}`);
    if (consentSize > 0) rules.push(`${scope} .cf-consent{font-size:${consentSize}px !important;}`);
    return rules.join("");
  }, [formId, titleSize, descriptionSize, labelSize, placeholderSize, buttonFontSize, consentSize]);

  // Builder-only: stamp data-edit-target on form elements matching cf-* classes
  // so the properties panel can highlight the exact preview elements it changes.
  useEffect(() => {
    const root = document.querySelector<HTMLElement>(`[data-cf-id="${formId}"]`);
    if (!root) return;
    const pairs: Array<[string, string]> = [
      [".cf-title", "titleSize"],
      [".cf-subtitle", "descriptionSize"],
      ["label:not(.cf-consent)", "labelSize"],
      [".cf-input", "placeholderSize"],
      [".cf-submit", "buttonFontSize"],
      [".cf-consent", "consentSize"],
    ];
    for (const [sel, key] of pairs) {
      root.querySelectorAll<HTMLElement>(sel).forEach((el) => {
        el.setAttribute("data-edit-target", key);
      });
    }
  });

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    if ((fd.get("website") as string)?.length) return; // honeypot
    const firstName = String(fd.get("firstName") ?? "").trim();
    const lastName = String(fd.get("lastName") ?? "").trim();
    // Zgoda istnieje tylko wtedy, gdy osoba widziała pole i je zaznaczyła
    // (art. 7 ust. 1 RODO). Formularz bez pola wysyła `false`.
    const rodoGiven = requireConsent && fd.get("consent") === "on";
    const newsletterGiven = showNewsletter && newsletterOptIn;
    const consents: Array<{
      key: string;
      text: string;
      given: boolean;
      lang: string;
      version?: string;
    }> = [];
    if (requireConsent) {
      consents.push({ key: "rodo", text: consentTextRaw, given: rodoGiven, lang });
    }
    if (showNewsletter && newsletterGiven) {
      consents.push(newsletterConsentPayload(newsletterConsent, lang));
      // Deklaracja osobnego pola pomiaru - WYŁĄCZNIE po jego zaznaczeniu.
    }
    const requiredMap: Record<string, boolean> = {
      firstName: showFirstName && requireFirstName,
      lastName: showLastName && requireLastName,
      email: true,
      phone: showPhone && requirePhone,
      company: showCompany && requireCompany,
      subject: showSubject && requireSubject,
      message: showMessage && requireMessage,
    };
    const requiredFields = Object.entries(requiredMap)
      .filter(([, v]) => v)
      .map(([k]) => k);
    const optionalFields: ContactOptionalField[] = [
      ...(requiredMap.firstName || requiredMap.lastName ? [] : (["name"] as const)),
      ...(requiredMap.message ? [] : (["message"] as const)),
      ...(requireConsent ? [] : (["consent"] as const)),
    ];
    const payload = {
      name: [firstName, lastName].filter(Boolean).join(" "),
      firstName: firstName || undefined,
      lastName: lastName || undefined,
      email: String(fd.get("email") ?? "").trim(),
      phone: String(fd.get("phone") ?? "").trim() || undefined,
      company: String(fd.get("company") ?? "").trim() || undefined,
      subject: String(fd.get("subject") ?? "").trim() || undefined,
      message: String(fd.get("message") ?? "").trim(),
      consent: rodoGiven,
      newsletterOptIn: newsletterGiven,
      lang,
      // `recipient` is intentionally omitted from the payload - see
      // contact.functions.ts, the admin address is resolved server-side to
      // prevent open email relay abuse.
      source: typeof window !== "undefined" ? window.location.pathname : undefined,
      formId: widgetId || undefined,
      formName: title || undefined,
      pageUrl: typeof window !== "undefined" ? window.location.href : undefined,
      referer: typeof document !== "undefined" ? document.referrer || undefined : undefined,
      consents,
      requiredFields,
      optionalFields: optionalFields.length ? optionalFields : undefined,
      custom: collectCustomValues(customFields, fd),
    };

    const errs: Record<string, string> = {};
    if (requiredMap.firstName && !firstName) errs.firstName = t.required;
    if (requiredMap.lastName && !lastName) errs.lastName = t.required;
    if (!payload.email) errs.email = t.required;
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.email)) errs.email = t.invalidEmail;
    if (requiredMap.phone && !payload.phone) errs.phone = t.required;
    if (requiredMap.company && !payload.company) errs.company = t.required;
    if (requiredMap.subject && !payload.subject) errs.subject = t.required;
    if (requiredMap.message && !payload.message) errs.message = t.required;
    if (requireConsent && !payload.consent) errs.consent = t.required;
    for (const [key, limit] of Object.entries(CONTACT_FIELD_LIMITS)) {
      const value = payload[key as keyof typeof payload];
      if (typeof value === "string" && value.length > limit) errs[key] = `${t.tooLong}: ${limit}`;
    }
    Object.assign(errs, validateCustom(customFields, payload.custom, t.required, t.tooLong));

    setErrors(errs);
    if (Object.keys(errs).length) return;

    setStatus("sending");
    try {
      await submit({ data: payload });
      setStatus("ok");
      // Konwersja liczy się TYLKO po potwierdzeniu zapisu przez serwer.
      trackFormConversion({ formId: widgetId || formId, formName: title || undefined, lang });
      (e.target as HTMLFormElement).reset();
      setNewsletterOptIn(false);
    } catch {
      setStatus("err");
    }
  }

  const widthCls = (w: 1 | 2 | 3) => {
    if (columns === 1) return "sm:col-span-1";
    if (columns === 2) return w >= 2 ? "sm:col-span-2" : "sm:col-span-1";
    return w === 3 ? "sm:col-span-3" : w === 2 ? "sm:col-span-2" : "sm:col-span-1";
  };
  const gridCols =
    columns === 1 ? "grid-cols-1" : columns === 2 ? "sm:grid-cols-2" : "sm:grid-cols-3";

  // Bazowy wygląd (kolor/animacja "bubbly") pochodzi z utility `btn-bubbly`
  // używanego również przez zapis do newslettera - tutaj dokładamy tylko
  // rozmiar, wyrównanie oraz nadpisania dla wariantów niepełnych.
  const buttonClasses = useMemo(() => {
    const size =
      buttonSize === "sm"
        ? "min-h-[30px] px-3 text-xs"
        : buttonSize === "lg"
          ? "min-h-[44px] px-7 text-base"
          : "min-h-[35px] px-6 text-sm";
    const variantCls =
      buttonVariant === "outline"
        ? "!border-current !bg-transparent !text-current hover:!bg-foreground/10"
        : buttonVariant === "ghost"
          ? "!border-transparent !bg-transparent !text-current hover:!bg-foreground/10"
          : buttonVariant === "gradient"
            ? "!bg-gradient-to-r !from-primary !to-[color-mix(in_oklab,var(--primary)_70%,white)] !text-primary-foreground"
            : "";
    const align = buttonAlign === "full" ? "w-full" : "";
    return `${size} ${variantCls} ${align}`.trim();
  }, [buttonAlign, buttonVariant, buttonSize]);

  const buttonWrapCls =
    buttonAlign === "center"
      ? "flex justify-center"
      : buttonAlign === "right"
        ? "flex justify-end"
        : buttonAlign === "full"
          ? "block"
          : "flex justify-start";

  // Bez wybranego koloru tekst sam dobiera się do własnego tła.
  const autoInk = !textColor && Boolean(bgLight || bgDark);
  const light = bgLight || "transparent";
  const inkStyle = autoInk ? (
    <style>{surfaceInkCss(`[data-cf-shell="${formId}"]`, light, bgDark || light)}</style>
  ) : null;
  const shellProps = {
    className: `cf-shell cf-shell--${variant}`,
    style: shellStyle,
    "data-cf-shell": formId,
    "data-own-color": textColor || autoInk ? "" : undefined,
  };

  if (status === "ok") {
    return (
      <div {...shellProps} role="status" aria-live="polite">
        {inkStyle}
        <div className="cf-inner text-center">
          <p className="text-lg font-semibold">{successMsg}</p>
        </div>
      </div>
    );
  }

  const submitButton: ReactNode = (
    <SubscribeButton
      disabled={status === "sending"}
      loading={status === "sending"}
      loadingLabel={t.sending}
      className={`cf-submit ${buttonClasses}`}
    >
      {submitLabel}
    </SubscribeButton>
  );

  return (
    <div {...shellProps}>
      {inkStyle}
      {fontSizeCss && <style dangerouslySetInnerHTML={{ __html: fontSizeCss }} />}
      {/* Image background layer */}
      {(bgImage || bgImageMobile) && (
        <div
          className="cf-bg cf-bg--image"
          aria-hidden
          style={{
            backgroundImage: bgImage ? `url("${bgImage}")` : undefined,
          }}
        >
          {bgImageMobile && (
            <style
              dangerouslySetInnerHTML={{
                // `!important`: obraz komputerowy stoi w atrybucie `style`.
                // Druga reguła pokazuje obraz także w telefonie na kanwie.
                __html: hardenStyleCss(
                  `@media(max-width:767px){${phoneImageCss}}[data-device="mobile"] ${phoneImageCss}`,
                ),
              }}
            />
          )}
          {bgOverlay > 0 && (
            <span
              className="cf-bg__overlay"
              style={{ background: `rgba(0,0,0,${bgOverlay / 100})` }}
            />
          )}
        </div>
      )}

      <form onSubmit={onSubmit} data-cf-id={formId} className="cf-inner relative" noValidate>
        {(iconUrl || title || subtitle) && (
          <header className="mb-4">
            {iconUrl && (
              <img
                src={iconUrl}
                alt=""
                width={48}
                height={48}
                className={`rounded-md object-cover ${title || subtitle ? "mb-2" : ""}`.trim()}
              />
            )}
            {title && <h3 className="cf-title text-xl font-semibold leading-tight">{title}</h3>}
            {subtitle && (
              <p
                className={`cf-subtitle text-sm opacity-80 ${title ? "mt-2" : ""}`.trim()}
                data-typography-gap-target={title ? "" : undefined}
              >
                {subtitle}
              </p>
            )}
          </header>
        )}

        {/* honeypot */}
        <input
          type="text"
          name="website"
          tabIndex={-1}
          autoComplete="off"
          className="absolute h-0 w-0 -left-[9999px] opacity-0"
          aria-hidden="true"
        />

        <div className={`grid grid-cols-1 ${gridCols} gap-3`}>
          {showFirstName && (
            <Field
              lang={lang}
              label={L.firstName}
              required={requireFirstName}
              error={errors.firstName}
              className={widthCls(1)}
            >
              <input
                name="firstName"
                required={requireFirstName}
                className="cf-input"
                autoComplete="given-name"
                placeholder={P.firstName}
              />
            </Field>
          )}
          {showLastName && (
            <Field
              lang={lang}
              label={L.lastName}
              required={requireLastName}
              error={errors.lastName}
              className={widthCls(1)}
            >
              <input
                name="lastName"
                required={requireLastName}
                className="cf-input"
                autoComplete="family-name"
                placeholder={P.lastName}
              />
            </Field>
          )}
          <Field
            lang={lang}
            label={L.email}
            required
            error={errors.email}
            className={widthCls(showFirstName || showLastName ? 1 : 2)}
          >
            <input
              name="email"
              type="email"
              required
              className="cf-input"
              autoComplete="email"
              placeholder={P.email}
            />
          </Field>

          {showPhone && (
            <Field
              lang={lang}
              label={L.phone}
              required={requirePhone}
              error={errors.phone}
              className={widthCls(1)}
            >
              <input
                name="phone"
                type="tel"
                required={requirePhone}
                className="cf-input"
                autoComplete="tel"
                placeholder={P.phone}
              />
            </Field>
          )}
          {showCompany && (
            <Field
              lang={lang}
              label={L.company}
              required={requireCompany}
              error={errors.company}
              className={widthCls(1)}
            >
              <input
                name="company"
                required={requireCompany}
                className="cf-input"
                autoComplete="organization"
                placeholder={P.company}
              />
            </Field>
          )}
          {showSubject && (
            <Field
              lang={lang}
              label={L.subject}
              required={requireSubject}
              error={errors.subject}
              className={widthCls(columns === 3 ? 3 : 2)}
            >
              <input
                name="subject"
                required={requireSubject}
                className="cf-input"
                placeholder={P.subject}
              />
            </Field>
          )}
          {showMessage && (
            <Field
              lang={lang}
              label={L.message}
              required={requireMessage}
              error={errors.message}
              className={widthCls(columns === 3 ? 3 : 2)}
            >
              <textarea
                name="message"
                rows={10}
                required={requireMessage}
                className="cf-input resize-y"
                placeholder={P.message}
              />
            </Field>
          )}

          {customFields.map((f, index) => {
            const label = pickLabel(f, lang);
            const placeholder = pickPlaceholder(f, lang);
            const err = errors[f.id];
            const name = `custom_${f.id}`;
            const span = widthCls(f.type === "textarea" ? (columns === 3 ? 3 : 2) : 1);
            if (f.type === "checkbox") {
              // Id z `useId` + pozycja pola: `f.id` z CMS może nie być
              // poprawnym id HTML.
              const boxId = `${formId}-cf${index}`;
              return (
                <div key={f.id} className={span}>
                  <div className="widget-align-row flex items-start gap-2 text-xs opacity-90">
                    <Checkbox id={boxId} name={name} className="mt-0.5 shrink-0" />
                    <label htmlFor={boxId}>{label}</label>
                  </div>
                  {err && <span className="block text-[11px] text-destructive">{err}</span>}
                </div>
              );
            }
            if (f.type === "select") {
              return (
                <Field
                  lang={lang}
                  key={f.id}
                  label={label}
                  required={f.required}
                  error={err}
                  className={span}
                >
                  <PlatformSelect
                    name={name}
                    required={f.required}
                    className="cf-input"
                    defaultValue=""
                  >
                    <option value="" disabled>
                      {placeholder || (lang === "pl" ? "Wybierz..." : "Select...")}
                    </option>
                    {(f.options ?? []).map((o) => (
                      <option key={o.value} value={o.value}>
                        {(lang === "pl" ? o.labelPl : o.labelEn) ?? o.value}
                      </option>
                    ))}
                  </PlatformSelect>
                </Field>
              );
            }
            if (f.type === "textarea") {
              return (
                <Field
                  lang={lang}
                  key={f.id}
                  label={label}
                  required={f.required}
                  error={err}
                  className={span}
                >
                  <textarea
                    name={name}
                    rows={5}
                    required={f.required}
                    className="cf-input resize-y"
                    placeholder={placeholder}
                    maxLength={Math.min(
                      f.maxLength ?? CONTACT_FIELD_LIMITS.custom,
                      CONTACT_FIELD_LIMITS.custom,
                    )}
                  />
                </Field>
              );
            }
            return (
              <Field
                lang={lang}
                key={f.id}
                label={label}
                required={f.required}
                error={err}
                className={span}
              >
                <input
                  name={name}
                  type={f.type}
                  required={f.required}
                  className="cf-input"
                  placeholder={placeholder}
                  maxLength={Math.min(
                    f.maxLength ?? CONTACT_FIELD_LIMITS.custom,
                    CONTACT_FIELD_LIMITS.custom,
                  )}
                />
              </Field>
            );
          })}

          {/* Inline-right button slot inside grid */}
          {buttonPosition === "inline-right" && (
            <div className={`${widthCls(columns === 3 ? 3 : 2)} flex items-end justify-end`}>
              {submitButton}
            </div>
          )}
        </div>

        {(() => {
          // Atom zgody stoi OBOK etykiety (`htmlFor`), nie w niej: w formularzu
          // Radix dokłada ukryty natywny checkbox, a `<label>` może mieć tylko
          // jedną kontrolkę (Nu Html Checker). `cf-consent` (rozmiar zgód,
          // znacznik buildera, styl linków) niesie etykieta z tekstem - globalna
          // reguła `label` nie daje odziedziczyć rozmiaru z wiersza. Id z
          // `useId` + krótki sufiks (`-c` zgoda, `-n` newsletter) - mniej
          // bajtów HTML-u.
          const consentBlock =
            requireConsent || showNewsletter ? (
              <div className="space-y-1.5">
                {requireConsent && (
                  <div className="widget-align-row flex items-center gap-2 text-xs opacity-80">
                    <Checkbox
                      id={`${formId}-c`}
                      name="consent"
                      className="shrink-0"
                      aria-invalid={errors.consent ? true : undefined}
                      aria-describedby={errors.consent ? `${formId}-consent-error` : undefined}
                    />
                    <label htmlFor={`${formId}-c`} className="cf-consent">
                      {renderConsentText(consentTextRaw)}
                    </label>
                  </div>
                )}
                {/* Zgoda nie ma ścieżki `Field` (etykieta-komunikat), więc błąd
                    wymaganej zgody stoi pod polem wyboru - inaczej odmowa
                    wysyłki byłaby cicha. */}
                {requireConsent && errors.consent && (
                  <span
                    id={`${formId}-consent-error`}
                    role="alert"
                    className="block text-[11px] text-destructive"
                  >
                    {errors.consent}
                  </span>
                )}

                {showNewsletter && (
                  <div className="widget-align-row flex items-center gap-2 text-xs opacity-80">
                    <Checkbox
                      id={`${formId}-n`}
                      name="newsletter_optin"
                      className="shrink-0"
                      checked={newsletterOptIn}
                      onCheckedChange={(next) => {
                        setNewsletterOptIn(next === true);
                      }}
                    />
                    <label htmlFor={`${formId}-n`} className="cf-consent">
                      {newsletterConsent.isDefault ? (
                        <NewsletterConsentText lang={lang} />
                      ) : (
                        newsletterConsent.text
                      )}
                    </label>
                  </div>
                )}
                {/* Osobne pole zgody na pomiar (I9d-Y2b) - pod polem
                    newslettera, ta sama geometria; bez newslettera wyłączone. */}
              </div>
            ) : null;

          // Zgody wyśrodkowane w pionie względem wysokości przycisku, gdy
          // przycisk stoi pod formularzem; inaczej zostają samodzielnym blokiem.
          if (buttonPosition === "bottom") {
            // Obok zgód przycisk stoi zawsze po prawej, więc pozostałe
            // wyrównania dostają własny wiersz pod zgodami.
            const beside = buttonAlign === "left" || buttonAlign === "right";
            return (
              <div
                className={`mt-4 flex flex-col gap-3 ${beside ? "sm:flex-row sm:items-center sm:justify-between sm:gap-4" : ""}`}
              >
                {consentBlock ?? (beside ? <span /> : null)}
                <div className={`${buttonWrapCls} ${beside ? "sm:shrink-0" : ""}`}>
                  {submitButton}
                </div>
              </div>
            );
          }
          return consentBlock ? <div className="mt-3">{consentBlock}</div> : null;
        })()}

        {status === "err" && (
          <p role="alert" className="mt-2 text-sm text-destructive">
            {t.error}
          </p>
        )}
      </form>
    </div>
  );
}

function Field({
  lang,
  label,
  error,
  className,
  children,
}: {
  lang: Lang;
  label: string;
  required?: boolean;
  error?: string;
  className?: string;
  children: ReactNode;
}) {
  const baseId = useId();
  const controlId = `${baseId}-i`;
  const labelId = `${baseId}-l`;
  const counterId = `${baseId}-n`;
  const [count, setCount] = useState(0);
  // Komunikat walidacji nie jest osobnym wierszem - wchodzi w miejsce etykiety
  // wewnątrz pola. Po kliknięciu (focus) etykieta wraca do normalnej nazwy pola,
  // więc użytkownik od razu widzi, co ma wpisać. Brak dodatkowej wysokości =>
  // zero przeskoków layoutu.
  const [focused, setFocused] = useState(false);
  const showError = Boolean(error) && !focused;
  let limit: number | undefined;
  // Floating-label: wstrzykuje klasę `.input` do dziecka
  // (<input>/<textarea>/<select>), dzięki czemu label unosi się na obramowaniu.
  // Placeholder USTAWIONY przez edytora leci dalej bez zmian - CSS
  // `.input-group > .input:not(:focus)::placeholder` ukrywa go, dopóki pole nie
  // ma focusu, więc nie koliduje z etykietą, a po focusie staje się podpowiedzią.
  // Pole bez placeholdera dostaje spacer, bo `:placeholder-shown` (warunek
  // unoszenia etykiety) wymaga niepustego atrybutu.
  // Semantyczne tokeny -> działa w light+dark, i18n przez callsite.
  let injected: ReactNode = children;
  if (isValidElement(children)) {
    const el = children as ReactElement<{
      className?: string;
      placeholder?: string;
      name?: string;
      maxLength?: number;
      id?: string;
      "aria-label"?: string;
      "aria-invalid"?: boolean;
      "aria-describedby"?: string;
    }>;
    if (el.type === "input" || el.type === "textarea") {
      const key = el.props.name;
      const standardLimit =
        key && Object.prototype.hasOwnProperty.call(CONTACT_FIELD_LIMITS, key)
          ? CONTACT_FIELD_LIMITS[key as keyof typeof CONTACT_FIELD_LIMITS]
          : CONTACT_FIELD_LIMITS.custom;
      limit = Math.min(el.props.maxLength ?? standardLimit, standardLimit);
    }
    const merged = ["input", el.props.className].filter(Boolean).join(" ");
    injected = cloneElement(el, {
      className: merged,
      placeholder: floatingPlaceholder(el.props.placeholder),
      id: controlId,
      // Komunikat błędu zajmuje miejsce etykiety, więc nazwa pola wraca przez
      // `aria-label`, a komunikat staje się opisem.
      "aria-label": showError ? label : undefined,
      "aria-invalid": error ? true : undefined,
      "aria-describedby":
        [showError && labelId, limit && counterId].filter(Boolean).join(" ") || undefined,
      ...(limit ? { maxLength: limit } : {}),
    });
  }
  return (
    <div
      className={className}
      onInputCapture={(event) => {
        const control = event.target;
        if (control instanceof HTMLInputElement || control instanceof HTMLTextAreaElement) {
          setCount(control.value.length);
        }
      }}
    >
      <div
        className="input-group"
        data-invalid={error ? "true" : undefined}
        onFocusCapture={() => setFocused(true)}
        onBlurCapture={() => setFocused(false)}
      >
        {injected}
        <label
          id={labelId}
          htmlFor={controlId}
          className={`user-label${showError ? " text-destructive" : ""}`}
        >
          {showError ? error : label}
        </label>
      </div>
      {limit && <CharacterCounter id={counterId} count={count} limit={limit} lang={lang} />}
    </div>
  );
}
