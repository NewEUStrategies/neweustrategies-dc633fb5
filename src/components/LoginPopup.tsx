import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { publicAuthError } from "@/lib/auth/publicAuthError";
import { preAuthGuard } from "@/lib/auth/bruteforce.functions";
import { isMfaChallengeRequired } from "@/lib/auth/mfa";
import { MfaChallenge } from "@/components/auth/MfaChallenge";
import { useAuth } from "@/hooks/useAuth";
import { useAuthSettings } from "@/hooks/useAuthSettings";
import { useTheme } from "@/components/ThemeProvider";
import { useBrandLogoUrl } from "@/lib/brand/useBrandLogoUrl";
import { onOpenLoginPopup, type LoginPopupOptions } from "@/lib/loginPopupBus";
import "@/lib/i18n-public";
import "@/lib/i18n-public-auth";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { FloatingInput } from "@/components/ui/floating-input";
import { Eye, EyeOff } from "lucide-react";
import { toast } from "sonner";
import { buildSignupMetadata, useRegistrationFields } from "@/lib/auth/registrationFields";

/**
 * Pola profilu w szybkiej rejestracji popupu: imię i nazwisko są wymagane,
 * stanowisko, firma i LinkedIn - opcjonalne. Etykiety i placeholdery
 * pochodzą z globalnej konfiguracji pól rejestracji (jak w AuthPortal).
 */
export const POPUP_SIGNUP_FIELDS = [
  { key: "first_name", required: true, autoComplete: "given-name", type: "text" },
  { key: "last_name", required: true, autoComplete: "family-name", type: "text" },
  { key: "job", required: false, autoComplete: "organization-title", type: "text" },
  { key: "company", required: false, autoComplete: "organization", type: "text" },
  { key: "linkedin", required: false, autoComplete: "url", type: "url" },
] as const;
type PopupSignupKey = (typeof POPUP_SIGNUP_FIELDS)[number]["key"];

type Mode = "signin" | "signup";

export function LoginPopup({ request }: { request?: LoginPopupOptions }) {
  const handledRequest = useRef<LoginPopupOptions | null>(null);
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { session } = useAuth();
  const settings = useAuthSettings();
  const { theme } = useTheme();
  const lang = (i18n.language ?? "pl").startsWith("pl") ? "pl" : "en";

  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [profile, setProfile] = useState<Record<PopupSignupKey, string>>({
    first_name: "",
    last_name: "",
    job: "",
    company: "",
    linkedin: "",
  });
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [override, setOverride] = useState<{ title?: string; description?: string }>({});
  const [mfaOpen, setMfaOpen] = useState(false);
  // Holds the auto-close (session effect) while an aal1 session steps up to aal2.
  const [mfaPending, setMfaPending] = useState(false);

  useEffect(() => {
    const handleRequest = (opts: LoginPopupOptions) => {
      const m = opts.mode ?? "signin";
      setOverride({ title: opts.title, description: opts.description });
      if (!settings.popup_enabled) {
        // Admin may point the full sign-in flow at a custom page instead of
        // /login: an internal path ("/membership/login") uses the router, a
        // full http(s) URL (external IdP) gets a hard navigation. Anything
        // else (including protocol-relative "//host") falls back to /login.
        const custom = settings.custom_login_url.trim();
        if (custom.startsWith("/") && !custom.startsWith("//")) {
          void navigate({ to: custom });
          return;
        }
        if (/^https?:\/\//.test(custom)) {
          window.location.assign(custom);
          return;
        }
        navigate({ to: "/login", search: { mode: m } });
        return;
      }
      const focused = document.activeElement;
      if (focused instanceof HTMLElement && !dialogRef.current?.contains(focused)) {
        triggerRef.current = focused;
      }
      setMode(m);
      setOpen(true);
    };
    if (request) {
      // Preserve the first click while the form chunk loads; settings updates
      // must not reopen an already dismissed request.
      if (handledRequest.current !== request) {
        handledRequest.current = request;
        handleRequest(request);
      }
      return;
    }
    return onOpenLoginPopup(handleRequest);
  }, [request, settings.popup_enabled, settings.custom_login_url, navigate]);

  useEffect(() => {
    if (session && open && !mfaPending) setOpen(false);
  }, [session, open, mfaPending]);

  const heading =
    override.title ?? (lang === "pl" ? settings.popup_heading_pl : settings.popup_heading_en);
  const description =
    override.description ??
    (lang === "pl" ? settings.popup_description_pl : settings.popup_description_en);
  // Logo formularza: najpierw ustawienia logowania, potem globalne logo motywu
  // (Wygląd → Opcje motywu → Logo), z wariantem dopasowanym do motywu.
  const logo = useBrandLogoUrl(theme === "dark" ? "dark" : "light");

  const runPreAuthGuard = useServerFn(preAuthGuard);
  const reg = useRegistrationFields(lang);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      try {
        await runPreAuthGuard({ data: { kind: mode === "signin" ? "login" : mode, email } });
      } catch (guardErr) {
        const msg = guardErr instanceof Error ? guardErr.message : "";
        if (msg.includes("rate_limited")) {
          toast.error(t("auth.rateLimited"));
          return;
        }
        if (msg.includes("invalid_input")) {
          toast.error(t("auth.invalidInput"));
          return;
        }
        throw guardErr;
      }
      if (mode === "signup") {
        if (!settings.allow_public_signup) {
          toast.error(t("authForms.signupDisabled"));
          return;
        }
        if (POPUP_SIGNUP_FIELDS.some((f) => f.required && !profile[f.key].trim())) {
          toast.error(t("authForms.required"));
          return;
        }
        const metadata = buildSignupMetadata(
          {
            email,
            firstName: profile.first_name,
            lastName: profile.last_name,
            job: profile.job,
            company: profile.company,
            linkedin: profile.linkedin,
          },
          { lang, source: "login_popup" },
        );
        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            // Same internal-path guard as /login: a non-"/" value must never
            // leak into the confirmation redirect.
            emailRedirectTo: `${window.location.origin}${
              settings.logged_in_redirect_url?.startsWith("/")
                ? settings.logged_in_redirect_url
                : "/"
            }`,
            data: metadata,
          },
        });
        if (error) throw error;
        toast.success(t("auth.signupOk"));
        setOpen(false);
      } else {
        // Hold the auto-close (see the session effect) until we know whether an
        // aal1 -> aal2 step-up is required; set synchronously to beat the
        // onAuthStateChange that fires as soon as sign-in resolves.
        setMfaPending(true);
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) {
          setMfaPending(false);
          throw error;
        }
        if (await isMfaChallengeRequired()) {
          setMfaOpen(true);
        } else {
          setMfaPending(false);
          toast.success(t("auth.signinOk"));
          setOpen(false);
        }
      }
    } catch (err) {
      setMfaPending(false);
      toast.error(t(`authForms.errors.${publicAuthError(err)}`));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <MfaChallenge
        open={mfaOpen}
        onVerified={() => {
          setMfaOpen(false);
          setMfaPending(false);
          toast.success(t("auth.signinOk"));
          setOpen(false);
        }}
        onCancel={() => {
          setMfaOpen(false);
          setMfaPending(false);
          setOpen(false);
        }}
      />
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          ref={dialogRef}
          className="sm:max-w-md"
          onCloseAutoFocus={(event) => {
            const trigger = triggerRef.current;
            if (trigger?.isConnected) {
              event.preventDefault();
              trigger.focus({ preventScroll: true });
            }
          }}
        >
          <DialogHeader className="items-center text-center">
            {logo ? <img src={logo} alt="" className="h-12 mx-auto mb-2 object-contain" /> : null}
            <DialogTitle className="font-display text-2xl">{heading}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>

          <form onSubmit={submit} className="space-y-3 mt-2">
            {/* Etykieta trybu bezpośrednio nad e-mailem: nagłówek popupu jest
                redakcyjny (marketingowy), a gość musi wiedzieć, czy otwiera
                logowanie, czy rejestrację - dokładnie nad pierwszym polem
                danych logowania. */}
            <p className="text-sm font-medium">
              {mode === "signin" ? t("authForms.signinTitle") : t("authForms.signupTitle")}
            </p>
            <FloatingInput
              id="lp-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              label="Email"
            />
            <div className="relative" style={{ "--field-end": "2.75rem" } as CSSProperties}>
              <FloatingInput
                id="lp-pwd"
                type={showPw ? "text" : "password"}
                required
                minLength={mode === "signup" ? 8 : undefined}
                autoComplete={mode === "signup" ? "new-password" : "current-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                label={t("authForms.passwordLabel")}
              />
              <button
                type="button"
                onClick={() => setShowPw((v) => !v)}
                className="absolute right-2 top-[calc(50%-2px)] -translate-y-1/2 p-1.5 text-muted-foreground hover:text-foreground"
                aria-label={showPw ? t("authForms.hidePassword") : t("authForms.showPassword")}
              >
                {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {mode === "signup" && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {POPUP_SIGNUP_FIELDS.map((f) => (
                  <FloatingInput
                    key={f.key}
                    id={`lp-${f.key}`}
                    type={f.type}
                    required={f.required}
                    autoComplete={f.autoComplete}
                    containerClassName={f.key === "linkedin" ? "sm:col-span-2" : undefined}
                    label={`${reg.label(f.key)}${f.required ? " *" : ""}`}
                    value={profile[f.key]}
                    onChange={(e) => {
                      const v = e.target.value;
                      setProfile((p) => ({ ...p, [f.key]: v }));
                    }}
                  />
                ))}
              </div>
            )}
            <Button type="submit" className="w-full" disabled={busy}>
              {busy
                ? "…"
                : mode === "signin"
                  ? lang === "pl"
                    ? settings.signin_label_pl
                    : settings.signin_label_en
                  : lang === "pl"
                    ? settings.signup_label_pl
                    : settings.signup_label_en}
            </Button>
          </form>

          {settings.allow_public_signup && (
            <div className="text-center text-sm pt-2 border-t border-border mt-3">
              {mode === "signin" ? (
                <button
                  type="button"
                  className="text-brand hover:underline"
                  onClick={() => setMode("signup")}
                >
                  {t("authForms.noAccount")}
                </button>
              ) : (
                <button
                  type="button"
                  className="text-brand hover:underline"
                  onClick={() => setMode("signin")}
                >
                  {t("authForms.haveAccount")}
                </button>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
